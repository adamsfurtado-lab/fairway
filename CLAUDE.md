# Fairway — Claude Code Instructions

You are building **Fairway**, a multi-tenant Progressive Web App that runs an annual Ryder Cup-style golf trip end to end. The product owner is Adam Furtado; the build target is a PWA that will host two separate annual trips under one domain.

## Read this before you start

Before writing any code, read every `.md` file in this directory in order:

1. `PRD.md` — product requirements, user journeys, success metrics
2. `ARCHITECTURE.md` — stack, services, infrastructure, design decisions
3. `SCHEMA.md` — database schema with RLS policies
4. `RULES.md` — the stroke allocation and format logic (THIS MUST BE EXACT)
5. `SCREENS.md` — every screen, every state, every piece of copy
6. `BUILD_PLAN.md` — ordered milestones for delivery

Do not skip any of these. They are not aspirational — they are the contract.

## Conventions

**Tech stack (locked, do not substitute):**
- Next.js 15 (App Router), TypeScript, Tailwind, shadcn/ui
- Supabase (Postgres + Auth + Realtime + Storage + RLS)
- Vercel for hosting
- Twilio for SMS
- Web Push via VAPID keys
- Zod for validation
- TanStack Query for data fetching
- Zustand for UI state
- Vitest for unit tests
- Playwright for E2E

**Code style:**
- Server Components by default. Use Client Components only when you need interactivity.
- Every table query must pass through Row-Level Security. Never bypass RLS with service-role keys except in explicitly documented admin endpoints.
- All currency is stored as integer cents. Never floats.
- All timestamps are UTC in the DB, displayed in trip-local timezone.
- All handicap math uses unrounded values internally, rounded only at display boundary.
- Every mutation returns an audit log entry.

**Testing discipline:**
- Stroke allocation (`RULES.md` Section 3) must have a test fixture suite with the explicit cases listed. CI must fail if any fixture fails.
- Multi-tenancy isolation must have at least three cross-tenant access tests (user from Trip A tries to read/write Trip B data, all must return 403).
- Lineup lock flow must have an E2E test covering blind draw and winner-first.

**When in doubt:**
- Correctness > features. If the stroke allocation is even slightly wrong, the product fails. Stop and verify against `RULES.md`.
- If a spec section conflicts with your instinct, the spec wins. Flag the conflict in a comment but implement the spec.
- If a spec section is silent on a detail, do the simplest thing that could possibly work and flag it in a `SPEC_QUESTIONS.md` file at the repo root.

## Naming

The product is **Fairway**. The database schema uses snake_case (`trip_memberships`, `hole_scores`). TypeScript uses camelCase (`tripMemberships`, `holeScores`). Route paths are kebab-case (`/trips/[tripId]/draft-worksheet`).

## Scope control

Features explicitly out of v1 are listed in `PRD.md` under "v2 Backlog." Do not build them even if they feel obvious. The v1 ship bar is tight; pulling v2 features forward expands surface area without justification.

## Feedback loop

When you hit a meaningful decision point not covered by the spec, stop and write to `SPEC_QUESTIONS.md`. Do not invent specifications on your own — the product owner has answered hundreds of questions already and wants to answer yours too.

When a section of this spec feels wrong as you implement it, stop and write a note to `SPEC_ISSUES.md`. The spec is a draft; Claude Code's implementation will surface problems. Flag them, don't silently diverge.
