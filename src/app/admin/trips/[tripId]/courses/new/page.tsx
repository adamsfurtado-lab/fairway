import { notFound, redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { AddCourseForm } from './AddCourseForm';

export default async function NewCoursePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Add Course" />;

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

  const tripRes = await supabase
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'> | null;
  if (!trip) notFound();

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year} / COURSES`}
          title={<>Add a <span className="it">course</span>.</>}
          lead="Search the USGA database or enter course details manually, then fill in the hole-by-hole stroke index."
        />
        <AddCourseForm tripId={tripIdNum} />
        <a
          href={`/admin/trips/${tripId}/courses`}
          className="label text-aqua hover:text-gold"
        >
          ← BACK TO COURSES
        </a>
      </div>
    </Panel>
  );
}
