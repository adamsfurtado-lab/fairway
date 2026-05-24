-- Milestone 7: hole_scores table.
-- Scorekeepers enter gross scores per hole per player.
-- Net score is precomputed (gross - strokes_received from stroke_allocations).
--
-- RLS: all trip members can read; only the match scorekeeper or trip admin
-- can write. Scorekeeper check uses the denormalized matches.trip_id.
--
-- A SECURITY DEFINER helper via match handles the scorekeeper check,
-- since hole_scores has only match_id (no trip_id column).

begin;

create table if not exists public.hole_scores (
  id bigserial primary key,
  match_id bigint not null references public.matches (id) on delete cascade,
  hole_number integer not null,
  user_id uuid not null references auth.users (id),  -- individual players record gross
  gross_score integer not null,
  net_score integer not null,  -- gross - strokes_received for this hole
  entered_by uuid not null references auth.users (id),
  entered_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (match_id, user_id, hole_number)
);

create index if not exists hole_scores_match_id_idx on public.hole_scores (match_id);
create index if not exists hole_scores_match_hole_idx on public.hole_scores (match_id, hole_number);

-- ─── SECURITY DEFINER HELPER ──────────────────────────────────────────────

-- Scorekeeper or admin check via match_id.
-- Scorekeepers can only write to their assigned match.
create or replace function public.is_scorekeeper_or_admin_via_match(p_match_id bigint)
  returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from matches m
    where m.id = p_match_id
      and (
        public.is_trip_admin(m.trip_id)
        or m.scorekeeper_user_id = auth.uid()
      )
  );
$$;

-- ─── ENABLE RLS ────────────────────────────────────────────────────────────

alter table public.hole_scores enable row level security;

-- ─── POLICIES ──────────────────────────────────────────────────────────────

drop policy if exists "hole_scores_select_member" on public.hole_scores;
create policy "hole_scores_select_member"
  on public.hole_scores for select
  using (public.is_trip_member_via_match(match_id));

drop policy if exists "hole_scores_write_scorekeeper" on public.hole_scores;
create policy "hole_scores_write_scorekeeper"
  on public.hole_scores for insert
  with check (public.is_scorekeeper_or_admin_via_match(match_id));

drop policy if exists "hole_scores_update_scorekeeper" on public.hole_scores;
create policy "hole_scores_update_scorekeeper"
  on public.hole_scores for update
  using (public.is_scorekeeper_or_admin_via_match(match_id))
  with check (public.is_scorekeeper_or_admin_via_match(match_id));

drop policy if exists "hole_scores_delete_admin" on public.hole_scores;
create policy "hole_scores_delete_admin"
  on public.hole_scores for delete
  using (public.is_trip_admin_via_match(match_id));

commit;
