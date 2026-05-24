'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type { TripMembershipRow } from '@/lib/db/types';
import { sendNotification } from '@/lib/notifications/engine';

// ── Auth helpers ──────────────────────────────────────────────────────────────

type CallerMembership = Pick<TripMembershipRow, 'roles' | 'status'>;

async function getCallerMembership(
  tripId: number,
  userId: string,
): Promise<CallerMembership | null> {
  const admin = createAdminClient();
  const res = await admin
    .from('trip_memberships')
    .select('roles, status')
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

// ── addLineItem ───────────────────────────────────────────────────────────────

export type AddLineItemInput = {
  description: string;
  amountCents: number;
  type: 'debit' | 'credit';
};

export async function addLineItem(
  tripId: number,
  userId: string,
  input: AddLineItemInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  if (input.amountCents <= 0) return { ok: false, error: 'Amount must be a positive integer (cents).' };

  const admin = createAdminClient();

  const { data: inserted, error } = await admin
    .from('balance_line_items')
    .insert({
      trip_id: tripId,
      user_id: userId,
      description: input.description.trim(),
      amount_cents: input.amountCents,
      type: input.type,
      status: 'open',
      created_by: user.id,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'balance_line_item.created',
    actor_user_id: user.id,
    target_entity_type: 'balance_line_item',
    target_entity_id: String(inserted.id),
    trip_id: tripId,
    after_json: {
      id: inserted.id,
      user_id: userId,
      description: input.description,
      amount_cents: input.amountCents,
      type: input.type,
    },
  });

  return { ok: true };
}

// ── markPaid ──────────────────────────────────────────────────────────────────

export async function markPaid(
  lineItemId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { data: row } = await admin
    .from('balance_line_items')
    .select('id, trip_id, user_id, status')
    .eq('id', lineItemId)
    .maybeSingle();

  if (!row) return { ok: false, error: 'Line item not found.' };

  const mem = await getCallerMembership(row.trip_id, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  const now = new Date().toISOString();

  const { error } = await admin
    .from('balance_line_items')
    .update({ status: 'paid', paid_at: now, paid_by: user.id })
    .eq('id', lineItemId);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'balance_line_item.paid',
    actor_user_id: user.id,
    target_entity_type: 'balance_line_item',
    target_entity_id: String(lineItemId),
    trip_id: row.trip_id,
    after_json: { id: lineItemId, status: 'paid', paid_at: now, paid_by: user.id },
  });

  return { ok: true };
}

// ── markUnpaid ────────────────────────────────────────────────────────────────

export async function markUnpaid(
  lineItemId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { data: row } = await admin
    .from('balance_line_items')
    .select('id, trip_id')
    .eq('id', lineItemId)
    .maybeSingle();

  if (!row) return { ok: false, error: 'Line item not found.' };

  const mem = await getCallerMembership(row.trip_id, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  const { error } = await admin
    .from('balance_line_items')
    .update({ status: 'open', paid_at: null, paid_by: null })
    .eq('id', lineItemId);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'balance_line_item.unpaid',
    actor_user_id: user.id,
    target_entity_type: 'balance_line_item',
    target_entity_id: String(lineItemId),
    trip_id: row.trip_id,
    after_json: { id: lineItemId, status: 'open' },
  });

  return { ok: true };
}

// ── deleteLineItem ────────────────────────────────────────────────────────────

export async function deleteLineItem(
  lineItemId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { data: row } = await admin
    .from('balance_line_items')
    .select('id, trip_id')
    .eq('id', lineItemId)
    .maybeSingle();

  if (!row) return { ok: false, error: 'Line item not found.' };

  const mem = await getCallerMembership(row.trip_id, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  const { error } = await admin
    .from('balance_line_items')
    .delete()
    .eq('id', lineItemId);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'balance_line_item.deleted',
    actor_user_id: user.id,
    target_entity_type: 'balance_line_item',
    target_entity_id: String(lineItemId),
    trip_id: row.trip_id,
    after_json: { id: lineItemId, deleted: true },
  });

  return { ok: true };
}

// ── sendReminder ──────────────────────────────────────────────────────────────

export async function sendReminder(
  tripId: number,
  toUserIds: string[],
  messageBody: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  if (toUserIds.length === 0) return { ok: false, error: 'No recipients specified.' };
  if (!messageBody.trim()) return { ok: false, error: 'Message body cannot be empty.' };

  const admin = createAdminClient();

  const { data: inserted, error } = await admin
    .from('payment_reminders')
    .insert({
      trip_id: tripId,
      sent_by: user.id,
      sent_to_user_ids: toUserIds,
      message_body: messageBody.trim(),
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'payment_reminder.sent',
    actor_user_id: user.id,
    target_entity_type: 'payment_reminder',
    target_entity_id: String(inserted.id),
    trip_id: tripId,
    after_json: {
      id: inserted.id,
      sent_to_user_ids: toUserIds,
      message_body: messageBody.trim(),
    },
  });

  // Fire Tier 2 notifications (in-app + push) to all recipients
  void sendNotification({
    tripId,
    userIds: toUserIds,
    tier: 2,
    eventType: 'payment_reminder',
    payload: {
      title: 'Fairway — Payment Reminder',
      body: messageBody.trim().slice(0, 160),
      url: `/trips/${tripId}/balance`,
    },
  });

  return { ok: true };
}

// ── exportLedgerCSV ───────────────────────────────────────────────────────────

export async function exportLedgerCSV(
  tripId: number,
): Promise<{ ok: true; csv: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const mem = await getCallerMembership(tripId, user.id);
  if (!mem || !isAdminRole(mem)) return { ok: false, error: 'Admin only.' };

  const admin = createAdminClient();

  const itemsRes = await admin
    .from('balance_line_items')
    .select('id, user_id, description, amount_cents, type, status, paid_at, created_at')
    .eq('trip_id', tripId)
    .order('created_at', { ascending: true });

  if (itemsRes.error) return { ok: false, error: itemsRes.error.message };
  const items = itemsRes.data ?? [];

  // Load user names
  const userIds = [...new Set(items.map((i) => i.user_id))];
  const profilesRes = await admin
    .from('user_profiles')
    .select('user_id, name')
    .in('user_id', userIds);
  const nameMap = new Map<string, string>();
  for (const p of profilesRes.data ?? []) nameMap.set(p.user_id, p.name);

  function escapeCsv(val: string): string {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  }

  const header = 'id,player_name,description,amount,type,status,paid_at,created_at';
  const rows = items.map((item) => {
    const name = nameMap.get(item.user_id) ?? item.user_id;
    const amount = (item.amount_cents / 100).toFixed(2);
    return [
      String(item.id),
      escapeCsv(name),
      escapeCsv(item.description),
      escapeCsv(amount),
      item.type,
      item.status,
      escapeCsv(item.paid_at ?? ''),
      escapeCsv(item.created_at ?? ''),
    ].join(',');
  });

  const csv = [header, ...rows].join('\n');
  return { ok: true, csv };
}

// ── rollForwardBalances ───────────────────────────────────────────────────────

export async function rollForwardBalances(
  fromTripId: number,
  toTripId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  // Verify admin on BOTH trips
  const [fromMem, toMem] = await Promise.all([
    getCallerMembership(fromTripId, user.id),
    getCallerMembership(toTripId, user.id),
  ]);

  if (!fromMem || !isAdminRole(fromMem)) return { ok: false, error: 'Admin access required on source trip.' };
  if (!toMem || !isAdminRole(toMem)) return { ok: false, error: 'Admin access required on destination trip.' };

  const admin = createAdminClient();

  // Fetch open line items from source trip
  const { data: openItems, error: fetchError } = await admin
    .from('balance_line_items')
    .select('user_id, description, amount_cents, type')
    .eq('trip_id', fromTripId)
    .eq('status', 'open');

  if (fetchError) return { ok: false, error: fetchError.message };
  if (!openItems || openItems.length === 0) return { ok: false, error: 'No open items to roll forward.' };

  const newItems = openItems.map((item) => ({
    trip_id: toTripId,
    user_id: item.user_id,
    description: item.description,
    amount_cents: item.amount_cents,
    type: item.type as 'debit' | 'credit',
    status: 'open' as const,
    rolled_forward_from_trip_id: fromTripId,
    created_by: user.id,
  }));

  const { error: insertError } = await admin
    .from('balance_line_items')
    .insert(newItems);

  if (insertError) return { ok: false, error: insertError.message };

  await admin.from('audit_log').insert({
    action: 'balance.rolled_forward',
    actor_user_id: user.id,
    target_entity_type: 'balance_line_items',
    target_entity_id: String(toTripId),
    trip_id: toTripId,
    after_json: {
      from_trip_id: fromTripId,
      to_trip_id: toTripId,
      items_copied: openItems.length,
    },
  });

  return { ok: true };
}
