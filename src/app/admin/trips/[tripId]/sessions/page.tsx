import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow, CourseRow, SessionRow, FormatGroupRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';

// ── Types ────────────────────────────────────────────────────────────────────

type FormatLabel = {
  format: string;
  holes: number;
};

type SessionWithDetails = Pick<
  SessionRow,
  'id' | 'name' | 'session_date' | 'start_type' | 'holes_played' | 'sort_order'
> & {
  course: Pick<CourseRow, 'name'> | null;
  formatGroups: FormatLabel[];
  matchCount: number;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatLabel(format: string, holes: number): string {
  const names: Record<string, string> = {
    best_ball: 'Best Ball',
    singles: 'Singles',
    foursomes: 'Foursomes',
    scramble_2: 'Scramble (2)',
    scramble_4: 'Scramble (4)',
  };
  return `${names[format] ?? format} ${holes}h`;
}

function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(year!, month! - 1, day!);
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default async function SessionsPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Sessions" />;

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
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'> | null;
  if (!trip) notFound();

  // Fetch courses for lookup.
  const courseRes = await adminDb
    .from('courses')
    .select('id, name')
    .eq('trip_id', tripIdNum);
  const courseMap = new Map<number, string>(
    ((courseRes.data ?? []) as Pick<CourseRow, 'id' | 'name'>[]).map((c) => [c.id, c.name]),
  );

  // Fetch sessions.
  const sessionRes = await adminDb
    .from('sessions')
    .select('id, name, session_date, course_id, start_type, holes_played, sort_order')
    .eq('trip_id', tripIdNum)
    .order('sort_order', { ascending: true })
    .order('session_date', { ascending: true });
  const rawSessions = (sessionRes.data ?? []) as (Pick<SessionRow, 'id' | 'name' | 'session_date' | 'start_type' | 'holes_played' | 'sort_order'> & { course_id: number })[];

  // Fetch format groups for all sessions.
  const sessionIds = rawSessions.map((s) => s.id);
  let formatGroupMap = new Map<number, FormatLabel[]>();
  let matchCountMap = new Map<number, number>();

  if (sessionIds.length > 0) {
    const fgRes = await adminDb
      .from('format_groups')
      .select('id, session_id, format, holes')
      .in('session_id', sessionIds);
    const rawFgs = (fgRes.data ?? []) as (Pick<FormatGroupRow, 'id' | 'format' | 'holes'> & { session_id: number })[];

    for (const fg of rawFgs) {
      const list = formatGroupMap.get(fg.session_id) ?? [];
      list.push({ format: fg.format, holes: fg.holes });
      formatGroupMap.set(fg.session_id, list);
    }

    const fgIds = rawFgs.map((fg) => fg.id);
    if (fgIds.length > 0) {
      const matchRes = await adminDb
        .from('matches')
        .select('format_group_id')
        .in('format_group_id', fgIds);
      const rawMatches = (matchRes.data ?? []) as { format_group_id: number }[];

      // Count matches per session via format_group_id → session_id lookup.
      const fgToSession = new Map<number, number>(rawFgs.map((fg) => [fg.id, fg.session_id]));
      for (const m of rawMatches) {
        const sid = fgToSession.get(m.format_group_id);
        if (sid !== undefined) {
          matchCountMap.set(sid, (matchCountMap.get(sid) ?? 0) + 1);
        }
      }
    }
  }

  const sessions: SessionWithDetails[] = rawSessions.map((s) => ({
    id: s.id,
    name: s.name,
    session_date: s.session_date,
    start_type: s.start_type,
    holes_played: s.holes_played,
    sort_order: s.sort_order,
    course: courseMap.has(s.course_id) ? { name: courseMap.get(s.course_id)! } : null,
    formatGroups: formatGroupMap.get(s.id) ?? [],
    matchCount: matchCountMap.get(s.id) ?? 0,
  }));

  // Group by date.
  const byDate = new Map<string, SessionWithDetails[]>();
  for (const s of sessions) {
    const list = byDate.get(s.session_date) ?? [];
    list.push(s);
    byDate.set(s.session_date, list);
  }
  const sortedDates = Array.from(byDate.keys()).sort();

  const startTypeLabel = (t: string) =>
    t === 'shotgun' ? 'Shotgun' : 'Sequential';

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Sessions</>}
          lead="Manage rounds of play. Each session has one or more format groups, each with auto-generated matches."
        />

        {sessions.length === 0 ? (
          <p className="text-paper/60">No sessions yet. Create one to get started.</p>
        ) : (
          <div className="flex flex-col gap-8 max-w-2xl">
            {sortedDates.map((date) => (
              <div key={date} className="flex flex-col gap-3">
                <p className="label text-paper/40">{formatDate(date)}</p>
                <ul className="flex flex-col gap-3">
                  {(byDate.get(date) ?? []).map((session) => (
                    <li key={session.id}>
                      <a
                        href={`/admin/trips/${tripId}/sessions/${session.id}`}
                        className="block rounded-card border border-paper/10 bg-navy-2/40 p-4 hover:border-gold/30 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex flex-col gap-1.5">
                            <div className="font-display text-xl text-paper">
                              {session.name}
                            </div>
                            <div className="label text-paper/50 text-xs">
                              {session.course?.name ?? 'No course'} &middot; {startTypeLabel(session.start_type)}
                            </div>
                            {session.formatGroups.length > 0 && (
                              <div className="flex flex-wrap gap-2 mt-1">
                                {session.formatGroups.map((fg, i) => (
                                  <span
                                    key={i}
                                    className="rounded-pill bg-aqua/10 text-aqua px-3 py-1 text-xs label"
                                  >
                                    {formatLabel(fg.format, fg.holes)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="shrink-0 text-right flex flex-col items-end gap-1">
                            <span className="label text-paper/40 text-xs">
                              {session.matchCount} match{session.matchCount !== 1 ? 'es' : ''}
                            </span>
                          </div>
                        </div>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        <a
          href={`/admin/trips/${tripId}/sessions/new`}
          className="rounded-pill bg-gold px-4 py-3 text-center label text-navy max-w-sm"
        >
          + NEW SESSION
        </a>

        <a href="/admin" className="label text-aqua hover:text-gold">
          ← BACK TO ADMIN
        </a>
      </div>
    </Panel>
  );
}
