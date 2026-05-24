'use server';

import { createClient, createAdminClient } from '@/lib/db/server';

type ActionResult = { ok: true } | { ok: false; error: string };

// ── Auth helper ───────────────────────────────────────────────────────────────

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

// ── sendMessage ───────────────────────────────────────────────────────────────

export type SendMessageInput = {
  body: string | undefined;
  gifUrl: string | undefined;
};

export async function sendMessage(
  channelId: number,
  input: SendMessageInput,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const { body, gifUrl } = input;
  if (!body?.trim() && !gifUrl?.trim()) {
    return { ok: false, error: 'Message must have a body or a GIF.' };
  }

  const admin = createAdminClient();

  // Resolve trip_id from channel — used for audit log and to store on message.
  const { data: channel } = await admin
    .from('chat_channels')
    .select('id, trip_id')
    .eq('id', channelId)
    .maybeSingle();

  if (!channel) return { ok: false, error: 'Channel not found.' };

  // Verify the user can post (respects team restrictions).
  // We call the DB function directly via rpc so we don't bypass RLS for the
  // permission check itself.
  const { data: canPost } = await admin.rpc('can_post_to_channel', {
    p_channel_id: channelId,
  });
  // Supabase rpc returns a single boolean; it can be null if the function
  // returns NULL (shouldn't happen here, but guard anyway).
  if (!canPost) return { ok: false, error: 'You are not permitted to post in this channel.' };

  const { data: inserted, error } = await admin
    .from('chat_messages')
    .insert({
      channel_id: channelId,
      trip_id: channel.trip_id,
      user_id: user.id,
      body: body?.trim() ?? null,
      gif_url: gifUrl?.trim() ?? null,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'chat.message.sent',
    actor_user_id: user.id,
    target_entity_type: 'chat_message',
    target_entity_id: String(inserted.id),
    trip_id: channel.trip_id,
    after_json: {
      id: inserted.id,
      channel_id: channelId,
      has_gif: Boolean(gifUrl?.trim()),
    },
  });

  return { ok: true };
}

// ── deleteMessage ─────────────────────────────────────────────────────────────

export async function deleteMessage(messageId: number): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { data: msg } = await admin
    .from('chat_messages')
    .select('id, trip_id, user_id')
    .eq('id', messageId)
    .maybeSingle();

  if (!msg) return { ok: false, error: 'Message not found.' };

  const isAuthor = msg.user_id === user.id;

  if (!isAuthor) {
    // Check if caller is a trip admin.
    const { data: mem } = await admin
      .from('trip_memberships')
      .select('roles')
      .eq('trip_id', msg.trip_id)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    const roles = (mem?.roles as string[] | null) ?? [];
    const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
    if (!isAdmin) return { ok: false, error: 'Not authorized to delete this message.' };
  }

  const { error } = await admin
    .from('chat_messages')
    .delete()
    .eq('id', messageId);

  if (error) return { ok: false, error: error.message };

  await admin.from('audit_log').insert({
    action: 'chat.message.deleted',
    actor_user_id: user.id,
    target_entity_type: 'chat_message',
    target_entity_id: String(messageId),
    trip_id: msg.trip_id,
    after_json: { id: messageId, deleted: true },
  });

  return { ok: true };
}

// ── addReaction ───────────────────────────────────────────────────────────────

export async function addReaction(
  messageId: number,
  emoji: string,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Verify the message exists and caller is a trip member.
  const { data: msg } = await admin
    .from('chat_messages')
    .select('id, trip_id')
    .eq('id', messageId)
    .maybeSingle();

  if (!msg) return { ok: false, error: 'Message not found.' };

  const { data: mem } = await admin
    .from('trip_memberships')
    .select('id')
    .eq('trip_id', msg.trip_id)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!mem) return { ok: false, error: 'Not a member of this trip.' };

  // Upsert — ignore if already exists (unique constraint).
  const { error } = await admin
    .from('chat_reactions')
    .upsert(
      { message_id: messageId, user_id: user.id, emoji },
      { onConflict: 'message_id,user_id,emoji', ignoreDuplicates: true },
    );

  if (error) return { ok: false, error: error.message };

  return { ok: true };
}

// ── removeReaction ────────────────────────────────────────────────────────────

export async function removeReaction(
  messageId: number,
  emoji: string,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { error } = await admin
    .from('chat_reactions')
    .delete()
    .eq('message_id', messageId)
    .eq('user_id', user.id)
    .eq('emoji', emoji);

  if (error) return { ok: false, error: error.message };

  return { ok: true };
}

// ── ensureChannels ────────────────────────────────────────────────────────────
// Creates the three standard channels for a trip if they don't already exist.
// Intended to be called from the chat page server component (admin).

export async function ensureChannels(tripId: number): Promise<ActionResult> {
  const admin = createAdminClient();

  const kinds = ['main', 'team_a', 'team_b'] as const;

  for (const kind of kinds) {
    const { error } = await admin
      .from('chat_channels')
      .upsert(
        { trip_id: tripId, kind },
        { onConflict: 'trip_id,kind', ignoreDuplicates: true },
      );
    if (error) return { ok: false, error: error.message };
  }

  return { ok: true };
}

// ── ChatChannelInfo ───────────────────────────────────────────────────────────

export type ChatChannelInfo = {
  id: number;
  kind: 'main' | 'team_a' | 'team_b';
};

// ── getChannelMessages ────────────────────────────────────────────────────────
// Loads the last N messages (with author name + reactions) for a channel.
// Called from the page server component and from the client when switching tabs.

export type MessageAuthor = {
  userId: string;
  name: string;
};

export type ReactionSummary = {
  emoji: string;
  count: number;
  reactedByMe: boolean;
};

export type ChatMessageItem = {
  id: number;
  channelId: number;
  tripId: number;
  userId: string;
  body: string | null;
  gifUrl: string | null;
  createdAt: string;
  author: MessageAuthor;
  reactions: ReactionSummary[];
};

export async function getChannelMessages(
  channelId: number,
  limit = 50,
): Promise<{ ok: true; messages: ChatMessageItem[]; currentUserId: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!user) return { ok: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  // Load messages
  const { data: rows, error } = await admin
    .from('chat_messages')
    .select('id, channel_id, trip_id, user_id, body, gif_url, created_at')
    .eq('channel_id', channelId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return { ok: false, error: error.message };

  const messages = (rows ?? []).reverse(); // oldest first for display

  // Load author profiles
  const userIds = [...new Set(messages.map((m) => m.user_id))];
  const profileMap = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await admin
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', userIds);
    for (const p of (profiles ?? [])) {
      profileMap.set(p.user_id, p.name);
    }
  }

  // Load reactions
  const messageIds = messages.map((m) => m.id);
  const reactionMap = new Map<number, ChatReactionRaw[]>();
  if (messageIds.length > 0) {
    const { data: reactions } = await admin
      .from('chat_reactions')
      .select('id, message_id, user_id, emoji')
      .in('message_id', messageIds);
    for (const r of (reactions ?? [])) {
      const list = reactionMap.get(r.message_id) ?? [];
      list.push(r);
      reactionMap.set(r.message_id, list);
    }
  }

  const result: ChatMessageItem[] = messages.map((m) => {
    const rawReactions = reactionMap.get(m.id) ?? [];
    const emojiCounts = new Map<string, { count: number; mine: boolean }>();
    for (const r of rawReactions) {
      const existing = emojiCounts.get(r.emoji) ?? { count: 0, mine: false };
      emojiCounts.set(r.emoji, {
        count: existing.count + 1,
        mine: existing.mine || r.user_id === user.id,
      });
    }
    const reactions: ReactionSummary[] = [...emojiCounts.entries()].map(
      ([emoji, { count, mine }]) => ({ emoji, count, reactedByMe: mine }),
    );

    return {
      id: m.id,
      channelId: m.channel_id,
      tripId: m.trip_id,
      userId: m.user_id,
      body: m.body,
      gifUrl: m.gif_url,
      createdAt: m.created_at ?? new Date().toISOString(),
      author: {
        userId: m.user_id,
        name: profileMap.get(m.user_id) ?? 'Unknown',
      },
      reactions,
    };
  });

  return { ok: true, messages: result, currentUserId: user.id };
}

// Internal type for reaction rows from the DB
type ChatReactionRaw = {
  id: number;
  message_id: number;
  user_id: string;
  emoji: string;
};
