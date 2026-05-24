-- Fix: infinite recursion between trips <-> trip_memberships RLS policies.
--
-- trips_select_member queries trip_memberships (triggering its RLS),
-- trip_memberships_write_admin queries back to trips (triggering trips RLS) → loop.
--
-- Fix: wrap trips→trip_memberships checks in SECURITY DEFINER functions.
-- In Supabase, SECURITY DEFINER functions run as the postgres superuser,
-- which bypasses RLS on the referenced table, breaking the cycle.

begin;

create or replace function public.is_trip_member(p_trip_id bigint)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from trip_memberships
    where trip_id = p_trip_id
      and user_id = auth.uid()
      and status = 'active'
  );
$$;

create or replace function public.is_trip_admin(p_trip_id bigint)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from trip_memberships
    where trip_id = p_trip_id
      and user_id = auth.uid()
      and status = 'active'
      and 'trip_admin' = any(roles)
  );
$$;

-- Recreate trips policies to use the SECURITY DEFINER functions
drop policy if exists "trips_select_member" on public.trips;
create policy "trips_select_member"
  on public.trips for select
  using (public.is_trip_member(id));

drop policy if exists "trips_update_trip_admin" on public.trips;
create policy "trips_update_trip_admin"
  on public.trips for update
  using (public.is_trip_admin(id))
  with check (public.is_trip_admin(id));

commit;
