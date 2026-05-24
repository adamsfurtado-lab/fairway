'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/db/browser';
import {
  createAnnouncement,
  scheduleAnnouncement,
  pinAnnouncement,
  deleteAnnouncement,
} from '@/lib/announcements/actions';
import type { AnnouncementItem, TemplateItem } from './page';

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

const KIND_LABELS: Record<string, string> = {
  commissioner: 'COMMISSIONER',
  captain: 'CAPTAIN',
  system: 'SYSTEM',
  general: 'GENERAL',
};

const KIND_COLORS: Record<string, string> = {
  commissioner: 'bg-gold/20 text-gold',
  captain: 'bg-aqua/20 text-aqua',
  system: 'bg-paper/10 text-paper/60',
  general: 'bg-paper/10 text-paper/70',
};

// ── Props ─────────────────────────────────────────────────────────────────────

type Props = {
  tripId: number;
  announcements: AnnouncementItem[];
  templates: TemplateItem[];
  canCompose: boolean;
  isAdmin: boolean;
  userTeam: 'A' | 'B' | null;
  teamAName: string;
  teamBName: string;
};

// ── Compose Modal ─────────────────────────────────────────────────────────────

type ComposeModalProps = {
  tripId: number;
  templates: TemplateItem[];
  isAdmin: boolean;
  userTeam: 'A' | 'B' | null;
  teamAName: string;
  teamBName: string;
  onClose: () => void;
  onPosted: () => void;
};

function ComposeModal({
  tripId,
  templates,
  isAdmin,
  userTeam,
  teamAName,
  teamBName,
  onClose,
  onPosted,
}: ComposeModalProps) {
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<string>(isAdmin ? 'commissioner' : 'captain');
  const [scope, setScope] = useState<'everyone' | 'my_team'>('everyone');
  const [urgent, setUrgent] = useState(false);
  const [scheduleMode, setScheduleMode] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function applyTemplate(tpl: TemplateItem) {
    setBody(tpl.body);
  }

  function handlePost() {
    if (!body.trim()) { setError('Body is required.'); return; }
    setError(null);
    startTransition(async () => {
      const result = await createAnnouncement(tripId, {
        body,
        kind,
        targetTeam: scope === 'my_team' ? (userTeam ?? undefined) : undefined,
        urgency: urgent ? 'urgent' : 'normal',
        pinned: undefined,
      });
      if (!result.ok) { setError(result.error); return; }
      onPosted();
    });
  }

  function handleSchedule() {
    if (!body.trim()) { setError('Body is required.'); return; }
    if (!scheduledFor) { setError('Scheduled time is required.'); return; }
    setError(null);
    startTransition(async () => {
      const result = await scheduleAnnouncement(tripId, {
        body,
        urgency: urgent ? 'urgent' : 'normal',
        targetTeam: scope === 'my_team' ? (userTeam ?? undefined) : undefined,
        scheduledFor: new Date(scheduledFor).toISOString(),
      });
      if (!result.ok) { setError(result.error); return; }
      onPosted();
    });
  }

  const kindOptions = isAdmin
    ? [
        { value: 'commissioner', label: 'Commissioner' },
        { value: 'general', label: 'General' },
        { value: 'system', label: 'System' },
      ]
    : [{ value: 'captain', label: 'Captain' }];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-lg rounded-t-2xl bg-navy-2 p-6 pb-10 flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="label text-gold text-xs">POST ANNOUNCEMENT</span>
          <button
            onClick={onClose}
            className="text-paper/40 hover:text-paper transition-colors text-xl leading-none"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Template chips */}
        {templates.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => applyTemplate(tpl)}
                className="shrink-0 rounded-pill bg-paper/10 px-3 py-1 text-xs text-paper/70 hover:bg-gold/20 hover:text-gold transition-colors label"
              >
                {tpl.name}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <textarea
          className="w-full rounded-card bg-navy/80 border border-paper/10 text-paper placeholder-paper/30 p-3 text-sm resize-none min-h-[120px] focus:outline-none focus:border-gold/40"
          placeholder="Write your announcement…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />

        {/* Kind selector */}
        <div className="flex flex-col gap-1.5">
          <span className="label text-paper/40 text-xs">KIND</span>
          <div className="flex gap-2">
            {kindOptions.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setKind(opt.value)}
                className={`rounded-pill px-3 py-1 text-xs label transition-colors ${
                  kind === opt.value
                    ? 'bg-gold text-navy'
                    : 'bg-paper/10 text-paper/60 hover:bg-paper/20'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scope — captains only */}
        <div className="flex flex-col gap-1.5">
          <span className="label text-paper/40 text-xs">AUDIENCE</span>
          <div className="flex gap-2">
            {(['everyone', 'my_team'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={`rounded-pill px-3 py-1 text-xs label transition-colors ${
                  scope === s
                    ? 'bg-aqua/30 text-aqua'
                    : 'bg-paper/10 text-paper/60 hover:bg-paper/20'
                }`}
              >
                {s === 'everyone' ? 'Everyone' : `My Team`}
              </button>
            ))}
          </div>
        </div>

        {/* Urgency — admin only */}
        {isAdmin && (
          <label className="flex items-center gap-3 cursor-pointer">
            <div
              onClick={() => setUrgent(!urgent)}
              className={`w-10 h-5 rounded-full transition-colors ${urgent ? 'bg-gold' : 'bg-paper/20'} relative`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${urgent ? 'translate-x-5' : ''}`}
              />
            </div>
            <span className="label text-paper/60 text-xs">MARK URGENT</span>
          </label>
        )}

        {/* Schedule toggle */}
        <label className="flex items-center gap-3 cursor-pointer">
          <div
            onClick={() => setScheduleMode(!scheduleMode)}
            className={`w-10 h-5 rounded-full transition-colors ${scheduleMode ? 'bg-aqua' : 'bg-paper/20'} relative`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${scheduleMode ? 'translate-x-5' : ''}`}
            />
          </div>
          <span className="label text-paper/60 text-xs">SCHEDULE FOR LATER</span>
        </label>

        {scheduleMode && (
          <input
            type="datetime-local"
            className="w-full rounded-card bg-navy/80 border border-paper/10 text-paper p-2 text-sm focus:outline-none focus:border-gold/40"
            value={scheduledFor}
            onChange={(e) => setScheduledFor(e.target.value)}
          />
        )}

        {error && (
          <p className="text-red-400 text-xs">{error}</p>
        )}

        {/* Action buttons */}
        <div className="flex gap-3">
          {!scheduleMode && (
            <button
              onClick={handlePost}
              disabled={isPending}
              className="flex-1 rounded-pill bg-gold py-3 label text-navy text-sm disabled:opacity-50 hover:bg-gold/90 transition-colors"
            >
              {isPending ? 'POSTING…' : 'POST'}
            </button>
          )}
          {scheduleMode && (
            <button
              onClick={handleSchedule}
              disabled={isPending}
              className="flex-1 rounded-pill bg-aqua/80 py-3 label text-navy text-sm disabled:opacity-50 hover:bg-aqua transition-colors"
            >
              {isPending ? 'SCHEDULING…' : 'SCHEDULE'}
            </button>
          )}
          <button
            onClick={onClose}
            className="rounded-pill border border-paper/20 px-5 py-3 label text-paper/60 text-sm hover:border-paper/40 transition-colors"
          >
            CANCEL
          </button>
        </div>
      </div>
    </div>
  );
}

// ── AnnouncementCard ──────────────────────────────────────────────────────────

function AnnouncementCard({
  item,
  isAdmin,
  teamAName,
  teamBName,
  onPin,
  onDelete,
}: {
  item: AnnouncementItem;
  isAdmin: boolean;
  teamAName: string;
  teamBName: string;
  onPin: (id: number, pinned: boolean) => void;
  onDelete: (id: number) => void;
}) {
  const kindLabel = KIND_LABELS[item.kind] ?? item.kind.toUpperCase();
  const kindColor = KIND_COLORS[item.kind] ?? 'bg-paper/10 text-paper/60';
  const isUrgent = item.urgency === 'urgent';

  return (
    <div
      className={`rounded-card p-4 flex flex-col gap-3 ${
        isUrgent
          ? 'border border-gold bg-gold/5'
          : 'border border-paper/10 bg-navy-2/60'
      } ${item.pinned ? 'border-gold/40' : ''}`}
    >
      {/* Top row: kind badge + pin indicator + time */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`rounded-pill px-2.5 py-0.5 text-xs label ${kindColor}`}>
            {kindLabel}
          </span>
          {item.pinned && (
            <span className="text-gold text-sm" title="Pinned">📌</span>
          )}
          {item.target_team && (
            <span className="rounded-pill bg-aqua/10 text-aqua px-2.5 py-0.5 text-xs label">
              → {item.target_team === 'A' ? teamAName : teamBName} only
            </span>
          )}
        </div>
        <span className="text-paper/40 text-xs label shrink-0">
          {timeAgo(item.created_at)}
        </span>
      </div>

      {/* Author */}
      <p className="text-paper/50 text-xs label">{item.authorName}</p>

      {/* Body */}
      <p className="text-paper text-sm leading-relaxed whitespace-pre-wrap">{item.body}</p>

      {/* Admin actions */}
      {isAdmin && (
        <div className="flex gap-3 pt-1">
          <button
            onClick={() => onPin(item.id, !item.pinned)}
            className="label text-xs text-paper/40 hover:text-gold transition-colors"
          >
            {item.pinned ? 'UNPIN' : 'PIN'}
          </button>
          <button
            onClick={() => onDelete(item.id)}
            className="label text-xs text-paper/40 hover:text-red-400 transition-colors"
          >
            DELETE
          </button>
        </div>
      )}
    </div>
  );
}

// ── AnnouncementFeed ──────────────────────────────────────────────────────────

export function AnnouncementFeed({
  tripId,
  announcements: initialAnnouncements,
  templates,
  canCompose,
  isAdmin,
  userTeam,
  teamAName,
  teamBName,
}: Props) {
  const router = useRouter();
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>(initialAnnouncements);
  const [composeOpen, setComposeOpen] = useState(false);
  const [, startTransition] = useTransition();

  // ── Realtime subscription ─────────────────────────────────────────────────
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`announcements:trip_${tripId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'announcements',
          filter: `trip_id=eq.${tripId}`,
        },
        () => {
          router.refresh();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [tripId, router]);

  // Keep local state in sync when server re-renders after refresh
  useEffect(() => {
    setAnnouncements(initialAnnouncements);
  }, [initialAnnouncements]);

  // ── Actions ───────────────────────────────────────────────────────────────

  function handlePin(id: number, pinned: boolean) {
    startTransition(async () => {
      const result = await pinAnnouncement(id, pinned);
      if (result.ok) {
        setAnnouncements((prev) =>
          prev.map((a) => (a.id === id ? { ...a, pinned } : a))
            .sort((a, b) => {
              if (a.pinned && !b.pinned) return -1;
              if (!a.pinned && b.pinned) return 1;
              return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
            }),
        );
      }
    });
  }

  function handleDelete(id: number) {
    if (!window.confirm('Delete this announcement?')) return;
    startTransition(async () => {
      const result = await deleteAnnouncement(id);
      if (result.ok) {
        setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      }
    });
  }

  function handlePosted() {
    setComposeOpen(false);
    router.refresh();
  }

  return (
    <div className="relative min-h-dvh bg-navy text-paper pb-28">
      {/* Header */}
      <div className="px-5 pt-8 pb-4">
        <div className="label text-aqua text-xs mb-1">ANNOUNCEMENTS</div>
        <h1 className="text-2xl text-paper font-display">News &amp; Updates</h1>
      </div>

      {/* Feed */}
      <div className="px-5 flex flex-col gap-3">
        {announcements.length === 0 ? (
          <p className="text-paper/40 text-sm pt-4">No announcements yet.</p>
        ) : (
          announcements.map((item) => (
            <AnnouncementCard
              key={item.id}
              item={item}
              isAdmin={isAdmin}
              teamAName={teamAName}
              teamBName={teamBName}
              onPin={handlePin}
              onDelete={handleDelete}
            />
          ))
        )}
      </div>

      {/* FAB */}
      {canCompose && (
        <button
          onClick={() => setComposeOpen(true)}
          aria-label="Post announcement"
          className="fixed bottom-24 right-5 z-40 w-14 h-14 rounded-full bg-gold text-navy text-2xl flex items-center justify-center shadow-lg hover:bg-gold/90 active:scale-95 transition-all"
        >
          +
        </button>
      )}

      {/* Compose modal */}
      {composeOpen && (
        <ComposeModal
          tripId={tripId}
          templates={templates}
          isAdmin={isAdmin}
          userTeam={userTeam}
          teamAName={teamAName}
          teamBName={teamBName}
          onClose={() => setComposeOpen(false)}
          onPosted={handlePosted}
        />
      )}
    </div>
  );
}
