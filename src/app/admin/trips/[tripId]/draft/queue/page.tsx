import { notFound, redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type {
  TripRow,
  TripMembershipRow,
  UserProfileRow,
  DraftWorksheetRow,
  DraftPickRow,
} from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { buildInitialQueue } from '@/lib/draft/queueActions';
import { QueueBuilder, type Pick as QueuePick } from './QueueBuilder';

export default async function DraftQueuePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Draft Reveal Queue" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // ── Fetch trip ──────────────────────────────────────────────────────────────
  const tripRes = await supabase
    .from('trips')
    .select('id, name, year, team_a_name, team_b_name')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<
    TripRow,
    'id' | 'name' | 'year' | 'team_a_name' | 'team_b_name'
  > | null;
  if (!trip) notFound();

  // ── Admin gate: must be trip_admin / super_admin ────────────────────────────
  const myMemRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .maybeSingle();
  const myMem = myMemRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null;

  const isAdmin =
    myMem?.status === 'active' &&
    (myMem.roles ?? []).some((r) => r === 'trip_admin' || r === 'super_admin');
  if (!isAdmin) redirect('/admin');

  // ── Check worksheet status ──────────────────────────────────────────────────
  const wsRes = await supabase
    .from('draft_worksheets')
    .select('status')
    .eq('trip_id', tripIdNum)
    .maybeSingle();
  const ws = wsRes.data as Pick<DraftWorksheetRow, 'status'> | null;

  if (!ws || ws.status !== 'locked') {
    redirect(`/admin/trips/${tripIdNum}/draft`);
  }

  // ── Fetch (or build) draft_picks ────────────────────────────────────────────
  let picksRes = await supabase
    .from('draft_picks')
    .select('id, user_id, team, reveal_order, reveal_segment, segment_header')
    .eq('trip_id', tripIdNum)
    .order('reveal_order', { ascending: true });
  let rawPicks = (picksRes.data ?? []) as Pick<
    DraftPickRow,
    'id' | 'user_id' | 'team' | 'reveal_order' | 'reveal_segment' | 'segment_header'
  >[];

  if (rawPicks.length === 0) {
    // Build the initial queue then re-fetch.
    const buildResult = await buildInitialQueue(tripIdNum);
    if (!buildResult.ok) {
      // Render a graceful error state instead of throwing.
      return (
        <Panel variant="dark" className="min-h-dvh">
          <div className="flex flex-col gap-10 pt-10">
            <SectionHead
              eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
              title={<>Reveal Queue</>}
              lead="Build and reorder the Draft Night reveal queue."
            />
            <div className="rounded-card border border-paper/10 bg-navy-2/40 p-6">
              <p className="text-red-400 text-sm">
                Could not build queue: {buildResult.error}
              </p>
            </div>
            <a
              href={`/admin/trips/${tripIdNum}/draft`}
              className="label text-aqua hover:text-gold"
            >
              ← BACK TO DRAFT WORKSHEET
            </a>
          </div>
        </Panel>
      );
    }

    picksRes = await supabase
      .from('draft_picks')
      .select('id, user_id, team, reveal_order, reveal_segment, segment_header')
      .eq('trip_id', tripIdNum)
      .order('reveal_order', { ascending: true });
    rawPicks = (picksRes.data ?? []) as typeof rawPicks;
  }

  // ── Fetch user profiles ─────────────────────────────────────────────────────
  const userIds = [...new Set(rawPicks.map((p) => p.user_id))];
  let profiles: Pick<UserProfileRow, 'user_id' | 'name'>[] = [];
  if (userIds.length > 0) {
    const profRes = await supabase
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', userIds);
    profiles = (profRes.data ?? []) as typeof profiles;
  }
  const profileMap = new Map(profiles.map((p) => [p.user_id, p]));

  // ── Fetch memberships for isCaptain ────────────────────────────────────────
  let memberships: Pick<TripMembershipRow, 'user_id' | 'is_captain'>[] = [];
  if (userIds.length > 0) {
    const memRes = await supabase
      .from('trip_memberships')
      .select('user_id, is_captain')
      .eq('trip_id', tripIdNum)
      .in('user_id', userIds);
    memberships = (memRes.data ?? []) as typeof memberships;
  }
  const captainSet = new Set(
    memberships.filter((m) => m.is_captain).map((m) => m.user_id),
  );

  // ── Build QueuePick[] ───────────────────────────────────────────────────────
  const picks: QueuePick[] = rawPicks.map((p) => ({
    id: p.id,
    userId: p.user_id,
    name: profileMap.get(p.user_id)?.name ?? 'Unknown',
    team: p.team as 'A' | 'B',
    isCaptain: captainSet.has(p.user_id),
    segment: p.reveal_segment as 'captain' | 'returning' | 'new_pick',
    segmentHeader: p.segment_header,
    revealOrder: p.reveal_order,
  }));

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Reveal Queue</>}
          lead="Drag picks to reorder the Draft Night reveal sequence. Add optional segment headers for ceremony moments."
        />

        {picks.length === 0 ? (
          <div className="rounded-card border border-paper/10 bg-navy-2/40 p-6">
            <p className="text-paper/50 text-sm">No picks yet. Ensure team members are assigned before building the queue.</p>
          </div>
        ) : (
          <QueueBuilder
            tripId={tripIdNum}
            picks={picks}
            teamAName={trip.team_a_name}
            teamBName={trip.team_b_name}
          />
        )}

        <a
          href={`/admin/trips/${tripIdNum}/draft`}
          className="label text-aqua hover:text-gold"
        >
          ← BACK TO DRAFT WORKSHEET
        </a>
      </div>
    </Panel>
  );
}
