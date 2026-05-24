'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { createClient } from '@/lib/db/browser';
import {
  sendMessage,
  deleteMessage,
  addReaction,
  removeReaction,
  getChannelMessages,
} from '@/lib/chat/actions';
import type { ChatMessageItem, ReactionSummary, ChatChannelInfo } from '@/lib/chat/actions';

// ── Constants ─────────────────────────────────────────────────────────────────

const REACTION_EMOJI = ['👍', '🔥', '😂', '🎉'] as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

// ── Reaction Picker ───────────────────────────────────────────────────────────

function ReactionPicker({
  onPick,
  onClose,
}: {
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="absolute bottom-full mb-1 left-0 z-50 flex gap-1 rounded-pill bg-navy-2 border border-paper/10 px-2 py-1 shadow-xl"
      onClick={(e) => e.stopPropagation()}
    >
      {REACTION_EMOJI.map((emoji) => (
        <button
          key={emoji}
          onClick={() => {
            onPick(emoji);
            onClose();
          }}
          className="text-lg hover:scale-125 transition-transform active:scale-90 leading-none p-1"
          aria-label={`React with ${emoji}`}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

// ── Message Bubble ────────────────────────────────────────────────────────────

type MessageBubbleProps = {
  message: ChatMessageItem;
  currentUserId: string;
  isAdmin: boolean;
  onDelete: (id: number) => void;
  onReact: (messageId: number, emoji: string) => void;
};

function MessageBubble({
  message,
  currentUserId,
  isAdmin,
  onDelete,
  onReact,
}: MessageBubbleProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isOwn = message.userId === currentUserId;
  const canDelete = isOwn || isAdmin;

  function startLongPress() {
    longPressTimer.current = setTimeout(() => setPickerOpen(true), 500);
  }

  function cancelLongPress() {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  // Close picker when clicking elsewhere
  useEffect(() => {
    if (!pickerOpen) return;
    function handleClick() { setPickerOpen(false); }
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [pickerOpen]);

  return (
    <div className={`flex flex-col gap-1 ${isOwn ? 'items-end' : 'items-start'}`}>
      {/* Author + timestamp */}
      <div className="flex items-center gap-2 px-1">
        <span className="label text-xs text-paper/50">{message.author.name}</span>
        <span className="label text-xs text-paper/30">{timeAgo(message.createdAt)}</span>
        {canDelete && (
          <button
            onClick={() => onDelete(message.id)}
            className="label text-xs text-paper/20 hover:text-red-400 transition-colors ml-1"
            aria-label="Delete message"
          >
            DEL
          </button>
        )}
      </div>

      {/* Bubble */}
      <div
        className={`relative max-w-[80vw] sm:max-w-sm rounded-card px-3 py-2 cursor-default select-none ${
          isOwn
            ? 'bg-gold/20 text-paper rounded-br-sm'
            : 'bg-navy-2 border border-paper/10 text-paper rounded-bl-sm'
        }`}
        onTouchStart={startLongPress}
        onTouchEnd={cancelLongPress}
        onTouchMove={cancelLongPress}
        onMouseDown={startLongPress}
        onMouseUp={cancelLongPress}
        onMouseLeave={cancelLongPress}
      >
        {pickerOpen && (
          <ReactionPicker
            onPick={(emoji) => onReact(message.id, emoji)}
            onClose={() => setPickerOpen(false)}
          />
        )}

        {message.body && (
          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
            {message.body}
          </p>
        )}

        {message.gifUrl && (
          <img
            src={message.gifUrl}
            alt="GIF"
            className="rounded-card max-w-full max-h-48 object-contain mt-1"
            loading="lazy"
          />
        )}
      </div>

      {/* Reactions */}
      {message.reactions.length > 0 && (
        <div className="flex flex-wrap gap-1 px-1">
          {message.reactions.map((r) => (
            <ReactionChip
              key={r.emoji}
              reaction={r}
              onToggle={() => onReact(message.id, r.emoji)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Reaction Chip ─────────────────────────────────────────────────────────────

function ReactionChip({
  reaction,
  onToggle,
}: {
  reaction: ReactionSummary;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className={`flex items-center gap-1 rounded-pill px-2 py-0.5 text-xs transition-colors ${
        reaction.reactedByMe
          ? 'bg-gold/30 text-gold border border-gold/40'
          : 'bg-paper/10 text-paper/60 border border-paper/10 hover:bg-paper/20'
      }`}
    >
      <span>{reaction.emoji}</span>
      <span className="label">{reaction.count}</span>
    </button>
  );
}

// ── Input Bar ─────────────────────────────────────────────────────────────────

type InputBarProps = {
  channelId: number;
  onSent: (message: ChatMessageItem) => void;
};

function InputBar({ channelId, onSent }: InputBarProps) {
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function handleSend() {
    const trimmed = body.trim();
    if (!trimmed) return;
    setError(null);
    startTransition(async () => {
      const result = await sendMessage(channelId, {
        body: trimmed,
        gifUrl: undefined,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBody('');
      // Reset textarea height
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleInput(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setBody(e.target.value);
    // Auto-expand
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }

  return (
    <div className="border-t border-paper/10 bg-navy px-4 py-3 flex flex-col gap-2">
      {error && <p className="text-red-400 text-xs px-1">{error}</p>}
      <div className="flex items-end gap-2">
        {/* GIF placeholder button */}
        <button
          className="shrink-0 rounded-pill border border-paper/20 px-3 py-2 label text-xs text-paper/40 hover:text-paper/70 transition-colors"
          onClick={() => setError('GIF picker coming soon.')}
          type="button"
          aria-label="Insert GIF"
        >
          GIF
        </button>

        <textarea
          ref={textareaRef}
          className="flex-1 rounded-card bg-navy-2 border border-paper/10 text-paper placeholder-paper/30 px-3 py-2 text-sm resize-none min-h-[40px] max-h-[120px] focus:outline-none focus:border-gold/40 leading-snug overflow-y-auto"
          placeholder="Message…"
          value={body}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          rows={1}
        />

        <button
          onClick={handleSend}
          disabled={isPending || !body.trim()}
          className="shrink-0 rounded-pill bg-gold px-4 py-2 label text-navy text-sm disabled:opacity-40 hover:bg-gold/90 active:scale-95 transition-all"
          type="button"
        >
          {isPending ? '…' : 'SEND'}
        </button>
      </div>
    </div>
  );
}

// ── ChatView ──────────────────────────────────────────────────────────────────

type Props = {
  tripId: number;
  teamAName: string;
  teamBName: string;
  userTeam: string | null;
  isAdmin: boolean;
  channels: ChatChannelInfo[];
  initialMessages: ChatMessageItem[];
  initialChannelId: number;
  currentUserId: string;
};

export function ChatView({
  tripId,
  teamAName,
  teamBName,
  userTeam,
  isAdmin,
  channels,
  initialMessages,
  initialChannelId,
  currentUserId,
}: Props) {
  const [activeChannelId, setActiveChannelId] = useState(initialChannelId);
  const [messages, setMessages] = useState<ChatMessageItem[]>(initialMessages);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // ── Scroll to bottom on new messages ─────────────────────────────────────

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── Realtime subscription ─────────────────────────────────────────────────

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`chat_messages:channel_${activeChannelId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `channel_id=eq.${activeChannelId}`,
        },
        async (_payload) => {
          // Reload messages from server to get author profile + reactions
          const result = await getChannelMessages(activeChannelId, 50);
          if (result.ok) {
            setMessages(result.messages);
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeChannelId]);

  // ── Channel switching ─────────────────────────────────────────────────────

  async function switchChannel(channelId: number) {
    if (channelId === activeChannelId) return;
    setActiveChannelId(channelId);
    setIsLoadingMessages(true);
    const result = await getChannelMessages(channelId, 50);
    setIsLoadingMessages(false);
    if (result.ok) {
      setMessages(result.messages);
    }
  }

  // ── Optimistic delete ─────────────────────────────────────────────────────

  const handleDelete = useCallback(
    async (id: number) => {
      if (!window.confirm('Delete this message?')) return;
      setMessages((prev) => prev.filter((m) => m.id !== id));
      const result = await deleteMessage(id);
      if (!result.ok) {
        // Restore on failure — reload
        const refetch = await getChannelMessages(activeChannelId, 50);
        if (refetch.ok) setMessages(refetch.messages);
      }
    },
    [activeChannelId],
  );

  // ── Reaction toggle ───────────────────────────────────────────────────────

  const handleReact = useCallback(
    async (messageId: number, emoji: string) => {
      // Determine if we're adding or removing
      const msg = messages.find((m) => m.id === messageId);
      if (!msg) return;
      const existing = msg.reactions.find((r) => r.emoji === emoji);
      const reacting = !existing?.reactedByMe;

      // Optimistic update
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          let reactions: ReactionSummary[];
          if (reacting) {
            const idx = m.reactions.findIndex((r) => r.emoji === emoji);
            if (idx >= 0) {
              reactions = m.reactions.map((r) =>
                r.emoji === emoji ? { ...r, count: r.count + 1, reactedByMe: true } : r,
              );
            } else {
              reactions = [...m.reactions, { emoji, count: 1, reactedByMe: true }];
            }
          } else {
            reactions = m.reactions
              .map((r) =>
                r.emoji === emoji
                  ? { ...r, count: r.count - 1, reactedByMe: false }
                  : r,
              )
              .filter((r) => r.count > 0);
          }
          return { ...m, reactions };
        }),
      );

      if (reacting) {
        await addReaction(messageId, emoji);
      } else {
        await removeReaction(messageId, emoji);
      }
    },
    [messages],
  );

  // ── Tab labels ────────────────────────────────────────────────────────────

  function tabLabel(kind: ChatChannelInfo['kind']): string {
    if (kind === 'main') return 'MAIN';
    if (kind === 'team_a') return teamAName.toUpperCase();
    return teamBName.toUpperCase();
  }

  // Show team tab only if user is on that team (or admin)
  function shouldShowTab(kind: ChatChannelInfo['kind']): boolean {
    if (kind === 'main') return true;
    if (isAdmin) return true;
    if (kind === 'team_a' && userTeam === 'A') return true;
    if (kind === 'team_b' && userTeam === 'B') return true;
    return false;
  }

  const visibleTabs = channels.filter((ch) => shouldShowTab(ch.kind));

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-dvh bg-navy text-paper">
      {/* Header */}
      <div className="px-5 pt-8 pb-2">
        <div className="label text-aqua text-xs mb-1">CHAT</div>
        <h1 className="text-2xl text-paper font-display">Team Chat</h1>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 px-5 pb-2 border-b border-paper/10">
        {visibleTabs.map((ch) => (
          <button
            key={ch.id}
            onClick={() => void switchChannel(ch.id)}
            className={`rounded-pill px-4 py-1.5 label text-xs transition-colors ${
              ch.id === activeChannelId
                ? 'bg-gold text-navy'
                : 'bg-paper/10 text-paper/60 hover:bg-paper/20'
            }`}
          >
            {tabLabel(ch.kind)}
          </button>
        ))}
      </div>

      {/* Message list */}
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
        {isLoadingMessages ? (
          <p className="text-paper/40 text-sm text-center pt-8">Loading…</p>
        ) : messages.length === 0 ? (
          <p className="text-paper/40 text-sm text-center pt-8">
            No messages yet. Say hi!
          </p>
        ) : (
          messages.map((msg) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              currentUserId={currentUserId}
              isAdmin={isAdmin}
              onDelete={handleDelete}
              onReact={handleReact}
            />
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <InputBar
        channelId={activeChannelId}
        onSent={(msg) => setMessages((prev) => [...prev, msg])}
      />
    </div>
  );
}
