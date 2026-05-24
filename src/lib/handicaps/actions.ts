'use server';

import { createClient, createAdminClient } from '@/lib/db/server';
import type {
  TripRow,
  TripMembershipRow,
  UserProfileRow,
  CourseRow,
  OrganizationRow,
} from '@/lib/db/types';
import {
  computeCourseHandicap,
  computeCourseHandicapUnrounded,
} from '@/lib/rules/courseHandicap';

export type FreezeHandicapsResult =
  | { ok: true; frozenCount: number }
  | { ok: false; error: string };

type MemberWithIndex = {
  user_id: string;
  default_handicap_index: number;
};

export async function freezeHandicaps(tripId: number): Promise<FreezeHandicapsResult> {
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

  let authorized = isSuperAdmin;
  if (!authorized) {
    const myMemRes = await admin
      .from('trip_memberships')
      .select('roles, status')
      .eq('trip_id', tripId)
      .eq('user_id', user.id)
      .maybeSingle();
    const myMem = myMemRes.data as Pick<TripMembershipRow, 'roles' | 'status'> | null;
    authorized =
      myMem?.status === 'active' &&
      (myMem.roles ?? []).some((r) => r === 'trip_admin' || r === 'super_admin');
  }
  if (!authorized) return { ok: false, error: 'Not authorized.' };

  const membersRes = await admin
    .from('trip_memberships')
    .select('user_id')
    .eq('trip_id', tripId)
    .eq('status', 'active');
  if (membersRes.error) return { ok: false, error: membersRes.error.message };
  const memberUserIds = (membersRes.data ?? []).map((m) => m.user_id as string);

  if (memberUserIds.length === 0) {
    return { ok: false, error: 'No active members found.' };
  }

  const profilesRes = await admin
    .from('user_profiles')
    .select('user_id, default_handicap_index')
    .in('user_id', memberUserIds);
  if (profilesRes.error) return { ok: false, error: profilesRes.error.message };

  const profileMap = new Map<string, number | null>(
    (profilesRes.data ?? []).map((p) => {
      const row = p as Pick<UserProfileRow, 'user_id' | 'default_handicap_index'>;
      return [row.user_id, row.default_handicap_index];
    }),
  );

  const now = new Date().toISOString();
  for (const userId of memberUserIds) {
    const index = profileMap.get(userId) ?? null;
    const { error: updateErr } = await admin
      .from('trip_memberships')
      .update({
        frozen_handicap_index: index,
        frozen_at: now,
      })
      .eq('trip_id', tripId)
      .eq('user_id', userId);
    if (updateErr) return { ok: false, error: updateErr.message };
  }

  const coursesRes = await admin
    .from('courses')
    .select('id, slope, rating, par')
    .eq('trip_id', tripId);
  if (coursesRes.error) return { ok: false, error: coursesRes.error.message };
  const courses = (coursesRes.data ?? []) as Pick<CourseRow, 'id' | 'slope' | 'rating' | 'par'>[];

  const membersWithIndex: MemberWithIndex[] = memberUserIds
    .flatMap((userId) => {
      const idx = profileMap.get(userId);
      return idx !== null && idx !== undefined
        ? [{ user_id: userId, default_handicap_index: idx }]
        : [];
    });

  for (const member of membersWithIndex) {
    for (const course of courses) {
      const index = member.default_handicap_index;
      const courseHandicap = computeCourseHandicap(index, course);
      const courseHandicapUnrounded = computeCourseHandicapUnrounded(index, course);

      const { error: upsertErr } = await admin
        .from('player_course_handicaps')
        .upsert(
          {
            trip_id: tripId,
            user_id: member.user_id,
            course_id: course.id,
            course_handicap: courseHandicap,
            course_handicap_unrounded: courseHandicapUnrounded,
            computed_at: now,
          },
          { onConflict: 'trip_id,user_id,course_id' },
        );
      if (upsertErr) return { ok: false, error: upsertErr.message };
    }
  }

  await admin.from('audit_log').insert({
    trip_id: tripId,
    actor_user_id: user.id,
    action: 'handicap.freeze',
    target_entity_type: 'trip',
    target_entity_id: String(tripId),
    after_json: {
      frozen_count: memberUserIds.length,
      course_count: courses.length,
    },
  });

  return { ok: true, frozenCount: memberUserIds.length };
}
