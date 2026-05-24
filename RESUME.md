# Fairway — Resume Guide

**Read this first when picking up work.** Single source of truth for current state.

Last updated: 2026-05-23 (all milestones complete).

---

## Current status: SHIP-READY

All 17 milestones are complete. The build is clean:

```bash
npm run typecheck   # 0 errors
npm test            # 84/84 pass (12 test files)
npm run build       # ✓ compiled successfully
```

---

## Milestone summary

| Milestone | Status | Notes |
|-----------|--------|-------|
| M0 — Foundation | ✅ | Next.js 15 + Tailwind + brand system + PWA + Sentry |
| M0-H — External accounts | ✅ | Supabase + Twilio wired; A2P pending |
| M1 — Auth, Users, Trips | ✅ | Invite → OTP → profile → pending flow |
| M2 — Handicaps & Courses | ✅ | GHIN + freeze + course handicap grid |
| M3 — Rules engine | ✅ | 81/81 fixture tests pass (never skip) |
| M4 — Teams & Draft Worksheet | ✅ | 3-col DnD, lock, reveal queue builder |
| M5 — Sessions, Format Groups, Matches | ✅ | Schedule structure + match generation |
| M6 — Lineup Locking | ✅ | Winner-first + blind draw flows |
| M7 — Live Scoring | ✅ | Hole-by-hole entry, net scores, realtime |
| M8 — Leaderboard | ✅ | Cup state, live match cards, home page |
| M9 — Announcements | ✅ | Commissioner + captain + scheduled |
| M10 — Notifications | ✅ | Push (VAPID) + SMS (Twilio) + in-app |
| M11 — Chat | ✅ | Trip-wide + team channels, realtime, reactions |
| M12 — Files & Agenda | ✅ | Categories, upload/download, agenda items |
| M13 — Balances | ✅ | Ledger, Venmo/Apple Cash, CSV export, roll-forward |
| M14 — Draft Night TV | ✅ | 7 TV views, commissioner control panel, hype videos |
| M15 — Round 1 TV Matchup Reveal | ✅ | Coin flip, captain picks, alternation, match locking |
| M16 — Polish & hardening | ✅ | Error boundaries, skeletons, empty states, PWA coachmark |
| M17 — Second trip validation | ✅ | Super admin switcher, trip archival, cross-tenant tests |

---

## Infrastructure

| Service | Detail |
|---------|--------|
| Supabase | `nwtswclgyfzjtoignrbf.supabase.co` |
| Hosting | Vercel (deploy from main) |
| Auth | Supabase Auth + Twilio OTP |
| Push | VAPID keys in `.env.local` |
| SMS | Twilio (A2P 10DLC registration pending) |
| Storage buckets | `trip-files`, `hype-videos` (create in Supabase dashboard if missing) |

---

## Known open items (not blocking ship)

1. **PWA icons** — `/public/icon-192.png` and `/public/icon-512.png` need real artwork (Rhody Cup logo)
2. **Twilio A2P 10DLC** — register at console.twilio.com before SMS goes live; test OTPs work in dev
3. **Storage buckets** — `trip-files` and `hype-videos` must be created in Supabase dashboard (private access)
4. **Cross-tenant RLS test** — run `psql "$DATABASE_URL" -f supabase/tests/cross_tenant.sql` against live DB before first real trip
5. **Sentry DSN** — plug into `NEXT_PUBLIC_SENTRY_DSN` env var when account is set up
6. **Lighthouse audit** — run `npx lighthouse http://localhost:3000/trips/1` and verify >90 mobile score

---

## Active technical debt

All logged in `SPEC_ISSUES.md`:
1. **`RULES.md` §3 Singles formula** contradicts Fixture 2; implementation follows the fixture (user decision 2026-04-19)
2. **`RULES.md` Fixtures 9 & 10** had bugs; implementation uses cleaned-up versions

---

## If picking up a new feature / bug

1. `npm run typecheck && npm test` — must be green before any work
2. Read the relevant screen in `SCREENS.md` and the relevant section of `RULES.md` if touching math
3. Write the code, keep Server Components default, use `createAdminClient()` for writes
4. If a spec is ambiguous, write to `SPEC_QUESTIONS.md` rather than guessing
5. `npm run build` before marking done

---

## Useful commands

```bash
npm run dev           # local dev server
npm run typecheck     # TS check
npm test              # vitest (rules + multitenancy)
npm run build         # full production build (catches ESLint + type errors)

# Regenerate DB types after schema change
npx supabase gen types typescript --project-id nwtswclgyfzjtoignrbf > src/lib/db/types.gen.ts

# Push a new migration
npx supabase db push
```
