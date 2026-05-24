import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow, CourseRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { NewSessionForm } from './NewSessionForm';

export default async function NewSessionPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="New Session" />;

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
    .select('id, name, year, team_size')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year' | 'team_size'> | null;
  if (!trip) notFound();

  const courseRes = await adminDb
    .from('courses')
    .select('id, name')
    .eq('trip_id', tripIdNum)
    .order('id');
  const courses = (courseRes.data ?? []) as Pick<CourseRow, 'id' | 'name'>[];

  // Count existing sessions for sort_order default.
  const countRes = await adminDb
    .from('sessions')
    .select('id')
    .eq('trip_id', tripIdNum);
  const nextSortOrder = ((countRes.data ?? []) as { id: number }[]).length + 1;

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year} / SESSIONS`}
          title={
            <>
              New <span className="it">session</span>.
            </>
          }
          lead="Set the session details, then add one or more format groups. Matches are auto-generated from your team size."
        />
        <NewSessionForm
          tripId={tripIdNum}
          teamSize={trip.team_size}
          courses={courses}
          nextSortOrder={nextSortOrder}
        />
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
