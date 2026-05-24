-- Milestone 2: courses, course_holes, player_course_handicaps.
-- Covers all course data and computed course handicaps used throughout the
-- stroke-allocation engine (RULES.md §3).
--
-- Idempotent: every CREATE uses IF NOT EXISTS; every policy is dropped and
-- recreated before creation; helper functions use CREATE OR REPLACE.
--
-- RLS note: raw cross-table subqueries inside policies cause infinite
-- recursion in Supabase. All checks use the SECURITY DEFINER helpers
-- established in 20260523000001_fix_rls_recursion.sql:
--   public.is_trip_member(p_trip_id bigint)
--   public.is_trip_admin(p_trip_id bigint)
-- For course_holes (no trip_id column) two new via-course helpers are
-- created here following the same pattern.
--
-- Structure: tables + indexes → helper functions → enable RLS → policies.
-- (Functions must come after tables because LANGUAGE sql validates the body.)

begin;

-- ─── TABLES ────────────────────────────────────────────────────────────────

create table if not exists public.courses (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  name text not null,
  city text,
  state text,
  par integer not null default 72,
  rating numeric(4, 1) not null,
  slope integer not null,
  created_at timestamptz default now()
);

create index if not exists courses_trip_id_idx
  on public.courses (trip_id);

create table if not exists public.course_holes (
  id bigserial primary key,
  course_id bigint not null references public.courses (id) on delete cascade,
  hole_number integer not null check (hole_number between 1 and 18),
  par integer not null,
  stroke_index integer not null check (stroke_index between 1 and 18),
  yardage integer,
  unique (course_id, hole_number),
  unique (course_id, stroke_index)
);

create index if not exists course_holes_course_id_idx
  on public.course_holes (course_id);

create table if not exists public.player_course_handicaps (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  course_id bigint not null references public.courses (id),
  course_handicap integer not null,
  course_handicap_unrounded numeric(5, 2) not null,
  computed_at timestamptz default now(),
  unique (trip_id, user_id, course_id)
);

create index if not exists player_course_handicaps_trip_user_idx
  on public.player_course_handicaps (trip_id, user_id);

-- ─── SECURITY DEFINER HELPERS (via-course lookups) ────────────────────────

create or replace function public.is_trip_member_via_course(p_course_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from courses c
    where c.id = p_course_id
      and public.is_trip_member(c.trip_id)
  );
$$;

create or replace function public.is_trip_admin_via_course(p_course_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from courses c
    where c.id = p_course_id
      and public.is_trip_admin(c.trip_id)
  );
$$;

-- ─── ENABLE RLS ────────────────────────────────────────────────────────────

alter table public.courses enable row level security;
alter table public.course_holes enable row level security;
alter table public.player_course_handicaps enable row level security;

-- ─── POLICIES: courses ─────────────────────────────────────────────────────

drop policy if exists "courses_select_member" on public.courses;
create policy "courses_select_member"
  on public.courses for select
  using (public.is_trip_member(trip_id));

drop policy if exists "courses_insert_admin" on public.courses;
create policy "courses_insert_admin"
  on public.courses for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "courses_update_admin" on public.courses;
create policy "courses_update_admin"
  on public.courses for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "courses_delete_admin" on public.courses;
create policy "courses_delete_admin"
  on public.courses for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: course_holes ────────────────────────────────────────────────

drop policy if exists "course_holes_select_member" on public.course_holes;
create policy "course_holes_select_member"
  on public.course_holes for select
  using (public.is_trip_member_via_course(course_id));

drop policy if exists "course_holes_insert_admin" on public.course_holes;
create policy "course_holes_insert_admin"
  on public.course_holes for insert
  with check (public.is_trip_admin_via_course(course_id));

drop policy if exists "course_holes_update_admin" on public.course_holes;
create policy "course_holes_update_admin"
  on public.course_holes for update
  using (public.is_trip_admin_via_course(course_id))
  with check (public.is_trip_admin_via_course(course_id));

drop policy if exists "course_holes_delete_admin" on public.course_holes;
create policy "course_holes_delete_admin"
  on public.course_holes for delete
  using (public.is_trip_admin_via_course(course_id));

-- ─── POLICIES: player_course_handicaps ────────────────────────────────────

-- All trip members can read computed handicaps (needed on scorecards, lineup).
drop policy if exists "player_course_handicaps_select_member" on public.player_course_handicaps;
create policy "player_course_handicaps_select_member"
  on public.player_course_handicaps for select
  using (public.is_trip_member(trip_id));

-- Only admins write handicap records; players never compute their own.
drop policy if exists "player_course_handicaps_insert_admin" on public.player_course_handicaps;
create policy "player_course_handicaps_insert_admin"
  on public.player_course_handicaps for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "player_course_handicaps_update_admin" on public.player_course_handicaps;
create policy "player_course_handicaps_update_admin"
  on public.player_course_handicaps for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "player_course_handicaps_delete_admin" on public.player_course_handicaps;
create policy "player_course_handicaps_delete_admin"
  on public.player_course_handicaps for delete
  using (public.is_trip_admin(trip_id));

commit;
