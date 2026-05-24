'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type { TripMembershipRow, SessionRow, FormatGroupRow } from '@/lib/db/types';

// ── Format helpers ────────────────────────────────────────────────────────────

type Format = 'best_ball' | 'singles' | 'foursomes' | 'scramble_2' | 'scramble_4';

const PLAYERS_PER_SIDE: Record<Format, number> = {
  singles: 1,
  best_ball: 2,
  foursomes: 2,
  scramble_2: 2,
  scramble_4: 4,
};

function calcPointValue(format: Format, holes: 9 | 18): number {
  return PLAYERS_PER_SIDE[format] * (holes / 9);
}

// ── Auth helper ───────────────────────────────────────────────────────────────

async function requireTripAdmin(
  tripId: number,
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  const roles: string[] = ((memRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null)?.roles ?? []) as string[];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) return { ok: false, error: 'Not authorized.' };

  return { ok: true, userId: user.id };
}

// ── createSession ─────────────────────────────────────────────────────────────

export type CreateSessionInput = {
  name: string;
  sessionDate: string; // YYYY-MM-DD
  courseId: number;
  startType: 'sequential' | 'shotgun';
  holesPlayed: 'all_18' | 'front_9' | 'back_9';
  startTime: string | null; // HH:MM or null
  sortOrder: number;
};

export type CreateSessionResult =
  | { ok: true; sessionId: number }
  | { ok: false; error: string };

export async function createSession(
  tripId: number,
  input: CreateSessionInput,
): Promise<CreateSessionResult> {
  const auth = await requireTripAdmin(tripId);
  if (!auth.ok) return auth;

  const admin = createAdminClient();

  const { data, error } = await admin
    .from('sessions')
    .insert({
      trip_id: tripId,
      name: input.name.trim(),
      session_date: input.sessionDate,
      course_id: input.courseId,
      start_type: input.startType,
      holes_played: input.holesPlayed,
      start_time: input.startTime ?? null,
      sort_order: input.sortOrder,
    })
    .select('id')
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? 'Failed to create session.' };
  }

  const sessionId = (data as Pick<SessionRow, 'id'>).id;

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: auth.userId,
    action: 'session.created',
    target_entity_type: 'session',
    target_entity_id: String(sessionId),
    after_json: { ...input, tripId },
  });

  return { ok: true, sessionId };
}

// ── addFormatGroup ────────────────────────────────────────────────────────────

export type AddFormatGroupInput = {
  format: Format;
  holes: 9 | 18;
  sortOrder: number;
};

export type AddFormatGroupResult =
  | { ok: true; formatGroupId: number }
  | { ok: false; error: string };

export async function addFormatGroup(
  sessionId: number,
  input: AddFormatGroupInput,
): Promise<AddFormatGroupResult> {
  const admin = createAdminClient();

  // Fetch session → trip for team_size and auth check.
  const sessionRes = await admin
    .from('sessions')
    .select('id, trip_id')
    .eq('id', sessionId)
    .maybeSingle();
  const session = sessionRes.data as Pick<SessionRow, 'id' | 'trip_id'> | null;
  if (!session) return { ok: false, error: 'Session not found.' };

  const tripId = session.trip_id;

  const auth = await requireTripAdmin(tripId);
  if (!auth.ok) return auth;

  // Fetch team_size.
  const tripRes = await admin
    .from('trips')
    .select('team_size')
    .eq('id', tripId)
    .maybeSingle();
  const teamSize = (tripRes.data as Pick<{ team_size: number | null }, 'team_size'> | null)?.team_size ?? null;

  if (teamSize === null) {
    return { ok: false, error: 'Trip team size is not set. Set it in Team Setup before adding format groups.' };
  }

  const playersPerSide = PLAYERS_PER_SIDE[input.format];
  if (teamSize % playersPerSide !== 0) {
    return {
      ok: false,
      error: `Team size (${teamSize}) must be divisible by players per side (${playersPerSide}) for ${input.format}. Adjust team size or choose a different format.`,
    };
  }

  const numMatches = teamSize / playersPerSide;
  const pointValue = calcPointValue(input.format, input.holes);

  // Insert format group.
  const fgRes = await admin
    .from('format_groups')
    .insert({
      session_id: sessionId,
      format: input.format,
      holes: input.holes,
      sort_order: input.sortOrder,
    })
    .select('id')
    .single();

  if (fgRes.error || !fgRes.data) {
    return { ok: false, error: fgRes.error?.message ?? 'Failed to create format group.' };
  }

  const formatGroupId = (fgRes.data as Pick<FormatGroupRow, 'id'>).id;

  // Auto-generate matches.
  const matchRows = Array.from({ length: numMatches }, (_, i) => ({
    format_group_id: formatGroupId,
    trip_id: tripId,
    slot_number: i + 1,
    point_value: pointValue,
    point_value_is_auto: true,
    state: 'pending' as const,
  }));

  const matchRes = await admin.from('matches').insert(matchRows);
  if (matchRes.error) {
    return { ok: false, error: matchRes.error.message };
  }

  await admin.from('audit_log').insert([
    {
      trip_id: tripId,
      actor_user_id: auth.userId,
      action: 'format_group.created',
      target_entity_type: 'format_group',
      target_entity_id: String(formatGroupId),
      after_json: { sessionId, ...input, numMatches, pointValue },
    },
    {
      trip_id: tripId,
      actor_user_id: auth.userId,
      action: 'matches.auto_generated',
      target_entity_type: 'format_group',
      target_entity_id: String(formatGroupId),
      after_json: { numMatches, pointValue, formatGroupId },
    },
  ]);

  return { ok: true, formatGroupId };
}

// ── updateMatchTeeTime ────────────────────────────────────────────────────────

export type UpdateMatchTeeTimeInput = {
  teeTime: string | null; // HH:MM or null
  shotgunHole: number | null;
};

export type UpdateMatchTeeTimeResult = { ok: true } | { ok: false; error: string };

export async function updateMatchTeeTime(
  matchId: number,
  input: UpdateMatchTeeTimeInput,
): Promise<UpdateMatchTeeTimeResult> {
  const admin = createAdminClient();

  // Fetch match → format_group → session → trip for auth.
  const matchRes = await admin
    .from('matches')
    .select('id, trip_id')
    .eq('id', matchId)
    .maybeSingle();
  const match = matchRes.data as { id: number; trip_id: number } | null;
  if (!match) return { ok: false, error: 'Match not found.' };

  const auth = await requireTripAdmin(match.trip_id);
  if (!auth.ok) return auth;

  const { error } = await admin
    .from('matches')
    .update({
      tee_time: input.teeTime ?? null,
      shotgun_hole: input.shotgunHole ?? null,
    })
    .eq('id', matchId);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    trip_id: match.trip_id,
    actor_user_id: auth.userId,
    action: 'match.tee_time_updated',
    target_entity_type: 'match',
    target_entity_id: String(matchId),
    after_json: input,
  });

  return { ok: true };
}

// ── deleteSession ─────────────────────────────────────────────────────────────

export type DeleteSessionResult = { ok: true } | { ok: false; error: string };

export async function deleteSession(sessionId: number): Promise<DeleteSessionResult> {
  const admin = createAdminClient();

  const sessionRes = await admin
    .from('sessions')
    .select('id, trip_id, name')
    .eq('id', sessionId)
    .maybeSingle();
  const session = sessionRes.data as Pick<SessionRow, 'id' | 'trip_id' | 'name'> | null;
  if (!session) return { ok: false, error: 'Session not found.' };

  const auth = await requireTripAdmin(session.trip_id);
  if (!auth.ok) return auth;

  // Cascade: delete matches → format_groups → session.
  // matches have FK to format_groups; format_groups have FK to session.
  // We rely on DB CASCADE or delete in order.
  const fgRes = await admin
    .from('format_groups')
    .select('id')
    .eq('session_id', sessionId);
  const fgIds = ((fgRes.data ?? []) as { id: number }[]).map((fg) => fg.id);

  if (fgIds.length > 0) {
    await admin.from('matches').delete().in('format_group_id', fgIds);
    await admin.from('format_groups').delete().in('id', fgIds);
  }

  const { error } = await admin.from('sessions').delete().eq('id', sessionId);
  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    trip_id: session.trip_id,
    actor_user_id: auth.userId,
    action: 'session.deleted',
    target_entity_type: 'session',
    target_entity_id: String(sessionId),
    before_json: { name: session.name },
  });

  return { ok: true };
}
