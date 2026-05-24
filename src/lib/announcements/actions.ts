'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type { TripMembershipRow } from '@/lib/db/types';
import { notifyTripMembers } from '@/lib/notifications/engine';

// ── Auth helpers ──────────────────────────────────────────────────────────────

type CallerMembership = Pick<TripMembershipRow, 'roles' | 'status' | 'is_captain'>;

async function getCallerMembership(
  tripId: number,
  userId: string,
): Promise<CallerMembership | null> {
  const admin = createAdminClient();
  const res = await admin
    .from('trip_memberships')
    .select('roles, status, is_captain')
    .eq('trip_id', tripId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  return res.data as CallerMembership | null;
}

function isAdminRole(mem: CallerMembership): boolean {
  return (mem.roles as string[] ?? []).some(
    (r) => r === 'trip_admin' || r === 'super_admin',
  );
}

function canComposeMem(mem: CallerMembership): boolean {
  return isAdminRole(mem) || mem.is_captain;
}

// ── createAnnouncement ────────────────────────────────────────────────────────

export type CreateAnnouncementInput = {
  body: string;
  kind: string;
  targetTeam: string | undefined;
  urgency: string | undefined;
  pinned: boolean | undefined;
};

export async function createAnnouncement(
  tripId: number,
  input: CreateAnnouncementInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem) return { ok: false, error: 'Not a member of this trip.' };
  if (!canComposeMem(mem)) return { ok: false, error: 'Not authorized to post announcements.' };

  const admin = createAdminClient();

  const { data: inserted, error } = await admin
    .from('announcements')
    .insert({
      trip_id: tripId,
      author_user_id: user.id,
      body: input.body.trim(),
      kind: input.kind,
      target_team: input.targetTeam ?? null,
      urgency: input.urgency ?? 'normal',
      pinned: input.pinned ?? false,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  // Audit log
  await admin.from('audit_log').insert({
    action: 'announcement.created',
    actor_user_id: user.id,
    target_entity_type: 'announcement',
    target_entity_id: String(inserted.id),
    trip_id: tripId,
    after_json: {
      id: inserted.id,
      kind: input.kind,
      urgency: input.urgency ?? 'normal',
      pinned: input.pinned ?? false,
      target_team: input.targetTeam ?? null,
    },
  });

  // Fire push/SMS notifications for urgent announcements (Tier 1)
  // Normal announcements get Tier 2 (push only)
  const tier = input.urgency === 'urgent' ? 1 : 2;
  void notifyTripMembers({
    tripId,
    tier,
    eventType: 'announcement',
    payload: {
      title: tier === 1 ? '🚨 Urgent — Fairway' : 'Fairway',
      body: input.body.trim().slice(0, 160),
      url: `/trips/${tripId}/announcements`,
    },
    excludeUserId: user.id,
  });

  return { ok: true };
}

// ── scheduleAnnouncement ──────────────────────────────────────────────────────

export type ScheduleAnnouncementInput = {
  body: string;
  urgency: string | undefined;
  targetTeam: string | undefined;
  scheduledFor: string; // ISO timestamp
};

export async function scheduleAnnouncement(
  tripId: number,
  input: ScheduleAnnouncementInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem) return { ok: false, error: 'Not a member of this trip.' };
  if (!canComposeMem(mem)) return { ok: false, error: 'Not authorized to schedule announcements.' };

  const admin = createAdminClient();

  const { data: inserted, error } = await admin
    .from('scheduled_announcements')
    .insert({
      trip_id: tripId,
      author_user_id: user.id,
      body: input.body.trim(),
      urgency: input.urgency ?? 'normal',
      target_team: input.targetTeam ?? null,
      scheduled_for: input.scheduledFor,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'announcement.scheduled',
    actor_user_id: user.id,
    target_entity_type: 'scheduled_announcement',
    target_entity_id: String(inserted.id),
    trip_id: tripId,
    after_json: {
      id: inserted.id,
      scheduled_for: input.scheduledFor,
      urgency: input.urgency ?? 'normal',
      target_team: input.targetTeam ?? null,
    },
  });

  return { ok: true };
}

// ── cancelScheduledAnnouncement ───────────────────────────────────────────────

export async function cancelScheduledAnnouncement(
  id: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Fetch the scheduled announcement to check ownership / trip membership
  const { data: row } = await admin
    .from('scheduled_announcements')
    .select('id, trip_id, author_user_id')
    .eq('id', id)
    .maybeSingle();

  if (!row) return { ok: false, error: 'Scheduled announcement not found.' };

  const mem = await getCallerMembership(row.trip_id, user.id);
  if (!mem) return { ok: false, error: 'Not a member of this trip.' };

  const isAuthor = row.author_user_id === user.id;
  if (!isAuthor && !isAdminRole(mem)) {
    return { ok: false, error: 'Not authorized.' };
  }

  const { error } = await admin
    .from('scheduled_announcements')
    .update({ cancelled_at: new Date().toISOString() })
    .eq('id', id);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'announcement.cancelled',
    actor_user_id: user.id,
    target_entity_type: 'scheduled_announcement',
    target_entity_id: String(id),
    trip_id: row.trip_id,
    after_json: { id, cancelled_at: new Date().toISOString() },
  });

  return { ok: true };
}

// ── pinAnnouncement ───────────────────────────────────────────────────────────

export async function pinAnnouncement(
  id: number,
  pinned: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { data: row } = await admin
    .from('announcements')
    .select('id, trip_id')
    .eq('id', id)
    .maybeSingle();

  if (!row) return { ok: false, error: 'Announcement not found.' };

  const mem = await getCallerMembership(row.trip_id, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  const { error } = await admin
    .from('announcements')
    .update({ pinned })
    .eq('id', id);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: pinned ? 'announcement.pinned' : 'announcement.unpinned',
    actor_user_id: user.id,
    target_entity_type: 'announcement',
    target_entity_id: String(id),
    trip_id: row.trip_id,
    after_json: { id, pinned },
  });

  return { ok: true };
}

// ── deleteAnnouncement ────────────────────────────────────────────────────────

export async function deleteAnnouncement(
  id: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { data: row } = await admin
    .from('announcements')
    .select('id, trip_id')
    .eq('id', id)
    .maybeSingle();

  if (!row) return { ok: false, error: 'Announcement not found.' };

  const mem = await getCallerMembership(row.trip_id, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  const { error } = await admin
    .from('announcements')
    .delete()
    .eq('id', id);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'announcement.deleted',
    actor_user_id: user.id,
    target_entity_type: 'announcement',
    target_entity_id: String(id),
    trip_id: row.trip_id,
    after_json: { id, deleted: true },
  });

  return { ok: true };
}

// ── createTemplate ────────────────────────────────────────────────────────────

export type CreateTemplateInput = {
  name: string;
  body: string;
};

export async function createTemplate(
  tripId: number,
  input: CreateTemplateInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  const admin = createAdminClient();

  // Find current max sort_order for this trip's templates
  const { data: existing } = await admin
    .from('announcement_templates')
    .select('sort_order')
    .eq('trip_id', tripId)
    .order('sort_order', { ascending: false })
    .limit(1);

  const nextSortOrder = ((existing?.[0]?.sort_order) ?? 0) + 1;

  const { data: inserted, error } = await admin
    .from('announcement_templates')
    .insert({
      trip_id: tripId,
      name: input.name.trim(),
      body: input.body.trim(),
      sort_order: nextSortOrder,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'announcement_template.created',
    actor_user_id: user.id,
    target_entity_type: 'announcement_template',
    target_entity_id: String(inserted.id),
    trip_id: tripId,
    after_json: { id: inserted.id, name: input.name, trip_id: tripId },
  });

  return { ok: true };
}

// ── deleteTemplate ────────────────────────────────────────────────────────────

export async function deleteTemplate(
  id: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { data: row } = await admin
    .from('announcement_templates')
    .select('id, trip_id')
    .eq('id', id)
    .maybeSingle();

  if (!row) return { ok: false, error: 'Template not found.' };
  if (row.trip_id === null) return { ok: false, error: 'Cannot delete a global template.' };

  const mem = await getCallerMembership(row.trip_id, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  const { error } = await admin
    .from('announcement_templates')
    .delete()
    .eq('id', id);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'announcement_template.deleted',
    actor_user_id: user.id,
    target_entity_type: 'announcement_template',
    target_entity_id: String(id),
    trip_id: row.trip_id,
    after_json: { id, deleted: true },
  });

  return { ok: true };
}
