import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import type { AnnouncementTemplateRow, TripRow } from '@/lib/db/types';
import { AdminTemplatesClient } from './AdminTemplatesClient';

export type TemplateRow = {
  id: number;
  name: string;
  body: string;
  sort_order: number;
};

export default async function AdminAnnouncementsPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Announcement Templates" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // Must be trip admin
  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  const roles = (memRes.data?.roles as string[] | null) ?? [];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) redirect('/admin');

  const adminDb = createAdminClient();

  // Load trip
  const tripRes = await adminDb
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'> | null;
  if (!trip) notFound();

  // Load trip-specific templates only (trip_id = this trip)
  const tplRes = await adminDb
    .from('announcement_templates')
    .select('id, name, body, sort_order')
    .eq('trip_id', tripIdNum)
    .order('sort_order', { ascending: true });

  const templates: TemplateRow[] = ((tplRes.data ?? []) as Pick<
    AnnouncementTemplateRow,
    'id' | 'name' | 'body' | 'sort_order'
  >[]).map((t) => ({
    id: t.id,
    name: t.name,
    body: t.body,
    sort_order: t.sort_order,
  }));

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Announcement Templates</>}
          lead="Trip-specific templates that appear in the compose modal for quick posting."
        />

        <AdminTemplatesClient tripId={tripIdNum} initialTemplates={templates} />

        <a href={`/admin/trips/${tripId}`} className="label text-aqua hover:text-gold">
          ← BACK TO TRIP ADMIN
        </a>
      </div>
    </Panel>
  );
}
