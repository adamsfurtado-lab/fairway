import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import type { TripRow, TripMembershipRow, FileCategoryRow } from '@/lib/db/types';
import { FileCategoryGrid } from './FileCategoryGrid';

type CategoryWithCount = {
  id: number;
  name: string;
  sortOrder: number;
  fileCount: number;
};

export default async function FilesPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Files" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // Membership check
  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (!memRes.data) redirect('/');

  const membership = memRes.data as Pick<TripMembershipRow, 'roles' | 'status'>;
  const roles = (membership.roles ?? []) as string[];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');

  const admin = createAdminClient();

  // Fetch trip
  const tripRes = await admin
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  if (!tripRes.data) notFound();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'>;

  // Fetch file categories
  const catsRes = await admin
    .from('file_categories')
    .select('id, name, sort_order')
    .eq('trip_id', tripIdNum)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true });
  const cats = (catsRes.data ?? []) as Pick<FileCategoryRow, 'id' | 'name' | 'sort_order'>[];

  // Fetch file counts per category
  let categories: CategoryWithCount[] = [];
  if (cats.length > 0) {
    const catIds = cats.map((c) => c.id);
    const filesRes = await admin
      .from('files')
      .select('category_id')
      .eq('trip_id', tripIdNum)
      .in('category_id', catIds);

    const countMap = new Map<number, number>();
    for (const f of filesRes.data ?? []) {
      const cid = (f as { category_id: number | null }).category_id;
      if (cid !== null) {
        countMap.set(cid, (countMap.get(cid) ?? 0) + 1);
      }
    }

    categories = cats.map((c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sort_order,
      fileCount: countMap.get(c.id) ?? 0,
    }));
  }

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`${trip.name.toUpperCase()} ${trip.year} / FILES`}
          title={<>Trip Files</>}
          lead="Documents, scorecards, and resources for the trip."
        />

        <FileCategoryGrid
          tripId={tripIdNum}
          categories={categories}
          isAdmin={isAdmin}
        />
      </div>
    </Panel>
  );
}
