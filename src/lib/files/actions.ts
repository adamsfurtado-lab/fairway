'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import { notifyTripMembers } from '@/lib/notifications/engine';
import type { TripMembershipRow, OrganizationRow, TripRow } from '@/lib/db/types';

const BUCKET = 'trip-files';

// ── Helper: admin auth check ─────────────────────────────────────────────────

async function checkAdminAuth(tripId: number): Promise<
  | { ok: true; userId: string }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const tripRes = await admin
    .from('trips')
    .select('id, org_id')
    .eq('id', tripId)
    .maybeSingle();
  if (!tripRes.data) return { ok: false, error: 'Trip not found.' };
  const trip = tripRes.data as Pick<TripRow, 'id' | 'org_id'>;

  const orgRes = await admin
    .from('organizations')
    .select('super_admin_user_id')
    .eq('id', trip.org_id)
    .maybeSingle();
  const org = orgRes.data as Pick<OrganizationRow, 'super_admin_user_id'> | null;
  const isSuperAdmin = org?.super_admin_user_id === user.id;

  if (!isSuperAdmin) {
    const myMemRes = await admin
      .from('trip_memberships')
      .select('roles, status')
      .eq('trip_id', tripId)
      .eq('user_id', user.id)
      .maybeSingle();
    const myMem = myMemRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null;
    const isTripAdmin =
      myMem?.status === 'active' && ((myMem.roles ?? []) as string[]).includes('trip_admin');
    if (!isTripAdmin) return { ok: false, error: 'Not authorized.' };
  }

  return { ok: true, userId: user.id };
}

// ── createCategory ───────────────────────────────────────────────────────────

export async function createCategory(
  tripId: number,
  name: string,
): Promise<{ ok: true; categoryId: number } | { ok: false; error: string }> {
  const auth = await checkAdminAuth(tripId);
  if (!auth.ok) return auth;

  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: 'Category name must not be empty.' };

  const admin = createAdminClient();

  // Determine sort_order (append to end)
  const countRes = await admin
    .from('file_categories')
    .select('id', { count: 'exact', head: true })
    .eq('trip_id', tripId);
  const sortOrder = (countRes.count ?? 0) as number;

  const { data, error } = await admin
    .from('file_categories')
    .insert({ trip_id: tripId, name: trimmed, sort_order: sortOrder })
    .select('id')
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? 'Failed to create category.' };
  }

  const categoryId = (data as { id: number }).id;

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: auth.userId,
    action: 'file_category.created',
    target_entity_type: 'file_category',
    target_entity_id: String(categoryId),
    after_json: { name: trimmed, sort_order: sortOrder },
  });

  return { ok: true, categoryId };
}

// ── deleteCategory ───────────────────────────────────────────────────────────

export async function deleteCategory(
  id: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const catRes = await admin
    .from('file_categories')
    .select('id, trip_id, name')
    .eq('id', id)
    .maybeSingle();
  if (!catRes.data) return { ok: false, error: 'Category not found.' };
  const cat = catRes.data as { id: number; trip_id: number; name: string };

  const auth = await checkAdminAuth(cat.trip_id);
  if (!auth.ok) return auth;

  // Block if files exist in this category
  const filesRes = await admin
    .from('files')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', id);
  if ((filesRes.count ?? 0) > 0) {
    return {
      ok: false,
      error: 'Cannot delete a category that still contains files. Remove or reassign the files first.',
    };
  }

  const { error } = await admin.from('file_categories').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    trip_id: cat.trip_id,
    actor_user_id: auth.userId,
    action: 'file_category.deleted',
    target_entity_type: 'file_category',
    target_entity_id: String(id),
    before_json: { name: cat.name },
  });

  return { ok: true };
}

// ── deleteFile ───────────────────────────────────────────────────────────────

export async function deleteFile(
  id: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const fileRes = await admin
    .from('files')
    .select('id, trip_id, name, storage_url')
    .eq('id', id)
    .maybeSingle();
  if (!fileRes.data) return { ok: false, error: 'File not found.' };
  const file = fileRes.data as { id: number; trip_id: number; name: string; storage_url: string };

  const auth = await checkAdminAuth(file.trip_id);
  if (!auth.ok) return auth;

  // Delete from storage
  const { error: storageError } = await admin.storage
    .from(BUCKET)
    .remove([file.storage_url]);
  if (storageError) {
    // Log but do not block the DB delete — the object may already be gone
    console.error('Storage delete error:', storageError.message);
  }

  // Delete DB row
  const { error: dbError } = await admin.from('files').delete().eq('id', id);
  if (dbError) return { ok: false, error: dbError.message };

  await admin.from('audit_log').insert({
    trip_id: file.trip_id,
    actor_user_id: auth.userId,
    action: 'file.deleted',
    target_entity_type: 'file',
    target_entity_id: String(id),
    before_json: { name: file.name, storage_url: file.storage_url },
  });

  return { ok: true };
}

// ── updateAgendaItem ─────────────────────────────────────────────────────────

export type UpdateAgendaItemInput = {
  title: string;
  startTime: string | null;
  endTime: string | null;
  locationText: string | null;
  notes: string | null;
  category: 'travel' | 'meal' | 'play' | 'misc' | null;
};

export async function updateAgendaItem(
  id: number,
  input: UpdateAgendaItemInput,
  notifyGroup: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Fetch existing item to get trip_id
  const itemRes = await admin
    .from('agenda_items')
    .select('id, trip_id, title')
    .eq('id', id)
    .maybeSingle();
  if (!itemRes.data) return { ok: false, error: 'Agenda item not found.' };
  const existing = itemRes.data as { id: number; trip_id: number; title: string };

  const auth = await checkAdminAuth(existing.trip_id);
  if (!auth.ok) return auth;

  const patch = {
    title: input.title.trim(),
    start_time: input.startTime ?? null,
    end_time: input.endTime ?? null,
    location_text: input.locationText ?? null,
    notes: input.notes ?? null,
    category: input.category ?? null,
  };

  const { error: updateError } = await admin
    .from('agenda_items')
    .update(patch)
    .eq('id', id);
  if (updateError) return { ok: false, error: updateError.message };

  await admin.from('audit_log').insert({
    trip_id: existing.trip_id,
    actor_user_id: auth.userId,
    action: 'agenda_item.updated',
    target_entity_type: 'agenda_item',
    target_entity_id: String(id),
    after_json: patch,
  });

  // Tier 3 notification to trip members if requested
  if (notifyGroup) {
    await notifyTripMembers({
      tripId: existing.trip_id,
      tier: 3,
      eventType: 'agenda_item.updated',
      payload: {
        title: 'Schedule update',
        body: `"${patch.title}" has been updated on the trip schedule.`,
        url: `/trips/${existing.trip_id}/schedule`,
      },
      excludeUserId: auth.userId,
    });
  }

  return { ok: true };
}
