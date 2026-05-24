import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import type { TripRow, TripMembershipRow, AgendaItemRow } from '@/lib/db/types';
import { EditAgendaItemForm } from './EditAgendaItemForm';

export default async function EditAgendaItemPage({
  params,
}: {
  params: Promise<{ tripId: string; itemId: string }>;
}) {
  const { tripId, itemId } = await params;
  const tripIdNum = Number(tripId);
  const itemIdNum = Number(itemId);
  if (!Number.isFinite(tripIdNum) || !Number.isFinite(itemIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Edit Agenda Item" />;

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
  const roles = ((memRes.data as Pick<TripMembershipRow, 'roles'> | null)?.roles ?? []) as string[];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) redirect('/admin');

  const admin = createAdminClient();

  // Fetch trip
  const tripRes = await admin
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  if (!tripRes.data) notFound();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'>;

  // Fetch agenda item — must belong to this trip
  const itemRes = await admin
    .from('agenda_items')
    .select('id, trip_id, title, start_time, end_time, location_text, notes, category')
    .eq('id', itemIdNum)
    .eq('trip_id', tripIdNum)
    .maybeSingle();
  if (!itemRes.data) notFound();
  const item = itemRes.data as Pick<
    AgendaItemRow,
    'id' | 'trip_id' | 'title' | 'start_time' | 'end_time' | 'location_text' | 'notes' | 'category'
  >;

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Edit Agenda Item</>}
          lead="Update the event details and optionally notify the group."
        />

        <EditAgendaItemForm
          tripId={tripIdNum}
          item={{
            id: item.id,
            title: item.title,
            startTime: item.start_time,
            endTime: item.end_time,
            locationText: item.location_text,
            notes: item.notes,
            category: item.category as 'travel' | 'meal' | 'play' | 'misc' | null,
          }}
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
