import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import type { TripRow, TripMembershipRow, FileCategoryRow, FileRow, UserProfileRow } from '@/lib/db/types';
import { FileList } from './FileList';

export type FileItem = {
  id: number;
  name: string;
  contentType: string;
  sizeBytes: number;
  storageUrl: string;
  uploaderName: string;
  createdAt: string;
};

export default async function CategoryFilesPage({
  params,
}: {
  params: Promise<{ tripId: string; categoryId: string }>;
}) {
  const { tripId, categoryId } = await params;
  const tripIdNum = Number(tripId);
  const categoryIdNum = Number(categoryId);
  if (!Number.isFinite(tripIdNum) || !Number.isFinite(categoryIdNum)) notFound();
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

  // Fetch category — validate belongs to this trip
  const catRes = await admin
    .from('file_categories')
    .select('id, name, trip_id')
    .eq('id', categoryIdNum)
    .eq('trip_id', tripIdNum)
    .maybeSingle();
  if (!catRes.data) notFound();
  const cat = catRes.data as Pick<FileCategoryRow, 'id' | 'name'>;

  // Fetch files in this category
  const filesRes = await admin
    .from('files')
    .select('id, name, content_type, size_bytes, storage_url, uploaded_by, created_at')
    .eq('category_id', categoryIdNum)
    .order('created_at', { ascending: false });
  const rawFiles = (filesRes.data ?? []) as Pick<
    FileRow,
    'id' | 'name' | 'content_type' | 'size_bytes' | 'storage_url' | 'uploaded_by' | 'created_at'
  >[];

  // Resolve uploader names
  const uploaderIds = [...new Set(rawFiles.map((f) => f.uploaded_by))];
  let profileMap = new Map<string, string>();
  if (uploaderIds.length > 0) {
    const profilesRes = await admin
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', uploaderIds);
    profileMap = new Map(
      ((profilesRes.data ?? []) as Pick<UserProfileRow, 'user_id' | 'name'>[]).map((p) => [
        p.user_id,
        p.name,
      ]),
    );
  }

  // Build signed URLs (1-hour expiry) for each file
  const files: FileItem[] = [];
  for (const f of rawFiles) {
    const { data: signedData } = await admin.storage
      .from('trip-files')
      .createSignedUrl(f.storage_url, 3600);

    files.push({
      id: f.id,
      name: f.name,
      contentType: f.content_type,
      sizeBytes: f.size_bytes,
      storageUrl: signedData?.signedUrl ?? '#',
      uploaderName: profileMap.get(f.uploaded_by) ?? 'Unknown',
      createdAt: f.created_at ?? new Date().toISOString(),
    });
  }

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`${trip.name.toUpperCase()} ${trip.year} / FILES / ${cat.name.toUpperCase()}`}
          title={<>{cat.name}</>}
          lead="Files uploaded to this category."
        />

        <FileList
          tripId={tripIdNum}
          categoryId={categoryIdNum}
          files={files}
          isAdmin={isAdmin}
        />

        <a
          href={`/trips/${tripIdNum}/files`}
          className="label text-aqua hover:text-gold transition-colors text-sm"
        >
          ← BACK TO FILES
        </a>
      </div>
    </Panel>
  );
}
