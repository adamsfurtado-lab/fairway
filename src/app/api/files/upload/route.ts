import { NextRequest, NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/db/server';
import type { TripMembershipRow } from '@/lib/db/types';

// POST /api/files/upload — multipart form upload.
// Auth: caller must be a trip admin.
// Body: FormData with:
//   tripId     (string, coerces to number)
//   categoryId (string|"", coerces to number|null)
//   name       (string — display name for the file)
//   file       (File blob)
// Storage bucket: 'trip-files' (private, must exist in Supabase dashboard).
// Returns: { ok: true, fileId: number } | { ok: false, error: string }

const BUCKET = 'trip-files';

export async function POST(req: NextRequest) {
  // ── Auth: verify session ────────────────────────────────────────────────────
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Not signed in.' }, { status: 401 });
  }

  // ── Parse multipart body ────────────────────────────────────────────────────
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid form data.' }, { status: 400 });
  }

  const tripIdRaw = formData.get('tripId');
  const categoryIdRaw = formData.get('categoryId');
  const nameRaw = formData.get('name');
  const fileRaw = formData.get('file');

  if (!tripIdRaw || !nameRaw || !fileRaw) {
    return NextResponse.json(
      { ok: false, error: 'Missing required fields: tripId, name, file.' },
      { status: 400 },
    );
  }

  const tripId = Number(tripIdRaw);
  if (!Number.isFinite(tripId) || tripId <= 0) {
    return NextResponse.json({ ok: false, error: 'Invalid tripId.' }, { status: 400 });
  }

  const categoryId =
    categoryIdRaw && String(categoryIdRaw).trim() !== ''
      ? Number(categoryIdRaw)
      : null;

  const displayName = String(nameRaw).trim();
  if (!displayName) {
    return NextResponse.json({ ok: false, error: 'File name must not be empty.' }, { status: 400 });
  }

  if (!(fileRaw instanceof File)) {
    return NextResponse.json({ ok: false, error: 'file field must be a File.' }, { status: 400 });
  }

  const file = fileRaw as File;

  // ── Admin guard ─────────────────────────────────────────────────────────────
  const adminDb = createAdminClient();

  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  const roles: string[] = ((memRes.data as Pick<TripMembershipRow, 'roles'> | null)?.roles ?? []) as string[];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) {
    return NextResponse.json({ ok: false, error: 'Admin access required.' }, { status: 403 });
  }

  // ── Validate categoryId belongs to this trip ───────────────────────────────
  if (categoryId !== null) {
    const catRes = await adminDb
      .from('file_categories')
      .select('id')
      .eq('id', categoryId)
      .eq('trip_id', tripId)
      .maybeSingle();
    if (!catRes.data) {
      return NextResponse.json(
        { ok: false, error: 'Category not found in this trip.' },
        { status: 400 },
      );
    }
  }

  // ── Upload to Supabase Storage ───────────────────────────────────────────────
  const ext = file.name.split('.').pop() ?? 'bin';
  const storageKey = `${tripId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

  const fileArrayBuffer = await file.arrayBuffer();
  const fileBuffer = Buffer.from(fileArrayBuffer);

  const { error: uploadError } = await adminDb.storage
    .from(BUCKET)
    .upload(storageKey, fileBuffer, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { ok: false, error: `Storage upload failed: ${uploadError.message}` },
      { status: 500 },
    );
  }

  // The storage URL is the canonical path within the bucket.
  // Signed URLs are generated at read-time; we store the bucket key only.
  const storageUrl = storageKey;

  // ── Insert DB row ────────────────────────────────────────────────────────────
  const insertData = {
    trip_id: tripId,
    category_id: categoryId ?? null,
    name: displayName,
    storage_url: storageUrl,
    content_type: file.type || 'application/octet-stream',
    size_bytes: file.size,
    uploaded_by: user.id,
  };

  const { data: inserted, error: insertError } = await adminDb
    .from('files')
    .insert(insertData)
    .select('id')
    .single();

  if (insertError || !inserted) {
    // Best-effort: clean up the storage object if DB insert fails.
    await adminDb.storage.from(BUCKET).remove([storageKey]);
    return NextResponse.json(
      { ok: false, error: insertError?.message ?? 'DB insert failed.' },
      { status: 500 },
    );
  }

  const fileId = (inserted as { id: number }).id;

  // ── Audit log ────────────────────────────────────────────────────────────────
  await adminDb.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'file.uploaded',
    target_entity_type: 'file',
    target_entity_id: String(fileId),
    after_json: {
      name: displayName,
      category_id: categoryId,
      storage_url: storageUrl,
      size_bytes: file.size,
    },
  });

  return NextResponse.json({ ok: true, fileId });
}
