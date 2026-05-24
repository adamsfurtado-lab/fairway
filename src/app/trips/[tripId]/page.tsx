import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import { Panel } from '@/components/brand/Panel';
import { computeCupState, cupOutcome } from '@/lib/rules/cupRace';
import { computeMatchSnapshot } from '@/lib/scoring/compute';
import { LeaderboardView } from './LeaderboardView';
import { WelcomeBanner } from '@/components/shell/WelcomeBanner';
import type { CupHeroData, LiveMatchData, CompletedMatchData, SessionGroup } from './LeaderboardView';

// ── Data loading ──────────────────────────────────────────────────────────────

export default async function TripLeaderboardPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Leaderboard" />;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const adminDb = createAdminClient();

  // Verify membership
  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (!memRes.data) redirect('/');

  // Load user profile for welcome banner
  const profileRes = await adminDb
    .from('user_profiles')
    .select('name')
    .eq('user_id', user.id)
    .maybeSingle();
  const userProfile = profileRes.data;

  // Load trip
  const tripRes = await adminDb
    .from('trips')
    .select('id, name, year, team_a_name, team_b_name, defending_team, status, start_date, end_date')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data;
  if (!trip) notFound();

  // Load all matches for this trip with session info
  const matchesRes = await adminDb
    .from('matches')
    .select(`
      id, slot_number, point_value, state, final_state_text,
      points_team_a, points_team_b, completed_at, scorekeeper_user_id,
      format_group_id,
      format_groups!inner(format, holes, session_id)
    `)
    .eq('trip_id', tripIdNum);
  const rawMatches = (matchesRes.data ?? []) as Array<{
    id: number;
    slot_number: number;
    point_value: number;
    state: string;
    final_state_text: string | null;
    points_team_a: number | null;
    points_team_b: number | null;
    completed_at: string | null;
    scorekeeper_user_id: string | null;
    format_group_id: number;
    format_groups: { format: string; holes: number; session_id: number };
  }>;

  // Load sessions
  const sessionIds = [...new Set(rawMatches.map((m) => m.format_groups.session_id))];
  const sessionMap = new Map<number, { id: number; name: string; session_date: string }>();
  if (sessionIds.length > 0) {
    const sessRes = await adminDb
      .from('sessions')
      .select('id, name, session_date')
      .in('id', sessionIds);
    for (const s of (sessRes.data ?? [])) sessionMap.set(s.id, s);
  }

  // Load match players with names
  const matchIds = rawMatches.map((m) => m.id);
  const playerMap = new Map<number, { userId: string; team: string; name: string }[]>();
  if (matchIds.length > 0) {
    const mpRes = await adminDb
      .from('match_players')
      .select('match_id, user_id, team, slot_position')
      .in('match_id', matchIds)
      .order('slot_position', { ascending: true });
    const mpRows = mpRes.data ?? [];
    const allUserIds = [...new Set(mpRows.map((p: { user_id: string }) => p.user_id))];
    const profilesRes = await adminDb
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', allUserIds);
    const profileLookup = new Map<string, string>();
    for (const p of (profilesRes.data ?? [])) profileLookup.set(p.user_id, p.name);

    for (const mp of mpRows) {
      const list = playerMap.get(mp.match_id) ?? [];
      list.push({ userId: mp.user_id, team: mp.team, name: profileLookup.get(mp.user_id) ?? mp.user_id });
      playerMap.set(mp.match_id, list);
    }
  }

  // Cup totals
  const totalPointsA = rawMatches.reduce((s, m) => s + (m.points_team_a ? Number(m.points_team_a) : 0), 0);
  const totalPointsB = rawMatches.reduce((s, m) => s + (m.points_team_b ? Number(m.points_team_b) : 0), 0);
  const totalPossible = rawMatches.reduce((s, m) => s + Number(m.point_value), 0);
  const allMatchesComplete = rawMatches.every((m) => m.state === 'final' || m.state === 'conceded');

  const cupState = computeCupState({
    total_possible: totalPossible,
    team_a_score: totalPointsA,
    team_b_score: totalPointsB,
    defending_team: (trip.defending_team as 'A' | 'B' | null) ?? null,
    all_matches_complete: allMatchesComplete,
  });
  const outcome = cupOutcome({
    total_possible: totalPossible,
    team_a_score: totalPointsA,
    team_b_score: totalPointsB,
    defending_team: (trip.defending_team as 'A' | 'B' | null) ?? null,
    all_matches_complete: allMatchesComplete,
  });

  const hero: CupHeroData = {
    tripName: trip.name,
    year: trip.year ?? new Date().getFullYear(),
    teamAName: trip.team_a_name ?? 'Team A',
    teamBName: trip.team_b_name ?? 'Team B',
    teamAScore: totalPointsA,
    teamBScore: totalPointsB,
    totalPossible,
    pointsRemaining: cupState.points_remaining,
    clinchThreshold: cupState.clinch_threshold,
    teamAPointsNeeded: cupState.team_a_points_needed,
    teamBPointsNeeded: cupState.team_b_points_needed,
    teamAClinched: cupState.team_a_clinched,
    teamBClinched: cupState.team_b_clinched,
    outcome: outcome.winner === null ? null
      : outcome.winner === 'halved' ? 'halved'
      : outcome.winner,
    outcomeReason: outcome.reason,
    tripStatus: trip.status,
  };

  // Today's date (YYYY-MM-DD)
  const todayStr = new Date().toISOString().slice(0, 10);

  // In-progress matches
  const liveMatches: LiveMatchData[] = [];
  for (const m of rawMatches.filter((m) => m.state === 'in_progress')) {
    const session = sessionMap.get(m.format_groups.session_id);
    const players = playerMap.get(m.id) ?? [];
    const playersA = players.filter((p) => p.team === 'A').map((p) => p.name);
    const playersB = players.filter((p) => p.team === 'B').map((p) => p.name);
    // Compute live match state from hole_scores
    let stateText = 'In Progress';
    let holesThrough = 0;
    try {
      const scoresRes = await adminDb
        .from('hole_scores')
        .select('user_id, hole_number, gross_score')
        .eq('match_id', m.id);
      const allocRes = await adminDb
        .from('stroke_allocations')
        .select('user_id, team, hole_number, strokes_received')
        .eq('match_id', m.id);
      const holesTotal: 9 | 18 = m.format_groups.holes === 9 ? 9 : 18;
      const playerTeams = new Map(players.map((p) => [p.userId, p.team]));
      const holeScores = (scoresRes.data ?? []).map((s: { user_id: string; hole_number: number; gross_score: number }) => ({
        holeNumber: s.hole_number,
        userId: s.user_id,
        team: playerTeams.get(s.user_id) ?? null,
        gross: s.gross_score,
      }));
      const strokeAllocations = (allocRes.data ?? []).map((a: { user_id: string | null; team: string | null; hole_number: number; strokes_received: number }) => ({
        holeNumber: a.hole_number,
        userId: a.user_id,
        team: a.team,
        strokesReceived: a.strokes_received,
      }));
      const playersPerSide = Math.max(players.filter((p) => p.team === 'A').length, 1);
      const snapshot = computeMatchSnapshot({
        holesTotal,
        format: m.format_groups.format as Parameters<typeof computeMatchSnapshot>[0]['format'],
        pointValue: Number(m.point_value),
        holeScores,
        strokeAllocations,
        playersPerSide,
      });
      holesThrough = snapshot.matchState.holes_played;
      if (snapshot.matchState.state === 'in_progress') {
        stateText = snapshot.matchState.text.toUpperCase();
      }
    } catch {
      // ignore
    }
    liveMatches.push({
      matchId: m.id,
      tripId: tripIdNum,
      sessionName: session?.name ?? 'Session',
      format: m.format_groups.format,
      pointValue: Number(m.point_value),
      holesTotal: m.format_groups.holes,
      playersA,
      playersB,
      stateText,
      holesThrough,
    });
  }

  // Completed today
  const completedToday: CompletedMatchData[] = [];
  for (const m of rawMatches.filter((m) =>
    (m.state === 'final' || m.state === 'conceded') &&
    m.completed_at?.slice(0, 10) === todayStr
  )) {
    const session = sessionMap.get(m.format_groups.session_id);
    const players = playerMap.get(m.id) ?? [];
    completedToday.push({
      matchId: m.id,
      tripId: tripIdNum,
      sessionName: session?.name ?? 'Session',
      format: m.format_groups.format,
      pointValue: Number(m.point_value),
      playersA: players.filter((p) => p.team === 'A').map((p) => p.name),
      playersB: players.filter((p) => p.team === 'B').map((p) => p.name),
      finalStateText: m.final_state_text ?? 'Final',
      pointsA: m.points_team_a ? Number(m.points_team_a) : 0,
      pointsB: m.points_team_b ? Number(m.points_team_b) : 0,
    });
  }

  // Past sessions (completed, not today)
  const sessionGroups = new Map<number, SessionGroup>();
  for (const m of rawMatches.filter((m) =>
    (m.state === 'final' || m.state === 'conceded') &&
    m.completed_at?.slice(0, 10) !== todayStr
  )) {
    const session = sessionMap.get(m.format_groups.session_id);
    if (!session) continue;
    const players = playerMap.get(m.id) ?? [];
    if (!sessionGroups.has(session.id)) {
      sessionGroups.set(session.id, {
        sessionId: session.id,
        name: session.name,
        date: session.session_date,
        pointsA: 0,
        pointsB: 0,
        matches: [],
      });
    }
    const sg = sessionGroups.get(session.id)!;
    sg.pointsA += m.points_team_a ? Number(m.points_team_a) : 0;
    sg.pointsB += m.points_team_b ? Number(m.points_team_b) : 0;
    sg.matches.push({
      matchId: m.id,
      tripId: tripIdNum,
      sessionName: session.name,
      format: m.format_groups.format,
      pointValue: Number(m.point_value),
      playersA: players.filter((p) => p.team === 'A').map((p) => p.name),
      playersB: players.filter((p) => p.team === 'B').map((p) => p.name),
      finalStateText: m.final_state_text ?? 'Final',
      pointsA: m.points_team_a ? Number(m.points_team_a) : 0,
      pointsB: m.points_team_b ? Number(m.points_team_b) : 0,
    });
  }

  const pastSessions = [...sessionGroups.values()].sort(
    (a, b) => b.date.localeCompare(a.date)
  );

  return (
    <Panel variant="dark" className="min-h-dvh">
      {trip.status === 'archived' && (
        <div className="rounded-card bg-navy-2/60 border border-paper/10 p-3 label text-paper/50 text-center text-xs">
          This trip is archived — read only
        </div>
      )}
      <WelcomeBanner
        tripName={trip.name}
        userName={userProfile?.name ?? 'Golfer'}
        tripId={tripIdNum}
      />
      <LeaderboardView
        tripId={tripIdNum}
        hero={hero}
        liveMatches={liveMatches}
        completedToday={completedToday}
        pastSessions={pastSessions}
        teamAName={trip.team_a_name ?? 'Team A'}
        teamBName={trip.team_b_name ?? 'Team B'}
      />
    </Panel>
  );
}
