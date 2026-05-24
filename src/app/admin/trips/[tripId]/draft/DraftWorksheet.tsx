'use client';

import { useEffect, useOptimistic, useTransition, useCallback } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { createClient } from '@/lib/db/browser';
import { assignPlayerToTeam, captainLockWorksheet } from '@/lib/draft/actions';
import { useState } from 'react';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Player {
  userId: string;
  name: string;
  team: 'A' | 'B' | null;
  isCaptain: boolean;
  isNew: boolean;
  handicapIndex: number | null;
  courseHandicap: number | null;
}

export interface DraftWorksheetProps {
  tripId: number;
  teamAName: string;
  teamBName: string;
  players: Player[];
  worksheet: {
    status: string;
    captainALockedAt: string | null;
    captainBLockedAt: string | null;
  } | null;
  currentUserTeam: 'A' | 'B' | null;
  isAdmin: boolean;
  isCaptain: boolean;
}

// ── Metrics ───────────────────────────────────────────────────────────────────

function mean(vals: (number | null)[]): number | null {
  const filtered = vals.filter((v): v is number => v !== null);
  if (filtered.length === 0) return null;
  return filtered.reduce((a, b) => a + b, 0) / filtered.length;
}

function computeMetrics(players: Player[]) {
  const teamA = players.filter((p) => p.team === 'A');
  const teamB = players.filter((p) => p.team === 'B');

  const avgIndexA = mean(teamA.map((p) => p.handicapIndex));
  const avgIndexB = mean(teamB.map((p) => p.handicapIndex));
  const avgCourseA = mean(teamA.map((p) => p.courseHandicap));
  const avgCourseB = mean(teamB.map((p) => p.courseHandicap));
  const returningA = teamA.filter((p) => !p.isNew).length;
  const returningB = teamB.filter((p) => !p.isNew).length;

  let balanceScore: number | null = null;
  if (avgIndexA !== null && avgIndexB !== null) {
    balanceScore = Math.abs(avgIndexA - avgIndexB);
  }

  return {
    countA: teamA.length,
    countB: teamB.length,
    avgIndexA,
    avgIndexB,
    avgCourseA,
    avgCourseB,
    returningA,
    returningB,
    balanceScore,
  };
}

function fmtNum(v: number | null, decimals = 1): string {
  if (v === null) return '—';
  return v.toFixed(decimals);
}

// ── Balance Score color ───────────────────────────────────────────────────────

function balanceColor(score: number | null): string {
  if (score === null) return 'text-paper/50';
  if (score <= 1.5) return 'text-aqua';
  if (score <= 3) return 'text-gold';
  return 'text-red-400';
}

// ── Metric Cards ──────────────────────────────────────────────────────────────

function MetricCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-card bg-navy-2/60 border border-paper/10 px-4 py-3 flex flex-col gap-1 flex-1 min-w-0">
      <div className="label text-paper/50 text-[10px]">{label}</div>
      <div className="text-sm font-mono text-paper tabular-nums">{value}</div>
    </div>
  );
}

// ── Player Card ───────────────────────────────────────────────────────────────

function PlayerCard({
  player,
  isDragging,
  canDrag,
}: {
  player: Player;
  isDragging?: boolean;
  canDrag: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: player.userId,
    disabled: !canDrag,
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 50 }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(canDrag ? { ...listeners, ...attributes } : {})}
      className={[
        'rounded-card border border-paper/10 bg-navy-2/40 px-3 py-2',
        'flex flex-col gap-0.5 select-none',
        canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
        isDragging ? 'opacity-40' : 'opacity-100',
        'touch-none',
      ].join(' ')}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="font-display text-paper text-sm font-bold truncate leading-tight">
          {player.name}
        </span>
        {player.isCaptain && (
          <span className="text-gold text-xs shrink-0" title="Captain">
            ⭐
          </span>
        )}
        {player.isNew && (
          <span className="rounded bg-aqua/20 text-aqua text-[9px] label px-1 shrink-0">NEW</span>
        )}
      </div>
      <div className="text-paper/50 text-xs tabular-nums">
        {player.handicapIndex !== null ? `+${player.handicapIndex.toFixed(1)}` : '—'}
        {player.courseHandicap !== null ? ` · CH ${player.courseHandicap}` : ''}
      </div>
    </div>
  );
}

// ── Droppable Column ──────────────────────────────────────────────────────────

function DroppableColumn({
  id,
  label,
  players,
  accentClass,
  canDrag,
  activeId,
}: {
  id: string;
  label: string;
  players: Player[];
  accentClass: string;
  canDrag: boolean;
  activeId: string | null;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={[
        'flex flex-col gap-2 rounded-card border min-h-[120px] p-2 transition-colors',
        isOver ? 'border-aqua/50 bg-aqua/5' : 'border-paper/10 bg-navy-2/20',
      ].join(' ')}
    >
      <div className={`label text-[10px] px-1 ${accentClass}`}>
        {label}
        <span className="ml-1 text-paper/40">({players.length})</span>
      </div>
      {players.map((p) => (
        <PlayerCard
          key={p.userId}
          player={p}
          isDragging={activeId === p.userId}
          canDrag={canDrag}
        />
      ))}
      {players.length === 0 && (
        <div className="flex-1 flex items-center justify-center text-paper/20 text-xs italic">
          empty
        </div>
      )}
    </div>
  );
}

// ── Lock Status Strip ─────────────────────────────────────────────────────────

function LockStatus({
  teamAName,
  teamBName,
  captainALockedAt,
  captainBLockedAt,
}: {
  teamAName: string;
  teamBName: string;
  captainALockedAt: string | null;
  captainBLockedAt: string | null;
}) {
  return (
    <div className="flex gap-4 items-center">
      <div className="text-sm">
        <span className="label text-paper/50 mr-1">{teamAName}:</span>
        {captainALockedAt ? (
          <span className="text-aqua">Locked ✓</span>
        ) : (
          <span className="text-gold/70">Pending</span>
        )}
      </div>
      <div className="text-sm">
        <span className="label text-paper/50 mr-1">{teamBName}:</span>
        {captainBLockedAt ? (
          <span className="text-aqua">Locked ✓</span>
        ) : (
          <span className="text-gold/70">Pending</span>
        )}
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export function DraftWorksheet({
  tripId,
  teamAName,
  teamBName,
  players: initialPlayers,
  worksheet: initialWorksheet,
  currentUserTeam,
  isAdmin,
  isCaptain,
}: DraftWorksheetProps) {
  const [players, setPlayers] = useState<Player[]>(initialPlayers);
  const [worksheet, setWorksheet] = useState(initialWorksheet);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [lockError, setLockError] = useState<string | null>(null);
  const [isLocking, startLockTransition] = useTransition();

  const canDrag = isAdmin || isCaptain;

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`draft-${tripId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'trip_memberships',
          filter: `trip_id=eq.${tripId}`,
        },
        (payload) => {
          const updated = payload.new as { user_id: string; team: string | null } | null;
          if (!updated) return;
          setPlayers((prev) =>
            prev.map((p) =>
              p.userId === updated.user_id
                ? { ...p, team: (updated.team as 'A' | 'B' | null) }
                : p,
            ),
          );
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [tripId]);

  // ── DnD sensors ───────────────────────────────────────────────────────────
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveId(null);
      const { active, over } = event;
      if (!over) return;

      const userId = String(active.id);
      const newTeam =
        over.id === 'A' ? 'A' : over.id === 'B' ? 'B' : null;
      const newTeamTyped = newTeam as 'A' | 'B' | null;

      const prevPlayers = players;

      // Optimistic update.
      setPlayers((prev) =>
        prev.map((p) => (p.userId === userId ? { ...p, team: newTeamTyped } : p)),
      );

      const result = await assignPlayerToTeam(tripId, userId, newTeamTyped);
      if (!result.ok) {
        // Revert on error.
        setPlayers(prevPlayers);
      }
    },
    [players, tripId],
  );

  // ── Lock handler ───────────────────────────────────────────────────────────
  const handleLock = useCallback(() => {
    setLockError(null);
    startLockTransition(async () => {
      const result = await captainLockWorksheet(tripId);
      if (!result.ok) {
        setLockError(result.error);
        return;
      }
      // Update local worksheet state.
      setWorksheet((prev) => {
        const now = new Date().toISOString();
        const next = {
          status: result.fullyLocked ? 'locked' : 'draft',
          captainALockedAt:
            currentUserTeam === 'A' ? now : (prev?.captainALockedAt ?? null),
          captainBLockedAt:
            currentUserTeam === 'B' ? now : (prev?.captainBLockedAt ?? null),
        };
        return next;
      });
    });
  }, [tripId, currentUserTeam]);

  // ── Derived state ──────────────────────────────────────────────────────────
  const metrics = computeMetrics(players);
  const teamAPlayers = players.filter((p) => p.team === 'A');
  const teamBPlayers = players.filter((p) => p.team === 'B');
  const unassignedPlayers = players.filter((p) => p.team === null);

  const captainALocked = worksheet?.captainALockedAt ?? null;
  const captainBLocked = worksheet?.captainBLockedAt ?? null;
  const fullyLocked = Boolean(captainALocked && captainBLocked);

  // Show lock button only if captain and their team hasn't locked yet.
  const myTeamLocked =
    currentUserTeam === 'A' ? Boolean(captainALocked) : Boolean(captainBLocked);
  const showLockButton = isCaptain && !myTeamLocked && !fullyLocked;

  // Active player (for DragOverlay).
  const activePlayer = activeId ? players.find((p) => p.userId === activeId) : null;

  return (
    <div className="flex flex-col gap-6">
      {/* ── Metrics Strip ────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2">
        <MetricCard
          label="COUNT"
          value={`A: ${metrics.countA} / B: ${metrics.countB}`}
        />
        <MetricCard
          label="AVG INDEX"
          value={`A: ${fmtNum(metrics.avgIndexA)} / B: ${fmtNum(metrics.avgIndexB)}`}
        />
        <MetricCard
          label="AVG COURSE HCP"
          value={`A: ${fmtNum(metrics.avgCourseA, 0)} / B: ${fmtNum(metrics.avgCourseB, 0)}`}
        />
        <MetricCard
          label="RETURNING"
          value={`A: ${metrics.returningA} / B: ${metrics.returningB}`}
        />
        <MetricCard
          label="BALANCE SCORE"
          value={
            <span className={balanceColor(metrics.balanceScore)}>
              {fmtNum(metrics.balanceScore)}
            </span>
          }
        />
      </div>

      {/* ── Three-Column Board ────────────────────────────────────────────── */}
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="grid grid-cols-3 gap-2">
          <DroppableColumn
            id="A"
            label={teamAName.toUpperCase()}
            players={teamAPlayers}
            accentClass="text-aqua"
            canDrag={canDrag}
            activeId={activeId}
          />
          <DroppableColumn
            id="unassigned"
            label="UNASSIGNED"
            players={unassignedPlayers}
            accentClass="text-paper/50"
            canDrag={canDrag}
            activeId={activeId}
          />
          <DroppableColumn
            id="B"
            label={teamBName.toUpperCase()}
            players={teamBPlayers}
            accentClass="text-gold"
            canDrag={canDrag}
            activeId={activeId}
          />
        </div>

        <DragOverlay>
          {activePlayer ? (
            <div className="rounded-card border border-aqua/40 bg-navy-2/90 px-3 py-2 shadow-xl">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-paper text-sm font-bold">
                  {activePlayer.name}
                </span>
                {activePlayer.isCaptain && <span className="text-gold text-xs">⭐</span>}
                {activePlayer.isNew && (
                  <span className="rounded bg-aqua/20 text-aqua text-[9px] label px-1">NEW</span>
                )}
              </div>
              <div className="text-paper/50 text-xs tabular-nums">
                {activePlayer.handicapIndex !== null
                  ? activePlayer.handicapIndex.toFixed(1)
                  : '—'}
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* ── Lock UI ───────────────────────────────────────────────────────── */}
      <div className="rounded-card border border-paper/10 bg-navy-2/40 px-4 py-4 flex flex-col gap-3">
        <div className="label text-paper/50 text-[10px]">WORKSHEET STATUS</div>

        <LockStatus
          teamAName={teamAName}
          teamBName={teamBName}
          captainALockedAt={captainALocked}
          captainBLockedAt={captainBLocked}
        />

        {fullyLocked ? (
          <a
            href={`/admin/trips/${tripId}/draft/queue`}
            className="inline-flex items-center rounded-pill bg-aqua/10 px-5 py-2.5 label text-aqua ring-1 ring-aqua/40 hover:bg-aqua hover:text-navy transition-colors text-sm w-fit"
          >
            WORKSHEET LOCKED — proceed to reveal queue →
          </a>
        ) : showLockButton ? (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleLock}
              disabled={isLocking}
              className="rounded-pill bg-navy-2 px-6 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy transition-colors disabled:opacity-50 disabled:cursor-not-allowed w-fit"
            >
              {isLocking ? 'LOCKING…' : 'LOCK MY TEAM'}
            </button>
            {lockError && (
              <p className="text-red-400 text-xs">{lockError}</p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
