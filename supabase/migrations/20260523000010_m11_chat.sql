-- Milestone 11: chat channels, messages, and reactions.
--
-- chat_channels: one row per (trip, kind) — main, team_a, team_b.
-- chat_messages: messages in a channel.
-- chat_reactions: emoji reactions on messages.
--
-- RLS:
--   chat_channels:   members can read; admins can insert/update.
--   chat_messages:   members can read; members can insert via can_post_to_channel();
--                    authors and admins can delete.
--   chat_reactions:  members can read; members can insert; users delete their own.
--
-- All cross-table RLS subqueries use SECURITY DEFINER helpers to avoid
-- infinite-recursion (per the project's established pattern).

begin;

-- ─── TABLES ───────────────────────────────────────────────────────────────────

create table if not exists public.chat_channels (
  id bigserial primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  kind text not null check (kind in ('main', 'team_a', 'team_b')),
  unique (trip_id, kind)
);

create index if not exists chat_channels_trip_id_idx
  on public.chat_channels (trip_id);

create table if not exists public.chat_messages (
  id bigserial primary key,
  channel_id bigint not null references public.chat_channels (id) on delete cascade,
  trip_id bigint not null references public.trips (id),
  user_id uuid not null references auth.users (id),
  body text,
  attachment_url text,
  gif_url text,
  created_at timestamptz default now(),
  check (body is not null or attachment_url is not null or gif_url is not null)
);

create index if not exists chat_messages_channel_id_created_at_idx
  on public.chat_messages (channel_id, created_at desc);

create table if not exists public.chat_reactions (
  id bigserial primary key,
  message_id bigint not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  emoji text not null,
  unique (message_id, user_id, emoji)
);

create index if not exists chat_reactions_message_id_idx
  on public.chat_reactions (message_id);

-- ─── SECURITY DEFINER HELPERS ─────────────────────────────────────────────────

-- Resolve the trip_id from a channel_id without triggering chat_channels RLS.
create or replace function public.is_trip_member_via_channel(p_channel_id bigint)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from chat_channels cc
    join trip_memberships tm on tm.trip_id = cc.trip_id
    where cc.id = p_channel_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
  );
$$;

-- Resolve the trip_id from a message_id without triggering chat_messages RLS.
create or replace function public.is_trip_member_via_message(p_message_id bigint)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from chat_messages cm
    join trip_memberships tm on tm.trip_id = cm.trip_id
    where cm.id = p_message_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
  );
$$;

-- Check whether the current user is allowed to post to a channel.
--   kind = 'main'   -> any trip member
--   kind = 'team_a' -> only Team A members
--   kind = 'team_b' -> only Team B members
create or replace function public.can_post_to_channel(p_channel_id bigint)
  returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from chat_channels cc
    join trip_memberships tm on tm.trip_id = cc.trip_id
    where cc.id = p_channel_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
      and (
        cc.kind = 'main'
        or (cc.kind = 'team_a' and tm.team = 'A')
        or (cc.kind = 'team_b' and tm.team = 'B')
      )
  );
$$;

-- Return the trip_id for a message (used for auth checks in delete policy).
create or replace function public.get_message_trip_id(p_message_id bigint)
  returns bigint
  language sql
  stable
  security definer
  set search_path = public
as $$
  select trip_id from chat_messages where id = p_message_id;
$$;

-- ─── ENABLE RLS ──────────────────────────────────────────────────────────────

alter table public.chat_channels enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_reactions enable row level security;

-- ─── POLICIES: chat_channels ─────────────────────────────────────────────────

drop policy if exists "chat_channels_select_member" on public.chat_channels;
create policy "chat_channels_select_member"
  on public.chat_channels for select
  using (public.is_trip_member(trip_id));

drop policy if exists "chat_channels_insert_admin" on public.chat_channels;
create policy "chat_channels_insert_admin"
  on public.chat_channels for insert
  with check (public.is_trip_admin(trip_id));

drop policy if exists "chat_channels_update_admin" on public.chat_channels;
create policy "chat_channels_update_admin"
  on public.chat_channels for update
  using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

-- ─── POLICIES: chat_messages ─────────────────────────────────────────────────

drop policy if exists "chat_messages_select_member" on public.chat_messages;
create policy "chat_messages_select_member"
  on public.chat_messages for select
  using (public.is_trip_member_via_channel(channel_id));

drop policy if exists "chat_messages_insert_member" on public.chat_messages;
create policy "chat_messages_insert_member"
  on public.chat_messages for insert
  with check (
    user_id = auth.uid()
    and public.can_post_to_channel(channel_id)
  );

-- Authors can delete their own messages; admins can delete any message.
drop policy if exists "chat_messages_delete_author_or_admin" on public.chat_messages;
create policy "chat_messages_delete_author_or_admin"
  on public.chat_messages for delete
  using (
    user_id = auth.uid()
    or public.is_trip_admin(trip_id)
  );

-- ─── POLICIES: chat_reactions ─────────────────────────────────────────────────

drop policy if exists "chat_reactions_select_member" on public.chat_reactions;
create policy "chat_reactions_select_member"
  on public.chat_reactions for select
  using (public.is_trip_member_via_message(message_id));

drop policy if exists "chat_reactions_insert_member" on public.chat_reactions;
create policy "chat_reactions_insert_member"
  on public.chat_reactions for insert
  with check (
    user_id = auth.uid()
    and public.is_trip_member_via_message(message_id)
  );

drop policy if exists "chat_reactions_delete_own" on public.chat_reactions;
create policy "chat_reactions_delete_own"
  on public.chat_reactions for delete
  using (user_id = auth.uid());

commit;
