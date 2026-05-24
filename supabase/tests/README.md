# Database tests

These are SQL-level RLS tests. They validate that the migrations + policies in
`supabase/migrations/` enforce multi-tenant isolation correctly.

## Running locally (Docker required)

```bash
npx supabase start
DB_URL=$(npx supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')
psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/cross_tenant.sql
```

## Running against hosted Supabase

Grab the connection string from Project Settings → Database → Connection
string → URI. Then:

```bash
export DATABASE_URL="postgresql://postgres:[password]@db.[project-ref].supabase.co:5432/postgres"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/cross_tenant.sql
```

Each test script wraps its assertions in a transaction and `ROLLBACK`s at the
end, so no test data persists in the DB.

## Test files

- `cross_tenant.sql` — seven tests covering:
  - T1-T3: SELECT isolation across trips (negative + positive)
  - T4: UPDATE cannot cross tenant boundaries
  - T5-T6: INSERT cannot escalate roles or cross tenants
  - T7: user_profiles only visible to trip co-members
