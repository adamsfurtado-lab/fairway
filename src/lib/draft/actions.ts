'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type { TripMembershipRow, DraftStateRow } from '@/lib/db/types';

// ── Draft view type ───────────────────────────────────────────────────────────
export type DraftView =
  | 'idle'
  | 'rosters'
  | 'pick_hype_video'
  | 'pick_reveal_card'
  | 'final_board'
  | 'coin_flip'
  | 'round1_matchup_reveal';

// ── helpers ──────────────────────────────────────────────────────────────────

/**
 * Returns the caller's membership for the given trip, or null if not found.
 */
async function getCallerMembership(
  tripId: number,
  callerId: string,
): Promise<Pick<TripMembershipRow, 'roles' | 'status' | 'is_captain' | 'team'> | null> {
  const admin = createAdminClient();
  const res = await admin
    .from('trip_memberships')
    .select('roles, status, is_captain, team')
    .eq('trip_id', tripId)
    .eq('user_id', callerId)
    .maybeSingle();
  return (res.data as Pick<TripMembershipRow, 'roles' | 'status' | 'is_captain' | 'team'> | null);
}

function isAdminRole(mem: Pick<TripMembershipRow, 'roles' | 'status'>): boolean {
  if (mem.status !== 'active') return false;
  return (mem.roles ?? []).some((r) => r === 'trip_admin' || r === 'super_admin');
}

// ── assignPlayerToTeam ────────────────────────────────────────────────────────

/**
 * Move a player to a team (or unassigned). Admin + captains can call this.
 */
export async function assignPlayerToTeam(
  tripId: number,
  userId: string,
  team: 'A' | 'B' | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem) return { ok: false, error: 'Not a member of this trip.' };

  const authorized =
    isAdminRole(mem) || (mem.status === 'active' && mem.is_captain);
  if (!authorized) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();

  // Fetch the before state for audit log.
  const beforeRes = await admin
    .from('trip_memberships')
    .select('team')
    .eq('trip_id', tripId)
    .eq('user_id', userId)
    .maybeSingle();
  const before = beforeRes.data as Pick<TripMembershipRow, 'team'> | null;
  if (!before && beforeRes.error) {
    return { ok: false, error: 'Player not found in this trip.' };
  }

  const { error: updateErr } = await admin
    .from('trip_memberships')
    .update({ team })
    .eq('trip_id', tripId)
    .eq('user_id', userId);

  if (updateErr) return { ok: false, error: updateErr.message };

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'draft.player_assigned',
    target_entity_type: 'trip_membership',
    target_entity_id: `${tripId}:${userId}`,
    before_json: { team: before?.team ?? null },
    after_json: { team },
  });

  return { ok: true };
}

// ── captainLockWorksheet ──────────────────────────────────────────────────────

/**
 * Captain locks the worksheet for their team.
 * Upserts the draft_worksheets row, sets captain_a_locked_at or captain_b_locked_at.
 * If both are set, also sets locked_at and status='locked'.
 */
export async function captainLockWorksheet(
  tripId: number,
): Promise<{ ok: true; fullyLocked: boolean } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Verify captain status and discover team.
  const memRes = await admin
    .from('trip_memberships')
    .select('is_captain, team, status')
    .eq('trip_id', tripId)
    .eq('user_id', user.id)
    .maybeSingle();
  const mem = memRes.data as Pick<TripMembershipRow, 'is_captain' | 'team' | 'status'> | null;

  if (!mem || mem.status !== 'active' || !mem.is_captain) {
    return { ok: false, error: 'Not authorized. Must be an active captain for this trip.' };
  }

  const captainTeam = mem.team as 'A' | 'B' | null;
  if (!captainTeam) {
    return { ok: false, error: 'Captain has no team assigned.' };
  }

  const now = new Date().toISOString();

  // Upsert draft_worksheets.
  const { error: upsertErr } = await admin
    .from('draft_worksheets')
    .upsert(
      { trip_id: tripId, status: 'draft' },
      { onConflict: 'trip_id', ignoreDuplicates: false },
    );
  if (upsertErr) return { ok: false, error: upsertErr.message };

  // Fetch the current worksheet row.
  const wsRes = await admin
    .from('draft_worksheets')
    .select('id, captain_a_locked_at, captain_b_locked_at, status')
    .eq('trip_id', tripId)
    .single();
  if (wsRes.error || !wsRes.data) {
    return { ok: false, error: wsRes.error?.message ?? 'Worksheet not found.' };
  }
  const ws = wsRes.data as {
    id: number;
    captain_a_locked_at: string | null;
    captain_b_locked_at: string | null;
    status: string;
  };

  // Build update.
  const newALocked = captainTeam === 'A' ? now : ws.captain_a_locked_at;
  const newBLocked = captainTeam === 'B' ? now : ws.captain_b_locked_at;
  const fullyLocked = Boolean(newALocked && newBLocked);

  const updatePayload: {
    captain_a_locked_at?: string | null;
    captain_b_locked_at?: string | null;
    locked_at?: string | null;
    status?: string;
  } =
    captainTeam === 'A'
      ? { captain_a_locked_at: now }
      : { captain_b_locked_at: now };

  if (fullyLocked) {
    updatePayload.locked_at = now;
    updatePayload.status = 'locked';
  }

  const { error: updateErr } = await admin
    .from('draft_worksheets')
    .update(updatePayload)
    .eq('trip_id', tripId);

  if (updateErr) return { ok: false, error: updateErr.message };

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: fullyLocked ? 'draft.worksheet_fully_locked' : `draft.captain_${captainTeam.toLowerCase()}_locked`,
    target_entity_type: 'draft_worksheet',
    target_entity_id: String(ws.id),
    after_json: { team: captainTeam, locked_at: now, fully_locked: fullyLocked },
  });

  return { ok: true, fullyLocked };
}

// ── lockDraftWorksheet ────────────────────────────────────────────────────────

/**
 * Admin-only force-lock of the draft worksheet.
 */
export async function lockDraftWorksheet(
  tripId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();
  const now = new Date().toISOString();

  const { error } = await admin
    .from('draft_worksheets')
    .upsert(
      {
        trip_id: tripId,
        status: 'locked',
        locked_at: now,
        captain_a_locked_at: now,
        captain_b_locked_at: now,
      },
      { onConflict: 'trip_id', ignoreDuplicates: false },
    );

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ── initDraftState ────────────────────────────────────────────────────────────

/**
 * Upsert draft_state row for the trip with view='idle'.
 */
export async function initDraftState(
  tripId: number,
): Promise<{ ok: true; state: DraftStateRow } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();

  const { error: upsertErr } = await admin
    .from('draft_state')
    .upsert(
      { trip_id: tripId, current_view: 'idle', updated_at: new Date().toISOString() },
      { onConflict: 'trip_id', ignoreDuplicates: false },
    );
  if (upsertErr) return { ok: false, error: upsertErr.message };

  const { data, error: fetchErr } = await admin
    .from('draft_state')
    .select('*')
    .eq('trip_id', tripId)
    .single();
  if (fetchErr || !data) return { ok: false, error: fetchErr?.message ?? 'State not found.' };

  return { ok: true, state: data as DraftStateRow };
}

// ── setDraftView ──────────────────────────────────────────────────────────────

/**
 * Update current_view on the draft_state row.
 */
export async function setDraftView(
  tripId: number,
  view: DraftView,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();
  const { error } = await admin
    .from('draft_state')
    .update({ current_view: view, updated_at: new Date().toISOString() })
    .eq('trip_id', tripId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ── advancePick ───────────────────────────────────────────────────────────────

/**
 * Mark current pick as revealed, find the next unrevealed pick, and advance
 * current_pick_id + current_view accordingly.
 */
export async function advancePick(
  tripId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();
  const now = new Date().toISOString();

  // Fetch current state
  const { data: stateData, error: stateErr } = await admin
    .from('draft_state')
    .select('id, current_pick_id')
    .eq('trip_id', tripId)
    .single();
  if (stateErr || !stateData) return { ok: false, error: stateErr?.message ?? 'No draft state.' };

  const currentPickId = (stateData as { id: number; current_pick_id: number | null }).current_pick_id;

  // Mark current pick as revealed
  if (currentPickId !== null) {
    const { error: revealErr } = await admin
      .from('draft_picks')
      .update({ revealed_at: now })
      .eq('id', currentPickId)
      .eq('trip_id', tripId);
    if (revealErr) return { ok: false, error: revealErr.message };
  }

  // Find next unrevealed pick (lowest reveal_order where revealed_at IS NULL)
  const { data: nextPicks, error: nextErr } = await admin
    .from('draft_picks')
    .select('id, user_id')
    .eq('trip_id', tripId)
    .is('revealed_at', null)
    .order('reveal_order', { ascending: true })
    .limit(1);
  if (nextErr) return { ok: false, error: nextErr.message };

  const nextPick = (nextPicks ?? [])[0] as { id: number; user_id: string } | undefined;

  if (!nextPick) {
    // All picks revealed → final board
    const { error: updateErr } = await admin
      .from('draft_state')
      .update({
        current_pick_id: null,
        current_view: 'final_board',
        updated_at: now,
      })
      .eq('trip_id', tripId);
    if (updateErr) return { ok: false, error: updateErr.message };
    return { ok: true };
  }

  // Check if this next pick has a hype video
  const { data: videoRows } = await admin
    .from('hype_videos')
    .select('id')
    .eq('trip_id', tripId)
    .eq('user_id', nextPick.user_id)
    .limit(1);

  const hasVideo = ((videoRows ?? []) as { id: number }[]).length > 0;
  const nextView: DraftView = hasVideo ? 'pick_hype_video' : 'pick_reveal_card';

  const { error: updateErr } = await admin
    .from('draft_state')
    .update({
      current_pick_id: nextPick.id,
      current_view: nextView,
      updated_at: now,
    })
    .eq('trip_id', tripId);
  if (updateErr) return { ok: false, error: updateErr.message };

  return { ok: true };
}

// ── undoLastReveal ────────────────────────────────────────────────────────────

/**
 * Clear revealed_at on the last revealed pick and rewind current_pick_id.
 */
export async function undoLastReveal(
  tripId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();

  // Find last revealed pick (highest reveal_order where revealed_at IS NOT NULL)
  const { data: lastPicks, error: lastErr } = await admin
    .from('draft_picks')
    .select('id, user_id')
    .eq('trip_id', tripId)
    .not('revealed_at', 'is', null)
    .order('reveal_order', { ascending: false })
    .limit(1);
  if (lastErr) return { ok: false, error: lastErr.message };

  const lastPick = (lastPicks ?? [])[0] as { id: number; user_id: string } | undefined;
  if (!lastPick) return { ok: false, error: 'No revealed picks to undo.' };

  // Clear revealed_at
  const { error: clearErr } = await admin
    .from('draft_picks')
    .update({ revealed_at: null })
    .eq('id', lastPick.id)
    .eq('trip_id', tripId);
  if (clearErr) return { ok: false, error: clearErr.message };

  // Update state: current_pick_id = lastPick.id, view = 'pick_reveal_card'
  const { error: updateErr } = await admin
    .from('draft_state')
    .update({
      current_pick_id: lastPick.id,
      current_view: 'pick_reveal_card',
      updated_at: new Date().toISOString(),
    })
    .eq('trip_id', tripId);
  if (updateErr) return { ok: false, error: updateErr.message };

  return { ok: true };
}

// ── setVideoMuted ─────────────────────────────────────────────────────────────

export async function setVideoMuted(
  tripId: number,
  muted: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();
  const { error } = await admin
    .from('draft_state')
    .update({ video_muted: muted, updated_at: new Date().toISOString() })
    .eq('trip_id', tripId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ── setRevealHold ─────────────────────────────────────────────────────────────

export async function setRevealHold(
  tripId: number,
  seconds: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();
  const { error } = await admin
    .from('draft_state')
    .update({ reveal_hold_seconds: seconds, updated_at: new Date().toISOString() })
    .eq('trip_id', tripId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ── setRound1Config ───────────────────────────────────────────────────────────

export async function setRound1Config(
  tripId: number,
  firstPickerTeam: string | null,
  matchId?: number,
  slot?: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();

  const updatePayload: {
    updated_at: string;
    round1_first_picker_team?: string | null;
    current_round1_match_id?: number | null;
    current_round1_slot?: number | null;
  } = {
    updated_at: new Date().toISOString(),
  };

  if (firstPickerTeam !== null) updatePayload.round1_first_picker_team = firstPickerTeam;
  if (matchId !== undefined) updatePayload.current_round1_match_id = matchId;
  if (slot !== undefined) updatePayload.current_round1_slot = slot;

  const { error } = await admin
    .from('draft_state')
    .update(updatePayload)
    .eq('trip_id', tripId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ── upsertHypeVideo ───────────────────────────────────────────────────────────

export async function upsertHypeVideo(
  tripId: number,
  userId: string,
  storageUrl: string,
  durationSeconds?: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();

  const upsertPayload: {
    trip_id: number;
    user_id: string;
    storage_url: string;
    uploaded_by: string;
    uploaded_at: string;
    duration_seconds?: number;
  } = {
    trip_id: tripId,
    user_id: userId,
    storage_url: storageUrl,
    uploaded_by: user.id,
    uploaded_at: new Date().toISOString(),
  };

  if (durationSeconds !== undefined) upsertPayload.duration_seconds = durationSeconds;

  const { error } = await admin
    .from('hype_videos')
    .upsert(upsertPayload, { onConflict: 'trip_id,user_id', ignoreDuplicates: false });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ── commitRound1Pick ──────────────────────────────────────────────────────────

/**
 * Assign players to teams for a Round 1 match and optionally lock all matches
 * once every match has 2+ players per team.
 */
export async function commitRound1Pick(
  tripId: number,
  matchId: number,
  teamAPlayerIds: string[],
  teamBPlayerIds: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem) return { ok: false, error: 'Not a member of this trip.' };

  const authorized =
    isAdminRole(mem) || (mem.status === 'active' && mem.is_captain);
  if (!authorized) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();

  // Delete existing match_players for this match (allow re-assignment)
  const { error: deleteErr } = await admin
    .from('match_players')
    .delete()
    .eq('match_id', matchId);
  if (deleteErr) return { ok: false, error: deleteErr.message };

  // Build insert rows
  const insertRows: Array<{
    match_id: number;
    user_id: string;
    team: string;
    slot_position: number;
  }> = [];

  teamAPlayerIds.forEach((uid, i) => {
    insertRows.push({ match_id: matchId, user_id: uid, team: 'A', slot_position: i + 1 });
  });
  teamBPlayerIds.forEach((uid, i) => {
    insertRows.push({ match_id: matchId, user_id: uid, team: 'B', slot_position: i + 1 });
  });

  if (insertRows.length > 0) {
    const { error: insertErr } = await admin.from('match_players').insert(insertRows);
    if (insertErr) return { ok: false, error: insertErr.message };
  }

  // Check if ALL matches in this trip's session now have 2+ players per team
  // Get all matches for this trip
  const { data: allMatches, error: matchesErr } = await admin
    .from('matches')
    .select('id')
    .eq('trip_id', tripId);
  if (matchesErr) return { ok: false, error: matchesErr.message };

  const allMatchIds = ((allMatches ?? []) as { id: number }[]).map((m) => m.id);

  if (allMatchIds.length > 0) {
    const { data: allPlayers, error: playersErr } = await admin
      .from('match_players')
      .select('match_id, team')
      .in('match_id', allMatchIds);
    if (playersErr) return { ok: false, error: playersErr.message };

    const playerRows = (allPlayers ?? []) as { match_id: number; team: string }[];

    const allMatchesFull = allMatchIds.every((mid) => {
      const teamACnt = playerRows.filter((r) => r.match_id === mid && r.team === 'A').length;
      const teamBCnt = playerRows.filter((r) => r.match_id === mid && r.team === 'B').length;
      return teamACnt >= 1 && teamBCnt >= 1;
    });

    if (allMatchesFull) {
      const now = new Date().toISOString();
      for (const mid of allMatchIds) {
        await admin
          .from('matches')
          .update({ locked_by_team_a_at: now, locked_by_team_b_at: now })
          .eq('id', mid);
      }
    }
  }

  // Write audit log
  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'round1_pick_committed',
    target_entity_type: 'match',
    target_entity_id: String(matchId),
    after_json: { matchId, teamAPlayerIds, teamBPlayerIds },
  });

  return { ok: true };
}

// ── jumpToPick ────────────────────────────────────────────────────────────────

/**
 * Jump to a specific pick by id. Checks for hype video to set correct view.
 */
export async function jumpToPick(
  tripId: number,
  pickId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Not authorized.' };

  const admin = createAdminClient();

  // Fetch the pick to get user_id
  const { data: pickData, error: pickErr } = await admin
    .from('draft_picks')
    .select('id, user_id')
    .eq('id', pickId)
    .eq('trip_id', tripId)
    .single();
  if (pickErr || !pickData) return { ok: false, error: pickErr?.message ?? 'Pick not found.' };

  const pick = pickData as { id: number; user_id: string };

  // Check for hype video
  const { data: videoRows } = await admin
    .from('hype_videos')
    .select('id')
    .eq('trip_id', tripId)
    .eq('user_id', pick.user_id)
    .limit(1);

  const hasVideo = ((videoRows ?? []) as { id: number }[]).length > 0;
  const nextView: DraftView = hasVideo ? 'pick_hype_video' : 'pick_reveal_card';

  const { error } = await admin
    .from('draft_state')
    .update({
      current_pick_id: pickId,
      current_view: nextView,
      updated_at: new Date().toISOString(),
    })
    .eq('trip_id', tripId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
