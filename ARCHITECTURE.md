# Fairway — Architecture

## Stack (locked, no substitutions)

### Frontend
- **Next.js 15** with App Router, TypeScript
- **Tailwind CSS** for styling
- **shadcn/ui** for components (copy-paste, not a dependency)
- **TanStack Query** for server state
- **Zustand** for UI state
- **Zod** for schema validation
- **PWA** manifest + service worker (no separate mobile app)

### Backend
- **Supabase** for Postgres, Auth, Realtime, Storage, RLS
- **Supabase Edge Functions** for server-side logic (GHIN proxy, USGA proxy, scheduled announcements, stroke allocation re-compute triggers)
- **Twilio** for SMS
- **Web Push** via VAPID keys (no third-party push service)
- **Giphy SDK** for GIF picker in chat

### Tooling
- **Vitest** for unit tests
- **Playwright** for E2E
- **Vercel** for hosting (auto-deploy from GitHub `main`)
- **Sentry** free tier for error tracking

## Service boundaries

```
┌─ Browser (PWA) ────────────────────────────┐
│  Next.js App (Server + Client Components)   │
│  ├─ UI                                      │
│  ├─ Web Push registration                   │
│  └─ Service worker (offline, install)       │
└──────────────┬──────────────────────────────┘
               │
               ▼
┌─ Next.js API routes ───────────────────────┐
│  ├─ /api/ghin/lookup        (GHIN proxy)   │
│  ├─ /api/usga/course-search (USGA scraper) │
│  ├─ /api/push/send          (Web Push)     │
│  ├─ /api/sms/send           (Twilio)       │
│  └─ /api/venmo/deep-link    (URL builder)  │
└──────────────┬──────────────────────────────┘
               │
               ▼
┌─ Supabase ─────────────────────────────────┐
│  ├─ Postgres (with RLS policies)           │
│  ├─ Auth (phone OTP)                       │
│  ├─ Realtime (leaderboard, chat, draft)    │
│  ├─ Storage (hype videos, files, photos)   │
│  └─ Edge Functions (stroke recompute)      │
└────────────────────────────────────────────┘
```

## Authentication & multi-tenancy

**Auth:** Supabase Auth with phone provider. Flow: user enters phone → gets SMS OTP → verifies → session established. Sessions auto-extend on active use.

**Multi-tenancy:** Every trip-scoped table has a `trip_id` column. Row-Level Security policies on every such table enforce that a user can only read/write rows where a `TripMembership` exists for (current_user_id, trip_id) with an appropriate role.

**Never bypass RLS.** Claude Code: do not use service-role keys outside explicitly-marked admin endpoints. Every normal API call is authenticated as the user and subject to their RLS policies.

**RLS policy template** (applied to every trip-scoped table):

```sql
CREATE POLICY "Users can read their trip data"
  ON <table> FOR SELECT
  USING (trip_id IN (
    SELECT trip_id FROM trip_memberships
    WHERE user_id = auth.uid() AND status = 'active'
  ));

CREATE POLICY "Admins can write trip data"
  ON <table> FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM trip_memberships
            WHERE trip_id = NEW.trip_id
              AND user_id = auth.uid()
              AND status = 'active'
              AND role IN ('super_admin', 'trip_admin'))
  );
```

Adjust `role` check per operation (e.g., captains for lineup changes, any active member for chat messages).

## TV vs Mobile routes

The app has two distinct view modalities. Both served from the same app, different routes:

**Mobile routes** (default):
- `/` — home / trip switcher
- `/trips/[tripId]/*` — everything players use

**TV routes** (designed for big-screen casting):
- `/trips/[tripId]/tv/draft` — Draft Night full show (captains → returning → picks → Round 1 matchups)
- `/trips/[tripId]/tv/draft/control` — commissioner's phone control panel (sends commands to TV)

TV routes are:
- Full-screen capable
- Resilient to wifi blips (cache next 2 moments)
- Synced via Supabase Realtime on a single `draft_state` record (control writes, TV subscribes)

## Real-time subscriptions

Used for:
- Leaderboard (match state changes)
- Chat messages
- Draft Worksheet (live co-editing)
- Draft Night TV (control panel → TV)
- Lineup lock state (captain response pushes)

**Pattern:** Supabase Realtime channel subscribed to specific table rows. On change, component re-fetches via TanStack Query for consistency.

## GHIN integration

GHIN does not have a public API. Access is via an unofficial endpoint.

**Architecture:** server-side proxy endpoint at `/api/ghin/lookup?ghin=123456`. The proxy:
1. Checks a 12-hour cache
2. On miss, calls unofficial GHIN endpoint (URL documented in code with a WARNING comment that it can break)
3. Returns `{index, last_updated, source: 'ghin'}` or `{error, fallback: 'manual'}`
4. Logs every lookup

**Resilience:** if GHIN endpoint fails, client UI shows "couldn't reach GHIN — enter manually" and accepts user input. The app must never be blocked by GHIN being down.

## USGA course database

Similar pattern. USGA Course Rating Database (ncrdb.usga.org) has public search but no API.

**Proxy endpoint:** `/api/usga/course-search?q=course+name`
- Server-side scrapes search results
- Returns `{courses: [{name, rating, slope, par, city, state}]}`
- Admin picks a result, rating/slope/par auto-fill, admin manually enters 18-row stroke index

**Fallback:** fully manual entry if proxy fails.

## Cost projection

| Service | v1 Cost |
|---------|---------|
| Vercel Hobby | $0 |
| Supabase Free | $0 |
| Twilio SMS (~300/trip × $0.008) | ~$2.40/trip |
| Domain | ~$12/year |
| OneSignal / Push | $0 (roll-your-own VAPID) |
| Sentry Developer | $0 |
| **Total** | **~$20/year per trip** |

Graduates to paid tier (~$25/month total) if >2 trips or >500MB DB usage.

## Deployment

**CI/CD:** GitHub → Vercel auto-deploy on push to `main`. Preview deploys on PRs. Supabase migrations applied via the Supabase CLI checked into repo.

**Environments:**
- `development` — local Supabase + Next.js
- `preview` — Vercel preview per branch with shared Supabase dev project
- `production` — Vercel production with production Supabase project

**Secrets management:** Vercel environment variables. Never commit keys. Secrets inventory:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only, admin endpoints only)
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_FROM`
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- `GIPHY_API_KEY`
- `SENTRY_DSN`
- `GHIN_API_BASE` (optional override)

## Observability

- **Sentry** for unhandled errors client + server
- **Vercel Analytics** for page views
- **Custom audit log table** for all mutations (non-negotiable)
- **Admin dashboard** surfaces: pending users, unpaid balances, GHIN proxy failure rate, push delivery success rate

## Performance targets

- Leaderboard updates within 2s of match state change
- Draft worksheet balance metrics recompute within 200ms of drag
- Initial page load < 3s on 4G mobile
- Time to interactive < 5s on 4G mobile
- Offline: static shell and last-cached data view works without network

## Security notes

- All state-changing endpoints require authenticated session
- RLS enforced on every trip-scoped table
- Cross-tenant access test suite in CI (see `CLAUDE.md`)
- No user-input HTML rendering (sanitize all user-generated content)
- Service-role key ONLY used in explicitly marked admin endpoints
- Rate limiting on auth endpoints (Supabase default + our own on /api/ghin/lookup)
- CORS locked to the app domain
