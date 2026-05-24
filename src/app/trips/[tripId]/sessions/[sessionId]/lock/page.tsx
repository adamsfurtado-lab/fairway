import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import type {
  TripRow,
  SessionRow,
  FormatGroupRow,
  MatchRow,
  MatchPlayerRow,
  TripMembershipRow,
  UserProfileRow,
} from '@/lib/db/types';
import { LineupLockForm } from './LineupLockForm';
import type { MatchSlot } from './LineupLockForm';

// ── Helpers ───────────────────────────────────────────────────────────────────

const FORMAT_LABELS: Record<string, string> = {
  best_ball: 'Best Ball',
  singles: 'Singles',
  foursomes: 'Foursomes',
  scramble_2: 'Scramble (2)',
  scramble_4: 'Scramble (4)',
};

type Format = 'best_ball' | 'singles' | 'foursomes' | 'scramble_2' | 'scramble_4';

const PLAYERS_PER_SIDE: Record<Format, number> = {
  singles: 1,
  best_ball: 2,
  foursomes: 2,
  scramble_2: 2,
  scramble_4: 4,
};

function formatTime(timeStr: string | null): string {
  if (!timeStr) return '—';
  const [h, m] = timeStr.split(':').map(Number);
  const d = new Date();
  d.setHours(h!, m!, 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function LineupLockPage({
  params,
}: {
  params: Promise<{ tripId: string; sessionId: string }>;
}) {
  const { tripId, sessionId } = await params;
  const tripIdNum = Number(tripId);
  const sessionIdNum = Number(sessionId);
  if (!Number.isFinite(tripIdNum) || !Number.isFinite(sessionIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Lineup Lock" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // Check active membership
  const memRes = await supabase
    .from('trip_memberships')
    .select('status, is_captain, team')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!memRes.data) redirect('/');
  const membership = memRes.data as Pick<TripMembershipRow, 'status' | 'is_captain' | 'team'>;

  const admin = createAdminClient();

  // Fetch trip
  const tripRes = await admin
    .from('trips')
    .select('id, name, year, team_a_name, team_b_name, team_size')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<
    TripRow,
    'id' | 'name' | 'year' | 'team_a_name' | 'team_b_name' | 'team_size'
  > | null;
  if (!trip) notFound();

  // Fetch session
  const sessionRes = await admin
    .from('sessions')
    .select('id, trip_id, name, session_date, course_id, holes_played, lineup_lock_status')
    .eq('id', sessionIdNum)
    .eq('trip_id', tripIdNum)
    .maybeSingle();
  const session = sessionRes.data as Pick<
    SessionRow,
    'id' | 'trip_id' | 'name' | 'session_date' | 'course_id' | 'holes_played' | 'lineup_lock_status'
  > | null;
  if (!session) notFound();

  const lockStatus = session.lineup_lock_status as 'open' | 'a_locked' | 'b_locked' | 'locked';

  // Current cup score (points from final/conceded matches)
  const matchPointsRes = await admin
    .from('matches')
    .select('points_team_a, points_team_b')
    .eq('trip_id', tripIdNum)
    .in('state', ['final', 'conceded']);

  const matchPoints = (matchPointsRes.data ?? []) as Pick<
    MatchRow,
    'points_team_a' | 'points_team_b'
  >[];

  let teamAScore = 0;
  let teamBScore = 0;
  for (const m of matchPoints) {
    teamAScore += m.points_team_a ?? 0;
    teamBScore += m.points_team_b ?? 0;
  }

  // Determine who locks first (leading team)
  const leadingTeam: 'A' | 'B' = teamBScore > teamAScore ? 'B' : 'A';

  // Fetch format groups + matches
  const fgRes = await admin
    .from('format_groups')
    .select('id, format, holes, sort_order')
    .eq('session_id', sessionIdNum)
    .order('sort_order', { ascending: true });
  const formatGroups = (fgRes.data ?? []) as Pick<
    FormatGroupRow,
    'id' | 'format' | 'holes' | 'sort_order'
  >[];

  let matchRows: (Pick<MatchRow, 'id' | 'slot_number' | 'tee_time' | 'shotgun_hole' | 'point_value' | 'format_group_id'>)[] = [];
  if (formatGroups.length > 0) {
    const fgIds = formatGroups.map((fg) => fg.id);
    const mRes = await admin
      .from('matches')
      .select('id, format_group_id, slot_number, tee_time, shotgun_hole, point_value')
      .in('format_group_id', fgIds)
      .order('slot_number', { ascending: true });
    matchRows = (mRes.data ?? []) as typeof matchRows;
  }

  // Fetch match_players for all matches
  const matchIds = matchRows.map((m) => m.id);
  let matchPlayers: Pick<MatchPlayerRow, 'match_id' | 'user_id' | 'team' | 'slot_position'>[] = [];
  if (matchIds.length > 0) {
    const mpRes = await admin
      .from('match_players')
      .select('match_id, user_id, team, slot_position')
      .in('match_id', matchIds)
      .order('slot_position', { ascending: true });
    matchPlayers = (mpRes.data ?? []) as typeof matchPlayers;
  }

  // Group match_players by match_id
  const playersByMatch = new Map<number, typeof matchPlayers>();
  for (const mp of matchPlayers) {
    const list = playersByMatch.get(mp.match_id) ?? [];
    list.push(mp);
    playersByMatch.set(mp.match_id, list);
  }

  // Collect all user_ids we need profiles for
  const profileUserIds = new Set<string>();
  for (const mp of matchPlayers) profileUserIds.add(mp.user_id);

  // Also fetch all team members for slot dropdowns
  const teamMembersRes = await admin
    .from('trip_memberships')
    .select('user_id, team, status')
    .eq('trip_id', tripIdNum)
    .eq('status', 'active')
    .in('team', ['A', 'B']);
  const teamMembers = (teamMembersRes.data ?? []) as Pick<
    TripMembershipRow,
    'user_id' | 'team' | 'status'
  >[];
  for (const tm of teamMembers) profileUserIds.add(tm.user_id);

  // Fetch user profiles
  const profileIdList = Array.from(profileUserIds);
  let profiles: Pick<UserProfileRow, 'user_id' | 'name'>[] = [];
  if (profileIdList.length > 0) {
    const pRes = await admin
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', profileIdList);
    profiles = (pRes.data ?? []) as typeof profiles;
  }
  const profileMap = new Map(profiles.map((p) => [p.user_id, p.name]));

  // Build myTeamPlayers (all active team members for caller's team)
  const myTeam = membership.team as 'A' | 'B' | null;
  const myTeamPlayers = teamMembers
    .filter((tm) => tm.team === myTeam)
    .map((tm) => ({
      userId: tm.user_id,
      name: profileMap.get(tm.user_id) ?? 'Unknown',
    }));

  // Build fgMap for lookup
  const fgMap = new Map(formatGroups.map((fg) => [fg.id, fg]));

  // Build MatchSlot[] for the form
  const matchSlots: MatchSlot[] = matchRows.map((match) => {
    const fg = fgMap.get(match.format_group_id)!;
    const format = fg.format as Format;
    const playersPerSide = PLAYERS_PER_SIDE[format] ?? 1;
    const players = playersByMatch.get(match.id) ?? [];

    const aPlayers = players.filter((p) => p.team === 'A');
    const bPlayers = players.filter((p) => p.team === 'B');

    const teamAPlayers =
      aPlayers.length > 0
        ? aPlayers
            .sort((a, b) => a.slot_position - b.slot_position)
            .map((p) => ({ userId: p.user_id, name: profileMap.get(p.user_id) ?? 'Unknown' }))
        : null;

    const teamBPlayers =
      bPlayers.length > 0
        ? bPlayers
            .sort((a, b) => a.slot_position - b.slot_position)
            .map((p) => ({ userId: p.user_id, name: profileMap.get(p.user_id) ?? 'Unknown' }))
        : null;

    return {
      matchId: match.id,
      slotNumber: match.slot_number,
      format: FORMAT_LABELS[format] ?? format,
      teeTime: match.tee_time ? formatTime(match.tee_time) : null,
      shotgunHole: match.shotgun_hole,
      pointValue: match.point_value,
      playersPerSide,
      teamAPlayers,
      teamBPlayers,
    };
  });

  // Determine if it's this captain's turn to lock
  const isCaptain = membership.is_captain && myTeam !== null;
  let isMyTurnToLock = false;
  if (isCaptain && myTeam) {
    if (lockStatus === 'open' && myTeam === leadingTeam) {
      isMyTurnToLock = true;
    } else if (lockStatus === 'a_locked' && myTeam === 'B') {
      isMyTurnToLock = true;
    } else if (lockStatus === 'b_locked' && myTeam === 'A') {
      isMyTurnToLock = true;
    }
  }

  // ── Read-only views ─────────────────────────────────────────────────────────

  // Non-captain: show pending state
  if (!isCaptain) {
    return (
      <Panel variant="dark" className="min-h-dvh">
        <div className="flex flex-col gap-10 pt-10 max-w-2xl">
          <SectionHead
            eyebrow={`${trip.team_a_name} VS ${trip.team_b_name} · ${session.name.toUpperCase()}`}
            title="Lineups"
            lead="The captains are working on the matchup lineups for this session."
          />
          <div className="rounded-card border border-paper/10 bg-navy-2/60 px-4 py-3 text-paper/60">
            Lineups are pending. Check back soon.
          </div>
        </div>
      </Panel>
    );
  }

  // Fully locked: show read-only matchup grid
  if (lockStatus === 'locked') {
    return (
      <Panel variant="dark" className="min-h-dvh">
        <div className="flex flex-col gap-10 pt-10 max-w-2xl">
          <SectionHead
            eyebrow={`${trip.team_a_name} VS ${trip.team_b_name} · ${session.name.toUpperCase()}`}
            title="Lineups Set"
            lead={`Both teams have locked. ${session.name} is ready to play.`}
          />

          <div className="rounded-card border border-gold/30 bg-gold/10 px-4 py-3 text-gold">
            All lineups are locked. Stroke allocations have been computed.
          </div>

          <div className="flex flex-col gap-4">
            {matchSlots.map((slot) => (
              <div
                key={slot.matchId}
                className="rounded-card border border-paper/10 bg-navy-2/40 p-4 flex flex-col gap-3"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="label text-paper/40 text-xs">MATCH {slot.slotNumber}</span>
                  <span className="rounded-pill bg-aqua/10 text-aqua px-3 py-1 text-xs label">
                    {slot.format}
                  </span>
                  <span className="text-paper/60 text-sm">{slot.pointValue} pts</span>
                  {slot.teeTime && (
                    <span className="text-paper/40 text-xs">Tee: {slot.teeTime}</span>
                  )}
                  {slot.shotgunHole && (
                    <span className="text-paper/40 text-xs">Hole {slot.shotgunHole}</span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-card border border-aqua/20 bg-aqua/5 p-3">
                    <p className="label text-xs text-aqua mb-2">{trip.team_a_name}</p>
                    {slot.teamAPlayers?.map((p) => (
                      <p key={p.userId} className="text-paper text-sm">
                        {p.name}
                      </p>
                    )) ?? <p className="text-paper/40 text-sm">—</p>}
                  </div>
                  <div className="rounded-card border border-aqua/20 bg-aqua/5 p-3">
                    <p className="label text-xs text-aqua mb-2">{trip.team_b_name}</p>
                    {slot.teamBPlayers?.map((p) => (
                      <p key={p.userId} className="text-paper text-sm">
                        {p.name}
                      </p>
                    )) ?? <p className="text-paper/40 text-sm">—</p>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Panel>
    );
  }

  // ── Lineup Lock Form ─────────────────────────────────────────────────────────

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="pt-10">
        <LineupLockForm
          sessionId={sessionIdNum}
          tripId={tripIdNum}
          sessionName={session.name}
          myTeam={myTeam!}
          teamAName={trip.team_a_name}
          teamBName={trip.team_b_name}
          teamAScore={teamAScore}
          teamBScore={teamBScore}
          myTeamPlayers={myTeamPlayers}
          matches={matchSlots}
          lockStatus={lockStatus}
          isMyTurnToLock={isMyTurnToLock}
        />
      </div>
    </Panel>
  );
}
