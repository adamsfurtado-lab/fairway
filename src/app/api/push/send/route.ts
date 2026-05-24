import { NextRequest, NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/db/server';
import { sendNotification } from '@/lib/notifications/engine';

// POST /api/push/send — admin-only endpoint to send a notification.
// Used for testing and for urgency-flagged announcements.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json() as {
    tripId: number;
    userIds?: string[];
    tier?: 1 | 2 | 3;
    eventType: string;
    title: string;
    notificationBody: string;
    url?: string;
  };

  // Verify caller is trip admin
  const adminDb = createAdminClient();
  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles')
    .eq('trip_id', body.tripId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  const roles: string[] = ((memRes.data?.roles ?? []) as string[]);
  if (!roles.includes('trip_admin') && !roles.includes('super_admin')) {
    return NextResponse.json({ error: 'Admin only' }, { status: 403 });
  }

  let targetUserIds = body.userIds;
  if (!targetUserIds) {
    // All trip members
    const membersRes = await adminDb
      .from('trip_memberships')
      .select('user_id')
      .eq('trip_id', body.tripId)
      .eq('status', 'active');
    targetUserIds = (membersRes.data ?? []).map((m: { user_id: string }) => m.user_id);
  }

  await sendNotification({
    tripId: body.tripId,
    userIds: targetUserIds,
    tier: body.tier ?? 2,
    eventType: body.eventType,
    payload: {
      title: body.title,
      body: body.notificationBody,
      ...(body.url ? { url: body.url } : {}),
    },
  });

  return NextResponse.json({ ok: true, sent: targetUserIds.length });
}
