# Spec Issues

Issues surfaced during implementation. Flagged here so the spec can be corrected, not silently diverged from.

## Deferred until hosted Supabase exists

- ~~Phone-OTP end-to-end~~ ✅ verified 2026-05-23
- `cross_tenant.sql` suite needs a running Postgres to execute — test *code* is shipped, runbook is in `supabase/README.md`. **Now unblocked** — run against `nwtswclgyfzjtoignrbf.supabase.co`.
- PWA icons (`/public/icon-192.png`, `/public/icon-512.png`) are not yet populated. Manifest references them; PWA installs work but show default icons until populated.

## RLS circular references between trips / trip_memberships / organizations

During M0-H smoke test, Supabase threw `infinite recursion detected in policy for relation "trips"` and then `"trip_memberships"`. Root cause: the original RLS policies created a multi-table reference cycle:

- `trips_select_member` → `trip_memberships` (RLS) → `trip_memberships_write_admin` → `trips` (RLS) → loop
- `trips_all_super_admin` → `organizations` (RLS) → `organizations_select_member` → `trips` (RLS) → loop
- `trip_memberships_select_comembers` → self-referential `trip_memberships`
- `trip_memberships_write_admin` → self-referential `trip_memberships`

**Fix applied (migrations 000001–000003):** All cross-table and self-referential policy checks are wrapped in `SECURITY DEFINER` functions (`is_trip_member`, `is_trip_admin`, `is_trip_org_super_admin`, `is_super_admin_for_trip`). These run as the `postgres` superuser, bypassing RLS on the referenced table and breaking the cycles.

**Pattern for future tables:** Any RLS policy that references another RLS-protected table must go through a `SECURITY DEFINER` function. Never write a raw subquery to a different table inside a policy.

## Twilio A2P 10DLC registration pending

Twilio's US long-code numbers require A2P 10DLC registration before they can send SMS. Registration can take days. Workaround: use Supabase's test phone number feature (Auth → Phone → Test phone numbers) with a fixed OTP code for local development. Real SMS delivery will work once A2P clears.

## NEXT_PUBLIC_ env vars — dynamic bracket access broken in browser

`process.env[key]` returns `undefined` in the Next.js browser bundle for `NEXT_PUBLIC_` vars. Next.js only inlines them when accessed as static string literals (`process.env.NEXT_PUBLIC_SUPABASE_URL`). Fixed in `src/lib/db/browser.ts`.


## RULES.md §3 — Singles formula contradicts Fixture 2

- §3 Singles shows `playing_hcp = round(course_hcp_unrounded * 1.00)` (raw 100% of Course Handicap).
- Fixture 2 asserts `playing_hcp = 0` for the low player and `playing_hcp = 8` for the high (4 vs 12 HCP), i.e. the rounded differential — low plays off zero.
- These are contradictory. Per decision on 2026-04-19, the fixture semantics are correct and the §3 text is wrong.
- Fix: rewrite §3 Singles to match Best Ball off-the-low shape — low plays off 0, high receives `round(diff * 1.00)`.

## RULES.md §9 Fixture 9 — self-reference in tie-case state

```ts
matches_complete: state.matches_total,
```

`state` is the object being defined, so this self-references an undefined key. Intent: the tie-retention rule only fires once all matches are complete. Fix: replace with a concrete `matches_complete: 28, matches_total: 28` or similar, or express the "all matches complete" precondition differently in the API.

## ~~Supabase-js hand-written Database type~~ ✅ resolved 2026-05-23

Generated types via `npx supabase gen types typescript --project-id nwtswclgyfzjtoignrbf`. `src/lib/db/types.gen.ts` is now the source of truth; `types.ts` re-exports and derives Row types from it. All `as any` workarounds removed from `actions.ts`. `exactOptionalPropertyTypes: true` re-enabled in `tsconfig.json`.

## RULES.md §9 Fixture 10 — ellipsis in array literal

```ts
const hole_results = [
  { hole: 1, winner: 'A' },
  ...
  { hole: 16, winner: 'A' },
];
```

`...` is not valid inside a literal; the fixture needs concrete hole-by-hole entries. Fix: expand to a full 16-hole array that actually reaches "3 up thru 16."
