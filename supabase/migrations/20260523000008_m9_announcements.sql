-- Milestone 9: announcements, scheduled_announcements, announcement_templates.
--
-- RLS:
--   announcements: all trip members can read; trip admins/captains can insert;
--                  admins can update (pin) and delete.
--   scheduled_announcements: only author + admins.
--   announcement_templates: all members read; admins write.
--
-- All cross-table RLS subqueries use SECURITY DEFINER helpers.

begin;

-- ─── TABLES ───────────────────────────────────────────────────────────────────

create table if not exists public.announcements (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  author_user_id uuid references auth.users (id),
  kind text not null check (kind in ('commissioner', 'captain_team', 'captain_trip', 'match_result', 'session_result', 'cup_clinch', 'system')),
  target_team text check (target_team in ('A', 'B')),  -- null = trip-wide
  body text not null,
  urgency text not null default 'normal' check (urgency in ('normal', 'urgent')),
  pinned boolean default false,
  attachment_url text,
  created_at timestamptz default now()
);

create index if not exists announcements_trip_id_created_at_idx
  on public.announcements (trip_id, created_at desc);

create table if not exists public.scheduled_announcements (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  author_user_id uuid not null references auth.users (id),
  body text not null,
  urgency text not null default 'normal',
  target_team text check (target_team in ('A', 'B')),
  scheduled_for timestamptz not null,
  sent_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists scheduled_announcements_trip_scheduled_idx
  on public.scheduled_announcements (trip_id, scheduled_for)
  where sent_at is null and cancelled_at is null;

create table if not exists public.announcement_templates (
  id bigserial primary key,
  trip_id bigint references public.trips (id) on delete cascade,  -- null = global default
  name text not null,
  body text not null,
  sort_order integer not null default 0
);

-- ─── SEED GLOBAL TEMPLATES ───────────────────────────────────────────────────

insert into public.announcement_templates (trip_id, name, body, sort_order)
select null, name, body, sort_order from (values
  ('Cars leaving in 15 min', 'Heads up — cars are leaving in 15 minutes. Be at the driveway.', 10),
  ('Dinner tonight', 'Dinner tonight at [TIME] at [LOCATION]. Don''t be late.', 20),
  ('Tee time change', 'Tee time change. New details: [DETAILS]', 30),
  ('Weather update', 'Weather update: [DETAILS]. Plan accordingly.', 40),
  ('Last call', 'Last call for [EVENT]. See you there.', 50)
) as t(name, body, sort_order)
where not exists (
  select 1 from public.announcement_templates where trip_id is null
);

-- ─── ENABLE RLS ──────────────────────────────────────────────────────────────

alter table public.announcements enable row level security;
alter table public.scheduled_announcements enable row level security;
alter table public.announcement_templates enable row level security;

-- ─── POLICIES: announcements ─────────────────────────────────────────────────

drop policy if exists "announcements_select_member" on public.announcements;
create policy "announcements_select_member"
  on public.announcements for select
  using (
    public.is_trip_member(trip_id)
    and (target_team is null or exists (
      select 1 from public.trip_memberships tm
      where tm.trip_id = announcements.trip_id
        and tm.user_id = auth.uid()
        and tm.status = 'active'
        and (target_team is null or tm.team = target_team)
    ))
  );

drop policy if exists "announcements_insert_admin_captain" on public.announcements;
create policy "announcements_insert_admin_captain"
  on public.announcements for insert
  with check (
    public.is_trip_member(trip_id)
    and exists (
      select 1 from public.trip_memberships tm
      where tm.trip_id = announcements.trip_id
        and tm.user_id = auth.uid()
        and tm.status = 'active'
        and (
          tm.roles @> array['trip_admin']
          or tm.roles @> array['super_admin']
          or tm.roles @> array['captain']
        )
    )
  );

drop policy if exists "announcements_update_admin" on public.announcements;
create policy "announcements_update_admin"
  on public.announcements for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "announcements_delete_admin" on public.announcements;
create policy "announcements_delete_admin"
  on public.announcements for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: scheduled_announcements ──────────────────────────────────────

drop policy if exists "sched_ann_select" on public.scheduled_announcements;
create policy "sched_ann_select"
  on public.scheduled_announcements for select
  using (public.is_trip_admin(trip_id) or author_user_id = auth.uid());

drop policy if exists "sched_ann_insert" on public.scheduled_announcements;
create policy "sched_ann_insert"
  on public.scheduled_announcements for insert
  with check (public.is_trip_member(trip_id));

drop policy if exists "sched_ann_update_author_admin" on public.scheduled_announcements;
create policy "sched_ann_update_author_admin"
  on public.scheduled_announcements for update
  using (public.is_trip_admin(trip_id) or author_user_id = auth.uid())
  with check (public.is_trip_admin(trip_id) or author_user_id = auth.uid());

drop policy if exists "sched_ann_delete_admin" on public.scheduled_announcements;
create policy "sched_ann_delete_admin"
  on public.scheduled_announcements for delete
  using (public.is_trip_admin(trip_id) or author_user_id = auth.uid());

-- ─── POLICIES: announcement_templates ───────────────────────────────────────

drop policy if exists "templates_select_member" on public.announcement_templates;
create policy "templates_select_member"
  on public.announcement_templates for select
  using (trip_id is null or public.is_trip_member(trip_id));

drop policy if exists "templates_write_admin" on public.announcement_templates;
create policy "templates_write_admin"
  on public.announcement_templates for insert
  with check (trip_id is not null and public.is_trip_admin(trip_id));

drop policy if exists "templates_update_admin" on public.announcement_templates;
create policy "templates_update_admin"
  on public.announcement_templates for update
  using (trip_id is not null and public.is_trip_admin(trip_id))
  with check (trip_id is not null and public.is_trip_admin(trip_id));

drop policy if exists "templates_delete_admin" on public.announcement_templates;
create policy "templates_delete_admin"
  on public.announcement_templates for delete
  using (trip_id is not null and public.is_trip_admin(trip_id));

commit;
