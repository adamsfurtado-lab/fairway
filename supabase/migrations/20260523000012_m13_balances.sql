-- Milestone 13: Balances — per-player ledger and payment tracking.
--
-- balance_line_items: debit/credit entries per player per trip.
-- payment_reminders: audit log of reminder messages sent by admins.
--
-- RLS:
--   balance_line_items: users SELECT their own rows OR trip admins; admins only INSERT/UPDATE/DELETE
--   payment_reminders: admins read+write
--
-- All RLS policies use the SECURITY DEFINER helpers is_trip_member() and
-- is_trip_admin() which are already established in the project.

begin;

-- ─── TABLES ───────────────────────────────────────────────────────────────────

create table if not exists public.balance_line_items (
  id                        bigserial primary key,
  trip_id                   bigint       not null references public.trips (id) on delete cascade,
  user_id                   uuid         not null references auth.users (id),
  description               text         not null,
  amount_cents              integer      not null,
  type                      text         not null check (type in ('debit', 'credit')),
  status                    text         not null default 'open' check (status in ('open', 'paid')),
  paid_at                   timestamptz,
  paid_by                   uuid         references auth.users (id),
  rolled_forward_from_trip_id bigint     references public.trips (id),
  created_by                uuid         references auth.users (id),
  created_at                timestamptz  default now()
);

create index if not exists balance_line_items_trip_user_status_idx
  on public.balance_line_items (trip_id, user_id, status);

create table if not exists public.payment_reminders (
  id               bigserial primary key,
  trip_id          bigint       not null references public.trips (id) on delete cascade,
  sent_by          uuid         not null references auth.users (id),
  sent_to_user_ids uuid[]       not null,
  message_body     text         not null,
  sent_at          timestamptz  default now()
);

-- ─── ENABLE RLS ──────────────────────────────────────────────────────────────

alter table public.balance_line_items enable row level security;
alter table public.payment_reminders  enable row level security;

-- ─── POLICIES: balance_line_items ────────────────────────────────────────────

-- Users can see their own rows; trip admins can see all rows for their trip
drop policy if exists "balance_line_items_select" on public.balance_line_items;
create policy "balance_line_items_select"
  on public.balance_line_items for select
  using (
    user_id = auth.uid()
    or public.is_trip_admin(trip_id)
  );

drop policy if exists "balance_line_items_insert_admin" on public.balance_line_items;
create policy "balance_line_items_insert_admin"
  on public.balance_line_items for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "balance_line_items_update_admin" on public.balance_line_items;
create policy "balance_line_items_update_admin"
  on public.balance_line_items for update
  using  (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "balance_line_items_delete_admin" on public.balance_line_items;
create policy "balance_line_items_delete_admin"
  on public.balance_line_items for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: payment_reminders ─────────────────────────────────────────────

drop policy if exists "payment_reminders_select_admin" on public.payment_reminders;
create policy "payment_reminders_select_admin"
  on public.payment_reminders for select
  using (public.is_trip_admin(trip_id));

drop policy if exists "payment_reminders_insert_admin" on public.payment_reminders;
create policy "payment_reminders_insert_admin"
  on public.payment_reminders for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "payment_reminders_update_admin" on public.payment_reminders;
create policy "payment_reminders_update_admin"
  on public.payment_reminders for update
  using  (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "payment_reminders_delete_admin" on public.payment_reminders;
create policy "payment_reminders_delete_admin"
  on public.payment_reminders for delete
  using (public.is_trip_admin(trip_id));

commit;
