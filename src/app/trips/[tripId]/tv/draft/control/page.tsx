import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient } from '@/lib/db/server';
import type { DraftStateRow } from '@/lib/db/types';
import { DraftControl } from './DraftControl';
import type { PickWithProfile, MemberWithProfile, MatchWithFormat, MatchPlayerData } from '../DraftTV';

export default async function DraftControlPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const admin = createAdminClient();

  // Auth: must be admin
  const memRes = await admin
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .maybeSingle();

  const mem = memRes.data as { roles: string[]; status: string } | null;
  const isAdmin =
    mem !== null &&
    mem.status === 'active' &&
    (mem.roles ?? []).some((r) => r === 'trip_admin' || r === 'super_admin');
  if (!isAdmin) redirect('/');

  // Load trip
  const tripRes = await admin
    .from('trips')
    .select('id, name, year, team_a_name, team_b_name, team_a_color, team_b_color')
    .eq('id', tripIdNum)
    .maybeSingle();
  if (!tripRes.data) notFound();
  const tripRow = tripRes.data as {
    id: number;
    name: string;
    year: number;
    team_a_name: string;
    team_b_name: string;
    team_a_color: string;
    team_b_color: string;
  };

  // Load draft_state
  const stateRes = await admin
    .from('draft_state')
    .select('*')
    .eq('trip_id', tripIdNum)
    .maybeSingle();
  const draftState = (stateRes.data as DraftStateRow | null) ?? null;

  // Load all draft_picks ordered by reveal_order
  const picksRes = await admin
    .from('draft_picks')
    .select('id, trip_id, user_id, team, reveal_order, reveal_segment, segment_header, revealed_at')
    .eq('trip_id', tripIdNum)
    .order('reveal_order', { ascending: true });
  const rawPicks = (picksRes.data ?? []) as Array<{
    id: number;
    trip_id: number;
    user_id: string;
    team: string;
    reveal_order: number;
    reveal_segment: string;
    segment_header: string | null;
    revealed_at: string | null;
  }>;

  // Load hype videos
  const videosRes = await admin
    .from('hype_videos')
    .select('user_id, storage_url')
    .eq('trip_id', tripIdNum);
  const videoMap = new Map<string, string>();
  for (const v of (videosRes.data ?? []) as Array<{ user_id: string; storage_url: string }>) {
    videoMap.set(v.user_id, v.storage_url);
  }

  // Load user profiles
  const pickUserIds = [...new Set(rawPicks.map((p) => p.user_id))];
  const pickProfileMap = new Map<string, string>();
  if (pickUserIds.length > 0) {
    const profilesRes = await admin
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', pickUserIds);
    for (const p of (profilesRes.data ?? []) as Array<{ user_id: string; name: string }>) {
      pickProfileMap.set(p.user_id, p.name);
    }
  }

  const picks: PickWithProfile[] = rawPicks.map((p) => ({
    id: p.id,
    tripId: p.trip_id,
    userId: p.user_id,
    team: p.team,
    revealOrder: p.reveal_order,
    revealSegment: p.reveal_segment,
    segmentHeader: p.segment_header,
    revealedAt: p.revealed_at,
    playerName: pickProfileMap.get(p.user_id) ?? p.user_id,
    hypeVideoUrl: videoMap.get(p.user_id) ?? null,
  }));

  // Load active members
  const membersRes = await admin
    .from('trip_memberships')
    .select('user_id, team, is_captain, status')
    .eq('trip_id', tripIdNum)
    .eq('status', 'active');
  const rawMembers = (membersRes.data ?? []) as Array<{
    user_id: string;
    team: string | null;
    is_captain: boolean;
    status: string;
  }>;

  const memberUserIds = [...new Set(rawMembers.map((m) => m.user_id))];
  const memberProfileMap = new Map<string, string>();
  if (memberUserIds.length > 0) {
    const profilesRes = await admin
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', memberUserIds);
    for (const p of (profilesRes.data ?? []) as Array<{ user_id: string; name: string }>) {
      memberProfileMap.set(p.user_id, p.name);
    }
  }

  const members: MemberWithProfile[] = rawMembers.map((m) => ({
    userId: m.user_id,
    team: m.team,
    isCaptain: m.is_captain,
    name: memberProfileMap.get(m.user_id) ?? m.user_id,
  }));

  // Load matches with format_groups
  const matchesRes = await admin
    .from('matches')
    .select('id, slot_number, format_group_id, format_groups!inner(id, format, holes, session_id)')
    .eq('trip_id', tripIdNum)
    .order('slot_number', { ascending: true });
  const rawMatches = (matchesRes.data ?? []) as Array<{
    id: number;
    slot_number: number;
    format_group_id: number;
    format_groups: { id: number; format: string; holes: number; session_id: number };
  }>;

  const matches: MatchWithFormat[] = rawMatches.map((m) => ({
    id: m.id,
    slotNumber: m.slot_number,
    formatGroupId: m.format_group_id,
    format: m.format_groups.format,
    holes: m.format_groups.holes,
    sessionId: m.format_groups.session_id,
  }));

  // Load match_players for all matches
  const matchIds = matches.map((m) => m.id);
  const rawMatchPlayers: Array<{
    match_id: number;
    user_id: string;
    team: string;
    slot_position: number;
  }> = [];
  if (matchIds.length > 0) {
    const mpRes = await admin
      .from('match_players')
      .select('match_id, user_id, team, slot_position')
      .in('match_id', matchIds);
    rawMatchPlayers.push(...((mpRes.data ?? []) as typeof rawMatchPlayers));
  }

  const matchPlayers: MatchPlayerData[] = rawMatchPlayers.map((r) => ({
    matchId: r.match_id,
    userId: r.user_id,
    team: r.team,
    slotPosition: r.slot_position,
    playerName: memberProfileMap.get(r.user_id) ?? r.user_id,
  }));

  return (
    <DraftControl
      tripId={tripIdNum}
      trip={{
        name: tripRow.name,
        year: tripRow.year,
        teamAName: tripRow.team_a_name,
        teamBName: tripRow.team_b_name,
        teamAColor: tripRow.team_a_color,
        teamBColor: tripRow.team_b_color,
      }}
      initialState={draftState}
      picks={picks}
      members={members}
      matches={matches}
      matchPlayers={matchPlayers}
    />
  );
}
