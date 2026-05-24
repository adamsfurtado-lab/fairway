import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow, TripMembershipRow, UserProfileRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { NewAgendaItemForm } from './NewAgendaItemForm';

type ActiveMember = {
  userId: string;
  name: string;
};

export default async function NewAgendaItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { tripId } = await params;
  const { date } = await searchParams;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="New Agenda Item" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // Admin guard
  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  const roles = (memRes.data?.roles ?? []) as string[];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) redirect('/admin');

  const admin = createAdminClient();

  // Fetch trip for the eyebrow
  const tripRes = await admin
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  if (!tripRes.data) notFound();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'>;

  // Fetch active members with profiles for driver select
  const membersRes = await admin
    .from('trip_memberships')
    .select('user_id')
    .eq('trip_id', tripIdNum)
    .eq('status', 'active');
  const memberUserIds = ((membersRes.data ?? []) as Pick<TripMembershipRow, 'user_id'>[]).map(
    (m) => m.user_id,
  );

  let activeMembers: ActiveMember[] = [];
  if (memberUserIds.length > 0) {
    const profilesRes = await admin
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', memberUserIds)
      .order('name');
    activeMembers = ((profilesRes.data ?? []) as Pick<UserProfileRow, 'user_id' | 'name'>[]).map(
      (p) => ({ userId: p.user_id, name: p.name }),
    );
  }

  const defaultDate = date ?? new Date().toISOString().slice(0, 10);

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>New Agenda Item</>}
          lead="Add an event, meal, or carpool to the trip schedule."
        />

        <NewAgendaItemForm
          tripId={tripIdNum}
          defaultDate={defaultDate}
          activeMembers={activeMembers}
        />

        <a
          href={`/trips/${tripIdNum}/schedule`}
          className="label text-aqua hover:text-gold transition-colors text-sm"
        >
          ← BACK TO SCHEDULE
        </a>
      </div>
    </Panel>
  );
}
