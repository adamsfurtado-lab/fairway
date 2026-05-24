'use client';

import { useState, useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/db/browser';
import { enterHoleScores, concedeMatch, resetMatchScores } from '@/lib/scoring/actions';
import { computeMatchSnapshot } from '@/lib/scoring/compute';
import type { MatchInfo, MatchPlayer, CourseHoleData, StrokeAllocData, HoleScoreData } from './page';
import { SectionHead } from '@/components/brand/SectionHead';

// ── Helpers ───────────────────────────────────────────────────────────────────

const FORMAT_LABELS: Record<string, string> = {
  best_ball: 'Best Ball',
  singles: 'Singles',
  foursomes: 'Foursomes',
  scramble_2: 'Scramble (2)',
  scramble_4: 'Scramble (4)',
};

function isTeamFormat(format: string): boolean {
  return format === 'foursomes' || format === 'scramble_2' || format === 'scramble_4';
}

function stateLabel(state: string, finalText: string | null): string {
  if (state === 'final') return finalText ?? 'Final';
  if (state === 'conceded') return finalText ?? 'Conceded';
  if (state === 'in_progress') return 'In Progress';
  return 'Pending';
}

function stateBadgeClass(state: string): string {
  if (state === 'final' || state === 'conceded') return 'bg-aqua/10 text-aqua';
  if (state === 'in_progress') return 'bg-gold/10 text-gold';
  return 'bg-paper/5 text-paper/40';
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  matchInfo: MatchInfo;
  players: MatchPlayer[];
  strokeAllocs: StrokeAllocData[];
  initialHoleScores: HoleScoreData[];
  courseHoles: CourseHoleData[];
  currentUserId: string;
  canEnterScores: boolean;
  isAdmin: boolean;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function MatchDetail({
  matchInfo,
  players,
  strokeAllocs,
  initialHoleScores,
  courseHoles,
  currentUserId,
  canEnterScores,
  isAdmin,
}: Props) {
  const router = useRouter();
  const [holeScores, setHoleScores] = useState<HoleScoreData[]>(initialHoleScores);
  const [activeHole, setActiveHole] = useState<number | null>(null);
  const [scoreInputs, setScoreInputs] = useState<Record<string, number | ''>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showConcede, setShowConcede] = useState(false);
  const [concedeWinner, setConcedeWinner] = useState<'A' | 'B'>('A');
  const [pending, startTransition] = useTransition();

  const { holesTotal, holeOffset, format } = matchInfo;
  const holeNumbers = Array.from({ length: holesTotal }, (_, i) => i + 1 + holeOffset);
  const teamFormat = isTeamFormat(format);

  // Build alloc lookup: holeNumber -> userId -> strokesReceived
  const allocByHole = new Map<number, Map<string, number>>();
  for (const a of strokeAllocs) {
    const key = a.userId ?? `team_${a.team}`;
    const inner = allocByHole.get(a.holeNumber) ?? new Map<string, number>();
    inner.set(key, a.strokesReceived);
    allocByHole.set(a.holeNumber, inner);
  }

  // Build score lookup: holeNumber -> userId -> gross
  const scoreByHole = new Map<number, Map<string, number>>();
  for (const s of holeScores) {
    const inner = scoreByHole.get(s.holeNumber) ?? new Map<string, number>();
    inner.set(s.userId, s.grossScore);
    scoreByHole.set(s.holeNumber, inner);
  }

  // Determine hole completion
  const playersA = players.filter((p) => p.team === 'A');
  const playersB = players.filter((p) => p.team === 'B');

  function holeIsComplete(holeNum: number): boolean {
    const scores = scoreByHole.get(holeNum);
    if (!scores) return false;
    if (teamFormat) {
      return scores.size >= 2; // one per team player (at least one per side)
    }
    return players.every((p) => scores.has(p.userId));
  }

  // Compute match snapshot for running state
  const allocsForCompute = strokeAllocs.map((a) => ({
    holeNumber: a.holeNumber - holeOffset,
    userId: a.userId,
    team: a.team,
    strokesReceived: a.strokesReceived,
  }));
  const playerTeamMap = new Map(players.map((p) => [p.userId, p.team]));
  const scoresForCompute = holeScores.map((s) => ({
    holeNumber: s.holeNumber - holeOffset,
    userId: s.userId,
    team: playerTeamMap.get(s.userId) ?? null,
    gross: s.grossScore,
  }));
  const snapshot = computeMatchSnapshot({
    holesTotal,
    format: format as Parameters<typeof computeMatchSnapshot>[0]['format'],
    pointValue: matchInfo.pointValue,
    holeScores: scoresForCompute,
    strokeAllocations: allocsForCompute,
    playersPerSide: playersA.length,
  });

  const matchState = matchInfo.state === 'final' || matchInfo.state === 'conceded'
    ? matchInfo.state
    : snapshot.matchState.state;
  const isComplete = matchInfo.state === 'final' || matchInfo.state === 'conceded';
  const liveText = snapshot.matchState.state === 'in_progress' ? snapshot.matchState.text
    : snapshot.matchState.state === 'final' ? snapshot.matchState.final_text
    : null;

  // Realtime subscription
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`match-scores-${matchInfo.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'hole_scores',
          filter: `match_id=eq.${matchInfo.id}`,
        },
        () => { router.refresh(); },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [matchInfo.id, router]);

  // When scores are refreshed from server
  useEffect(() => {
    setHoleScores(initialHoleScores);
  }, [initialHoleScores]);

  function openHole(holeNum: number) {
    if (!canEnterScores || isComplete) return;
    setActiveHole(holeNum);
    setSaveError(null);
    // Pre-populate existing scores
    const existing = scoreByHole.get(holeNum);
    const init: Record<string, number | ''> = {};
    if (teamFormat) {
      init['team_A'] = existing ? (Array.from(existing.entries()).find(([uid]) => playerTeamMap.get(uid) === 'A')?.[1] ?? '') : '';
      init['team_B'] = existing ? (Array.from(existing.entries()).find(([uid]) => playerTeamMap.get(uid) === 'B')?.[1] ?? '') : '';
    } else {
      for (const p of players) {
        init[p.userId] = existing?.get(p.userId) ?? '';
      }
    }
    setScoreInputs(init);
  }

  function handleScoreInput(key: string, val: string) {
    const n = val === '' ? '' : Math.max(1, parseInt(val, 10) || 1);
    setScoreInputs((prev) => ({ ...prev, [key]: n }));
  }

  function handleKeypadPress(key: string, val: number) {
    setScoreInputs((prev) => ({ ...prev, [key]: val }));
  }

  function canSave(): boolean {
    if (activeHole === null) return false;
    if (teamFormat) return scoreInputs['team_A'] !== '' && scoreInputs['team_B'] !== '';
    return players.every((p) => scoreInputs[p.userId] !== '');
  }

  function buildScoresForSave(): Array<{ userId: string; gross: number }> {
    if (!activeHole) return [];
    if (teamFormat) {
      const grossA = Number(scoreInputs['team_A']);
      const grossB = Number(scoreInputs['team_B']);
      return [
        ...playersA.map((p) => ({ userId: p.userId, gross: grossA })),
        ...playersB.map((p) => ({ userId: p.userId, gross: grossB })),
      ];
    }
    return players.map((p) => ({ userId: p.userId, gross: Number(scoreInputs[p.userId]) }));
  }

  function handleSave(andNext: boolean) {
    if (!canSave() || activeHole === null) return;
    const scores = buildScoresForSave();
    setSaveError(null);
    startTransition(async () => {
      const result = await enterHoleScores(matchInfo.id, activeHole, scores);
      if (!result.ok) {
        setSaveError(result.error);
        return;
      }
      router.refresh();
      if (andNext) {
        const nextHole = holeNumbers.indexOf(activeHole);
        const next = holeNumbers[nextHole + 1];
        if (next) {
          openHole(next);
        } else {
          setActiveHole(null);
        }
      } else {
        setActiveHole(null);
      }
    });
  }

  function handleConcede() {
    startTransition(async () => {
      const result = await concedeMatch(matchInfo.id, concedeWinner);
      if (!result.ok) {
        setSaveError(result.error);
        return;
      }
      setShowConcede(false);
      router.refresh();
    });
  }

  function handleReset() {
    if (!confirm('Delete all scores and reset this match to pending?')) return;
    startTransition(async () => {
      const result = await resetMatchScores(matchInfo.id);
      if (!result.ok) {
        setSaveError(result.error);
        return;
      }
      router.refresh();
    });
  }

  const courseHoleMap = new Map(courseHoles.map((h) => [h.holeNumber, h]));

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div role="main" className="flex flex-col gap-8 pt-10 max-w-2xl">
      {/* Header */}
      <SectionHead
        eyebrow={`${matchInfo.sessionName} · MATCH ${matchInfo.slotNumber}`}
        title={FORMAT_LABELS[format] ?? format}
        lead={`${matchInfo.holesTotal} holes · ${matchInfo.pointValue} pt${matchInfo.pointValue !== 1 ? 's' : ''}`}
      />

      {/* State badge + match result */}
      <div className="flex items-center gap-3 flex-wrap">
        <span className={`label text-xs rounded-pill px-3 py-1 ${stateBadgeClass(matchInfo.state)}`}>
          {stateLabel(matchInfo.state, matchInfo.finalStateText).toUpperCase()}
        </span>
        {liveText && !isComplete && (
          <span className="text-gold label text-sm">{liveText}</span>
        )}
        {isComplete && (
          <div className="flex gap-4 text-sm">
            <span className="text-paper/60">{matchInfo.teamAName}: <span className="text-paper font-bold">{matchInfo.pointsTeamA ?? 0} pts</span></span>
            <span className="text-paper/60">{matchInfo.teamBName}: <span className="text-paper font-bold">{matchInfo.pointsTeamB ?? 0} pts</span></span>
          </div>
        )}
      </div>

      {/* Players */}
      <div className="grid grid-cols-2 gap-4">
        {([['A', playersA], ['B', playersB]] as const).map(([team, teamPlayers]) => (
          <div key={team} className="rounded-card border border-paper/10 bg-navy-2/40 p-4">
            <p className="label text-xs mb-3" style={{ color: team === 'A' ? 'var(--color-gold)' : 'var(--color-aqua)' }}>
              {team === 'A' ? matchInfo.teamAName.toUpperCase() : matchInfo.teamBName.toUpperCase()}
            </p>
            {teamPlayers.length === 0 ? (
              <p className="text-paper/40 text-sm">TBD</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {teamPlayers.map((p) => (
                  <li key={p.userId} className="flex items-center justify-between">
                    <span className="text-paper text-sm">{p.name}</span>
                    <span className="text-paper/40 text-xs">+{p.playingHandicap}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      {/* Hole strip (scorekeeper) */}
      {canEnterScores && !isComplete && (
        <div>
          <p className="label text-xs text-paper/40 mb-2">TAP A HOLE TO ENTER SCORES</p>
          <div className="flex flex-wrap gap-2">
            {holeNumbers.map((holeNum) => {
              const complete = holeIsComplete(holeNum);
              const isActive = activeHole === holeNum;
              const hole = courseHoleMap.get(holeNum);
              return (
                <button
                  key={holeNum}
                  onClick={() => openHole(holeNum)}
                  aria-label={`Enter scores for hole ${holeNum}${complete ? ' (complete)' : ''}`}
                  aria-pressed={isActive}
                  className={`w-10 h-10 rounded-pill label text-xs flex flex-col items-center justify-center transition-colors ${
                    isActive
                      ? 'bg-gold text-navy'
                      : complete
                      ? 'bg-aqua/20 text-aqua border border-aqua/30'
                      : 'bg-navy-2/60 border border-paper/20 text-paper/60 hover:border-gold/40'
                  }`}
                >
                  <span>{holeNum}</span>
                  {hole && <span className="text-[8px] opacity-60">P{hole.par}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Active hole entry card */}
      {activeHole !== null && canEnterScores && !isComplete && (
        <ActiveHoleCard
          holeNum={activeHole}
          courseHole={courseHoleMap.get(activeHole) ?? null}
          players={players}
          teamFormat={teamFormat}
          allocByHole={allocByHole}
          scoreInputs={scoreInputs}
          onScoreInput={handleScoreInput}
          onKeypadPress={handleKeypadPress}
          onSave={handleSave}
          canSave={canSave()}
          pending={pending}
          error={saveError}
          onClose={() => setActiveHole(null)}
          teamAName={matchInfo.teamAName}
          teamBName={matchInfo.teamBName}
          playersA={playersA}
          playersB={playersB}
        />
      )}

      {/* Scorecard grid */}
      <ScorecardGrid
        holeNumbers={holeNumbers}
        players={players}
        teamFormat={teamFormat}
        courseHoleMap={courseHoleMap}
        allocByHole={allocByHole}
        scoreByHole={scoreByHole}
        snapshot={snapshot}
        teamAName={matchInfo.teamAName}
        teamBName={matchInfo.teamBName}
        holeOffset={holeOffset}
      />

      {/* Error */}
      {saveError && !activeHole && (
        <p className="text-gold text-sm">{saveError}</p>
      )}

      {/* Concede modal */}
      {showConcede && (
        <div className="fixed inset-0 bg-navy/80 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4">
          <div className="rounded-card border border-paper/20 bg-navy-2 p-6 w-full max-w-sm flex flex-col gap-4">
            <h3 className="label text-paper text-lg">Concede Match</h3>
            <p className="text-paper/60 text-sm">Which team wins?</p>
            <div className="flex gap-3">
              <button
                onClick={() => setConcedeWinner('A')}
                className={`flex-1 rounded-pill py-2 label text-sm ${concedeWinner === 'A' ? 'bg-gold text-navy' : 'border border-paper/20 text-paper/60'}`}
              >
                {matchInfo.teamAName}
              </button>
              <button
                onClick={() => setConcedeWinner('B')}
                className={`flex-1 rounded-pill py-2 label text-sm ${concedeWinner === 'B' ? 'bg-aqua text-navy' : 'border border-paper/20 text-paper/60'}`}
              >
                {matchInfo.teamBName}
              </button>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowConcede(false)}
                className="flex-1 rounded-pill border border-paper/20 py-2 label text-sm text-paper/60"
              >
                CANCEL
              </button>
              <button
                onClick={handleConcede}
                disabled={pending}
                className="flex-1 rounded-pill bg-gold py-2 label text-sm text-navy disabled:opacity-40"
              >
                {pending ? 'SAVING…' : 'CONFIRM'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Concede / reset buttons */}
      <div className="flex gap-3 flex-wrap border-t border-paper/10 pt-6">
        {canEnterScores && !isComplete && (
          <button
            onClick={() => setShowConcede(true)}
            className="rounded-pill border border-paper/20 px-4 py-2 label text-xs text-paper/60 hover:text-gold hover:border-gold/40"
          >
            CONCEDE / CLOSE OUT
          </button>
        )}
        {isAdmin && (
          <button
            onClick={handleReset}
            disabled={pending}
            className="rounded-pill border border-paper/20 px-4 py-2 label text-xs text-paper/40 hover:text-gold hover:border-gold/40 disabled:opacity-40"
          >
            RESET SCORES (ADMIN)
          </button>
        )}
      </div>

      <a href={`/trips/${matchInfo.tripId}/schedule`} className="label text-aqua hover:text-gold text-xs">
        ← BACK TO SCHEDULE
      </a>
    </div>
  );
}

// ── Active hole card ──────────────────────────────────────────────────────────

function ActiveHoleCard({
  holeNum,
  courseHole,
  players,
  teamFormat,
  allocByHole,
  scoreInputs,
  onScoreInput,
  onKeypadPress,
  onSave,
  canSave,
  pending,
  error,
  onClose,
  teamAName,
  teamBName,
  playersA,
  playersB,
}: {
  holeNum: number;
  courseHole: CourseHoleData | null;
  players: MatchPlayer[];
  teamFormat: boolean;
  allocByHole: Map<number, Map<string, number>>;
  scoreInputs: Record<string, number | ''>;
  onScoreInput: (key: string, val: string) => void;
  onKeypadPress: (key: string, val: number) => void;
  onSave: (andNext: boolean) => void;
  canSave: boolean;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  teamAName: string;
  teamBName: string;
  playersA: MatchPlayer[];
  playersB: MatchPlayer[];
}) {
  const par = courseHole?.par ?? 4;
  const si = courseHole?.strokeIndex;
  const yardage = courseHole?.yardage;
  const holeAllocs = allocByHole.get(holeNum) ?? new Map<string, number>();

  const keypadValues = [par - 1, par, par + 1, par + 2, par + 3];

  function PlayerInput({ player, inputKey }: { player: MatchPlayer | undefined; inputKey: string }) {
    const strokes = player ? (holeAllocs.get(player.userId) ?? 0) : 0;
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          {player && <span className="text-paper text-sm flex-1">{player.name}</span>}
          {strokes > 0 && (
            <span className="flex gap-0.5">
              {Array.from({ length: strokes }).map((_, i) => (
                <span key={i} className="w-1.5 h-1.5 rounded-full bg-gold inline-block" />
              ))}
            </span>
          )}
          <input
            type="number"
            min="1"
            max="20"
            value={scoreInputs[inputKey] ?? ''}
            onChange={(e) => onScoreInput(inputKey, e.target.value)}
            className="w-16 rounded-pill border border-paper/20 bg-transparent px-3 py-1.5 text-paper text-center focus:border-gold focus:outline-none"
            placeholder="—"
          />
        </div>
        {/* Keypad */}
        <div className="flex gap-1.5 mt-1">
          {keypadValues.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onKeypadPress(inputKey, v)}
              className={`flex-1 rounded-pill py-1.5 label text-xs transition-colors ${
                scoreInputs[inputKey] === v
                  ? 'bg-gold text-navy'
                  : 'bg-navy-2/60 border border-paper/20 text-paper/60 hover:border-gold/40'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-card border border-gold/30 bg-navy-2/60 p-4 flex flex-col gap-4">
      {/* Hole header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="label text-gold text-lg">HOLE {holeNum}</span>
          {courseHole && (
            <span className="text-paper/40 text-sm">Par {par}{si ? ` · SI ${si}` : ''}{yardage ? ` · ${yardage}y` : ''}</span>
          )}
        </div>
        <button onClick={onClose} className="text-paper/40 hover:text-paper text-lg leading-none">×</button>
      </div>

      {/* Score inputs */}
      {teamFormat ? (
        <div className="flex flex-col gap-4">
          <div>
            <p className="label text-xs text-gold mb-2">{teamAName.toUpperCase()}</p>
            <PlayerInput
              inputKey="team_A"
              player={playersA[0]}
            />
            {playersA.length > 1 && (
              <p className="text-paper/40 text-xs mt-1">{playersA.map(p => p.name).join(' & ')}</p>
            )}
          </div>
          <div>
            <p className="label text-xs text-aqua mb-2">{teamBName.toUpperCase()}</p>
            <PlayerInput
              inputKey="team_B"
              player={playersB[0]}
            />
            {playersB.length > 1 && (
              <p className="text-paper/40 text-xs mt-1">{playersB.map(p => p.name).join(' & ')}</p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <p className="label text-xs text-gold mb-2">{teamAName.toUpperCase()}</p>
            {playersA.map((p) => (
              <div key={p.userId} className="mb-3">
                <PlayerInput player={p} inputKey={p.userId} />
              </div>
            ))}
          </div>
          <div>
            <p className="label text-xs text-aqua mb-2">{teamBName.toUpperCase()}</p>
            {playersB.map((p) => (
              <div key={p.userId} className="mb-3">
                <PlayerInput player={p} inputKey={p.userId} />
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-gold text-sm">{error}</p>}

      {/* Save buttons */}
      <div className="flex gap-3">
        <button
          onClick={() => onSave(false)}
          disabled={!canSave || pending}
          className="rounded-pill border border-paper/20 px-4 py-2 label text-xs text-paper disabled:opacity-40 hover:border-gold/40"
        >
          {pending ? 'SAVING…' : 'SAVE'}
        </button>
        <button
          onClick={() => onSave(true)}
          disabled={!canSave || pending}
          className="rounded-pill bg-gold px-4 py-2 label text-xs text-navy disabled:opacity-40"
        >
          {pending ? 'SAVING…' : 'SAVE & NEXT →'}
        </button>
      </div>
    </div>
  );
}

// ── Scorecard grid ────────────────────────────────────────────────────────────

function ScorecardGrid({
  holeNumbers,
  players,
  teamFormat,
  courseHoleMap,
  allocByHole,
  scoreByHole,
  snapshot,
  teamAName,
  teamBName,
  holeOffset,
}: {
  holeNumbers: number[];
  players: MatchPlayer[];
  teamFormat: boolean;
  courseHoleMap: Map<number, CourseHoleData>;
  allocByHole: Map<number, Map<string, number>>;
  scoreByHole: Map<number, Map<string, number>>;
  snapshot: ReturnType<typeof computeMatchSnapshot>;
  teamAName: string;
  teamBName: string;
  holeOffset: number;
}) {
  const playersA = players.filter((p) => p.team === 'A');
  const playersB = players.filter((p) => p.team === 'B');

  return (
    <div className="flex flex-col gap-2">
      <p className="label text-xs text-paper/40">SCORECARD</p>
      <div className="overflow-x-auto -mx-4 px-4">
        <table className="w-full text-xs text-paper/80 border-collapse min-w-[400px]">
          <thead>
            <tr className="border-b border-paper/10">
              <th className="text-left py-2 pr-4 text-paper/40 label font-normal w-28">Player</th>
              {holeNumbers.map((h) => (
                <th key={h} className="text-center py-2 px-1 text-paper/40 label font-normal w-8">{h}</th>
              ))}
              <th className="text-center py-2 px-2 text-paper/40 label font-normal w-10">TOT</th>
            </tr>
          </thead>
          <tbody>
            {/* Par row */}
            <tr className="border-b border-paper/5">
              <td className="py-1.5 pr-4 text-paper/40">Par</td>
              {holeNumbers.map((h) => {
                const ch = courseHoleMap.get(h);
                return <td key={h} className="text-center py-1.5 px-1 text-paper/40">{ch?.par ?? '—'}</td>;
              })}
              <td className="text-center py-1.5 px-2 text-paper/40">
                {holeNumbers.reduce((sum, h) => sum + (courseHoleMap.get(h)?.par ?? 0), 0) || '—'}
              </td>
            </tr>

            {/* Player rows */}
            {[playersA, playersB].map((teamPlayers, tIdx) => (
              teamPlayers.map((player, pIdx) => {
                let total = 0;
                return (
                  <tr key={player.userId} className={`border-b border-paper/5 ${tIdx === 0 ? '' : ''}`}>
                    <td className="py-1.5 pr-4">
                      <div className="flex flex-col">
                        <span className={tIdx === 0 ? 'text-gold' : 'text-aqua'}>{player.name.split(' ')[0]}</span>
                        {pIdx === 0 && <span className="text-paper/30 text-[10px]">{tIdx === 0 ? teamAName : teamBName}</span>}
                      </div>
                    </td>
                    {holeNumbers.map((h) => {
                      const hAllocs = allocByHole.get(h) ?? new Map();
                      const gross = scoreByHole.get(h)?.get(player.userId);
                      const strokes = hAllocs.get(player.userId) ?? 0;
                      if (gross !== undefined) total += gross;
                      return (
                        <td key={h} className="text-center py-1.5 px-1">
                          {gross !== undefined ? (
                            <span className="relative">
                              {gross}
                              {strokes > 0 && (
                                <span className="absolute -top-0.5 -right-1 w-1 h-1 rounded-full bg-gold inline-block" />
                              )}
                            </span>
                          ) : <span className="text-paper/20">—</span>}
                        </td>
                      );
                    })}
                    <td className="text-center py-1.5 px-2 font-bold">{total > 0 ? total : '—'}</td>
                  </tr>
                );
              })
            ))}

            {/* Hole winner row */}
            <tr className="border-t border-paper/10">
              <td className="py-1.5 pr-4 text-paper/40 label">Winner</td>
              {holeNumbers.map((h, idx) => {
                const result = snapshot.holeResults[idx];
                if (!result?.complete) return <td key={h} className="text-center py-1.5 px-1 text-paper/20">—</td>;
                return (
                  <td key={h} className="text-center py-1.5 px-1">
                    <span className={`label text-[10px] rounded-full px-1 py-0.5 ${
                      result.winner === 'A' ? 'bg-gold/20 text-gold'
                      : result.winner === 'B' ? 'bg-aqua/20 text-aqua'
                      : 'bg-paper/10 text-paper/40'
                    }`}>
                      {result.winner === 'halved' ? '½' : result.winner}
                    </span>
                  </td>
                );
              })}
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
