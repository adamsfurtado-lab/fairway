import { notFound, redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow, TripMembershipRow, UserProfileRow, CourseRow, PlayerCourseHandicapRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { freezeHandicaps } from '@/lib/handicaps/actions';

type HandicapRow = {
  user_id: string;
  name: string;
  defaultIndex: number | null;
  frozenIndex: number | null;
  frozenAt: string | null;
};

export default async function HandicapsPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Handicaps" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const tripRes = await supabase
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'> | null;
  if (!trip) notFound();

  const memRes = await supabase
    .from('trip_memberships')
    .select('user_id, frozen_handicap_index, frozen_at')
    .eq('trip_id', trip.id)
    .eq('status', 'active');
  const memberships = (memRes.data ?? []) as Pick<
    TripMembershipRow,
    'user_id' | 'frozen_handicap_index' | 'frozen_at'
  >[];

  const userIds = memberships.map((m) => m.user_id);
  let profiles: Pick<UserProfileRow, 'user_id' | 'name' | 'default_handicap_index'>[] = [];
  if (userIds.length > 0) {
    const profRes = await supabase
      .from('user_profiles')
      .select('user_id, name, default_handicap_index')
      .in('user_id', userIds);
    profiles = (profRes.data ?? []) as typeof profiles;
  }
  const profileByUserId = new Map(profiles.map((p) => [p.user_id, p]));

  const rows: HandicapRow[] = memberships.map((m) => {
    const profile = profileByUserId.get(m.user_id);
    return {
      user_id: m.user_id,
      name: profile?.name ?? 'Unknown',
      defaultIndex: profile?.default_handicap_index ?? null,
      frozenIndex: m.frozen_handicap_index,
      frozenAt: m.frozen_at,
    };
  });

  const missingCount = rows.filter((r) => r.defaultIndex === null).length;

  const coursesRes = await supabase
    .from('courses')
    .select('id, name')
    .eq('trip_id', tripIdNum)
    .order('id');
  const courses = (coursesRes.data ?? []) as Pick<CourseRow, 'id' | 'name'>[];

  type PchRow = Pick<PlayerCourseHandicapRow, 'user_id' | 'course_id' | 'course_handicap'>;
  let courseHandicaps: PchRow[] = [];
  if (courses.length > 0 && rows.length > 0) {
    const pchRes = await supabase
      .from('player_course_handicaps')
      .select('user_id, course_id, course_handicap')
      .eq('trip_id', tripIdNum);
    courseHandicaps = (pchRes.data ?? []) as PchRow[];
  }
  const pchByCourseUser = new Map<string, number>();
  for (const p of courseHandicaps) {
    pchByCourseUser.set(`${p.course_id}:${p.user_id}`, p.course_handicap);
  }

  async function freeze() {
    'use server';
    await freezeHandicaps(tripIdNum);
    redirect(`/admin/trips/${tripIdNum}/handicaps`);
  }

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Handicap Freeze</>}
          lead="Freeze each player's handicap index and compute course handicaps for all trip courses."
        />

        {missingCount > 0 ? (
          <div className="max-w-3xl rounded-card border border-gold/40 bg-gold/10 px-5 py-4 text-sm text-gold">
            {missingCount} {missingCount === 1 ? 'player has' : 'players have'} no handicap
            index set. They will receive a null frozen index.
          </div>
        ) : null}

        <div className="flex flex-col gap-4 max-w-3xl">
          <div className="label text-aqua">ACTIVE MEMBERS · {rows.length}</div>

          {rows.length === 0 ? (
            <div className="text-paper/50 text-sm">No active members yet.</div>
          ) : (
            <div className="overflow-x-auto rounded-card border border-paper/10">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-paper/10">
                    <th className="px-4 py-3 text-left label text-paper/50">NAME</th>
                    <th className="px-4 py-3 text-right label text-paper/50">INDEX</th>
                    <th className="px-4 py-3 text-right label text-paper/50">FROZEN INDEX</th>
                    <th className="px-4 py-3 text-right label text-paper/50">FROZEN AT</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.user_id}
                      className="border-b border-paper/5 last:border-0 hover:bg-navy-2/30"
                    >
                      <td className="px-4 py-3 text-paper font-display">{row.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-paper/80">
                        {row.defaultIndex !== null ? row.defaultIndex.toFixed(1) : (
                          <span className="text-gold/70">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-paper/80">
                        {row.frozenIndex !== null ? row.frozenIndex.toFixed(1) : (
                          <span className="text-paper/30">Not frozen</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-paper/50">
                        {row.frozenAt
                          ? new Date(row.frozenAt).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })
                          : <span className="text-paper/30">Not frozen</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <form action={freeze}>
            <button
              type="submit"
              className="rounded-pill bg-navy-2 px-6 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy"
            >
              FREEZE HANDICAPS NOW
            </button>
          </form>
        </div>

        {courses.length > 0 && courseHandicaps.length > 0 && (
          <div className="flex flex-col gap-3 max-w-4xl">
            <div className="label text-aqua">COURSE HANDICAPS</div>
            <div className="overflow-x-auto rounded-card border border-paper/10">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-paper/10">
                    <th className="px-4 py-3 text-left label text-paper/50">NAME</th>
                    {courses.map((c) => (
                      <th key={c.id} className="px-4 py-3 text-right label text-paper/50 whitespace-nowrap">
                        {c.name.length > 20 ? c.name.slice(0, 18) + '…' : c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.user_id} className="border-b border-paper/5 last:border-0 hover:bg-navy-2/30">
                      <td className="px-4 py-3 text-paper font-display">{row.name}</td>
                      {courses.map((c) => {
                        const hcp = pchByCourseUser.get(`${c.id}:${row.user_id}`);
                        return (
                          <td key={c.id} className="px-4 py-3 text-right tabular-nums text-paper/80">
                            {hcp !== undefined ? hcp : <span className="text-paper/30">—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <a href="/admin" className="label text-aqua hover:text-gold">
          ← BACK TO ADMIN
        </a>
      </div>
    </Panel>
  );
}
