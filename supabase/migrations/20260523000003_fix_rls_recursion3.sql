-- Fix recursion in trip_memberships policies.
--
-- trip_memberships_select_comembers queries trip_memberships from within a
-- trip_memberships SELECT policy → self-referential recursion.
--
-- trip_memberships_write_admin queries both trips (triggering trips RLS) and
-- trip_memberships (self-referential) → two more recursion paths.
--
-- Fix: wrap all cross-table and self-referential checks in SECURITY DEFINER
-- functions so they execute as postgres (superuser) without triggering RLS.

begin;

-- Helper: is the current user a super admin for the org that owns this trip?
-- Queries trips + organizations without RLS.
create or replace function public.is_super_admin_for_trip(p_trip_id bigint)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from trips t
    join organizations o on o.id = t.org_id
    where t.id = p_trip_id
      and o.super_admin_user_id = auth.uid()
  );
$$;

-- Fix trip_memberships_select_comembers: replace self-referential subquery
-- with is_trip_member (already SECURITY DEFINER from migration 000001).
drop policy if exists "trip_memberships_select_comembers" on public.trip_memberships;
create policy "trip_memberships_select_comembers"
  on public.trip_memberships for select
  using (public.is_trip_member(trip_id));

-- Fix trip_memberships_write_admin: replace both the self-referential
-- trip_memberships subquery and the trips+organizations subquery with
-- SECURITY DEFINER functions.
drop policy if exists "trip_memberships_write_admin" on public.trip_memberships;
create policy "trip_memberships_write_admin"
  on public.trip_memberships for all
  using (
    public.is_super_admin_for_trip(trip_id)
    or public.is_trip_admin(trip_id)
  )
  with check (
    public.is_super_admin_for_trip(trip_id)
    or public.is_trip_admin(trip_id)
  );

commit;
