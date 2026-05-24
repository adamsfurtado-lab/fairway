-- Cross-tenant RLS test suite.
--
-- Usage:
--   # local (requires Docker for `supabase start`)
--   npx supabase start
--   psql "$(npx supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')" \
--     -v ON_ERROR_STOP=1 -f supabase/tests/cross_tenant.sql
--
--   # hosted
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/cross_tenant.sql
--
-- The script:
--   1. Wraps everything in a transaction and ROLLBACKs at the end so no
--      test data persists.
--   2. Seeds two trips + two users as the postgres/service role (bypasses RLS).
--   3. For each scenario: switches to `role authenticated` with a specific JWT
--      sub, runs a query, and RAISE EXCEPTIONs on mismatch.
--   4. On success, prints "✔ cross_tenant: all passed".

\set ON_ERROR_STOP on

begin;

-- ─── Helpers ──────────────────────────────────────────────────────────────

create or replace function test_as(user_uuid uuid) returns void
language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_uuid::text, 'role', 'authenticated')::text,
    true
  );
end $$;

create or replace function test_as_postgres() returns void
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
end $$;

create or replace function assert_eq(actual int, expected int, label text)
returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception '✗ %: expected % got %', label, expected, actual;
  else
    raise notice '✔ %', label;
  end if;
end $$;

-- ─── Fixture setup (as postgres/service role) ─────────────────────────────

insert into auth.users (id, email, created_at, email_confirmed_at, aud, role)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'alice@test.local', now(), now(), 'authenticated', 'authenticated'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'bob@test.local',   now(), now(), 'authenticated', 'authenticated')
on conflict (id) do nothing;

create temp table test_ids (
  alice_org_id  bigint,
  bob_org_id    bigint,
  alice_trip_id bigint,
  bob_trip_id   bigint
) on commit drop;

insert into test_ids (alice_org_id, bob_org_id, alice_trip_id, bob_trip_id)
with
  alice_org as (
    insert into public.organizations (name, super_admin_user_id)
    values ('Alice Org', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
    returning id
  ),
  bob_org as (
    insert into public.organizations (name, super_admin_user_id)
    values ('Bob Org', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')
    returning id
  ),
  alice_trip as (
    insert into public.trips (org_id, name, year, slug, invite_token, created_by)
    select id, 'Alice Trip', 2026,
           'alice-trip-' || extract(epoch from now())::bigint,
           'tok_a', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    from alice_org
    returning id
  ),
  bob_trip as (
    insert into public.trips (org_id, name, year, slug, invite_token, created_by)
    select id, 'Bob Trip', 2026,
           'bob-trip-' || extract(epoch from now())::bigint,
           'tok_b', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    from bob_org
    returning id
  )
select
  (select id from alice_org),
  (select id from bob_org),
  (select id from alice_trip),
  (select id from bob_trip);

-- Memberships: each user is a trip_admin of their own trip only.
insert into public.trip_memberships (trip_id, user_id, status, roles)
select alice_trip_id, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'active', array['trip_admin', 'player']
from test_ids
union all
select bob_trip_id, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'active', array['trip_admin', 'player']
from test_ids;

insert into public.user_profiles (user_id, name, phone) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Alice', '+15550000001'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Bob',   '+15550000002')
on conflict (user_id) do nothing;

-- ─── Run tests as Alice ───────────────────────────────────────────────────

select test_as('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- T1: Alice cannot SELECT Bob's trip.
do $$
declare c int; bob_id bigint;
begin
  select bob_trip_id into bob_id from test_ids;
  select count(*) into c from public.trips where id = bob_id;
  perform assert_eq(c, 0, 'T1 Alice SELECT Bob trip → 0 rows');
end $$;

-- T2: Alice cannot SELECT Bob's memberships.
do $$
declare c int; bob_id bigint;
begin
  select bob_trip_id into bob_id from test_ids;
  select count(*) into c from public.trip_memberships where trip_id = bob_id;
  perform assert_eq(c, 0, 'T2 Alice SELECT Bob memberships → 0 rows');
end $$;

-- T3: Alice CAN see her own trip (control).
do $$
declare c int; alice_id bigint;
begin
  select alice_trip_id into alice_id from test_ids;
  select count(*) into c from public.trips where id = alice_id;
  perform assert_eq(c, 1, 'T3 Alice SELECT Alice trip → 1 row');
end $$;

-- T4: Alice cannot UPDATE Bob's trip.
do $$
declare affected int; bob_id bigint;
begin
  select bob_trip_id into bob_id from test_ids;
  update public.trips set name = 'Hacked' where id = bob_id;
  get diagnostics affected = row_count;
  perform assert_eq(affected, 0, 'T4 Alice UPDATE Bob trip → 0 rows');
end $$;

-- T5: Alice cannot INSERT an admin membership into Bob's trip.
do $$
declare inserted int := 0; bob_id bigint;
begin
  select bob_trip_id into bob_id from test_ids;
  begin
    insert into public.trip_memberships (trip_id, user_id, status, roles)
    values (bob_id, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'active', array['trip_admin']);
    get diagnostics inserted = row_count;
  exception when insufficient_privilege or check_violation then
    inserted := 0;
  end;
  perform assert_eq(inserted, 0, 'T5 Alice INSERT admin membership in Bob trip → blocked');
end $$;

-- T6: Alice cannot self-insert with elevated role (bypasses the self-pending policy).
do $$
declare inserted int := 0; bob_id bigint;
begin
  select bob_trip_id into bob_id from test_ids;
  begin
    insert into public.trip_memberships (trip_id, user_id, status, roles)
    values (bob_id, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'pending', array['trip_admin']);
    get diagnostics inserted = row_count;
  exception when insufficient_privilege or check_violation then
    inserted := 0;
  end;
  perform assert_eq(inserted, 0, 'T6 Alice self-insert with trip_admin role → blocked');
end $$;

-- T7: Alice cannot SELECT Bob's profile (not a trip co-member).
do $$
declare c int;
begin
  select count(*) into c from public.user_profiles
  where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  perform assert_eq(c, 0, 'T7 Alice SELECT Bob profile → 0 rows');
end $$;

-- ─── Cleanup ──────────────────────────────────────────────────────────────

select test_as_postgres();

do $$ begin raise notice '✔ cross_tenant: all passed'; end $$;

rollback;
