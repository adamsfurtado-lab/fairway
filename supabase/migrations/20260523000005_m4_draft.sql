-- Milestone 4: draft_worksheets, draft_picks, hype_videos, draft_state.
-- round1_blind_picks is deferred to M5 (depends on the matches table).
--
-- draft_state.current_round1_match_id is stored as a plain bigint here;
-- the FK to matches(id) will be added in the M5 migration.
--
-- Idempotent: CREATE TABLE IF NOT EXISTS; policies dropped then recreated.
-- All cross-table RLS checks use the existing SECURITY DEFINER helpers
-- (is_trip_member, is_trip_admin) from 20260523000001.

begin;

-- ─── TABLES ────────────────────────────────────────────────────────────────

create table if not exists public.draft_worksheets (
  id bigserial primary key,
  trip_id bigint not null unique references public.trips (id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'locked', 'revealed')),
  captain_a_locked_at timestamptz,
  captain_b_locked_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists draft_worksheets_trip_id_idx
  on public.draft_worksheets (trip_id);

create table if not exists public.draft_picks (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  team text not null check (team in ('A', 'B')),
  reveal_order integer not null,
  reveal_segment text not null
    check (reveal_segment in ('captain', 'returning', 'new_pick')),
  segment_header text,
  revealed_at timestamptz,
  unique (trip_id, user_id),
  unique (trip_id, reveal_order)
);

create index if not exists draft_picks_trip_id_idx
  on public.draft_picks (trip_id);

create table if not exists public.hype_videos (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  storage_url text not null,
  duration_seconds integer,
  uploaded_by uuid references auth.users (id),
  uploaded_at timestamptz default now(),
  unique (trip_id, user_id)
);

create index if not exists hype_videos_trip_id_idx
  on public.hype_videos (trip_id);

create table if not exists public.draft_state (
  id bigserial primary key,
  trip_id bigint not null unique references public.trips (id) on delete cascade,
  current_view text not null default 'idle'
    check (current_view in (
      'idle', 'rosters', 'pick_hype_video', 'pick_reveal_card',
      'final_board', 'coin_flip', 'round1_matchup_reveal'
    )),
  current_pick_id bigint references public.draft_picks (id),
  -- current_round1_match_id: FK to matches added in M5
  current_round1_match_id bigint,
  current_round1_slot integer,
  round1_first_picker_team text check (round1_first_picker_team in ('A', 'B', null)),
  video_muted boolean default false,
  reveal_hold_seconds integer default 6,
  updated_at timestamptz default now()
);

create index if not exists draft_state_trip_id_idx
  on public.draft_state (trip_id);

-- ─── ENABLE RLS ────────────────────────────────────────────────────────────

alter table public.draft_worksheets enable row level security;
alter table public.draft_picks enable row level security;
alter table public.hype_videos enable row level security;
alter table public.draft_state enable row level security;

-- ─── POLICIES: draft_worksheets ───────────────────────────────────────────

drop policy if exists "draft_worksheets_select_member" on public.draft_worksheets;
create policy "draft_worksheets_select_member"
  on public.draft_worksheets for select
  using (public.is_trip_member(trip_id));

drop policy if exists "draft_worksheets_insert_admin" on public.draft_worksheets;
create policy "draft_worksheets_insert_admin"
  on public.draft_worksheets for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "draft_worksheets_update_admin" on public.draft_worksheets;
create policy "draft_worksheets_update_admin"
  on public.draft_worksheets for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "draft_worksheets_delete_admin" on public.draft_worksheets;
create policy "draft_worksheets_delete_admin"
  on public.draft_worksheets for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: draft_picks ────────────────────────────────────────────────

drop policy if exists "draft_picks_select_member" on public.draft_picks;
create policy "draft_picks_select_member"
  on public.draft_picks for select
  using (public.is_trip_member(trip_id));

drop policy if exists "draft_picks_insert_admin" on public.draft_picks;
create policy "draft_picks_insert_admin"
  on public.draft_picks for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "draft_picks_update_admin" on public.draft_picks;
create policy "draft_picks_update_admin"
  on public.draft_picks for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "draft_picks_delete_admin" on public.draft_picks;
create policy "draft_picks_delete_admin"
  on public.draft_picks for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: hype_videos ────────────────────────────────────────────────

drop policy if exists "hype_videos_select_member" on public.hype_videos;
create policy "hype_videos_select_member"
  on public.hype_videos for select
  using (public.is_trip_member(trip_id));

drop policy if exists "hype_videos_insert_admin" on public.hype_videos;
create policy "hype_videos_insert_admin"
  on public.hype_videos for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "hype_videos_update_admin" on public.hype_videos;
create policy "hype_videos_update_admin"
  on public.hype_videos for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "hype_videos_delete_admin" on public.hype_videos;
create policy "hype_videos_delete_admin"
  on public.hype_videos for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: draft_state ────────────────────────────────────────────────

drop policy if exists "draft_state_select_member" on public.draft_state;
create policy "draft_state_select_member"
  on public.draft_state for select
  using (public.is_trip_member(trip_id));

drop policy if exists "draft_state_insert_admin" on public.draft_state;
create policy "draft_state_insert_admin"
  on public.draft_state for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "draft_state_update_admin" on public.draft_state;
create policy "draft_state_update_admin"
  on public.draft_state for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "draft_state_delete_admin" on public.draft_state;
create policy "draft_state_delete_admin"
  on public.draft_state for delete
  using (public.is_trip_admin(trip_id));

commit;
