'use client';

import { usePushSubscription } from '@/lib/notifications/usePushSubscription';

// Invisible client component that registers push subscriptions.
// Rendered once inside AppShell for authenticated users.
export function PushRegistrar() {
  usePushSubscription();
  return null;
}
