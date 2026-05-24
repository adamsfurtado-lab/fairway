import { NextRequest, NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/db/server';
import twilio from 'twilio';

// POST /api/sms/send — admin-only direct SMS send.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json() as {
    tripId: number;
    to: string; // E.164 phone number
    message: string;
  };

  // Verify admin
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

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token || token === 'PASTE_YOUR_ROTATED_TOKEN_HERE') {
    return NextResponse.json({ error: 'SMS not configured' }, { status: 503 });
  }

  const client = twilio(sid, token);
  try {
    const msg = await client.messages.create({
      body: body.message,
      messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID ?? '',
      to: body.to,
    });
    return NextResponse.json({ ok: true, sid: msg.sid });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
