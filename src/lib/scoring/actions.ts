'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import { computeMatchSnapshot } from './compute';

// ── Types ─────────────────────────────────────────────────────────────────────

type ActionResult = { ok: true } | { ok: false; error: string };

// ── Helpers ───────────────────────────────────────────────────────────────────

async function checkScorekeeperOrAdmin(matchId: number): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not authenticated' };

  const adminDb = createAdminClient();
  const matchRes = await adminDb
    .from('matches')
    .select('trip_id, scorekeeper_user_id, state')
    .eq('id', matchId)
    .maybeSingle();
  const match = matchRes.data;
  if (!match) return { ok: false, error: 'Match not found' };
  if (match.state === 'final' || match.state === 'conceded') {
    return { ok: false, error: 'Match is already complete' };
  }

  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles')
    .eq('trip_id', match.trip_id)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  const roles: string[] = ((memRes.data?.roles ?? []) as string[]);
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');

  if (!isAdmin && match.scorekeeper_user_id !== user.id) {
    return { ok: false, error: 'Only the scorekeeper or an admin can enter scores' };
  }
  return { ok: true, userId: user.id };
}

// ── Actions ───────────────────────────────────────────────────────────────────

/**
 * Upsert scores for a single hole. Computes net from stroke_allocations,
 * then recomputes match state and updates matches row.
 *
 * For individual formats (singles, best_ball): pass one entry per player.
 * For team formats (foursomes, scramble): pass one entry per team player;
 * all players on a team should have the same gross (caller enforces this).
 */
export async function enterHoleScores(
  matchId: number,
  holeNumber: number,
  scores: Array<{ userId: string; gross: number }>,
): Promise<ActionResult> {
  const check = await checkScorekeeperOrAdmin(matchId);
  if (!check.ok) return check;
  const { userId: enteredBy } = check;

  const adminDb = createAdminClient();

  // Load stroke allocations for this hole to compute net scores
  const allocRes = await adminDb
    .from('stroke_allocations')
    .select('user_id, hole_number, strokes_received')
    .eq('match_id', matchId)
    .eq('hole_number', holeNumber);
  const allocs = allocRes.data ?? [];
  const allocMap = new Map<string, number>();
  for (const a of allocs) {
    if (a.user_id) allocMap.set(a.user_id, a.strokes_received);
  }

  // Upsert hole_scores rows
  const rows = scores.map(({ userId, gross }) => ({
    match_id: matchId,
    hole_number: holeNumber,
    user_id: userId,
    gross_score: gross,
    net_score: gross - (allocMap.get(userId) ?? 0),
    entered_by: enteredBy,
    updated_at: new Date().toISOString(),
  }));

  const { error: upsertErr } = await adminDb
    .from('hole_scores')
    .upsert(rows, { onConflict: 'match_id,user_id,hole_number' });
  if (upsertErr) return { ok: false, error: upsertErr.message };

  // Recompute match state
  await recomputeMatchState(matchId, adminDb);

  return { ok: true };
}

/**
 * Concede the match. The conceding team loses; the other team gets all points.
 */
export async function concedeMatch(
  matchId: number,
  winnerTeam: 'A' | 'B',
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not authenticated' };

  const adminDb = createAdminClient();
  const matchRes = await adminDb
    .from('matches')
    .select('trip_id, scorekeeper_user_id, point_value, state')
    .eq('id', matchId)
    .maybeSingle();
  const match = matchRes.data;
  if (!match) return { ok: false, error: 'Match not found' };
  if (match.state === 'final' || match.state === 'conceded') {
    return { ok: false, error: 'Match is already complete' };
  }

  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles')
    .eq('trip_id', match.trip_id)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  const roles: string[] = ((memRes.data?.roles ?? []) as string[]);
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin && match.scorekeeper_user_id !== user.id) {
    return { ok: false, error: 'Only the scorekeeper or an admin can concede' };
  }

  const pts = Number(match.point_value);
  const { error } = await adminDb
    .from('matches')
    .update({
      state: 'conceded',
      final_state_text: `conceded — ${winnerTeam} wins`,
      points_team_a: winnerTeam === 'A' ? pts : 0,
      points_team_b: winnerTeam === 'B' ? pts : 0,
      completed_at: new Date().toISOString(),
    })
    .eq('id', matchId);
  if (error) return { ok: false, error: error.message };

  await adminDb.from('audit_log').insert({
    trip_id: match.trip_id,
    actor_user_id: user.id,
    action: 'concede_match',
    target_entity_type: 'match',
    target_entity_id: String(matchId),
    after_json: { winner: winnerTeam },
  });

  return { ok: true };
}

/**
 * Admin: delete all hole scores and reset match to pending.
 */
export async function resetMatchScores(matchId: number): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not authenticated' };

  const adminDb = createAdminClient();
  const matchRes = await adminDb
    .from('matches')
    .select('trip_id')
    .eq('id', matchId)
    .maybeSingle();
  if (!matchRes.data) return { ok: false, error: 'Match not found' };
  const tripId = matchRes.data.trip_id;

  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles')
    .eq('trip_id', tripId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  const roles: string[] = ((memRes.data?.roles ?? []) as string[]);
  if (!roles.includes('trip_admin') && !roles.includes('super_admin')) {
    return { ok: false, error: 'Admin only' };
  }

  const { error: delErr } = await adminDb
    .from('hole_scores')
    .delete()
    .eq('match_id', matchId);
  if (delErr) return { ok: false, error: delErr.message };

  const { error: upErr } = await adminDb
    .from('matches')
    .update({
      state: 'pending',
      final_state_text: null,
      points_team_a: null,
      points_team_b: null,
      completed_at: null,
    })
    .eq('id', matchId);
  if (upErr) return { ok: false, error: upErr.message };

  await adminDb.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'reset_match_scores',
    target_entity_type: 'match',
    target_entity_id: String(matchId),
  });

  return { ok: true };
}

/**
 * Assign a scorekeeper to a match. Admin or captain only.
 */
export async function assignScorekeeper(
  matchId: number,
  scorekeeperUserId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not authenticated' };

  const adminDb = createAdminClient();
  const matchRes = await adminDb
    .from('matches')
    .select('trip_id')
    .eq('id', matchId)
    .maybeSingle();
  if (!matchRes.data) return { ok: false, error: 'Match not found' };
  const tripId = matchRes.data.trip_id;

  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles')
    .eq('trip_id', tripId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  const roles: string[] = ((memRes.data?.roles ?? []) as string[]);
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin') || roles.includes('captain');
  if (!isAdmin) return { ok: false, error: 'Admin or captain only' };

  const { error } = await adminDb
    .from('matches')
    .update({ scorekeeper_user_id: scorekeeperUserId })
    .eq('id', matchId);
  if (error) return { ok: false, error: error.message };

  return { ok: true };
}

// ── Internal: recompute match state ──────────────────────────────────────────

async function recomputeMatchState(
  matchId: number,
  adminDb: ReturnType<typeof createAdminClient>,
): Promise<void> {
  // Load match info
  const matchRes = await adminDb
    .from('matches')
    .select('trip_id, point_value, state')
    .eq('id', matchId)
    .maybeSingle();
  const match = matchRes.data;
  if (!match) return;

  // Load format_group_id from match, then format_group, then session
  const fgIdRes = await adminDb
    .from('matches')
    .select('format_group_id')
    .eq('id', matchId)
    .maybeSingle();
  const fgId = fgIdRes.data?.format_group_id;
  if (!fgId) return;

  const fgRes = await adminDb
    .from('format_groups')
    .select('format, holes, session_id')
    .eq('id', fgId)
    .maybeSingle();
  const fg = fgRes.data;
  if (!fg) return;

  const sessionRes = await adminDb
    .from('sessions')
    .select('holes_played')
    .eq('id', fg.session_id)
    .maybeSingle();
  const holesPlayed: string = sessionRes.data?.holes_played ?? 'all_18';

  // fg.holes is 9 or 18 (integer)
  const holesTotal: 9 | 18 = fg.holes === 9 ? 9 : 18;
  const holeOffset = holesPlayed === 'back_9' ? 9 : 0;

  // Load all hole_scores with match_players join for team
  const scoresRes = await adminDb
    .from('hole_scores')
    .select('hole_number, user_id, gross_score')
    .eq('match_id', matchId);
  const rawScores = scoresRes.data ?? [];

  const playersRes = await adminDb
    .from('match_players')
    .select('user_id, team')
    .eq('match_id', matchId);
  const playerTeamMap = new Map<string, string>();
  for (const p of (playersRes.data ?? [])) {
    playerTeamMap.set(p.user_id, p.team);
  }

  const holeScores = rawScores.map((s: { hole_number: number; user_id: string; gross_score: number }) => ({
    holeNumber: s.hole_number - holeOffset,
    userId: s.user_id,
    team: playerTeamMap.get(s.user_id) ?? null,
    gross: s.gross_score,
  }));

  // Load stroke allocations
  const allocRes = await adminDb
    .from('stroke_allocations')
    .select('hole_number, user_id, team, strokes_received')
    .eq('match_id', matchId);
  const strokeAllocations = (allocRes.data ?? []).map((a: { hole_number: number; user_id: string | null; team: string | null; strokes_received: number }) => ({
    holeNumber: a.hole_number - holeOffset,
    userId: a.user_id,
    team: a.team,
    strokesReceived: a.strokes_received,
  }));

  // Count players per side
  const sideA = (playersRes.data ?? []).filter((p: { team: string }) => p.team === 'A').length;
  const playersPerSide = Math.max(sideA, 1);

  const snapshot = computeMatchSnapshot({
    holesTotal,
    format: fg.format as 'best_ball' | 'singles' | 'foursomes' | 'scramble_2' | 'scramble_4',
    pointValue: Number(match.point_value),
    holeScores: holeScores.map((s: { holeNumber: number; userId: string; team: string | null; gross: number }) => ({
      holeNumber: s.holeNumber,
      userId: s.userId,
      team: s.team,
      gross: s.gross,
    })),
    strokeAllocations: strokeAllocations.map((a: { holeNumber: number; userId: string | null; team: string | null; strokesReceived: number }) => ({
      holeNumber: a.holeNumber,
      userId: a.userId,
      team: a.team,
      strokesReceived: a.strokesReceived,
    })),
    playersPerSide,
  });

  const newState = snapshot.matchState.state === 'final' ? 'final'
    : snapshot.holeResults.some((h) => h.complete) ? 'in_progress'
    : 'in_progress';

  if (snapshot.matchState.state === 'final') {
    await adminDb.from('matches').update({
      state: newState,
      final_state_text: snapshot.matchState.final_text,
      points_team_a: snapshot.pointsTeamA,
      points_team_b: snapshot.pointsTeamB,
      completed_at: new Date().toISOString(),
    }).eq('id', matchId);
  } else {
    await adminDb.from('matches').update({ state: newState }).eq('id', matchId);
  }
}
