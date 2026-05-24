-- Milestone 5: sessions, format_groups, matches, match_players,
-- stroke_allocations, round1_blind_picks, agenda_items, carpools,
-- carpool_passengers.
--
-- Also adds the deferred FK from draft_state.current_round1_match_id
-- → matches(id) that was left as a plain bigint in M4.
--
-- Idempotent: CREATE TABLE IF NOT EXISTS; policies dropped then recreated;
-- helpers use CREATE OR REPLACE.
--
-- SECURITY DEFINER pattern (mandatory for all cross-table RLS):
--   sessions has trip_id → use is_trip_member/is_trip_admin directly.
--   format_groups has session_id only → via-session helpers below.
--   matches has trip_id denormalized → use is_trip_member/is_trip_admin directly.
--   match_players / stroke_allocations / round1_blind_picks → via-match helpers.
--   carpools has trip_id → use is_trip_member/is_trip_admin directly.
--   carpool_passengers has carpool_id only → via-carpool helpers.
--   agenda_items has trip_id → use is_trip_member/is_trip_admin directly.

begin;

-- ─── TABLES ────────────────────────────────────────────────────────────────

create table if not exists public.sessions (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  course_id bigint not null references public.courses (id),
  name text not null,
  session_date date not null,
  start_type text not null default 'sequential'
    check (start_type in ('sequential', 'shotgun')),
  start_time time,
  lineup_lock_status text not null default 'open'
    check (lineup_lock_status in ('open', 'a_locked', 'b_locked', 'locked')),
  holes_played text not null default 'all_18'
    check (holes_played in ('all_18', 'front_9', 'back_9')),
  sort_order integer not null,
  created_at timestamptz default now()
);

create index if not exists sessions_trip_id_idx on public.sessions (trip_id);
create index if not exists sessions_session_date_idx on public.sessions (trip_id, session_date);

create table if not exists public.format_groups (
  id bigserial primary key,
  session_id bigint not null references public.sessions (id) on delete cascade,
  format text not null
    check (format in ('best_ball', 'singles', 'foursomes', 'scramble_2', 'scramble_4')),
  holes integer not null check (holes in (9, 18)),
  sort_order integer not null
);

create index if not exists format_groups_session_id_idx on public.format_groups (session_id);

create table if not exists public.matches (
  id bigserial primary key,
  format_group_id bigint not null references public.format_groups (id) on delete cascade,
  trip_id bigint not null references public.trips (id),  -- denormalized for RLS
  slot_number integer not null,
  tee_time time,
  shotgun_hole integer,
  point_value numeric(4, 2) not null,
  point_value_is_auto boolean default true,
  scorekeeper_user_id uuid references auth.users (id),
  state text not null default 'pending'
    check (state in ('pending', 'in_progress', 'final', 'conceded')),
  final_state_text text,
  points_team_a numeric(4, 2),
  points_team_b numeric(4, 2),
  locked_by_team_a_at timestamptz,
  locked_by_team_b_at timestamptz,
  completed_at timestamptz
);

create index if not exists matches_trip_id_idx on public.matches (trip_id);
create index if not exists matches_format_group_id_idx on public.matches (format_group_id);

create table if not exists public.match_players (
  id bigserial primary key,
  match_id bigint not null references public.matches (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  team text not null check (team in ('A', 'B')),
  slot_position integer not null,
  unique (match_id, user_id)
);

create index if not exists match_players_match_id_idx on public.match_players (match_id);

create table if not exists public.stroke_allocations (
  id bigserial primary key,
  match_id bigint not null references public.matches (id) on delete cascade,
  user_id uuid references auth.users (id),  -- null for team strokes (foursomes/scramble)
  team text check (team in ('A', 'B')),
  hole_number integer not null,
  strokes_received integer not null default 0 check (strokes_received in (0, 1, 2)),
  playing_handicap integer not null
);

create index if not exists stroke_allocations_match_user_idx on public.stroke_allocations (match_id, user_id);
create index if not exists stroke_allocations_match_team_idx on public.stroke_allocations (match_id, team);

create table if not exists public.round1_blind_picks (
  id bigserial primary key,
  match_id bigint not null references public.matches (id) on delete cascade,
  team text not null check (team in ('A', 'B')),
  slot_position integer not null,
  user_id uuid references auth.users (id),  -- null until picked
  picked_at timestamptz,
  is_first_picker boolean not null,
  unique (match_id, team, slot_position)
);

create index if not exists round1_blind_picks_match_id_idx on public.round1_blind_picks (match_id);

create table if not exists public.agenda_items (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  day_date date not null,
  start_time timetz,
  end_time timetz,
  title text not null,
  location_text text,
  location_lat numeric(9, 6),
  location_lng numeric(9, 6),
  notes text,
  category text check (category in ('travel', 'meal', 'play', 'misc')),
  type text not null default 'event' check (type in ('event', 'carpool')),
  created_at timestamptz default now()
);

create index if not exists agenda_items_trip_date_idx on public.agenda_items (trip_id, day_date);

create table if not exists public.carpools (
  id bigserial primary key,
  agenda_item_id bigint not null unique references public.agenda_items (id) on delete cascade,
  trip_id bigint not null references public.trips (id),
  driver_user_id uuid not null references auth.users (id),
  capacity integer not null,
  from_location text,
  to_location text
);

create index if not exists carpools_trip_id_idx on public.carpools (trip_id);

create table if not exists public.carpool_passengers (
  id bigserial primary key,
  carpool_id bigint not null references public.carpools (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  status text not null default 'claimed' check (status in ('claimed', 'assigned')),
  claimed_at timestamptz default now(),
  unique (carpool_id, user_id)
);

create index if not exists carpool_passengers_carpool_id_idx on public.carpool_passengers (carpool_id);

-- ─── ADD DEFERRED FK: draft_state → matches ───────────────────────────────

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'draft_state_current_round1_match_id_fkey'
  ) then
    alter table public.draft_state
      add constraint draft_state_current_round1_match_id_fkey
      foreign key (current_round1_match_id) references public.matches (id);
  end if;
end$$;

-- ─── SECURITY DEFINER HELPERS ─────────────────────────────────────────────

-- format_groups: session_id → sessions.trip_id
create or replace function public.is_trip_member_via_session(p_session_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from sessions s
    where s.id = p_session_id
      and public.is_trip_member(s.trip_id)
  );
$$;

create or replace function public.is_trip_admin_via_session(p_session_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from sessions s
    where s.id = p_session_id
      and public.is_trip_admin(s.trip_id)
  );
$$;

-- match_players / stroke_allocations / round1_blind_picks: match_id → matches.trip_id
create or replace function public.is_trip_member_via_match(p_match_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from matches m
    where m.id = p_match_id
      and public.is_trip_member(m.trip_id)
  );
$$;

create or replace function public.is_trip_admin_via_match(p_match_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from matches m
    where m.id = p_match_id
      and public.is_trip_admin(m.trip_id)
  );
$$;

-- carpool_passengers: carpool_id → carpools.trip_id
create or replace function public.is_trip_member_via_carpool(p_carpool_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from carpools c
    where c.id = p_carpool_id
      and public.is_trip_member(c.trip_id)
  );
$$;

create or replace function public.is_trip_admin_via_carpool(p_carpool_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from carpools c
    where c.id = p_carpool_id
      and public.is_trip_admin(c.trip_id)
  );
$$;

-- ─── ENABLE RLS ────────────────────────────────────────────────────────────

alter table public.sessions enable row level security;
alter table public.format_groups enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.stroke_allocations enable row level security;
alter table public.round1_blind_picks enable row level security;
alter table public.agenda_items enable row level security;
alter table public.carpools enable row level security;
alter table public.carpool_passengers enable row level security;

-- ─── POLICIES: sessions ────────────────────────────────────────────────────

drop policy if exists "sessions_select_member" on public.sessions;
create policy "sessions_select_member" on public.sessions for select
  using (public.is_trip_member(trip_id));

drop policy if exists "sessions_insert_admin" on public.sessions;
create policy "sessions_insert_admin" on public.sessions for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "sessions_update_admin" on public.sessions;
create policy "sessions_update_admin" on public.sessions for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "sessions_delete_admin" on public.sessions;
create policy "sessions_delete_admin" on public.sessions for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: format_groups ──────────────────────────────────────────────

drop policy if exists "format_groups_select_member" on public.format_groups;
create policy "format_groups_select_member" on public.format_groups for select
  using (public.is_trip_member_via_session(session_id));

drop policy if exists "format_groups_insert_admin" on public.format_groups;
create policy "format_groups_insert_admin" on public.format_groups for insert
  with check (public.is_trip_admin_via_session(session_id));

drop policy if exists "format_groups_update_admin" on public.format_groups;
create policy "format_groups_update_admin" on public.format_groups for update
  using (public.is_trip_admin_via_session(session_id))
  with check (public.is_trip_admin_via_session(session_id));

drop policy if exists "format_groups_delete_admin" on public.format_groups;
create policy "format_groups_delete_admin" on public.format_groups for delete
  using (public.is_trip_admin_via_session(session_id));

-- ─── POLICIES: matches ────────────────────────────────────────────────────

drop policy if exists "matches_select_member" on public.matches;
create policy "matches_select_member" on public.matches for select
  using (public.is_trip_member(trip_id));

drop policy if exists "matches_insert_admin" on public.matches;
create policy "matches_insert_admin" on public.matches for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "matches_update_admin" on public.matches;
create policy "matches_update_admin" on public.matches for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "matches_delete_admin" on public.matches;
create policy "matches_delete_admin" on public.matches for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: match_players ──────────────────────────────────────────────

drop policy if exists "match_players_select_member" on public.match_players;
create policy "match_players_select_member" on public.match_players for select
  using (public.is_trip_member_via_match(match_id));

drop policy if exists "match_players_insert_admin" on public.match_players;
create policy "match_players_insert_admin" on public.match_players for insert
  with check (public.is_trip_admin_via_match(match_id));

drop policy if exists "match_players_update_admin" on public.match_players;
create policy "match_players_update_admin" on public.match_players for update
  using (public.is_trip_admin_via_match(match_id))
  with check (public.is_trip_admin_via_match(match_id));

drop policy if exists "match_players_delete_admin" on public.match_players;
create policy "match_players_delete_admin" on public.match_players for delete
  using (public.is_trip_admin_via_match(match_id));

-- ─── POLICIES: stroke_allocations ────────────────────────────────────────

drop policy if exists "stroke_allocations_select_member" on public.stroke_allocations;
create policy "stroke_allocations_select_member" on public.stroke_allocations for select
  using (public.is_trip_member_via_match(match_id));

drop policy if exists "stroke_allocations_insert_admin" on public.stroke_allocations;
create policy "stroke_allocations_insert_admin" on public.stroke_allocations for insert
  with check (public.is_trip_admin_via_match(match_id));

drop policy if exists "stroke_allocations_update_admin" on public.stroke_allocations;
create policy "stroke_allocations_update_admin" on public.stroke_allocations for update
  using (public.is_trip_admin_via_match(match_id))
  with check (public.is_trip_admin_via_match(match_id));

drop policy if exists "stroke_allocations_delete_admin" on public.stroke_allocations;
create policy "stroke_allocations_delete_admin" on public.stroke_allocations for delete
  using (public.is_trip_admin_via_match(match_id));

-- ─── POLICIES: round1_blind_picks ────────────────────────────────────────

drop policy if exists "round1_blind_picks_select_member" on public.round1_blind_picks;
create policy "round1_blind_picks_select_member" on public.round1_blind_picks for select
  using (public.is_trip_member_via_match(match_id));

drop policy if exists "round1_blind_picks_insert_admin" on public.round1_blind_picks;
create policy "round1_blind_picks_insert_admin" on public.round1_blind_picks for insert
  with check (public.is_trip_admin_via_match(match_id));

drop policy if exists "round1_blind_picks_update_admin" on public.round1_blind_picks;
create policy "round1_blind_picks_update_admin" on public.round1_blind_picks for update
  using (public.is_trip_admin_via_match(match_id))
  with check (public.is_trip_admin_via_match(match_id));

drop policy if exists "round1_blind_picks_delete_admin" on public.round1_blind_picks;
create policy "round1_blind_picks_delete_admin" on public.round1_blind_picks for delete
  using (public.is_trip_admin_via_match(match_id));

-- ─── POLICIES: agenda_items ───────────────────────────────────────────────

drop policy if exists "agenda_items_select_member" on public.agenda_items;
create policy "agenda_items_select_member" on public.agenda_items for select
  using (public.is_trip_member(trip_id));

drop policy if exists "agenda_items_insert_admin" on public.agenda_items;
create policy "agenda_items_insert_admin" on public.agenda_items for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "agenda_items_update_admin" on public.agenda_items;
create policy "agenda_items_update_admin" on public.agenda_items for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "agenda_items_delete_admin" on public.agenda_items;
create policy "agenda_items_delete_admin" on public.agenda_items for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: carpools ───────────────────────────────────────────────────

drop policy if exists "carpools_select_member" on public.carpools;
create policy "carpools_select_member" on public.carpools for select
  using (public.is_trip_member(trip_id));

drop policy if exists "carpools_insert_admin" on public.carpools;
create policy "carpools_insert_admin" on public.carpools for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "carpools_update_admin" on public.carpools;
create policy "carpools_update_admin" on public.carpools for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "carpools_delete_admin" on public.carpools;
create policy "carpools_delete_admin" on public.carpools for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: carpool_passengers ────────────────────────────────────────

drop policy if exists "carpool_passengers_select_member" on public.carpool_passengers;
create policy "carpool_passengers_select_member" on public.carpool_passengers for select
  using (public.is_trip_member_via_carpool(carpool_id));

-- Any trip member can claim or unclaim their own seat.
drop policy if exists "carpool_passengers_insert_member_own" on public.carpool_passengers;
create policy "carpool_passengers_insert_member_own" on public.carpool_passengers for insert
  with check (
    user_id = auth.uid()
    and public.is_trip_member_via_carpool(carpool_id)
  );

drop policy if exists "carpool_passengers_delete_member_own" on public.carpool_passengers;
create policy "carpool_passengers_delete_member_own" on public.carpool_passengers for delete
  using (
    user_id = auth.uid()
    and public.is_trip_member_via_carpool(carpool_id)
  );

-- Admins can manage any passenger row (assign, remove).
drop policy if exists "carpool_passengers_all_admin" on public.carpool_passengers;
create policy "carpool_passengers_all_admin" on public.carpool_passengers for all
  using (public.is_trip_admin_via_carpool(carpool_id))
  with check (public.is_trip_admin_via_carpool(carpool_id));

commit;
