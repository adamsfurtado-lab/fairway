'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type { TripRow, OrganizationRow, TripMembershipRow } from '@/lib/db/types';
import { randomBytes } from 'crypto';

// Server actions for super-admin trip management. These run server-side only
// and use `createAdminClient` (service role, bypasses RLS) — valid here
// because the action first authenticates the caller and re-checks that
// they are the super_admin of the target organization.

export type CreateTripInput = {
  name: string;
  year: number;
  slug: string;
  venue?: string | undefined;
  startDate?: string | undefined; // YYYY-MM-DD
  endDate?: string | undefined;
  depositCents?: number | undefined;
  venmoHandle?: string | undefined;
};

export type CreateTripResult =
  | { ok: true; tripId: number; inviteToken: string; slug: string }
  | { ok: false; error: string };

function randomInviteToken(): string {
  return randomBytes(16).toString('hex');
}

/**
 * Create a new trip. If the caller doesn't have an organization yet, lazily
 * creates one — v1 runs a single org per super admin.
 */
export async function createTrip(input: CreateTripInput): Promise<CreateTripResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Find or create the caller's organization.
  const orgRes = await admin
    .from('organizations')
    .select('*')
    .eq('super_admin_user_id', user.id)
    .maybeSingle();
  let org = orgRes.data as OrganizationRow | null;
  if (!org) {
    const insertRes = await admin
      .from('organizations')
      .insert({ name: 'Fairway Org', super_admin_user_id: user.id })
      .select('*')
      .single();
    const created = insertRes.data as OrganizationRow | null;
    if (insertRes.error || !created) {
      return { ok: false, error: insertRes.error?.message ?? 'Could not create org.' };
    }
    org = created;
  }

  // Slug must be unique — reject early if taken.
  const slugCheck = await admin
    .from('trips')
    .select('id')
    .eq('slug', input.slug)
    .maybeSingle();
  if (slugCheck.data) return { ok: false, error: 'That slug is taken.' };

  const inviteToken = randomInviteToken();
  const tripInsert = {
    org_id: org.id,
    name: input.name,
    year: input.year,
    slug: input.slug,
    invite_token: inviteToken,
    venue: input.venue ?? null,
    start_date: input.startDate ?? null,
    end_date: input.endDate ?? null,
    deposit_amount_cents: input.depositCents ?? 0,
    venmo_handle: input.venmoHandle ?? null,
    created_by: user.id,
  };

  const insertTripRes = await admin
    .from('trips')
    .insert(tripInsert)
    .select('*')
    .single();
  const trip = insertTripRes.data as TripRow | null;
  if (insertTripRes.error || !trip) {
    return { ok: false, error: insertTripRes.error?.message ?? 'Could not create trip.' };
  }

  // Seat the creator as active trip_admin + player so they have real access.
  await admin.from('trip_memberships').insert({
    trip_id: trip.id,
    user_id: user.id,
    status: 'active',
    roles: ['trip_admin', 'player'],
    is_captain: false,
    is_new_to_trip: false,
    deposit_waived: true,
  });

  await admin.from('audit_log').insert({
    trip_id: trip.id,
    actor_user_id: user.id,
    action: 'trip.created',
    target_entity_type: 'trip',
    target_entity_id: String(trip.id),
    after_json: tripInsert,
  });

  return { ok: true, tripId: trip.id, inviteToken, slug: trip.slug };
}

export type UpdateRolesInput = {
  tripId: number;
  targetUserId: string;
  roles: string[]; // full replacement set
};

export type UpdateRolesResult = { ok: true } | { ok: false; error: string };

/**
 * Replace a membership's roles. Caller must be super_admin of the org or
 * trip_admin of the trip — enforced by re-checking memberships before write.
 */
export async function updateMembershipRoles(
  input: UpdateRolesInput,
): Promise<UpdateRolesResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const tripRes = await admin
    .from('trips')
    .select('id, org_id')
    .eq('id', input.tripId)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'org_id'> | null;
  if (!trip) return { ok: false, error: 'Trip not found.' };

  const orgRes = await admin
    .from('organizations')
    .select('super_admin_user_id')
    .eq('id', trip.org_id)
    .maybeSingle();
  const org = orgRes.data as Pick<OrganizationRow, 'super_admin_user_id'> | null;
  const isSuperAdmin = org?.super_admin_user_id === user.id;

  let isTripAdmin = false;
  if (!isSuperAdmin) {
    const myMemRes = await admin
      .from('trip_memberships')
      .select('roles, status')
      .eq('trip_id', input.tripId)
      .eq('user_id', user.id)
      .maybeSingle();
    const myMem = myMemRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null;
    isTripAdmin =
      myMem?.status === 'active' && (myMem.roles ?? []).includes('trip_admin');
  }

  if (!isSuperAdmin && !isTripAdmin) {
    return { ok: false, error: 'Not authorized.' };
  }

  // Whitelist the roles a caller can grant. No 'super_admin' via this path.
  const allowed = new Set(['trip_admin', 'captain', 'player']);
  const sanitized = Array.from(new Set(input.roles.filter((r) => allowed.has(r))));
  if (sanitized.length === 0) sanitized.push('player');

  const beforeRes = await admin
    .from('trip_memberships')
    .select('roles')
    .eq('trip_id', input.tripId)
    .eq('user_id', input.targetUserId)
    .maybeSingle();
  const before = beforeRes.data as Pick<TripMembershipRow, 'roles'> | null;

  const { error: updateError } = await admin
    .from('trip_memberships')
    .update({
      roles: sanitized,
      is_captain: sanitized.includes('captain'),
    })
    .eq('trip_id', input.tripId)
    .eq('user_id', input.targetUserId);

  if (updateError) return { ok: false, error: updateError.message };

  await admin.from('audit_log').insert({
    trip_id: input.tripId,
    actor_user_id: user.id,
    action: 'membership.roles_updated',
    target_entity_type: 'trip_membership',
    target_entity_id: `${input.tripId}:${input.targetUserId}`,
    before_json: before,
    after_json: { roles: sanitized },
  });

  return { ok: true };
}

export type ApproveMembershipResult = { ok: true } | { ok: false; error: string };

/**
 * Flip a pending member to active. Used by the admin pending-queue flow.
 * Caller must be super_admin or trip_admin.
 */
export async function approveMembership(
  tripId: number,
  targetUserId: string,
  waiveDeposit: boolean,
): Promise<ApproveMembershipResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const tripRes = await admin
    .from('trips')
    .select('id, org_id')
    .eq('id', tripId)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'org_id'> | null;
  if (!trip) return { ok: false, error: 'Trip not found.' };

  const orgRes = await admin
    .from('organizations')
    .select('super_admin_user_id')
    .eq('id', trip.org_id)
    .maybeSingle();
  const org = orgRes.data as Pick<OrganizationRow, 'super_admin_user_id'> | null;

  let authorized = org?.super_admin_user_id === user.id;
  if (!authorized) {
    const myMemRes = await admin
      .from('trip_memberships')
      .select('roles, status')
      .eq('trip_id', tripId)
      .eq('user_id', user.id)
      .maybeSingle();
    const myMem = myMemRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null;
    authorized =
      myMem?.status === 'active' && (myMem.roles ?? []).includes('trip_admin');
  }
  if (!authorized) return { ok: false, error: 'Not authorized.' };

  const { error: updateError } = await admin
    .from('trip_memberships')
    .update({
      status: 'active',
      deposit_waived: waiveDeposit,
      deposit_confirmed_at: waiveDeposit ? null : new Date().toISOString(),
      deposit_confirmed_by: waiveDeposit ? null : user.id,
    })
    .eq('trip_id', tripId)
    .eq('user_id', targetUserId);
  if (updateError) return { ok: false, error: updateError.message };

  await admin
    .from('pending_signups')
    .update({
      status: 'approved',
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq('trip_id', tripId)
    .eq('user_id', targetUserId);

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'membership.approved',
    target_entity_type: 'trip_membership',
    target_entity_id: `${tripId}:${targetUserId}`,
    after_json: { waived: waiveDeposit },
  });

  return { ok: true };
}

export type ArchiveTripResult = { ok: true } | { ok: false; error: string };

/**
 * Archive a trip. Sets status='archived' and records ended_at.
 * Caller must be trip_admin or super_admin for this trip.
 */
export async function archiveTrip(tripId: number): Promise<ArchiveTripResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Verify the trip exists and get org
  const tripRes = await admin
    .from('trips')
    .select('id, org_id, status')
    .eq('id', tripId)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'org_id' | 'status'> | null;
  if (!trip) return { ok: false, error: 'Trip not found.' };
  if (trip.status === 'archived') return { ok: false, error: 'Trip is already archived.' };

  // Check org super_admin
  const orgRes = await admin
    .from('organizations')
    .select('super_admin_user_id')
    .eq('id', trip.org_id)
    .maybeSingle();
  const org = orgRes.data as Pick<OrganizationRow, 'super_admin_user_id'> | null;
  const isSuperAdmin = org?.super_admin_user_id === user.id;

  // Check trip_admin or super_admin membership
  let isTripAdmin = false;
  if (!isSuperAdmin) {
    const myMemRes = await admin
      .from('trip_memberships')
      .select('roles, status')
      .eq('trip_id', tripId)
      .eq('user_id', user.id)
      .maybeSingle();
    const myMem = myMemRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null;
    isTripAdmin =
      myMem?.status === 'active' &&
      ((myMem.roles ?? []).includes('trip_admin') ||
        (myMem.roles ?? []).includes('super_admin'));
  }

  if (!isSuperAdmin && !isTripAdmin) {
    return { ok: false, error: 'Not authorized.' };
  }

  const { error: updateError } = await admin
    .from('trips')
    .update({ status: 'archived', ended_at: new Date().toISOString() })
    .eq('id', tripId);

  if (updateError) return { ok: false, error: updateError.message };

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'trip_archived',
    target_entity_type: 'trip',
    target_entity_id: String(tripId),
    after_json: { status: 'archived' },
  });

  return { ok: true };
}
