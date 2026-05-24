import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import type { CourseRow, CourseHoleRow, TripRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';

type CourseWithHoleCount = Pick<
  CourseRow,
  'id' | 'name' | 'par' | 'rating' | 'slope' | 'city' | 'state'
> & { holeCount: number };

export default async function CoursesPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Courses" />;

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

  const roles: string[] = (memRes.data?.roles ?? []) as string[];
  const isAdmin =
    roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) redirect('/admin');

  const adminDb = createAdminClient();

  const tripRes = await adminDb
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'> | null;
  if (!trip) notFound();

  const courseRes = await adminDb
    .from('courses')
    .select('id, name, par, rating, slope, city, state')
    .eq('trip_id', tripIdNum)
    .order('id');
  const rawCourses = (courseRes.data ?? []) as Pick<
    CourseRow,
    'id' | 'name' | 'par' | 'rating' | 'slope' | 'city' | 'state'
  >[];

  let courses: CourseWithHoleCount[] = [];
  if (rawCourses.length > 0) {
    const courseIds = rawCourses.map((c) => c.id);
    const holeRes = await adminDb
      .from('course_holes')
      .select('course_id')
      .in('course_id', courseIds);
    const holeCounts = new Map<number, number>();
    for (const h of (holeRes.data ?? []) as Pick<CourseHoleRow, 'course_id'>[]) {
      holeCounts.set(h.course_id, (holeCounts.get(h.course_id) ?? 0) + 1);
    }
    courses = rawCourses.map((c) => ({
      ...c,
      holeCount: holeCounts.get(c.id) ?? 0,
    }));
  }

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Courses</>}
          lead="Manage courses for this trip. Each course needs 18 holes with stroke indexes before it can be used in scoring."
        />

        {courses.length === 0 ? (
          <p className="text-paper/60">
            No courses yet. Add one to get started.
          </p>
        ) : (
          <ul className="flex flex-col gap-3 max-w-2xl">
            {courses.map((course) => (
              <li
                key={course.id}
                className="rounded-card border border-paper/10 bg-navy-2/40 p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <div className="font-display text-xl text-paper">
                      {course.name}
                    </div>
                    {(course.city || course.state) && (
                      <div className="label text-paper/50">
                        {[course.city, course.state].filter(Boolean).join(', ')}
                      </div>
                    )}
                    <div className="text-sm text-paper/60 mt-1">
                      Par {course.par} &middot; Rating {course.rating.toFixed(1)} &middot; Slope {course.slope}
                    </div>
                  </div>
                  <span
                    className={`label shrink-0 rounded-pill px-3 py-1 text-xs ${
                      course.holeCount === 18
                        ? 'bg-aqua/10 text-aqua'
                        : 'bg-gold/10 text-gold'
                    }`}
                  >
                    {course.holeCount === 18
                      ? '18 holes'
                      : 'Stroke index pending'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        <a
          href={`/admin/trips/${tripId}/courses/new`}
          className="rounded-pill bg-gold px-4 py-3 text-center label text-navy max-w-sm"
        >
          + ADD COURSE
        </a>

        <a href="/admin" className="label text-aqua hover:text-gold">
          ← BACK TO ADMIN
        </a>
      </div>
    </Panel>
  );
}
