# Supabase setup

Runbook for applying M1 migrations and running the cross-tenant test suite.

## Option A — Local (requires Docker Desktop)

1. Start the local stack:
   ```bash
   npx supabase start
   ```
2. Apply migrations:
   ```bash
   npx supabase db reset
   ```
   This runs every file in `supabase/migrations/` in order and seeds
   `supabase/seed.sql`.
3. Run the RLS test suite:
   ```bash
   DB_URL=$(npx supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')
   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/cross_tenant.sql
   ```
   Expected tail: `✔ cross_tenant: all passed`.
4. Put the local credentials into `.env.local`:
   ```bash
   cp .env.example .env.local
   # NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
   # NEXT_PUBLIC_SUPABASE_ANON_KEY=<from `npx supabase status`>
   # SUPABASE_SERVICE_ROLE_KEY=<from `npx supabase status`>
   ```

## Option B — Hosted (no Docker needed)

1. Create a project at https://supabase.com/dashboard.
2. `npx supabase login` then `npx supabase link --project-ref <ref>`.
3. Apply migrations: `npx supabase db push`.
4. Run tests against the hosted DB:
   ```bash
   export DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/cross_tenant.sql
   ```
5. Put hosted credentials into `.env.local` (Project Settings → API).

## Regenerate DB types (recommended once a live DB exists)

The hand-written types in `src/lib/db/types.ts` trigger some quirky
`never` resolutions in supabase-js (see `SPEC_ISSUES.md`). Once a live DB
exists, replace with generated types:

```bash
npx supabase gen types typescript --project-id <ref> > src/lib/db/types.gen.ts
# Then adjust imports from types.ts → types.gen.ts
# Re-enable `exactOptionalPropertyTypes: true` in tsconfig.json
```

## Auth (phone OTP)

Phone auth requires Twilio credentials. Until those are configured in
`supabase/config.toml` + env, the `/join/[slug]` → `/verify` flow will
return an error on `signInWithOtp`. All downstream screens are still
reachable by seeding `auth.users` directly for development.
