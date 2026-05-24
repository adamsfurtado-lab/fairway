'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import { allocate } from '@/lib/rules/allocate';
import type { MatchInput } from '@/lib/rules/types';
import type {
  TripMembershipRow,
  SessionRow,
  FormatGroupRow,
  MatchRow,
  MatchPlayerRow,
  PlayerCourseHandicapRow,
  CourseHoleRow,
  CourseRow,
} from '@/lib/db/types';

// ── Constants ──────────────────────────────────────────────────────────────────

type Format = 'best_ball' | 'singles' | 'foursomes' | 'scramble_2' | 'scramble_4';

const PLAYERS_PER_SIDE: Record<Format, number> = {
  singles: 1,
  best_ball: 2,
  foursomes: 2,
  scramble_2: 2,
  scramble_4: 4,
};

const TEAM_FORMATS = new Set<string>(['foursomes', 'scramble_2', 'scramble_4']);

// ── Auth helper ────────────────────────────────────────────────────────────────

async function requireActiveCaptain(tripId: number): Promise<
  | { ok: true; userId: string; team: 'A' | 'B' }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const memRes = await supabase
    .from('trip_memberships')
    .select('status, is_captain, team')
    .eq('trip_id', tripId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  const mem = memRes.data as Pick<TripMembershipRow, 'status' | 'is_captain' | 'team'> | null;
  if (!mem) return { ok: false, error: 'Not an active member of this trip.' };
  if (!mem.is_captain) return { ok: false, error: 'Only captains can lock lineups.' };
  if (mem.team !== 'A' && mem.team !== 'B')
    return { ok: false, error: 'Captain has no team assignment.' };

  return { ok: true, userId: user.id, team: mem.team as 'A' | 'B' };
}

// ── Leading team logic ─────────────────────────────────────────────────────────

/**
 * Returns which team locks first for the given trip.
 * Sums points from final/conceded matches. If tied (or 0-0), Team A goes first.
 */
async function getLeadingTeam(
  tripId: number,
): Promise<'A' | 'B'> {
  const admin = createAdminClient();
  const matchRes = await admin
    .from('matches')
    .select('points_team_a, points_team_b')
    .eq('trip_id', tripId)
    .in('state', ['final', 'conceded']);

  const matches = (matchRes.data ?? []) as Pick<MatchRow, 'points_team_a' | 'points_team_b'>[];

  let teamATotal = 0;
  let teamBTotal = 0;
  for (const m of matches) {
    teamATotal += m.points_team_a ?? 0;
    teamBTotal += m.points_team_b ?? 0;
  }

  // Team A leads → A locks first. Tied → A locks first (convention).
  return teamBTotal > teamATotal ? 'B' : 'A';
}

// ── Stroke allocation computation ──────────────────────────────────────────────

async function computeAndInsertStrokeAllocations(
  sessionId: number,
): Promise<void> {
  const admin = createAdminClient();

  // Fetch session (for course_id and holes_played)
  const sessionRes = await admin
    .from('sessions')
    .select('id, trip_id, course_id, holes_played')
    .eq('id', sessionId)
    .maybeSingle();
  const session = sessionRes.data as Pick<SessionRow, 'id' | 'trip_id' | 'course_id' | 'holes_played'> | null;
  if (!session) throw new Error('Session not found for stroke allocation.');

  // Fetch course rating/slope/par
  const courseRes = await admin
    .from('courses')
    .select('id, rating, slope, par')
    .eq('id', session.course_id)
    .maybeSingle();
  const course = courseRes.data as Pick<CourseRow, 'id' | 'rating' | 'slope' | 'par'> | null;
  if (!course) throw new Error('Course not found for stroke allocation.');

  // Fetch course holes → build stroke_indices array (index 0 = hole 1)
  const holesRes = await admin
    .from('course_holes')
    .select('hole_number, stroke_index')
    .eq('course_id', session.course_id)
    .order('hole_number', { ascending: true });
  const courseHoles = (holesRes.data ?? []) as Pick<CourseHoleRow, 'hole_number' | 'stroke_index'>[];

  const strokeIndices: number[] = new Array(18).fill(1);
  for (const h of courseHoles) {
    strokeIndices[h.hole_number - 1] = h.stroke_index;
  }

  // Fetch all format groups and their matches for this session
  const fgRes = await admin
    .from('format_groups')
    .select('id, format, holes')
    .eq('session_id', sessionId);
  const formatGroups = (fgRes.data ?? []) as Pick<FormatGroupRow, 'id' | 'format' | 'holes'>[];

  if (formatGroups.length === 0) return;

  const fgIds = formatGroups.map((fg) => fg.id);
  const fgMap = new Map(formatGroups.map((fg) => [fg.id, fg]));

  const matchRes = await admin
    .from('matches')
    .select('id, format_group_id')
    .in('format_group_id', fgIds);
  const matches = (matchRes.data ?? []) as Pick<MatchRow, 'id' | 'format_group_id'>[];

  if (matches.length === 0) return;

  const matchIds = matches.map((m) => m.id);
  const matchFgMap = new Map(matches.map((m) => [m.id, m.format_group_id]));

  // Fetch all match_players for these matches
  const mpRes = await admin
    .from('match_players')
    .select('match_id, user_id, team, slot_position')
    .in('match_id', matchIds);
  const allMatchPlayers = (mpRes.data ?? []) as Pick<MatchPlayerRow, 'match_id' | 'user_id' | 'team' | 'slot_position'>[];

  // Group players by match
  const playersByMatch = new Map<number, typeof allMatchPlayers>();
  for (const mp of allMatchPlayers) {
    const list = playersByMatch.get(mp.match_id) ?? [];
    list.push(mp);
    playersByMatch.set(mp.match_id, list);
  }

  // Collect all user_ids we need handicaps for
  const allUserIds = [...new Set(allMatchPlayers.map((mp) => mp.user_id))];

  // Fetch player_course_handicaps for this trip + course
  let handicapRows: Pick<PlayerCourseHandicapRow, 'user_id' | 'course_handicap_unrounded'>[] = [];
  if (allUserIds.length > 0) {
    const hcpRes = await admin
      .from('player_course_handicaps')
      .select('user_id, course_handicap_unrounded')
      .eq('trip_id', session.trip_id)
      .eq('course_id', session.course_id)
      .in('user_id', allUserIds);
    handicapRows = (hcpRes.data ?? []) as typeof handicapRows;
  }
  const hcpMap = new Map(handicapRows.map((h) => [h.user_id, h.course_handicap_unrounded]));

  const courseInput = {
    rating: course.rating,
    slope: course.slope,
    par: course.par,
    stroke_indices: strokeIndices,
  };

  // Parse holes_played for session
  const sessionHolesPlayed = session.holes_played;

  // Delete existing stroke_allocations for all matches in this session (safe re-compute)
  await admin.from('stroke_allocations').delete().in('match_id', matchIds);

  // Process each match
  const allocationRows: Array<{
    match_id: number;
    user_id: string | null;
    team: string;
    hole_number: number;
    strokes_received: number;
    playing_handicap: number;
  }> = [];

  for (const match of matches) {
    const fgId = matchFgMap.get(match.id)!;
    const fg = fgMap.get(fgId);
    if (!fg) continue;

    const matchPlayers = playersByMatch.get(match.id) ?? [];
    if (matchPlayers.length === 0) continue;

    const format = fg.format as Format;
    const holes = fg.holes as 9 | 18;

    // Determine holes_played for MatchInput
    let holesPlayedForMatch: 'front_9' | 'back_9' | undefined;
    if (holes === 9) {
      if (sessionHolesPlayed === 'front_9') {
        holesPlayedForMatch = 'front_9';
      } else if (sessionHolesPlayed === 'back_9') {
        holesPlayedForMatch = 'back_9';
      } else {
        // all_18 session but 9-hole format group — default to front 9
        holesPlayedForMatch = 'front_9';
      }
    }

    // Build players array for allocate()
    const playersInput = matchPlayers.map((mp) => ({
      team: mp.team as 'A' | 'B',
      course_hcp_unrounded: hcpMap.get(mp.user_id) ?? 0,
    }));

    const matchInput: MatchInput =
      holes === 9
        ? {
            format,
            players: playersInput,
            course: courseInput,
            holes: 9,
            holes_played: holesPlayedForMatch!,
          }
        : {
            format,
            players: playersInput,
            course: courseInput,
            holes: 18,
          };

    const result = allocate(matchInput);
    const isTeamFormat = TEAM_FORMATS.has(format);

    if (isTeamFormat && result.team_a && result.team_b) {
      // Team formats: 18 rows per team
      for (let holeIdx = 0; holeIdx < 18; holeIdx++) {
        allocationRows.push({
          match_id: match.id,
          user_id: null,
          team: 'A',
          hole_number: holeIdx + 1,
          strokes_received: result.team_a.strokes_per_hole[holeIdx] ?? 0,
          playing_handicap: result.team_a.team_playing_hcp,
        });
        allocationRows.push({
          match_id: match.id,
          user_id: null,
          team: 'B',
          hole_number: holeIdx + 1,
          strokes_received: result.team_b.strokes_per_hole[holeIdx] ?? 0,
          playing_handicap: result.team_b.team_playing_hcp,
        });
      }
    } else {
      // Individual formats: 18 rows per player
      for (let pIdx = 0; pIdx < matchPlayers.length; pIdx++) {
        const mp = matchPlayers[pIdx]!;
        const playerAlloc = result.players[pIdx];
        if (!playerAlloc) continue;
        for (let holeIdx = 0; holeIdx < 18; holeIdx++) {
          allocationRows.push({
            match_id: match.id,
            user_id: mp.user_id,
            team: mp.team,
            hole_number: holeIdx + 1,
            strokes_received: playerAlloc.strokes_per_hole[holeIdx] ?? 0,
            playing_handicap: playerAlloc.playing_hcp,
          });
        }
      }
    }
  }

  if (allocationRows.length > 0) {
    await admin.from('stroke_allocations').insert(allocationRows);
  }
}

// ── lockSessionLineup ──────────────────────────────────────────────────────────

export async function lockSessionLineup(
  sessionId: number,
  playerSlots: Array<{ matchId: number; userId: string; slotPosition: number }>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // 1. Get session to find trip_id
  const admin = createAdminClient();

  const sessionRes = await admin
    .from('sessions')
    .select('id, trip_id, lineup_lock_status, name')
    .eq('id', sessionId)
    .maybeSingle();
  const session = sessionRes.data as Pick<SessionRow, 'id' | 'trip_id' | 'lineup_lock_status' | 'name'> | null;
  if (!session) return { ok: false, error: 'Session not found.' };

  // 2. Auth: caller must be active captain for this trip
  const auth = await requireActiveCaptain(session.trip_id);
  if (!auth.ok) return auth;

  const callerTeam = auth.team;
  const lockStatus = session.lineup_lock_status as 'open' | 'a_locked' | 'b_locked' | 'locked';

  // 3. Validate current lock status allows this team to lock
  if (lockStatus === 'locked') {
    return { ok: false, error: 'Both teams have already locked their lineups.' };
  }
  if (lockStatus === 'a_locked' && callerTeam === 'A') {
    return { ok: false, error: 'Team A has already locked their lineup.' };
  }
  if (lockStatus === 'b_locked' && callerTeam === 'B') {
    return { ok: false, error: 'Team B has already locked their lineup.' };
  }

  // 4. Determine which team should lock first
  const leadingTeam = await getLeadingTeam(session.trip_id);

  // If the session is open (no one locked yet), leading team must go first
  if (lockStatus === 'open') {
    if (callerTeam !== leadingTeam) {
      return {
        ok: false,
        error: `The ${leadingTeam === 'A' ? 'leading' : 'trailing'} team must lock first. Waiting for Team ${leadingTeam} to lock.`,
      };
    }
  }

  // 5. Fetch all matches for this session (via format_groups)
  const fgRes = await admin
    .from('format_groups')
    .select('id, format, holes')
    .eq('session_id', sessionId);
  const formatGroups = (fgRes.data ?? []) as Pick<FormatGroupRow, 'id' | 'format' | 'holes'>[];

  if (formatGroups.length === 0) {
    return { ok: false, error: 'This session has no format groups.' };
  }

  const fgIds = formatGroups.map((fg) => fg.id);
  const fgMap = new Map(formatGroups.map((fg) => [fg.id, fg]));

  const matchRes = await admin
    .from('matches')
    .select('id, format_group_id')
    .in('format_group_id', fgIds);
  const sessionMatches = (matchRes.data ?? []) as Pick<MatchRow, 'id' | 'format_group_id'>[];

  if (sessionMatches.length === 0) {
    return { ok: false, error: 'This session has no matches.' };
  }

  const sessionMatchIds = new Set(sessionMatches.map((m) => m.id));

  // 6. Validate that all slots belong to matches in this session
  for (const slot of playerSlots) {
    if (!sessionMatchIds.has(slot.matchId)) {
      return { ok: false, error: `Match ${slot.matchId} does not belong to this session.` };
    }
  }

  // 7. Validate correct number of players per match for caller's team
  const slotsByMatch = new Map<number, typeof playerSlots>();
  for (const slot of playerSlots) {
    const list = slotsByMatch.get(slot.matchId) ?? [];
    list.push(slot);
    slotsByMatch.set(slot.matchId, list);
  }

  for (const match of sessionMatches) {
    const fg = fgMap.get(match.format_group_id);
    if (!fg) continue;
    const format = fg.format as Format;
    const required = PLAYERS_PER_SIDE[format];
    const provided = slotsByMatch.get(match.id)?.length ?? 0;
    if (provided !== required) {
      return {
        ok: false,
        error: `Match ${match.id} (${format}) requires exactly ${required} player(s) per side, but ${provided} were provided.`,
      };
    }
  }

  // 8. Validate no player appears in more than one match
  const playerMatchCount = new Map<string, number[]>();
  for (const slot of playerSlots) {
    const existing = playerMatchCount.get(slot.userId) ?? [];
    existing.push(slot.matchId);
    playerMatchCount.set(slot.userId, existing);
  }
  for (const [userId, matchIds] of playerMatchCount) {
    if (matchIds.length > 1) {
      return {
        ok: false,
        error: `Player ${userId} is slotted in multiple matches (${matchIds.join(', ')}). Each player can only appear in one match.`,
      };
    }
  }

  // 9. Insert match_players rows for caller's team
  const matchPlayerRows = playerSlots.map((slot) => ({
    match_id: slot.matchId,
    user_id: slot.userId,
    team: callerTeam,
    slot_position: slot.slotPosition,
  }));

  const insertRes = await admin.from('match_players').insert(matchPlayerRows);
  if (insertRes.error) {
    return { ok: false, error: insertRes.error.message };
  }

  // 10. Update matches.locked_by_team_{a|b}_at
  const now = new Date().toISOString();
  const matchIds = Array.from(sessionMatchIds);

  if (callerTeam === 'A') {
    await admin
      .from('matches')
      .update({ locked_by_team_a_at: now })
      .in('id', matchIds);
  } else {
    await admin
      .from('matches')
      .update({ locked_by_team_b_at: now })
      .in('id', matchIds);
  }

  // 11. Determine new lineup_lock_status
  let newLockStatus: 'a_locked' | 'b_locked' | 'locked';
  if (callerTeam === 'A' && lockStatus === 'b_locked') {
    newLockStatus = 'locked';
  } else if (callerTeam === 'B' && lockStatus === 'a_locked') {
    newLockStatus = 'locked';
  } else if (callerTeam === 'A') {
    newLockStatus = 'a_locked';
  } else {
    newLockStatus = 'b_locked';
  }

  const sessionUpdateRes = await admin
    .from('sessions')
    .update({ lineup_lock_status: newLockStatus })
    .eq('id', sessionId);

  if (sessionUpdateRes.error) {
    return { ok: false, error: sessionUpdateRes.error.message };
  }

  // 12. If both teams now locked: compute stroke allocations
  if (newLockStatus === 'locked') {
    try {
      await computeAndInsertStrokeAllocations(sessionId);
    } catch (err) {
      // Log but don't fail the lock — allocations can be re-computed
      console.error('Stroke allocation failed after lineup lock:', err);
    }

    // 13. Insert announcement
    await admin.from('announcements' as never).insert({
      trip_id: session.trip_id,
      author_user_id: auth.userId,
      kind: 'commissioner',
      target_team: null,
      body: `Lineups are set for ${session.name}. See your matchups →`,
      urgency: 'normal',
      pinned: false,
    } as never);
  }

  // 14. Audit log
  await admin.from('audit_log').insert({
    trip_id: session.trip_id,
    actor_user_id: auth.userId,
    action: 'lineup.locked',
    target_entity_type: 'session',
    target_entity_id: String(sessionId),
    after_json: {
      team: callerTeam,
      newLockStatus,
      slotsCount: playerSlots.length,
    },
  });

  return { ok: true };
}

// ── unlockSessionLineup ────────────────────────────────────────────────────────

export async function unlockSessionLineup(
  sessionId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminClient();

  // Fetch session
  const sessionRes = await admin
    .from('sessions')
    .select('id, trip_id, lineup_lock_status, name')
    .eq('id', sessionId)
    .maybeSingle();
  const session = sessionRes.data as Pick<SessionRow, 'id' | 'trip_id' | 'lineup_lock_status' | 'name'> | null;
  if (!session) return { ok: false, error: 'Session not found.' };

  // Auth: admin check (called from admin UI — validate via supabase user roles)
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', session.trip_id)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  const roles = ((memRes.data as { roles: string[] } | null)?.roles ?? []) as string[];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) return { ok: false, error: 'Only admins can unlock lineups.' };

  // Fetch all matches for this session
  const fgRes = await admin
    .from('format_groups')
    .select('id')
    .eq('session_id', sessionId);
  const fgIds = ((fgRes.data ?? []) as { id: number }[]).map((fg) => fg.id);

  let matchIds: number[] = [];
  if (fgIds.length > 0) {
    const matchRes = await admin
      .from('matches')
      .select('id')
      .in('format_group_id', fgIds);
    matchIds = ((matchRes.data ?? []) as { id: number }[]).map((m) => m.id);
  }

  // Delete match_players and stroke_allocations for all matches
  if (matchIds.length > 0) {
    await admin.from('stroke_allocations').delete().in('match_id', matchIds);
    await admin.from('match_players').delete().in('match_id', matchIds);

    // Reset match lock timestamps
    await admin
      .from('matches')
      .update({ locked_by_team_a_at: null, locked_by_team_b_at: null })
      .in('id', matchIds);
  }

  // Reset session lineup_lock_status
  const updateRes = await admin
    .from('sessions')
    .update({ lineup_lock_status: 'open' })
    .eq('id', sessionId);

  if (updateRes.error) return { ok: false, error: updateRes.error.message };

  // Audit log
  await admin.from('audit_log').insert({
    trip_id: session.trip_id,
    actor_user_id: user.id,
    action: 'lineup.unlocked',
    target_entity_type: 'session',
    target_entity_id: String(sessionId),
    before_json: { lineup_lock_status: session.lineup_lock_status },
    after_json: { lineup_lock_status: 'open' },
  });

  return { ok: true };
}
