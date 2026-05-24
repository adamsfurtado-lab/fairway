import * as Sentry from '@sentry/nextjs';

// Env-gated: no DSN, no init. Keeps local dev and preview environments clean
// until the user provisions a Sentry project and drops the DSN into env vars.
const dsn = process.env['NEXT_PUBLIC_SENTRY_DSN'];
if (dsn) {
  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
  });
}
