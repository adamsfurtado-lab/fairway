'use client';

import { useState, useCallback, useRef } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { reorderPick, updatePickHeader } from '@/lib/draft/queueActions';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Pick {
  id: number;
  userId: string;
  name: string;
  team: 'A' | 'B';
  isCaptain: boolean;
  segment: 'captain' | 'returning' | 'new_pick';
  segmentHeader: string | null;
  revealOrder: number;
}

export interface QueueBuilderProps {
  tripId: number;
  picks: Pick[];
  teamAName: string;
  teamBName: string;
}

// ── Segment label map ─────────────────────────────────────────────────────────

const SEGMENT_LABELS: Record<Pick['segment'], string> = {
  captain: 'CAPTAIN',
  returning: 'RETURNING',
  new_pick: 'NEW PICK',
};

const SEGMENT_CHIP_CLASS: Record<Pick['segment'], string> = {
  captain: 'bg-gold/20 text-gold',
  returning: 'bg-paper/10 text-paper/70',
  new_pick: 'bg-aqua/20 text-aqua',
};

// ── Header input with debounce ────────────────────────────────────────────────

function HeaderInput({
  pickId,
  tripId,
  initialValue,
  onChange,
}: {
  pickId: number;
  tripId: number;
  initialValue: string | null;
  onChange: (pickId: number, value: string | null) => void;
}) {
  const [value, setValue] = useState(initialValue ?? '');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value;
      setValue(next);
      onChange(pickId, next || null);

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(async () => {
        await updatePickHeader(tripId, pickId, next.trim() || null);
      }, 500);
    },
    [pickId, tripId, onChange],
  );

  return (
    <input
      type="text"
      value={value}
      onChange={handleChange}
      placeholder="Segment header (optional)"
      className="rounded-pill border border-paper/20 bg-transparent px-3 py-1.5 text-paper text-sm focus:border-gold focus:outline-none w-full"
      aria-label="Segment header"
    />
  );
}

// ── Sortable pick card ────────────────────────────────────────────────────────

function SortablePickCard({
  pick,
  tripId,
  isDragging,
  onHeaderChange,
}: {
  pick: Pick;
  tripId: number;
  isDragging: boolean;
  onHeaderChange: (pickId: number, value: string | null) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: pick.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={[
        'rounded-card border border-paper/10 bg-navy-2/40 p-4',
        'flex items-start gap-3',
        isDragging ? 'opacity-40' : 'opacity-100',
      ].join(' ')}
    >
      {/* Drag handle */}
      <button
        type="button"
        {...listeners}
        {...attributes}
        className="mt-0.5 cursor-grab active:cursor-grabbing text-paper/30 hover:text-paper/60 shrink-0 touch-none select-none"
        aria-label="Drag to reorder"
      >
        <svg
          width="12"
          height="16"
          viewBox="0 0 12 16"
          fill="currentColor"
          className="opacity-70"
        >
          <circle cx="3" cy="2" r="1.5" />
          <circle cx="9" cy="2" r="1.5" />
          <circle cx="3" cy="6" r="1.5" />
          <circle cx="9" cy="6" r="1.5" />
          <circle cx="3" cy="10" r="1.5" />
          <circle cx="9" cy="10" r="1.5" />
          <circle cx="3" cy="14" r="1.5" />
          <circle cx="9" cy="14" r="1.5" />
        </svg>
      </button>

      {/* Order number */}
      <div className="w-7 shrink-0 text-center font-mono text-paper/40 text-sm pt-0.5">
        {pick.revealOrder}
      </div>

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        {/* Name row */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-display text-paper font-bold text-sm">
            {pick.name}
          </span>

          {/* Team badge */}
          <span
            className={[
              'rounded px-2 py-0.5 label text-[10px] shrink-0',
              pick.team === 'A' ? 'bg-aqua/20 text-aqua' : 'bg-gold/20 text-gold',
            ].join(' ')}
          >
            TEAM {pick.team}
          </span>

          {/* Segment tag */}
          <span
            className={[
              'rounded px-2 py-0.5 label text-[10px] shrink-0',
              SEGMENT_CHIP_CLASS[pick.segment],
            ].join(' ')}
          >
            {SEGMENT_LABELS[pick.segment]}
          </span>
        </div>

        {/* Segment header input */}
        <div className="flex flex-col gap-1">
          <label className="label text-paper/50 text-[10px]">HEADER</label>
          <HeaderInput
            pickId={pick.id}
            tripId={tripId}
            initialValue={pick.segmentHeader}
            onChange={onHeaderChange}
          />
        </div>
      </div>
    </div>
  );
}

// ── Drag overlay card ─────────────────────────────────────────────────────────

function DragOverlayCard({ pick }: { pick: Pick }) {
  return (
    <div className="rounded-card border border-aqua/40 bg-navy-2/90 p-4 flex items-center gap-3 shadow-xl">
      <div className="text-paper/30">
        <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor">
          <circle cx="3" cy="2" r="1.5" />
          <circle cx="9" cy="2" r="1.5" />
          <circle cx="3" cy="6" r="1.5" />
          <circle cx="9" cy="6" r="1.5" />
          <circle cx="3" cy="10" r="1.5" />
          <circle cx="9" cy="10" r="1.5" />
          <circle cx="3" cy="14" r="1.5" />
          <circle cx="9" cy="14" r="1.5" />
        </svg>
      </div>
      <div className="w-7 font-mono text-paper/40 text-sm text-center">{pick.revealOrder}</div>
      <div className="flex items-center gap-2">
        <span className="font-display text-paper font-bold text-sm">{pick.name}</span>
        <span
          className={[
            'rounded px-2 py-0.5 label text-[10px]',
            pick.team === 'A' ? 'bg-aqua/20 text-aqua' : 'bg-gold/20 text-gold',
          ].join(' ')}
        >
          TEAM {pick.team}
        </span>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export function QueueBuilder({ tripId, picks: initialPicks, teamAName, teamBName }: QueueBuilderProps) {
  const [picks, setPicks] = useState<Pick[]>(initialPicks);
  const [activeId, setActiveId] = useState<number | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(Number(event.active.id));
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveId(null);
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const oldIndex = picks.findIndex((p) => p.id === Number(active.id));
      const newIndex = picks.findIndex((p) => p.id === Number(over.id));
      if (oldIndex === -1 || newIndex === -1) return;

      // Optimistic update: reorder local state and reassign revealOrder.
      const reordered = arrayMove(picks, oldIndex, newIndex).map((p, i) => ({
        ...p,
        revealOrder: i + 1,
      }));
      setPicks(reordered);

      // Persist to server (new 1-based index).
      const result = await reorderPick(tripId, Number(active.id), newIndex + 1);
      if (!result.ok) {
        // Revert on error.
        setPicks(picks);
      }
    },
    [picks, tripId],
  );

  const handleHeaderChange = useCallback((pickId: number, value: string | null) => {
    setPicks((prev) =>
      prev.map((p) => (p.id === pickId ? { ...p, segmentHeader: value } : p)),
    );
  }, []);

  const activePick = activeId !== null ? picks.find((p) => p.id === activeId) ?? null : null;
  const sortableIds = picks.map((p) => p.id);

  return (
    <div className="flex flex-col gap-4">
      {/* Stats strip */}
      <div className="flex gap-3 flex-wrap">
        <div className="rounded-card border border-paper/10 bg-navy-2/40 px-3 py-2 flex flex-col gap-0.5">
          <div className="label text-paper/50 text-[10px]">TOTAL PICKS</div>
          <div className="font-mono text-paper text-sm">{picks.length}</div>
        </div>
        <div className="rounded-card border border-paper/10 bg-navy-2/40 px-3 py-2 flex flex-col gap-0.5">
          <div className="label text-paper/50 text-[10px]">{teamAName.toUpperCase()}</div>
          <div className="font-mono text-aqua text-sm">
            {picks.filter((p) => p.team === 'A').length}
          </div>
        </div>
        <div className="rounded-card border border-paper/10 bg-navy-2/40 px-3 py-2 flex flex-col gap-0.5">
          <div className="label text-paper/50 text-[10px]">{teamBName.toUpperCase()}</div>
          <div className="font-mono text-gold text-sm">
            {picks.filter((p) => p.team === 'B').length}
          </div>
        </div>
      </div>

      {/* Drag-to-reorder list */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col gap-2">
            {picks.map((pick) => (
              <SortablePickCard
                key={pick.id}
                pick={pick}
                tripId={tripId}
                isDragging={activeId === pick.id}
                onHeaderChange={handleHeaderChange}
              />
            ))}
          </div>
        </SortableContext>

        <DragOverlay>
          {activePick ? <DragOverlayCard pick={activePick} /> : null}
        </DragOverlay>
      </DndContext>

      {/* Launch button */}
      <div className="pt-4 border-t border-paper/10">
        <a
          href={`/admin/trips/${tripId}/tv/draft/control`}
          className="inline-flex items-center rounded-pill bg-gold/10 px-6 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy transition-colors text-sm"
        >
          LAUNCH DRAFT NIGHT →
        </a>
      </div>
    </div>
  );
}
