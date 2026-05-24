// Three-tier notification engine.
//
// Tier 1: Cup clinch, urgent announcements → in-app + push + SMS
// Tier 2: Match closeout, session result    → in-app + push
// Tier 3: @mentions, lineup lock            → in-app only
//
// Always call via service role (bypasses RLS for notification table writes).
// User preferences from user_profiles.notification_preference:
//   'all'       → all tiers
//   'important' → Tier 1 and 2 only
//   'off'       → in-app only, no push/SMS

import webpush from 'web-push';
import twilio from 'twilio';
import { createAdminClient } from '@/lib/db/server';
import type { Json } from '@/lib/db/types';

// ── VAPID config ──────────────────────────────────────────────────────────────

let vapidConfigured = false;
function ensureVapid() {
  if (vapidConfigured) return;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subj = process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com';
  if (pub && priv) {
    webpush.setVapidDetails(subj, pub, priv);
    vapidConfigured = true;
  }
}

function twilioClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token || token === 'PASTE_YOUR_ROTATED_TOKEN_HERE') return null;
  return twilio(sid, token);
}

// ── Types ─────────────────────────────────────────────────────────────────────

export type NotificationTier = 1 | 2 | 3;

export type NotificationPayload = {
  title: string;
  body: string;
  url?: string;
  icon?: string;
};

// ── Main engine ───────────────────────────────────────────────────────────────

/**
 * Send a notification to one or more users.
 * Writes a row to `notifications` (delivery log) and fires push/SMS per tier.
 */
export async function sendNotification(opts: {
  tripId: number;
  userIds: string[];
  tier: NotificationTier;
  eventType: string;
  payload: NotificationPayload;
}): Promise<void> {
  const { tripId, userIds, tier, eventType, payload } = opts;
  if (userIds.length === 0) return;

  ensureVapid();
  const adminDb = createAdminClient();

  // Load user preferences and phone numbers
  const profilesRes = await adminDb
    .from('user_profiles')
    .select('user_id, notification_preference, phone')
    .in('user_id', userIds);
  const profiles = profilesRes.data ?? [];
  const prefMap = new Map(profiles.map((p) => [p.user_id, p.notification_preference ?? 'important']));
  const phoneMap = new Map(profiles.map((p) => [p.user_id, p.phone ?? '']));

  // Load push subscriptions for eligible users
  const pushEligible = userIds.filter((id) => {
    const pref = prefMap.get(id) ?? 'important';
    return pref !== 'off' && (tier === 1 || (tier === 2 && pref !== 'off'));
  });

  const subsRes = pushEligible.length > 0
    ? await adminDb
        .from('push_subscriptions')
        .select('user_id, endpoint, p256dh, auth_key')
        .in('user_id', pushEligible)
    : { data: [] };
  const subscriptions = subsRes.data ?? [];

  // For each user, fire the appropriate channels
  for (const userId of userIds) {
    const pref = prefMap.get(userId) ?? 'important';
    const channelsAttempted: string[] = ['in_app'];
    const channelsSucceeded: string[] = ['in_app'];

    const shouldPush = tier <= 2 && pref !== 'off';
    const shouldSms = tier === 1 && (pref === 'all' || pref === 'important');

    // Push
    if (shouldPush) {
      const userSubs = subscriptions.filter((s: { user_id: string }) => s.user_id === userId);
      for (const sub of userSubs) {
        channelsAttempted.push('push');
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
            JSON.stringify({ title: payload.title, body: payload.body, url: payload.url ?? '/' }),
          );
          channelsSucceeded.push('push');
        } catch (err) {
          // Expired subscriptions — clean them up
          if ((err as { statusCode?: number }).statusCode === 410) {
            await adminDb
              .from('push_subscriptions')
              .delete()
              .eq('endpoint', sub.endpoint);
          }
        }
      }
    }

    // SMS (Tier 1 only)
    if (shouldSms) {
      const phone = phoneMap.get(userId);
      const client = twilioClient();
      if (phone && client) {
        channelsAttempted.push('sms');
        try {
          await client.messages.create({
            body: `${payload.title}: ${payload.body}`,
            messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID ?? '',
            to: phone,
          });
          channelsSucceeded.push('sms');
        } catch {
          // SMS failure is non-fatal
        }
      }
    }

    // Write delivery log
    await adminDb.from('notifications').insert({
      trip_id: tripId,
      user_id: userId,
      tier,
      event_type: eventType,
      payload: payload as unknown as Json,
      channels_attempted: channelsAttempted,
      channels_succeeded: channelsSucceeded,
      delivered_at: new Date().toISOString(),
    });
  }
}

/**
 * Send a notification to all active members of a trip.
 */
export async function notifyTripMembers(opts: {
  tripId: number;
  tier: NotificationTier;
  eventType: string;
  payload: NotificationPayload;
  excludeUserId?: string;
}): Promise<void> {
  const adminDb = createAdminClient();
  const membersRes = await adminDb
    .from('trip_memberships')
    .select('user_id')
    .eq('trip_id', opts.tripId)
    .eq('status', 'active');
  const userIds = (membersRes.data ?? [])
    .map((m: { user_id: string }) => m.user_id)
    .filter((id: string) => id !== opts.excludeUserId);
  await sendNotification({ ...opts, userIds });
}
