import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import { Panel } from '@/components/brand/Panel';
import { MatchDetail } from './MatchDetail';

// ── Types re-exported to client ───────────────────────────────────────────────

export type MatchPlayer = {
  userId: string;
  name: string;
  team: 'A' | 'B';
  slotPosition: number;
  playingHandicap: number;
};

export type CourseHoleData = {
  holeNumber: number;
  par: number;
  strokeIndex: number;
  yardage: number | null;
};

export type StrokeAllocData = {
  userId: string | null;
  team: string | null;
  holeNumber: number;
  strokesReceived: number;
};

export type HoleScoreData = {
  userId: string;
  holeNumber: number;
  grossScore: number;
  netScore: number;
};

export type MatchInfo = {
  id: number;
  tripId: number;
  slotNumber: number;
  format: string;
  holesPlayed: string; // 'all_18' | 'front_9' | 'back_9'
  holesTotal: 9 | 18;
  holeOffset: number; // 0 for front/all, 9 for back_9
  pointValue: number;
  state: string;
  finalStateText: string | null;
  scorekeeperUserId: string | null;
  pointsTeamA: number | null;
  pointsTeamB: number | null;
  teamAName: string;
  teamBName: string;
  sessionName: string;
};

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ tripId: string; matchId: string }>;
}) {
  const { tripId, matchId } = await params;
  const tripIdNum = Number(tripId);
  const matchIdNum = Number(matchId);
  if (!Number.isFinite(tripIdNum) || !Number.isFinite(matchIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Match" />;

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
  if (!memRes.data) redirect(`/trips/${tripId}`);

  const roles: string[] = ((memRes.data?.roles ?? []) as string[]);
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');

  const matchSimpleRes = await adminDb
    .from('matches')
    .select('id, slot_number, point_value, state, final_state_text, scorekeeper_user_id, points_team_a, points_team_b, trip_id, format_group_id')
    .eq('id', matchIdNum)
    .eq('trip_id', tripIdNum)
    .maybeSingle();
  const matchSimple = matchSimpleRes.data;
  if (!matchSimple) notFound();

  const fgRes = await adminDb
    .from('format_groups')
    .select('format, holes, session_id')
    .eq('id', matchSimple.format_group_id)
    .maybeSingle();
  const fg = fgRes.data;
  if (!fg) notFound();

  const sessionRes = await adminDb
    .from('sessions')
    .select('name, course_id, holes_played')
    .eq('id', fg.session_id)
    .maybeSingle();
  const session = sessionRes.data;

  const tripRes = await adminDb
    .from('trips')
    .select('team_a_name, team_b_name')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data;

  // fg.holes is 9 or 18 (integer). Hole offset from session.holes_played.
  const holesTotal = (fg.holes === 9 ? 9 : 18) as 9 | 18;
  const holesPlayed = session?.holes_played ?? 'all_18';
  const holeOffset = holesPlayed === 'back_9' ? 9 : 0;
  const firstHole = holeOffset + 1;
  const lastHole = holeOffset + holesTotal;

  const matchInfo: MatchInfo = {
    id: matchIdNum,
    tripId: tripIdNum,
    slotNumber: matchSimple.slot_number,
    format: fg.format,
    holesPlayed,
    holesTotal,
    holeOffset,
    pointValue: Number(matchSimple.point_value),
    state: matchSimple.state,
    finalStateText: matchSimple.final_state_text,
    scorekeeperUserId: matchSimple.scorekeeper_user_id,
    pointsTeamA: matchSimple.points_team_a !== null ? Number(matchSimple.points_team_a) : null,
    pointsTeamB: matchSimple.points_team_b !== null ? Number(matchSimple.points_team_b) : null,
    teamAName: trip?.team_a_name ?? 'Team A',
    teamBName: trip?.team_b_name ?? 'Team B',
    sessionName: session?.name ?? 'Session',
  };

  // Load match players with names
  const playersRes = await adminDb
    .from('match_players')
    .select('user_id, team, slot_position')
    .eq('match_id', matchIdNum)
    .order('slot_position', { ascending: true });
  const rawPlayers = playersRes.data ?? [];

  const playerIds = rawPlayers.map((p: { user_id: string }) => p.user_id);
  let profileMap = new Map<string, string>();
  if (playerIds.length > 0) {
    const profilesRes = await adminDb
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', playerIds);
    for (const p of (profilesRes.data ?? [])) {
      profileMap.set(p.user_id, p.name ?? p.user_id);
    }
  }

  // Load stroke allocations to get playing handicaps
  const allocRes = await adminDb
    .from('stroke_allocations')
    .select('user_id, team, hole_number, strokes_received, playing_handicap')
    .eq('match_id', matchIdNum)
    .gte('hole_number', firstHole)
    .lte('hole_number', lastHole);
  const rawAllocs = allocRes.data ?? [];

  // Playing handicap per player = the playing_handicap column (same across holes)
  const phMap = new Map<string, number>();
  for (const a of rawAllocs) {
    if (a.user_id && !phMap.has(a.user_id)) phMap.set(a.user_id, a.playing_handicap);
  }

  const players: MatchPlayer[] = rawPlayers.map((p: { user_id: string; team: string; slot_position: number }) => ({
    userId: p.user_id,
    name: profileMap.get(p.user_id) ?? p.user_id,
    team: p.team as 'A' | 'B',
    slotPosition: p.slot_position,
    playingHandicap: phMap.get(p.user_id) ?? 0,
  }));

  const strokeAllocs: StrokeAllocData[] = rawAllocs.map((a: { user_id: string | null; team: string | null; hole_number: number; strokes_received: number }) => ({
    userId: a.user_id,
    team: a.team,
    holeNumber: a.hole_number,
    strokesReceived: a.strokes_received,
  }));

  // Load hole scores
  const scoresRes = await adminDb
    .from('hole_scores')
    .select('user_id, hole_number, gross_score, net_score')
    .eq('match_id', matchIdNum);
  const holeScores: HoleScoreData[] = (scoresRes.data ?? []).map((s: { user_id: string; hole_number: number; gross_score: number; net_score: number }) => ({
    userId: s.user_id,
    holeNumber: s.hole_number,
    grossScore: s.gross_score,
    netScore: s.net_score,
  }));

  // Load course holes
  let courseHoles: CourseHoleData[] = [];
  if (session?.course_id) {
    const holesRes = await adminDb
      .from('course_holes')
      .select('hole_number, par, stroke_index, yardage')
      .eq('course_id', session.course_id)
      .gte('hole_number', firstHole)
      .lte('hole_number', lastHole)
      .order('hole_number', { ascending: true });
    courseHoles = (holesRes.data ?? []).map((h: { hole_number: number; par: number; stroke_index: number; yardage: number | null }) => ({
      holeNumber: h.hole_number,
      par: h.par,
      strokeIndex: h.stroke_index,
      yardage: h.yardage,
    }));
  }

  const isScorekeeper = matchSimple.scorekeeper_user_id === user.id;
  const canEnterScores = isScorekeeper || isAdmin;

  return (
    <Panel variant="dark" className="min-h-dvh">
      <MatchDetail
        matchInfo={matchInfo}
        players={players}
        strokeAllocs={strokeAllocs}
        initialHoleScores={holeScores}
        courseHoles={courseHoles}
        currentUserId={user.id}
        canEnterScores={canEnterScores}
        isAdmin={isAdmin}
      />
    </Panel>
  );
}
