'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { lockSessionLineup } from '@/lib/lineup/actions';
import { SectionHead } from '@/components/brand/SectionHead';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface MatchSlot {
  matchId: number;
  slotNumber: number;
  format: string;
  teeTime: string | null;
  shotgunHole: number | null;
  pointValue: number;
  playersPerSide: number;
  teamAPlayers: Array<{ userId: string; name: string }> | null; // null = not yet locked
  teamBPlayers: Array<{ userId: string; name: string }> | null;
}

export interface LineupLockFormProps {
  sessionId: number;
  tripId: number;
  sessionName: string;
  myTeam: 'A' | 'B';
  teamAName: string;
  teamBName: string;
  teamAScore: number;
  teamBScore: number;
  myTeamPlayers: Array<{ userId: string; name: string }>;
  matches: MatchSlot[];
  lockStatus: 'open' | 'a_locked' | 'b_locked';
  isMyTurnToLock: boolean;
}

// ── Score banner helpers ───────────────────────────────────────────────────────

function ScoreBanner({
  myTeam,
  teamAName,
  teamBName,
  teamAScore,
  teamBScore,
  sessionName,
}: {
  myTeam: 'A' | 'B';
  teamAName: string;
  teamBName: string;
  teamAScore: number;
  teamBScore: number;
  sessionName: string;
}) {
  const myScore = myTeam === 'A' ? teamAScore : teamBScore;
  const theirScore = myTeam === 'A' ? teamBScore : teamAScore;

  let label: string;
  if (myScore > theirScore) {
    label = `YOU LEAD ${myScore}-${theirScore}`;
  } else if (theirScore > myScore) {
    label = `YOU TRAIL ${myScore}-${theirScore}`;
  } else {
    label = `TIED ${myScore}-${theirScore}`;
  }

  return (
    <SectionHead
      eyebrow={`${teamAName} VS ${teamBName}`}
      title={sessionName}
      lead={`${label} · Slot your players to set the matchups.`}
    />
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export function LineupLockForm({
  sessionId,
  tripId,
  sessionName,
  myTeam,
  teamAName,
  teamBName,
  teamAScore,
  teamBScore,
  myTeamPlayers,
  matches,
  lockStatus,
  isMyTurnToLock,
}: LineupLockFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // slotSelections[matchId][slotIndex] = userId | ''
  const [slotSelections, setSlotSelections] = useState<Record<number, string[]>>(() => {
    const initial: Record<number, string[]> = {};
    for (const match of matches) {
      initial[match.matchId] = new Array(match.playersPerSide).fill('');
    }
    return initial;
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const myTeamName = myTeam === 'A' ? teamAName : teamBName;
  const otherTeamName = myTeam === 'A' ? teamBName : teamAName;

  // Determine opponent lock state for display
  const opponentLocked =
    (myTeam === 'A' && lockStatus === 'b_locked') ||
    (myTeam === 'B' && lockStatus === 'a_locked');

  // Validate: no player appears more than once across all matches
  function validateNoDuplicates(): string | null {
    const playerMatchMap = new Map<string, number>();
    for (const match of matches) {
      const selections = slotSelections[match.matchId] ?? [];
      for (const userId of selections) {
        if (!userId) continue;
        if (playerMatchMap.has(userId)) {
          const playerName =
            myTeamPlayers.find((p) => p.userId === userId)?.name ?? userId;
          return `${playerName} is slotted in multiple matches. Each player can only appear in one match.`;
        }
        playerMatchMap.set(userId, match.matchId);
      }
    }
    return null;
  }

  // Check if all slots filled for my team's matches
  function allSlotsFilled(): boolean {
    for (const match of matches) {
      const selections = slotSelections[match.matchId] ?? [];
      if (selections.some((s) => !s)) return false;
    }
    return true;
  }

  function handleSlotChange(matchId: number, slotIndex: number, userId: string) {
    setSlotSelections((prev) => {
      const updated = [...(prev[matchId] ?? [])];
      updated[slotIndex] = userId;
      return { ...prev, [matchId]: updated };
    });
    setDuplicateError(null);
    setSubmitError(null);
    setSuccess(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Validate duplicates before submit
    const dupErr = validateNoDuplicates();
    if (dupErr) {
      setDuplicateError(dupErr);
      return;
    }

    setSubmitError(null);
    setDuplicateError(null);

    // Build playerSlots
    const playerSlots: Array<{ matchId: number; userId: string; slotPosition: number }> = [];
    for (const match of matches) {
      const selections = slotSelections[match.matchId] ?? [];
      selections.forEach((userId, idx) => {
        if (userId) {
          playerSlots.push({ matchId: match.matchId, userId, slotPosition: idx + 1 });
        }
      });
    }

    startTransition(async () => {
      const result = await lockSessionLineup(sessionId, playerSlots);
      if (!result.ok) {
        setSubmitError(result.error);
        return;
      }
      setSuccess(true);
      router.refresh();
    });
  }

  // Live duplicate check for display
  const liveDupError = (() => {
    const playerMatchMap = new Map<string, number>();
    for (const match of matches) {
      const selections = slotSelections[match.matchId] ?? [];
      for (const userId of selections) {
        if (!userId) continue;
        if (playerMatchMap.has(userId)) return userId;
        playerMatchMap.set(userId, match.matchId);
      }
    }
    return null;
  })();

  const canSubmit = isMyTurnToLock && allSlotsFilled() && !liveDupError && !pending;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-10 max-w-2xl">
      <ScoreBanner
        myTeam={myTeam}
        teamAName={teamAName}
        teamBName={teamBName}
        teamAScore={teamAScore}
        teamBScore={teamBScore}
        sessionName={sessionName}
      />

      {/* Status banner */}
      {isMyTurnToLock ? (
        <div className="rounded-card border border-gold/30 bg-gold/10 px-4 py-3 text-gold">
          You&apos;re on the clock. Slot your players for each match.
        </div>
      ) : (
        <div className="rounded-card border border-paper/10 bg-navy-2/60 px-4 py-3 text-paper/60">
          Waiting for {otherTeamName} to lock their lineup.
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        {matches.map((match) => {
          const myPlayers = myTeam === 'A' ? match.teamAPlayers : match.teamBPlayers;
          const opponentPlayers = myTeam === 'A' ? match.teamBPlayers : match.teamAPlayers;
          const selections = slotSelections[match.matchId] ?? [];

          // Already locked for my team (shouldn't happen in this view, but guard)
          const myTeamAlreadyLocked = myPlayers !== null;

          return (
            <div
              key={match.matchId}
              className="rounded-card border border-paper/10 bg-navy-2/40 p-4 flex flex-col gap-4"
            >
              {/* Match header */}
              <div className="flex items-center gap-3 flex-wrap">
                <span className="label text-paper/40 text-xs w-20 shrink-0">
                  MATCH {match.slotNumber}
                </span>
                <span className="rounded-pill bg-aqua/10 text-aqua px-3 py-1 text-xs label">
                  {match.format}
                </span>
                <span className="text-paper/60 text-sm">{match.pointValue} pts</span>
                {match.teeTime && (
                  <span className="text-paper/40 text-xs">Tee: {match.teeTime}</span>
                )}
                {match.shotgunHole && (
                  <span className="text-paper/40 text-xs">Hole {match.shotgunHole}</span>
                )}
              </div>

              {/* My team slots */}
              <div>
                <p className="label text-xs text-paper/40 mb-2">{myTeamName.toUpperCase()}</p>
                {myTeamAlreadyLocked ? (
                  <div className="flex flex-col gap-1">
                    {myPlayers!.map((p) => (
                      <p key={p.userId} className="text-paper text-sm">
                        {p.name}
                      </p>
                    ))}
                  </div>
                ) : isMyTurnToLock ? (
                  <div className="flex flex-col gap-2">
                    {Array.from({ length: match.playersPerSide }).map((_, slotIdx) => {
                      const selectedUserId = selections[slotIdx] ?? '';
                      const isDup =
                        selectedUserId !== '' &&
                        liveDupError === selectedUserId;
                      return (
                        <div key={slotIdx}>
                          <select
                            value={selectedUserId}
                            onChange={(e) =>
                              handleSlotChange(match.matchId, slotIdx, e.target.value)
                            }
                            className={`w-full rounded-pill border ${
                              isDup
                                ? 'border-gold/60 text-gold'
                                : 'border-paper/20 text-paper'
                            } bg-transparent px-3 py-2 focus:border-gold focus:outline-none appearance-none`}
                          >
                            <option value="">— Select player —</option>
                            {myTeamPlayers.map((p) => (
                              <option key={p.userId} value={p.userId}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-paper/40 text-sm italic">Your lineup pending</p>
                )}
              </div>

              {/* Opponent slots */}
              <div>
                <p className="label text-xs text-aqua mb-2">{otherTeamName.toUpperCase()}</p>
                {opponentPlayers !== null || opponentLocked ? (
                  <div className="rounded-card border border-aqua/20 bg-aqua/5 p-3">
                    {opponentPlayers && opponentPlayers.length > 0 ? (
                      opponentPlayers.map((p) => (
                        <p key={p.userId} className="text-paper text-sm">
                          {p.name}
                        </p>
                      ))
                    ) : (
                      <p className="text-paper/40 text-sm">Pending</p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-card border border-paper/10 bg-navy-2/60 px-3 py-2">
                    <p className="text-paper/40 text-sm">Pending</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Duplicate error */}
        {(duplicateError || liveDupError) && (
          <p className="text-gold text-sm">
            {duplicateError ??
              `${myTeamPlayers.find((p) => p.userId === liveDupError)?.name ?? 'A player'} is slotted more than once. Each player can only appear in one match.`}
          </p>
        )}

        {/* Submit error */}
        {submitError && (
          <p className="text-gold text-sm">{submitError}</p>
        )}

        {/* Success */}
        {success && (
          <p className="text-aqua text-sm">
            Lineup locked! Waiting for the other team to submit their lineup.
          </p>
        )}

        {/* Submit button */}
        {isMyTurnToLock && (
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-pill bg-gold px-6 py-3 label text-navy disabled:opacity-40 self-start"
          >
            {pending ? 'LOCKING…' : `LOCK ${myTeamName.toUpperCase()} LINEUP →`}
          </button>
        )}
      </form>
    </div>
  );
}
