'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type { TripMembershipRow } from '@/lib/db/types';

// ── helpers ───────────────────────────────────────────────────────────────────

async function requireAdmin(
  tripId: number,
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();
  const memRes = await admin
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripId)
    .eq('user_id', user.id)
    .maybeSingle();

  const mem = memRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null;
  if (!mem || mem.status !== 'active') return { ok: false, error: 'Not a member of this trip.' };

  const isAdmin = (mem.roles ?? []).some((r) => r === 'trip_admin' || r === 'super_admin');
  if (!isAdmin) return { ok: false, error: 'Not authorized. Must be an admin.' };

  return { ok: true, userId: user.id };
}

// ── buildInitialQueue ─────────────────────────────────────────────────────────

/**
 * Builds the initial reveal queue from the locked worksheet.
 * Creates draft_picks rows for all active team members ordered:
 *   1. captains (segment='captain'), one per team alternating A then B
 *   2. returning players (segment='returning'), alternating A/B
 *   3. new picks (segment='new_pick'), alternating A/B
 * reveal_order starts at 1.
 * Only callable if draft_worksheets.status='locked'.
 * Admin only.
 */
export async function buildInitialQueue(
  tripId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const authResult = await requireAdmin(tripId);
  if (!authResult.ok) return authResult;
  const { userId: actorId } = authResult;

  const admin = createAdminClient();

  // Verify worksheet is locked.
  const wsRes = await admin
    .from('draft_worksheets')
    .select('status')
    .eq('trip_id', tripId)
    .maybeSingle();
  if (wsRes.error || !wsRes.data) {
    return { ok: false, error: 'Draft worksheet not found.' };
  }
  if (wsRes.data.status !== 'locked') {
    return { ok: false, error: 'Worksheet must be locked before building the reveal queue.' };
  }

  // Fetch the trip to check imported_from_trip_id.
  const tripRes = await admin
    .from('trips')
    .select('id, imported_from_trip_id')
    .eq('id', tripId)
    .single();
  if (tripRes.error || !tripRes.data) {
    return { ok: false, error: 'Trip not found.' };
  }
  const importedFromTripId = tripRes.data.imported_from_trip_id as number | null;

  // Fetch active memberships with a team assigned.
  const memRes = await admin
    .from('trip_memberships')
    .select('user_id, team, is_captain, status')
    .eq('trip_id', tripId)
    .eq('status', 'active')
    .not('team', 'is', null);
  if (memRes.error) return { ok: false, error: memRes.error.message };
  const memberships = (memRes.data ?? []) as Pick<
    TripMembershipRow,
    'user_id' | 'team' | 'is_captain' | 'status'
  >[];

  // Determine returning players — those who have a membership in the prior trip.
  let returningUserIds = new Set<string>();
  if (importedFromTripId) {
    const priorMemRes = await admin
      .from('trip_memberships')
      .select('user_id')
      .eq('trip_id', importedFromTripId);
    returningUserIds = new Set(
      ((priorMemRes.data ?? []) as Pick<TripMembershipRow, 'user_id'>[]).map((m) => m.user_id),
    );
  }

  // Classify each member.
  const captainsA = memberships.filter((m) => m.team === 'A' && m.is_captain);
  const captainsB = memberships.filter((m) => m.team === 'B' && m.is_captain);
  const returningA = memberships.filter(
    (m) => m.team === 'A' && !m.is_captain && returningUserIds.has(m.user_id),
  );
  const returningB = memberships.filter(
    (m) => m.team === 'B' && !m.is_captain && returningUserIds.has(m.user_id),
  );
  const newA = memberships.filter(
    (m) => m.team === 'A' && !m.is_captain && !returningUserIds.has(m.user_id),
  );
  const newB = memberships.filter(
    (m) => m.team === 'B' && !m.is_captain && !returningUserIds.has(m.user_id),
  );

  // Alternate A/B within each segment.
  function interleave<T>(listA: T[], listB: T[]): T[] {
    const result: T[] = [];
    const len = Math.max(listA.length, listB.length);
    for (let i = 0; i < len; i++) {
      const a = listA[i];
      const b = listB[i];
      if (i < listA.length && a !== undefined) result.push(a);
      if (i < listB.length && b !== undefined) result.push(b);
    }
    return result;
  }

  const orderedCaptains = interleave(captainsA, captainsB);
  const orderedReturning = interleave(returningA, returningB);
  const orderedNew = interleave(newA, newB);

  type SegmentType = 'captain' | 'returning' | 'new_pick';
  const allOrdered: Array<{ user_id: string; team: string; segment: SegmentType }> = [
    ...orderedCaptains.map((m) => ({ user_id: m.user_id, team: m.team as string, segment: 'captain' as SegmentType })),
    ...orderedReturning.map((m) => ({ user_id: m.user_id, team: m.team as string, segment: 'returning' as SegmentType })),
    ...orderedNew.map((m) => ({ user_id: m.user_id, team: m.team as string, segment: 'new_pick' as SegmentType })),
  ];

  if (allOrdered.length === 0) {
    return { ok: false, error: 'No team members found to build queue from.' };
  }

  // Insert draft_picks rows.
  const inserts = allOrdered.map((entry, idx) => ({
    trip_id: tripId,
    user_id: entry.user_id,
    team: entry.team,
    reveal_order: idx + 1,
    reveal_segment: entry.segment,
    segment_header: null as string | null,
    revealed_at: null as string | null,
  }));

  const { error: insertErr } = await admin.from('draft_picks').insert(inserts);
  if (insertErr) return { ok: false, error: insertErr.message };

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: actorId,
    action: 'draft.queue_built',
    target_entity_type: 'draft_picks',
    target_entity_id: String(tripId),
    after_json: { count: inserts.length },
  });

  return { ok: true };
}

// ── reorderPick ───────────────────────────────────────────────────────────────

/**
 * Reorder a pick in the queue. Fetches all picks ordered by reveal_order,
 * moves the target pick to the new index, reassigns reveal_order 1..N.
 */
export async function reorderPick(
  tripId: number,
  pickId: number,
  newOrder: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const authResult = await requireAdmin(tripId);
  if (!authResult.ok) return authResult;
  const { userId: actorId } = authResult;

  const admin = createAdminClient();

  // Fetch all picks ordered by reveal_order.
  const picksRes = await admin
    .from('draft_picks')
    .select('id, reveal_order')
    .eq('trip_id', tripId)
    .order('reveal_order', { ascending: true });
  if (picksRes.error) return { ok: false, error: picksRes.error.message };
  const picks = (picksRes.data ?? []) as { id: number; reveal_order: number }[];

  if (picks.length === 0) return { ok: false, error: 'No picks found for this trip.' };

  // Find the current index of the pick we're moving.
  const currentIndex = picks.findIndex((p) => p.id === pickId);
  if (currentIndex === -1) return { ok: false, error: 'Pick not found.' };

  // Clamp newOrder to valid range [1, picks.length].
  const targetOrder = Math.max(1, Math.min(newOrder, picks.length));
  const targetIndex = targetOrder - 1;

  if (currentIndex === targetIndex) return { ok: true };

  // Reorder: remove from current position, insert at target.
  const reordered = [...picks];
  const moved = reordered.splice(currentIndex, 1)[0];
  if (!moved) return { ok: false, error: 'Pick not found after splice.' };
  reordered.splice(targetIndex, 0, moved);

  // Reassign reveal_order 1..N and build updates only for changed rows.
  const updates: Array<{ id: number; reveal_order: number }> = [];
  for (let i = 0; i < reordered.length; i++) {
    const row = reordered[i];
    if (!row) continue;
    const newRevealOrder = i + 1;
    if (row.reveal_order !== newRevealOrder) {
      updates.push({ id: row.id, reveal_order: newRevealOrder });
    }
  }

  // Apply updates sequentially (Supabase doesn't support bulk upsert by PK with different values cleanly).
  for (const upd of updates) {
    const { error } = await admin
      .from('draft_picks')
      .update({ reveal_order: upd.reveal_order })
      .eq('id', upd.id)
      .eq('trip_id', tripId);
    if (error) return { ok: false, error: error.message };
  }

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: actorId,
    action: 'draft.pick_reordered',
    target_entity_type: 'draft_picks',
    target_entity_id: String(pickId),
    after_json: { pick_id: pickId, new_order: targetOrder },
  });

  return { ok: true };
}

// ── updatePickHeader ──────────────────────────────────────────────────────────

/**
 * Update segment_header for a pick.
 */
export async function updatePickHeader(
  tripId: number,
  pickId: number,
  header: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const authResult = await requireAdmin(tripId);
  if (!authResult.ok) return authResult;
  const { userId: actorId } = authResult;

  const admin = createAdminClient();

  const { error } = await admin
    .from('draft_picks')
    .update({ segment_header: header })
    .eq('id', pickId)
    .eq('trip_id', tripId);
  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: actorId,
    action: 'draft.pick_header_updated',
    target_entity_type: 'draft_picks',
    target_entity_id: String(pickId),
    after_json: { pick_id: pickId, segment_header: header },
  });

  return { ok: true };
}
