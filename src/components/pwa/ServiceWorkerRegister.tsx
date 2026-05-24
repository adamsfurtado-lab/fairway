'use client';

import { useEffect } from 'react';

// Registers /sw.js after first paint. No-op in dev to avoid cache confusion.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      process.env.NODE_ENV !== 'production'
    ) {
      return;
    }
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Silent — SW register failures shouldn't crash the app.
    });
  }, []);
  return null;
}
