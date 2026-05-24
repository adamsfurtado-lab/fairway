'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type { TripRow, TripMembershipRow } from '@/lib/db/types';

// ── Auth helper ──────────────────────────────────────────────────────────────

async function getAuthorizedUser(tripId: number) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { user: null, error: 'Not signed in.' as string };

  const admin = createAdminClient();

  const memRes = await admin
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripId)
    .eq('user_id', user.id)
    .maybeSingle();
  const mem = memRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null;
  const isAdmin =
    mem?.status === 'active' &&
    (mem.roles ?? []).some((r) => r === 'trip_admin' || r === 'super_admin');
  if (!isAdmin) return { user: null, error: 'Not authorized.' as string };

  return { user, error: null };
}

// ── saveTeamsConfig ──────────────────────────────────────────────────────────

export async function saveTeamsConfig(
  tripId: number,
  input: {
    teamAName: string;
    teamBName: string;
    teamSize: number;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user, error: authError } = await getAuthorizedUser(tripId);
  if (!user) return { ok: false, error: authError! };

  if (!input.teamAName.trim()) return { ok: false, error: 'Team A name is required.' };
  if (!input.teamBName.trim()) return { ok: false, error: 'Team B name is required.' };
  if (!Number.isInteger(input.teamSize) || input.teamSize < 1) {
    return { ok: false, error: 'Team size must be a positive integer.' };
  }

  const admin = createAdminClient();

  const beforeRes = await admin
    .from('trips')
    .select('team_a_name, team_b_name, team_size')
    .eq('id', tripId)
    .maybeSingle();
  const before = beforeRes.data as Pick<TripRow, 'team_a_name' | 'team_b_name' | 'team_size'> | null;

  const { error: updateErr } = await admin
    .from('trips')
    .update({
      team_a_name: input.teamAName.trim(),
      team_b_name: input.teamBName.trim(),
      team_size: input.teamSize,
    })
    .eq('id', tripId);

  if (updateErr) return { ok: false, error: updateErr.message };

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'teams.config_saved',
    target_entity_type: 'trip',
    target_entity_id: String(tripId),
    before_json: before,
    after_json: {
      team_a_name: input.teamAName.trim(),
      team_b_name: input.teamBName.trim(),
      team_size: input.teamSize,
    },
  });

  return { ok: true };
}

// ── setCaptain ───────────────────────────────────────────────────────────────

export async function setCaptain(
  tripId: number,
  team: 'A' | 'B',
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user, error: authError } = await getAuthorizedUser(tripId);
  if (!user) return { ok: false, error: authError! };

  const admin = createAdminClient();

  // Find the current captain for this team so we can demote them.
  const existingCaptainRes = await admin
    .from('trip_memberships')
    .select('user_id, roles')
    .eq('trip_id', tripId)
    .eq('team', team)
    .eq('is_captain', true);
  const existingCaptains = (existingCaptainRes.data ?? []) as Pick<
    TripMembershipRow,
    'user_id' | 'roles'
  >[];

  // Demote old captains.
  for (const cap of existingCaptains) {
    if (cap.user_id === userId) continue; // will be handled in promotion step
    const newRoles = (cap.roles ?? []).filter((r) => r !== 'captain');
    const { error: demoteErr } = await admin
      .from('trip_memberships')
      .update({ is_captain: false, roles: newRoles })
      .eq('trip_id', tripId)
      .eq('user_id', cap.user_id);
    if (demoteErr) return { ok: false, error: demoteErr.message };
  }

  // Fetch the new captain's current membership.
  const newCapRes = await admin
    .from('trip_memberships')
    .select('roles')
    .eq('trip_id', tripId)
    .eq('user_id', userId)
    .maybeSingle();
  const newCap = newCapRes.data as Pick<TripMembershipRow, 'roles'> | null;
  if (!newCap) return { ok: false, error: 'User is not a member of this trip.' };

  const existingRoles = newCap.roles ?? [];
  const updatedRoles = existingRoles.includes('captain')
    ? existingRoles
    : [...existingRoles, 'captain'];

  const { error: promoteErr } = await admin
    .from('trip_memberships')
    .update({ is_captain: true, roles: updatedRoles })
    .eq('trip_id', tripId)
    .eq('user_id', userId);
  if (promoteErr) return { ok: false, error: promoteErr.message };

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'teams.captain_set',
    target_entity_type: 'trip_membership',
    target_entity_id: `${tripId}:${userId}`,
    after_json: { team, captain_user_id: userId },
  });

  return { ok: true };
}

// ── importTeamsFromPrevioustrip ──────────────────────────────────────────────

export async function importTeamsFromPrevioustrip(
  tripId: number,
): Promise<{ ok: true; imported: number } | { ok: false; error: string }> {
  const { user, error: authError } = await getAuthorizedUser(tripId);
  if (!user) return { ok: false, error: authError! };

  const admin = createAdminClient();

  // Fetch the current trip to get imported_from_trip_id.
  const tripRes = await admin
    .from('trips')
    .select('id, imported_from_trip_id')
    .eq('id', tripId)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'imported_from_trip_id'> | null;
  if (!trip) return { ok: false, error: 'Trip not found.' };
  if (!trip.imported_from_trip_id) {
    return { ok: false, error: 'This trip has no previous trip to import from.' };
  }

  const sourceTripId = trip.imported_from_trip_id;

  // Fetch current trip's active members.
  const currentMembersRes = await admin
    .from('trip_memberships')
    .select('user_id')
    .eq('trip_id', tripId)
    .eq('status', 'active');
  const currentMembers = (currentMembersRes.data ?? []) as Pick<TripMembershipRow, 'user_id'>[];
  const currentUserIds = new Set(currentMembers.map((m) => m.user_id));

  if (currentUserIds.size === 0) {
    return { ok: false, error: 'No active members in the current trip.' };
  }

  // Fetch source trip's members who have team assignments.
  const sourceMembersRes = await admin
    .from('trip_memberships')
    .select('user_id, team, is_captain, roles')
    .eq('trip_id', sourceTripId)
    .not('team', 'is', null);
  const sourceMembers = (sourceMembersRes.data ?? []) as Pick<
    TripMembershipRow,
    'user_id' | 'team' | 'is_captain' | 'roles'
  >[];

  // Only import users present in BOTH trips.
  const overlap = sourceMembers.filter((m) => currentUserIds.has(m.user_id));

  if (overlap.length === 0) {
    return { ok: false, error: 'No overlapping members found between the two trips.' };
  }

  // Clear existing team/captain assignments on the current trip.
  const clearUserIds = currentMembers.map((m) => m.user_id);

  // Fetch current memberships to be able to strip 'captain' from roles.
  const currentRolesRes = await admin
    .from('trip_memberships')
    .select('user_id, roles')
    .eq('trip_id', tripId)
    .in('user_id', clearUserIds);
  const currentRoles = (currentRolesRes.data ?? []) as Pick<
    TripMembershipRow,
    'user_id' | 'roles'
  >[];

  for (const mem of currentRoles) {
    const cleanedRoles = (mem.roles ?? []).filter((r) => r !== 'captain');
    await admin
      .from('trip_memberships')
      .update({ team: null, is_captain: false, roles: cleanedRoles })
      .eq('trip_id', tripId)
      .eq('user_id', mem.user_id);
  }

  // Apply imported assignments.
  let imported = 0;
  for (const src of overlap) {
    // Fetch current roles for the member in the current trip.
    const memRolesRes = await admin
      .from('trip_memberships')
      .select('roles')
      .eq('trip_id', tripId)
      .eq('user_id', src.user_id)
      .maybeSingle();
    const memRoles = (memRolesRes.data as Pick<TripMembershipRow, 'roles'> | null)?.roles ?? [];

    let updatedRoles = [...memRoles];
    if (src.is_captain && !updatedRoles.includes('captain')) {
      updatedRoles = [...updatedRoles, 'captain'];
    }

    const { error: applyErr } = await admin
      .from('trip_memberships')
      .update({
        team: src.team,
        is_captain: src.is_captain,
        roles: updatedRoles,
      })
      .eq('trip_id', tripId)
      .eq('user_id', src.user_id);

    if (applyErr) return { ok: false, error: applyErr.message };
    imported++;
  }

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'teams.imported_from_previous',
    target_entity_type: 'trip',
    target_entity_id: String(tripId),
    after_json: { source_trip_id: sourceTripId, imported_count: imported },
  });

  return { ok: true, imported };
}
