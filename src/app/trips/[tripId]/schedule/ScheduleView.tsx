'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Panel } from '@/components/brand/Panel';
import { claimCarpoolSeat, unclaimCarpoolSeat } from '@/lib/agenda/actions';

// ── Types ────────────────────────────────────────────────────────────────────

export interface AgendaEntry {
  kind: 'session' | 'event' | 'carpool';
  date: string;           // 'YYYY-MM-DD'
  startTime: string | null;  // 'HH:MM' or null
  title: string;
  subtitle: string | null;
  notes: string | null;
  // carpool
  carpoolId: number | null;
  driverName: string | null;
  capacity: number | null;
  passengerCount: number | null;
  passengers: { userId: string; name: string; status: string }[];
  currentUserClaimed: boolean;
  // session extras
  holesLabel: string | null;
  startTypeLabel: string | null;
  // carpool extras
  fromLocation?: string | null;
  toLocation?: string | null;
}

export interface ScheduleViewProps {
  tripId: number;
  entries: AgendaEntry[];
  currentUserId: string;
  isAdmin: boolean;
  todayDate: string; // 'YYYY-MM-DD'
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatDayHeader(dateStr: string): string {
  // Parse as local date (avoid UTC offset issues by using T00:00)
  const d = new Date(`${dateStr}T00:00`);
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()}`;
}

function formatTime(time: string): string {
  // time is 'HH:MM', convert to 12-hour
  const parts = time.split(':');
  const hour = Number(parts[0] ?? '0');
  const min = parts[1] ?? '00';
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 || 12;
  return `${h}:${min.padStart(2, '0')} ${ampm}`;
}

// ── Sub-components ───────────────────────────────────────────────────────────

function SessionCard({ entry }: { entry: AgendaEntry }) {
  return (
    <div className="rounded-card border border-paper/10 bg-navy-2/40 p-4 mb-2">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="font-display text-lg text-paper font-bold leading-tight">
            {entry.title}
          </div>
          {entry.subtitle && (
            <div className="text-sm text-paper/60">
              at {entry.subtitle}
            </div>
          )}
          {entry.startTime && (
            <div className="text-sm text-paper/50 mt-0.5">
              {formatTime(entry.startTime)}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1 items-end shrink-0">
          {entry.holesLabel && (
            <span className="label rounded-pill bg-gold/10 text-gold px-2.5 py-1 text-xs">
              {entry.holesLabel}
            </span>
          )}
          {entry.startTypeLabel && (
            <span className="label rounded-pill bg-aqua/10 text-aqua px-2.5 py-1 text-xs">
              {entry.startTypeLabel}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function EventCard({ entry }: { entry: AgendaEntry }) {
  return (
    <div className="rounded-card border border-paper/10 bg-navy-2/40 p-4 mb-2">
      <div className="font-display text-base text-paper font-semibold leading-tight">
        {entry.title}
      </div>
      {entry.subtitle && (
        <div className="text-sm text-paper/60 mt-1">{entry.subtitle}</div>
      )}
      {entry.startTime && (
        <div className="text-sm text-paper/50 mt-0.5">
          {formatTime(entry.startTime)}
        </div>
      )}
      {entry.notes && (
        <p className="text-sm text-paper/60 mt-2 line-clamp-2">{entry.notes}</p>
      )}
    </div>
  );
}

function CarpoolCard({
  entry,
  tripId,
}: {
  entry: AgendaEntry;
  tripId: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [localClaimed, setLocalClaimed] = useState(entry.currentUserClaimed);
  const [localCount, setLocalCount] = useState(entry.passengerCount ?? 0);
  const [error, setError] = useState<string | null>(null);

  const capacity = entry.capacity ?? 0;
  const isFull = localCount >= capacity;

  function handleClaim() {
    if (!entry.carpoolId) return;
    setError(null);
    startTransition(async () => {
      const result = await claimCarpoolSeat(entry.carpoolId!);
      if (result.ok) {
        setLocalClaimed(true);
        setLocalCount((n) => n + 1);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function handleUnclaim() {
    if (!entry.carpoolId) return;
    setError(null);
    startTransition(async () => {
      const result = await unclaimCarpoolSeat(entry.carpoolId!);
      if (result.ok) {
        setLocalClaimed(false);
        setLocalCount((n) => Math.max(0, n - 1));
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="rounded-card border border-paper/10 bg-navy-2/40 p-4 mb-2">
      {/* Carpool pill header */}
      <div className="rounded-pill bg-navy-2/60 border border-paper/10 px-3 py-1.5 text-sm inline-flex items-center gap-2 mb-3">
        <span className="text-paper font-semibold">
          {entry.driverName ?? 'Driver'} driving
        </span>
        <span className="text-paper/50">•</span>
        <span className="text-paper/70">
          {localCount}/{capacity} seats filled
        </span>
      </div>

      {/* Route */}
      {(entry.fromLocation || entry.toLocation) && (
        <div className="text-sm text-paper/60 mb-2">
          {entry.fromLocation && <span>{entry.fromLocation}</span>}
          {entry.fromLocation && entry.toLocation && (
            <span className="mx-1.5 text-paper/30">→</span>
          )}
          {entry.toLocation && <span>{entry.toLocation}</span>}
        </div>
      )}

      {entry.startTime && (
        <div className="text-sm text-paper/50 mb-2">
          {formatTime(entry.startTime)}
        </div>
      )}

      {/* Passenger list */}
      {entry.passengers.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {entry.passengers.map((p) => (
            <span
              key={p.userId}
              className="rounded-pill bg-paper/10 text-paper/70 px-2.5 py-0.5 text-xs"
            >
              {p.name}
            </span>
          ))}
        </div>
      )}

      {/* Notes */}
      {entry.notes && (
        <p className="text-sm text-paper/60 mb-3 line-clamp-2">{entry.notes}</p>
      )}

      {/* Claim / Unclaim buttons */}
      <div className="flex items-center gap-3 flex-wrap">
        {!localClaimed && !isFull && (
          <button
            onClick={handleClaim}
            disabled={isPending}
            className="rounded-pill bg-aqua/20 text-aqua px-4 py-2 label text-sm hover:bg-aqua/30 disabled:opacity-50 transition-colors"
          >
            {isPending ? 'CLAIMING…' : 'CLAIM A SEAT'}
          </button>
        )}
        {localClaimed && (
          <button
            onClick={handleUnclaim}
            disabled={isPending}
            className="rounded-pill bg-paper/10 text-paper/60 px-4 py-2 label text-sm hover:bg-paper/20 disabled:opacity-50 transition-colors"
          >
            {isPending ? 'UNCLAIMING…' : 'UNCLAIM'}
          </button>
        )}
        {!localClaimed && isFull && (
          <span className="text-sm text-paper/40 label">FULL</span>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-400 mt-2">{error}</p>
      )}
    </div>
  );
}

// ── Day group ────────────────────────────────────────────────────────────────

function DayGroup({
  date,
  entries,
  isToday,
  defaultOpen,
  tripId,
  isAdmin,
}: {
  date: string;
  entries: AgendaEntry[];
  isToday: boolean;
  defaultOpen: boolean;
  tripId: number;
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  const headerClass = isToday
    ? 'text-lg font-display text-gold py-3 cursor-pointer select-none flex items-center justify-between'
    : 'text-lg font-display text-paper/70 py-3 cursor-pointer select-none flex items-center justify-between';

  const wrapperClass = isToday
    ? 'border-l-2 border-gold pl-4 mb-6'
    : 'pl-4 mb-6';

  return (
    <div className={wrapperClass}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={headerClass}
        aria-expanded={open}
      >
        <span>{formatDayHeader(date)}</span>
        <span className="text-base ml-2 opacity-50">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="mt-1">
          {entries.map((entry, i) => {
            if (entry.kind === 'session') {
              return <SessionCard key={`s-${i}`} entry={entry} />;
            }
            if (entry.kind === 'carpool') {
              return (
                <CarpoolCard key={`c-${i}`} entry={entry} tripId={tripId} />
              );
            }
            return <EventCard key={`e-${i}`} entry={entry} />;
          })}

          {isAdmin && (
            <a
              href={`/admin/trips/${tripId}/agenda/new?date=${date}`}
              className="inline-block mt-2 text-sm label text-aqua hover:text-gold transition-colors"
            >
              + ADD EVENT
            </a>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main ScheduleView ────────────────────────────────────────────────────────

export function ScheduleView({
  tripId,
  entries,
  currentUserId: _currentUserId,
  isAdmin,
  todayDate,
}: ScheduleViewProps) {
  // Group entries by date
  const dayMap = new Map<string, AgendaEntry[]>();
  for (const entry of entries) {
    const list = dayMap.get(entry.date) ?? [];
    list.push(entry);
    dayMap.set(entry.date, list);
  }
  const days = Array.from(dayMap.keys()).sort();

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col pt-6 pb-12 max-w-2xl mx-auto">
        <div className="label text-aqua mb-2">SCHEDULE</div>
        <h1 className="font-display text-3xl text-paper mb-8">Trip Agenda</h1>

        {days.length === 0 ? (
          <p className="text-paper/50">Nothing scheduled yet.</p>
        ) : (
          days.map((date) => {
            const dayEntries = dayMap.get(date)!;
            const isToday = date === todayDate;
            const isPast = date < todayDate;
            return (
              <DayGroup
                key={date}
                date={date}
                entries={dayEntries}
                isToday={isToday}
                defaultOpen={!isPast}
                tripId={tripId}
                isAdmin={isAdmin}
              />
            );
          })
        )}
      </div>
    </Panel>
  );
}
