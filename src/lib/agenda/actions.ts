'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type {
  TripMembershipRow,
  TripRow,
  OrganizationRow,
} from '@/lib/db/types';

// ── Helper: check if current user is an admin of the trip ────────────────────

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
      myMem?.status === 'active' && (myMem.roles ?? []).includes('trip_admin');
    if (!isTripAdmin) return { ok: false, error: 'Not authorized.' };
  }

  return { ok: true, userId: user.id };
}

// ── claimCarpoolSeat ─────────────────────────────────────────────────────────

export async function claimCarpoolSeat(
  carpoolId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // Auth: use RLS client to get user identity
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Fetch carpool row to know trip_id and capacity
  const carpoolRes = await admin
    .from('carpools')
    .select('id, trip_id, capacity, driver_user_id')
    .eq('id', carpoolId)
    .maybeSingle();
  if (!carpoolRes.data) return { ok: false, error: 'Carpool not found.' };
  const carpool = carpoolRes.data as {
    id: number;
    trip_id: number;
    capacity: number;
    driver_user_id: string;
  };

  // Validate: current user is an active trip member
  const memRes = await admin
    .from('trip_memberships')
    .select('status')
    .eq('trip_id', carpool.trip_id)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (!memRes.data) return { ok: false, error: 'Not a trip member.' };

  // Validate: not the driver
  if (carpool.driver_user_id === user.id) {
    return { ok: false, error: 'You are the driver of this carpool.' };
  }

  // Validate: not already claimed
  const existingRes = await admin
    .from('carpool_passengers')
    .select('id')
    .eq('carpool_id', carpoolId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (existingRes.data) return { ok: false, error: 'Already claimed a seat.' };

  // Validate: capacity not full
  const countRes = await admin
    .from('carpool_passengers')
    .select('id')
    .eq('carpool_id', carpoolId);
  const currentCount = (countRes.data ?? []).length;
  if (currentCount >= carpool.capacity) {
    return { ok: false, error: 'Carpool is full.' };
  }

  // Insert passenger row
  const { error: insertError } = await admin.from('carpool_passengers').insert({
    carpool_id: carpoolId,
    user_id: user.id,
    status: 'claimed',
  });
  if (insertError) return { ok: false, error: insertError.message };

  // Audit log
  await admin.from('audit_log').insert({
    trip_id: carpool.trip_id,
    actor_user_id: user.id,
    action: 'carpool.seat_claimed',
    target_entity_type: 'carpool',
    target_entity_id: String(carpoolId),
    after_json: { user_id: user.id, carpool_id: carpoolId },
  });

  return { ok: true };
}

// ── unclaimCarpoolSeat ───────────────────────────────────────────────────────

export async function unclaimCarpoolSeat(
  carpoolId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Find the passenger row owned by the current user
  const passRes = await admin
    .from('carpool_passengers')
    .select('id, carpool_id')
    .eq('carpool_id', carpoolId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (!passRes.data) return { ok: false, error: 'No claimed seat found.' };

  // Fetch trip_id for audit log
  const carpoolRes = await admin
    .from('carpools')
    .select('trip_id')
    .eq('id', carpoolId)
    .maybeSingle();
  const tripId = (carpoolRes.data as { trip_id: number } | null)?.trip_id ?? null;

  // Delete the passenger row
  const { error: deleteError } = await admin
    .from('carpool_passengers')
    .delete()
    .eq('id', passRes.data.id)
    .eq('user_id', user.id); // belt-and-suspenders: only own row
  if (deleteError) return { ok: false, error: deleteError.message };

  // Audit log
  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'carpool.seat_unclaimed',
    target_entity_type: 'carpool',
    target_entity_id: String(carpoolId),
    before_json: { user_id: user.id, carpool_id: carpoolId },
  });

  return { ok: true };
}

// ── createAgendaItem ─────────────────────────────────────────────────────────

export type CreateAgendaItemInput = {
  dayDate: string;
  startTime: string | null;
  endTime: string | null;
  title: string;
  locationText: string | null;
  notes: string | null;
  category: 'travel' | 'meal' | 'play' | 'misc' | null;
  type: 'event' | 'carpool';
  // carpool-only fields
  driverUserId?: string;
  capacity?: number;
  fromLocation?: string | null;
  toLocation?: string | null;
};

export async function createAgendaItem(
  tripId: number,
  input: CreateAgendaItemInput,
): Promise<{ ok: true; itemId: number } | { ok: false; error: string }> {
  const authResult = await checkAdminAuth(tripId);
  if (!authResult.ok) return authResult;

  const admin = createAdminClient();

  // Insert agenda_item
  const itemInsert = {
    trip_id: tripId,
    day_date: input.dayDate,
    start_time: input.startTime ?? null,
    end_time: input.endTime ?? null,
    title: input.title,
    location_text: input.locationText ?? null,
    notes: input.notes ?? null,
    category: input.category ?? null,
    type: input.type,
  };
  const { data: itemData, error: itemError } = await admin
    .from('agenda_items')
    .insert(itemInsert)
    .select('id')
    .single();
  if (itemError || !itemData) {
    return { ok: false, error: itemError?.message ?? 'Failed to create agenda item.' };
  }
  const itemId = (itemData as { id: number }).id;

  // If carpool type, also insert into carpools
  if (input.type === 'carpool') {
    if (!input.driverUserId) return { ok: false, error: 'Driver required for carpool.' };
    if (!input.capacity || input.capacity < 1) return { ok: false, error: 'Capacity required for carpool.' };

    const { error: carpoolError } = await admin.from('carpools').insert({
      agenda_item_id: itemId,
      trip_id: tripId,
      driver_user_id: input.driverUserId,
      capacity: input.capacity,
      from_location: input.fromLocation ?? null,
      to_location: input.toLocation ?? null,
    });
    if (carpoolError) {
      // Best-effort cleanup of agenda item
      await admin.from('agenda_items').delete().eq('id', itemId);
      return { ok: false, error: carpoolError.message };
    }
  }

  // Audit log
  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: authResult.userId,
    action: 'agenda_item.created',
    target_entity_type: 'agenda_item',
    target_entity_id: String(itemId),
    after_json: itemInsert,
  });

  return { ok: true, itemId };
}

// ── deleteAgendaItem ─────────────────────────────────────────────────────────

export async function deleteAgendaItem(
  itemId: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // We need to find tripId first to check admin auth
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const itemRes = await admin
    .from('agenda_items')
    .select('id, trip_id')
    .eq('id', itemId)
    .maybeSingle();
  if (!itemRes.data) return { ok: false, error: 'Agenda item not found.' };
  const item = itemRes.data as { id: number; trip_id: number };

  const authResult = await checkAdminAuth(item.trip_id);
  if (!authResult.ok) return authResult;

  const { error: deleteError } = await admin
    .from('agenda_items')
    .delete()
    .eq('id', itemId);
  if (deleteError) return { ok: false, error: deleteError.message };

  await admin.from('audit_log').insert({
    trip_id: item.trip_id,
    actor_user_id: authResult.userId,
    action: 'agenda_item.deleted',
    target_entity_type: 'agenda_item',
    target_entity_id: String(itemId),
    before_json: { id: itemId },
  });

  return { ok: true };
}
