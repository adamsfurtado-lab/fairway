-- Fix remaining RLS recursion cycle: trips_all_super_admin → organizations
-- (with RLS) → organizations_select_member → trips (with RLS) → loop.
--
-- Solution: wrap the trips→organizations check in a SECURITY DEFINER
-- function so the organizations table is read without triggering its RLS.

begin;

create or replace function public.is_trip_org_super_admin(p_org_id bigint)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from organizations
    where id = p_org_id
      and super_admin_user_id = auth.uid()
  );
$$;

drop policy if exists "trips_all_super_admin" on public.trips;
create policy "trips_all_super_admin"
  on public.trips for all
  using (public.is_trip_org_super_admin(org_id))
  with check (public.is_trip_org_super_admin(org_id));

commit;
