-- Milestone 10: push_subscriptions and notifications tables.
--
-- push_subscriptions: users store their Web Push endpoint + keys.
--   RLS: users only see and manage their own subscriptions.
--
-- notifications: delivery log (insert-only from server).
--   RLS: users read their own; server writes via service role.

begin;

create table if not exists public.push_subscriptions (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_key text not null,
  user_agent text,
  created_at timestamptz default now(),
  unique (endpoint)
);

create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

create table if not exists public.notifications (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  tier integer not null check (tier in (1, 2, 3)),
  event_type text not null,
  payload jsonb not null default '{}',
  channels_attempted text[] not null default '{}',
  channels_succeeded text[],
  created_at timestamptz default now(),
  delivered_at timestamptz,
  read_at timestamptz
);

create index if not exists notifications_user_id_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_trip_id_idx on public.notifications (trip_id, created_at desc);

-- ─── ENABLE RLS ──────────────────────────────────────────────────────────────

alter table public.push_subscriptions enable row level security;
alter table public.notifications enable row level security;

-- ─── POLICIES: push_subscriptions ────────────────────────────────────────────

drop policy if exists "push_sub_select_own" on public.push_subscriptions;
create policy "push_sub_select_own"
  on public.push_subscriptions for select
  using (user_id = auth.uid());

drop policy if exists "push_sub_insert_own" on public.push_subscriptions;
create policy "push_sub_insert_own"
  on public.push_subscriptions for insert
  with check (user_id = auth.uid());

drop policy if exists "push_sub_delete_own" on public.push_subscriptions;
create policy "push_sub_delete_own"
  on public.push_subscriptions for delete
  using (user_id = auth.uid());

-- ─── POLICIES: notifications ──────────────────────────────────────────────────

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications for select
  using (user_id = auth.uid());

-- Inserts come from service-role only (notification engine bypasses RLS)

commit;
