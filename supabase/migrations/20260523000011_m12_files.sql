-- Milestone 12: file categories and files for per-trip document storage.
--
-- file_categories: named buckets that group uploaded files.
-- files: uploaded file metadata (actual bytes live in 'trip-files' storage bucket).
--
-- RLS:
--   file_categories: all trip members can SELECT; admins INSERT/UPDATE/DELETE
--   files:           all trip members can SELECT; admins INSERT/DELETE
--
-- All RLS policies use the SECURITY DEFINER helpers is_trip_member() and
-- is_trip_admin() which are already established in the project.

begin;

-- ─── TABLES ───────────────────────────────────────────────────────────────────

create table if not exists public.file_categories (
  id         bigserial primary key,
  trip_id    bigint  not null references public.trips (id) on delete cascade,
  name       text    not null,
  sort_order integer not null default 0
);

create index if not exists file_categories_trip_id_idx
  on public.file_categories (trip_id, sort_order);

create table if not exists public.files (
  id            bigserial primary key,
  trip_id       bigint       not null references public.trips (id) on delete cascade,
  category_id   bigint       references public.file_categories (id) on delete set null,
  name          text         not null,
  storage_url   text         not null,
  content_type  text         not null,
  size_bytes    bigint       not null,
  uploaded_by   uuid         not null references auth.users (id),
  created_at    timestamptz  default now()
);

create index if not exists files_trip_id_idx       on public.files (trip_id);
create index if not exists files_category_id_idx   on public.files (category_id);

-- ─── ENABLE RLS ──────────────────────────────────────────────────────────────

alter table public.file_categories enable row level security;
alter table public.files           enable row level security;

-- ─── POLICIES: file_categories ───────────────────────────────────────────────

drop policy if exists "file_categories_select_member" on public.file_categories;
create policy "file_categories_select_member"
  on public.file_categories for select
  using (public.is_trip_member(trip_id));

drop policy if exists "file_categories_insert_admin" on public.file_categories;
create policy "file_categories_insert_admin"
  on public.file_categories for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "file_categories_update_admin" on public.file_categories;
create policy "file_categories_update_admin"
  on public.file_categories for update
  using  (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "file_categories_delete_admin" on public.file_categories;
create policy "file_categories_delete_admin"
  on public.file_categories for delete
  using (public.is_trip_admin(trip_id));

-- ─── POLICIES: files ─────────────────────────────────────────────────────────

drop policy if exists "files_select_member" on public.files;
create policy "files_select_member"
  on public.files for select
  using (public.is_trip_member(trip_id));

drop policy if exists "files_insert_admin" on public.files;
create policy "files_insert_admin"
  on public.files for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "files_delete_admin" on public.files;
create policy "files_delete_admin"
  on public.files for delete
  using (public.is_trip_admin(trip_id));

commit;
