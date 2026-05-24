import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow, CourseRow, SessionRow, FormatGroupRow, MatchRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { TeeTimeForm } from './TeeTimeForm';
import { DeleteSessionButton } from './DeleteSessionButton';
import { UnlockLineupButton } from './UnlockLineupButton';

// ── Types ─────────────────────────────────────────────────────────────────────

type MatchWithDetails = Pick<
  MatchRow,
  'id' | 'slot_number' | 'point_value' | 'tee_time' | 'shotgun_hole' | 'state'
>;

type FormatGroupWithMatches = Pick<FormatGroupRow, 'id' | 'format' | 'holes' | 'sort_order'> & {
  matches: MatchWithDetails[];
};

// ── Helpers ───────────────────────────────────────────────────────────────────

const FORMAT_LABELS: Record<string, string> = {
  best_ball: 'Best Ball',
  singles: 'Singles',
  foursomes: 'Foursomes',
  scramble_2: 'Scramble (2)',
  scramble_4: 'Scramble (4)',
};

const HOLES_PLAYED_LABELS: Record<string, string> = {
  all_18: 'All 18 holes',
  front_9: 'Front 9',
  back_9: 'Back 9',
};

function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(year!, month! - 1, day!);
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

function formatTime(timeStr: string | null): string {
  if (!timeStr) return '—';
  const [h, m] = timeStr.split(':').map(Number);
  const d = new Date();
  d.setHours(h!, m!, 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function SessionDetailPage({
  params,
}: {
  params: Promise<{ tripId: string; sessionId: string }>;
}) {
  const { tripId, sessionId } = await params;
  const tripIdNum = Number(tripId);
  const sessionIdNum = Number(sessionId);
  if (!Number.isFinite(tripIdNum) || !Number.isFinite(sessionIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Session" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  const roles: string[] = ((memRes.data?.roles ?? []) as string[]);
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) redirect('/admin');

  const adminDb = createAdminClient();

  const tripRes = await adminDb
    .from('trips')
    .select('id, name, year, team_a_name, team_b_name')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year' | 'team_a_name' | 'team_b_name'> | null;
  if (!trip) notFound();

  const sessionRes = await adminDb
    .from('sessions')
    .select('id, name, session_date, course_id, start_type, holes_played, sort_order, lineup_lock_status')
    .eq('id', sessionIdNum)
    .eq('trip_id', tripIdNum)
    .maybeSingle();
  const session = sessionRes.data as (Pick<SessionRow, 'id' | 'name' | 'session_date' | 'start_type' | 'holes_played' | 'sort_order' | 'lineup_lock_status'> & { course_id: number }) | null;
  if (!session) notFound();

  const courseRes = await adminDb
    .from('courses')
    .select('id, name')
    .eq('id', session.course_id)
    .maybeSingle();
  const course = courseRes.data as Pick<CourseRow, 'id' | 'name'> | null;

  const fgRes = await adminDb
    .from('format_groups')
    .select('id, format, holes, sort_order')
    .eq('session_id', sessionIdNum)
    .order('sort_order', { ascending: true });
  const rawFgs = (fgRes.data ?? []) as Pick<FormatGroupRow, 'id' | 'format' | 'holes' | 'sort_order'>[];

  let formatGroups: FormatGroupWithMatches[] = [];
  if (rawFgs.length > 0) {
    const fgIds = rawFgs.map((fg) => fg.id);
    const matchRes = await adminDb
      .from('matches')
      .select('id, format_group_id, slot_number, point_value, tee_time, shotgun_hole, state')
      .in('format_group_id', fgIds)
      .order('slot_number', { ascending: true });
    const rawMatches = (matchRes.data ?? []) as (MatchWithDetails & { format_group_id: number })[];

    const matchesByFg = new Map<number, MatchWithDetails[]>();
    for (const m of rawMatches) {
      const list = matchesByFg.get(m.format_group_id) ?? [];
      list.push(m);
      matchesByFg.set(m.format_group_id, list);
    }

    formatGroups = rawFgs.map((fg) => ({
      ...fg,
      matches: matchesByFg.get(fg.id) ?? [],
    }));
  }

  const startType = session.start_type as 'sequential' | 'shotgun';

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year} / SESSIONS`}
          title={<>{session.name}</>}
          lead={`${formatDate(session.session_date)} · ${course?.name ?? 'No course'}`}
        />

        {/* Session metadata */}
        <div className="rounded-card border border-paper/10 bg-navy-2/40 p-4 flex flex-col gap-2 max-w-2xl">
          <p className="label text-paper/40 text-xs mb-1">SESSION INFO</p>
          <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
            <div>
              <span className="text-paper/50">Start type: </span>
              <span className="text-paper capitalize">{startType}</span>
            </div>
            <div>
              <span className="text-paper/50">Holes played: </span>
              <span className="text-paper">{HOLES_PLAYED_LABELS[session.holes_played] ?? session.holes_played}</span>
            </div>
            <div>
              <span className="text-paper/50">Lineup lock: </span>
              <span className="text-paper capitalize">{session.lineup_lock_status.replace(/_/g, ' ')}</span>
            </div>
            <div>
              <span className="text-paper/50">Teams: </span>
              <span className="text-paper">{trip.team_a_name} vs {trip.team_b_name}</span>
            </div>
          </div>
        </div>

        {/* Format groups */}
        {formatGroups.length === 0 ? (
          <p className="text-paper/60">No format groups. This session has no matches yet.</p>
        ) : (
          <div className="flex flex-col gap-8 max-w-2xl">
            {formatGroups.map((fg) => (
              <div key={fg.id} className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="rounded-pill bg-aqua/10 text-aqua px-3 py-1 text-xs label">
                    {FORMAT_LABELS[fg.format] ?? fg.format} &middot; {fg.holes} HOLES
                  </span>
                  <span className="text-paper/40 text-sm">
                    {fg.matches.length} match{fg.matches.length !== 1 ? 'es' : ''}
                  </span>
                </div>

                {fg.matches.length === 0 ? (
                  <p className="text-paper/40 text-sm">No matches generated.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {fg.matches.map((match) => (
                      <li
                        key={match.id}
                        className="rounded-card border border-paper/10 bg-navy-2/40 px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <span className="label text-paper/40 text-xs w-16 shrink-0">
                            MATCH {match.slot_number}
                          </span>
                          <span className="text-paper text-sm">
                            {match.point_value} pt{match.point_value !== 1 ? 's' : ''}
                          </span>
                          <span
                            className={`label text-xs rounded-pill px-2 py-0.5 ${
                              match.state === 'final'
                                ? 'bg-aqua/10 text-aqua'
                                : match.state === 'in_progress'
                                ? 'bg-gold/10 text-gold'
                                : 'bg-paper/5 text-paper/40'
                            }`}
                          >
                            {match.state.replace(/_/g, ' ').toUpperCase()}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 flex-wrap">
                          {startType === 'sequential' ? (
                            <div className="flex items-center gap-2 text-sm">
                              <span className="text-paper/50">Tee time:</span>
                              <TeeTimeForm
                                matchId={match.id}
                                startType="sequential"
                                initialTeeTime={match.tee_time}
                                initialShotgunHole={null}
                              />
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 text-sm">
                              <span className="text-paper/50">Shotgun:</span>
                              <TeeTimeForm
                                matchId={match.id}
                                startType="shotgun"
                                initialTeeTime={null}
                                initialShotgunHole={match.shotgun_hole}
                              />
                            </div>
                          )}
                          <a
                            href={`/trips/${tripId}/matches/${match.id}`}
                            className="label text-aqua hover:text-gold text-xs"
                          >
                            VIEW →
                          </a>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-paper/10 pt-8 flex flex-col gap-4 max-w-2xl">
          {session.lineup_lock_status !== 'open' && (
            <UnlockLineupButton
              sessionId={sessionIdNum}
              sessionName={session.name}
            />
          )}
          <DeleteSessionButton
            sessionId={sessionIdNum}
            tripId={tripIdNum}
            sessionName={session.name}
          />
        </div>

        <a
          href={`/admin/trips/${tripId}/sessions`}
          className="label text-aqua hover:text-gold"
        >
          ← BACK TO SESSIONS
        </a>
      </div>
    </Panel>
  );
}
