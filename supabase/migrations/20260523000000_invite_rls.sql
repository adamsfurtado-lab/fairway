-- Allow unauthenticated users to read trips with invite_enabled = true.
-- Required for the /join/[slug] landing page, which validates the invite
-- token before rendering. The token itself is the access credential.

begin;

drop policy if exists "trips_select_invite_public" on public.trips;
create policy "trips_select_invite_public"
  on public.trips for select
  using (invite_enabled = true);

commit;
