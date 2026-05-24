import { notFound, redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type {
  TripRow,
  TripMembershipRow,
  UserProfileRow,
  CourseRow,
  PlayerCourseHandicapRow,
  DraftWorksheetRow,
} from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { DraftWorksheet, type Player } from './DraftWorksheet';

export default async function DraftWorksheetPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Draft Worksheet" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // ── Fetch trip ────────────────────────────────────────────────────────────
  const tripRes = await supabase
    .from('trips')
    .select(
      'id, name, year, team_a_name, team_b_name, team_a_color, team_b_color, imported_from_trip_id',
    )
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<
    TripRow,
    | 'id'
    | 'name'
    | 'year'
    | 'team_a_name'
    | 'team_b_name'
    | 'team_a_color'
    | 'team_b_color'
    | 'imported_from_trip_id'
  > | null;
  if (!trip) notFound();

  // ── Auth gate: must be trip_admin / super_admin or captain ─────────────────
  const myMemRes = await supabase
    .from('trip_memberships')
    .select('roles, status, is_captain, team')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .maybeSingle();
  const myMem = myMemRes.data as Pick<
    TripMembershipRow,
    'roles' | 'status' | 'is_captain' | 'team'
  > | null;

  const isAdmin =
    myMem?.status === 'active' &&
    (myMem.roles ?? []).some((r) => r === 'trip_admin' || r === 'super_admin');
  const isCaptain = myMem?.status === 'active' && Boolean(myMem?.is_captain);

  if (!isAdmin && !isCaptain) redirect('/admin');

  const currentUserTeam = (myMem?.team as 'A' | 'B' | null) ?? null;

  // ── Fetch active memberships + profiles ───────────────────────────────────
  const membershipsRes = await supabase
    .from('trip_memberships')
    .select('user_id, team, is_captain, roles, status, frozen_handicap_index, is_new_to_trip')
    .eq('trip_id', tripIdNum)
    .eq('status', 'active');
  const memberships = (membershipsRes.data ?? []) as (Pick<
    TripMembershipRow,
    'user_id' | 'team' | 'is_captain' | 'roles' | 'status' | 'frozen_handicap_index'
  > & { is_new_to_trip: boolean })[];

  const userIds = memberships.map((m) => m.user_id);
  let profiles: Pick<UserProfileRow, 'user_id' | 'name' | 'default_handicap_index'>[] = [];
  if (userIds.length > 0) {
    const profRes = await supabase
      .from('user_profiles')
      .select('user_id, name, default_handicap_index')
      .in('user_id', userIds);
    profiles = (profRes.data ?? []) as typeof profiles;
  }
  const profileMap = new Map(profiles.map((p) => [p.user_id, p]));

  // ── Fetch first course ────────────────────────────────────────────────────
  const coursesRes = await supabase
    .from('courses')
    .select('id, name')
    .eq('trip_id', tripIdNum)
    .order('id')
    .limit(1);
  const firstCourse = (coursesRes.data ?? [])[0] as Pick<CourseRow, 'id' | 'name'> | undefined;

  // ── Fetch player_course_handicaps for first course ─────────────────────────
  type PchRow = Pick<PlayerCourseHandicapRow, 'user_id' | 'course_id' | 'course_handicap'>;
  let courseHandicapMap = new Map<string, number>();
  if (firstCourse && userIds.length > 0) {
    const pchRes = await supabase
      .from('player_course_handicaps')
      .select('user_id, course_id, course_handicap')
      .eq('trip_id', tripIdNum)
      .eq('course_id', firstCourse.id);
    const pchRows = (pchRes.data ?? []) as PchRow[];
    courseHandicapMap = new Map(pchRows.map((r) => [r.user_id, r.course_handicap]));
  }

  // ── Determine "isNew" — not in imported_from_trip_id ──────────────────────
  let importedUserIds = new Set<string>();
  if (trip.imported_from_trip_id) {
    const importedRes = await supabase
      .from('trip_memberships')
      .select('user_id')
      .eq('trip_id', trip.imported_from_trip_id)
      .eq('status', 'active');
    importedUserIds = new Set(
      ((importedRes.data ?? []) as Pick<TripMembershipRow, 'user_id'>[]).map((m) => m.user_id),
    );
  }

  // ── Build Player[] ────────────────────────────────────────────────────────
  const players: Player[] = memberships.map((m) => {
    const profile = profileMap.get(m.user_id);
    const handicapIndex =
      m.frozen_handicap_index ?? profile?.default_handicap_index ?? null;
    return {
      userId: m.user_id,
      name: profile?.name ?? 'Unknown',
      team: (m.team as 'A' | 'B' | null) ?? null,
      isCaptain: m.is_captain,
      isNew: trip.imported_from_trip_id
        ? !importedUserIds.has(m.user_id)
        : true,
      handicapIndex,
      courseHandicap: courseHandicapMap.get(m.user_id) ?? null,
    };
  });

  // ── Fetch draft_worksheets row ────────────────────────────────────────────
  const wsRes = await supabase
    .from('draft_worksheets')
    .select('status, captain_a_locked_at, captain_b_locked_at')
    .eq('trip_id', tripIdNum)
    .maybeSingle();
  const wsRaw = wsRes.data as Pick<
    DraftWorksheetRow,
    'status' | 'captain_a_locked_at' | 'captain_b_locked_at'
  > | null;

  const worksheet = wsRaw
    ? {
        status: wsRaw.status,
        captainALockedAt: wsRaw.captain_a_locked_at,
        captainBLockedAt: wsRaw.captain_b_locked_at,
      }
    : null;

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Draft Worksheet</>}
          lead="Drag players to teams. Both captains must lock before the reveal queue opens."
        />

        <DraftWorksheet
          tripId={trip.id}
          teamAName={trip.team_a_name}
          teamBName={trip.team_b_name}
          players={players}
          worksheet={worksheet}
          currentUserTeam={currentUserTeam}
          isAdmin={isAdmin}
          isCaptain={isCaptain}
        />

        <a href="/admin" className="label text-aqua hover:text-gold">
          ← BACK TO ADMIN
        </a>
      </div>
    </Panel>
  );
}
