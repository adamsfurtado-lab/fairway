-- Milestone 1 foundations: organizations, user_profiles, trips,
-- trip_memberships, pending_signups, announcement_templates, audit_log.
-- All trip-scoped tables get RLS with the template from ARCHITECTURE.md.
--
-- Idempotent: every CREATE uses IF NOT EXISTS; every policy is dropped and
-- recreated; every CHECK constraint is named so it can be dropped cleanly.
--
-- Structure: all tables + indexes first, then all policies (avoids forward
-- references to tables that don't exist yet).

begin;

-- ─── TABLES ────────────────────────────────────────────────────────────────

create table if not exists public.organizations (
  id bigserial primary key,
  name text not null,
  super_admin_user_id uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  phone text not null,
  ghin_number text,
  default_handicap_index numeric(4, 1)
    check (default_handicap_index is null
           or (default_handicap_index >= -5.0 and default_handicap_index <= 54.0)),
  avatar_url text,
  notification_preference text not null default 'important'
    check (notification_preference in ('all', 'important', 'off')),
  sms_disabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.trips (
  id bigserial primary key,
  org_id bigint not null references public.organizations (id),
  name text not null,
  year integer not null,
  slug text unique not null,
  start_date date,
  end_date date,
  venue text,
  logo_url text,
  team_a_name text not null default 'Blue',
  team_b_name text not null default 'Red',
  team_a_color text not null default '#1E88E5',
  team_b_color text not null default '#DC2626',
  status text not null default 'setup'
    check (status in ('setup', 'drafting', 'live', 'archived')),
  team_size integer,
  handicap_freeze_date date,
  deposit_amount_cents integer not null default 0,
  venmo_handle text,
  applecash_phone text,
  applecash_email text,
  invite_token text not null,
  invite_enabled boolean not null default true,
  imported_from_trip_id bigint references public.trips (id),
  handicap_allowances jsonb not null default '{
    "singles": 1.00,
    "bestball": 0.90,
    "foursomes": 0.50,
    "scramble_2": {"low": 0.35, "high": 0.15},
    "scramble_4": {"positions": [0.25, 0.20, 0.15, 0.10]}
  }'::jsonb,
  notification_settings jsonb not null default '{
    "match_closeout": true,
    "session_completion": true,
    "cup_clinch": true,
    "sms_tier_1": true
  }'::jsonb,
  cup_tie_rule text not null default 'defender_retains'
    check (cup_tie_rule in ('defender_retains')),
  defending_team text check (defending_team in ('A', 'B')),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id)
);

create table if not exists public.trip_memberships (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'rejected', 'archived')),
  roles text[] not null default array['player']::text[],
  team text check (team in ('A', 'B')),
  is_captain boolean not null default false,
  frozen_handicap_index numeric(4, 1),
  frozen_at timestamptz,
  handicap_index_source text
    check (handicap_index_source in ('ghin', 'manual', 'admin_override')),
  deposit_waived boolean not null default false,
  deposit_confirmed_at timestamptz,
  deposit_confirmed_by uuid references auth.users (id),
  is_new_to_trip boolean not null default true,
  joined_at timestamptz not null default now(),
  unique (trip_id, user_id)
);

create index if not exists trip_memberships_user_status_idx
  on public.trip_memberships (user_id, status);
create index if not exists trip_memberships_trip_status_idx
  on public.trip_memberships (trip_id, status);

create table if not exists public.pending_signups (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  phone text not null,
  name text not null,
  ghin_number text,
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  status text not null default 'awaiting_review'
    check (status in ('awaiting_review', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  unique (trip_id, user_id)
);

create table if not exists public.audit_log (
  id bigserial primary key,
  trip_id bigint references public.trips (id),
  actor_user_id uuid references auth.users (id),
  action text not null,
  target_entity_type text,
  target_entity_id text,
  before_json jsonb,
  after_json jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_trip_created_idx
  on public.audit_log (trip_id, created_at desc);
create index if not exists audit_log_actor_created_idx
  on public.audit_log (actor_user_id, created_at desc);

create table if not exists public.announcement_templates (
  id bigserial primary key,
  trip_id bigint references public.trips (id) on delete cascade,
  name text not null,
  body text not null,
  sort_order integer not null default 0
);

create unique index if not exists announcement_templates_global_name_idx
  on public.announcement_templates (name)
  where trip_id is null;

-- ─── ENABLE RLS ────────────────────────────────────────────────────────────

alter table public.organizations enable row level security;
alter table public.user_profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_memberships enable row level security;
alter table public.pending_signups enable row level security;
alter table public.audit_log enable row level security;
alter table public.announcement_templates enable row level security;

-- ─── POLICIES: organizations ───────────────────────────────────────────────

drop policy if exists "organizations_select_super_admin" on public.organizations;
create policy "organizations_select_super_admin"
  on public.organizations for select
  using (super_admin_user_id = auth.uid());

-- Members of any trip in the org can read the org.
drop policy if exists "organizations_select_member" on public.organizations;
create policy "organizations_select_member"
  on public.organizations for select
  using (
    exists (
      select 1
      from public.trips t
      join public.trip_memberships tm
        on tm.trip_id = t.id
       and tm.user_id = auth.uid()
       and tm.status = 'active'
      where t.org_id = organizations.id
    )
  );

-- ─── POLICIES: user_profiles ───────────────────────────────────────────────

drop policy if exists "user_profiles_self_all" on public.user_profiles;
create policy "user_profiles_self_all"
  on public.user_profiles for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "user_profiles_select_trip_comembers" on public.user_profiles;
create policy "user_profiles_select_trip_comembers"
  on public.user_profiles for select
  using (
    exists (
      select 1
      from public.trip_memberships me
      join public.trip_memberships them
        on them.trip_id = me.trip_id
       and them.user_id = user_profiles.user_id
       and them.status = 'active'
      where me.user_id = auth.uid()
        and me.status = 'active'
    )
  );

-- ─── POLICIES: trips ───────────────────────────────────────────────────────

drop policy if exists "trips_select_member" on public.trips;
create policy "trips_select_member"
  on public.trips for select
  using (
    exists (
      select 1 from public.trip_memberships tm
      where tm.trip_id = trips.id
        and tm.user_id = auth.uid()
        and tm.status = 'active'
    )
  );

drop policy if exists "trips_all_super_admin" on public.trips;
create policy "trips_all_super_admin"
  on public.trips for all
  using (
    exists (
      select 1 from public.organizations o
      where o.id = trips.org_id
        and o.super_admin_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.organizations o
      where o.id = trips.org_id
        and o.super_admin_user_id = auth.uid()
    )
  );

drop policy if exists "trips_update_trip_admin" on public.trips;
create policy "trips_update_trip_admin"
  on public.trips for update
  using (
    exists (
      select 1 from public.trip_memberships tm
      where tm.trip_id = trips.id
        and tm.user_id = auth.uid()
        and tm.status = 'active'
        and 'trip_admin' = any(tm.roles)
    )
  )
  with check (
    exists (
      select 1 from public.trip_memberships tm
      where tm.trip_id = trips.id
        and tm.user_id = auth.uid()
        and tm.status = 'active'
        and 'trip_admin' = any(tm.roles)
    )
  );

-- ─── POLICIES: trip_memberships ────────────────────────────────────────────

drop policy if exists "trip_memberships_select_self" on public.trip_memberships;
create policy "trip_memberships_select_self"
  on public.trip_memberships for select
  using (user_id = auth.uid());

drop policy if exists "trip_memberships_select_comembers" on public.trip_memberships;
create policy "trip_memberships_select_comembers"
  on public.trip_memberships for select
  using (
    exists (
      select 1 from public.trip_memberships me
      where me.trip_id = trip_memberships.trip_id
        and me.user_id = auth.uid()
        and me.status = 'active'
    )
  );

drop policy if exists "trip_memberships_write_admin" on public.trip_memberships;
create policy "trip_memberships_write_admin"
  on public.trip_memberships for all
  using (
    exists (
      select 1 from public.trips t
      join public.organizations o on o.id = t.org_id
      where t.id = trip_memberships.trip_id
        and o.super_admin_user_id = auth.uid()
    )
    or exists (
      select 1 from public.trip_memberships admin
      where admin.trip_id = trip_memberships.trip_id
        and admin.user_id = auth.uid()
        and admin.status = 'active'
        and 'trip_admin' = any(admin.roles)
    )
  )
  with check (
    exists (
      select 1 from public.trips t
      join public.organizations o on o.id = t.org_id
      where t.id = trip_memberships.trip_id
        and o.super_admin_user_id = auth.uid()
    )
    or exists (
      select 1 from public.trip_memberships admin
      where admin.trip_id = trip_memberships.trip_id
        and admin.user_id = auth.uid()
        and admin.status = 'active'
        and 'trip_admin' = any(admin.roles)
    )
  );

drop policy if exists "trip_memberships_insert_self_pending" on public.trip_memberships;
create policy "trip_memberships_insert_self_pending"
  on public.trip_memberships for insert
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and roles = array['player']::text[]
  );

-- ─── POLICIES: pending_signups ─────────────────────────────────────────────

drop policy if exists "pending_signups_self" on public.pending_signups;
create policy "pending_signups_self"
  on public.pending_signups for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "pending_signups_admin" on public.pending_signups;
create policy "pending_signups_admin"
  on public.pending_signups for all
  using (
    exists (
      select 1 from public.trip_memberships admin
      where admin.trip_id = pending_signups.trip_id
        and admin.user_id = auth.uid()
        and admin.status = 'active'
        and 'trip_admin' = any(admin.roles)
    )
    or exists (
      select 1 from public.trips t
      join public.organizations o on o.id = t.org_id
      where t.id = pending_signups.trip_id
        and o.super_admin_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.trip_memberships admin
      where admin.trip_id = pending_signups.trip_id
        and admin.user_id = auth.uid()
        and admin.status = 'active'
        and 'trip_admin' = any(admin.roles)
    )
    or exists (
      select 1 from public.trips t
      join public.organizations o on o.id = t.org_id
      where t.id = pending_signups.trip_id
        and o.super_admin_user_id = auth.uid()
    )
  );

-- ─── POLICIES: audit_log ───────────────────────────────────────────────────

drop policy if exists "audit_log_select_self" on public.audit_log;
create policy "audit_log_select_self"
  on public.audit_log for select
  using (actor_user_id = auth.uid());

drop policy if exists "audit_log_select_admin" on public.audit_log;
create policy "audit_log_select_admin"
  on public.audit_log for select
  using (
    trip_id is not null
    and (
      exists (
        select 1 from public.trip_memberships admin
        where admin.trip_id = audit_log.trip_id
          and admin.user_id = auth.uid()
          and admin.status = 'active'
          and 'trip_admin' = any(admin.roles)
      )
      or exists (
        select 1 from public.trips t
        join public.organizations o on o.id = t.org_id
        where t.id = audit_log.trip_id
          and o.super_admin_user_id = auth.uid()
      )
    )
  );

-- Writes only via server-side code (service role bypasses RLS); no INSERT
-- policy is defined on purpose so direct client-side inserts are rejected.

-- ─── POLICIES: announcement_templates ─────────────────────────────────────

drop policy if exists "announcement_templates_select" on public.announcement_templates;
create policy "announcement_templates_select"
  on public.announcement_templates for select
  using (
    trip_id is null
    or exists (
      select 1 from public.trip_memberships tm
      where tm.trip_id = announcement_templates.trip_id
        and tm.user_id = auth.uid()
        and tm.status = 'active'
    )
  );

drop policy if exists "announcement_templates_write_admin" on public.announcement_templates;
create policy "announcement_templates_write_admin"
  on public.announcement_templates for all
  using (
    trip_id is not null
    and (
      exists (
        select 1 from public.trip_memberships admin
        where admin.trip_id = announcement_templates.trip_id
          and admin.user_id = auth.uid()
          and admin.status = 'active'
          and 'trip_admin' = any(admin.roles)
      )
      or exists (
        select 1 from public.trips t
        join public.organizations o on o.id = t.org_id
        where t.id = announcement_templates.trip_id
          and o.super_admin_user_id = auth.uid()
      )
    )
  )
  with check (
    trip_id is not null
    and (
      exists (
        select 1 from public.trip_memberships admin
        where admin.trip_id = announcement_templates.trip_id
          and admin.user_id = auth.uid()
          and admin.status = 'active'
          and 'trip_admin' = any(admin.roles)
      )
      or exists (
        select 1 from public.trips t
        join public.organizations o on o.id = t.org_id
        where t.id = announcement_templates.trip_id
          and o.super_admin_user_id = auth.uid()
      )
    )
  );

-- ─── SEED: global announcement templates ──────────────────────────────────

insert into public.announcement_templates (trip_id, name, body) values
  (null, 'Cars leaving in 15 min', 'Heads up — cars are leaving in 15 minutes. Be at the driveway.'),
  (null, 'Dinner tonight', 'Dinner tonight at [TIME] at [LOCATION]. Don''t be late.'),
  (null, 'Tee time change', 'Tee time change. New details: [DETAILS]'),
  (null, 'Weather update', 'Weather update: [DETAILS]. Plan accordingly.'),
  (null, 'Last call', 'Last call for [EVENT]. See you there.')
on conflict do nothing;

commit;
