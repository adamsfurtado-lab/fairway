'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/db/browser';

// ── Exported types ────────────────────────────────────────────────────────────

export type CupHeroData = {
  tripName: string;
  year: number;
  teamAName: string;
  teamBName: string;
  teamAScore: number;
  teamBScore: number;
  totalPossible: number;
  pointsRemaining: number;
  clinchThreshold: number;
  teamAPointsNeeded: number;
  teamBPointsNeeded: number;
  teamAClinched: boolean;
  teamBClinched: boolean;
  outcome: 'A' | 'B' | 'halved' | null;
  outcomeReason: string;
  tripStatus: string;
};

export type LiveMatchData = {
  matchId: number;
  tripId: number;
  sessionName: string;
  format: string;
  pointValue: number;
  holesTotal: number;
  playersA: string[];
  playersB: string[];
  stateText: string;
  holesThrough: number;
};

export type CompletedMatchData = {
  matchId: number;
  tripId: number;
  sessionName: string;
  format: string;
  pointValue: number;
  playersA: string[];
  playersB: string[];
  finalStateText: string;
  pointsA: number;
  pointsB: number;
};

export type SessionGroup = {
  sessionId: number;
  name: string;
  date: string;
  pointsA: number;
  pointsB: number;
  matches: CompletedMatchData[];
};

// ── Helpers ───────────────────────────────────────────────────────────────────

const FORMAT_LABELS: Record<string, string> = {
  best_ball: 'Best Ball',
  singles: 'Singles',
  foursomes: 'Foursomes',
  scramble_2: 'Scramble (2)',
  scramble_4: 'Scramble (4)',
};

function formatDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00`);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[d.getDay()]} ${months[d.getMonth()]} ${d.getDate()}`;
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  tripId: number;
  hero: CupHeroData;
  liveMatches: LiveMatchData[];
  completedToday: CompletedMatchData[];
  pastSessions: SessionGroup[];
  teamAName: string;
  teamBName: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function LeaderboardView({
  tripId,
  hero,
  liveMatches,
  completedToday,
  pastSessions,
  teamAName,
  teamBName,
}: Props) {
  const router = useRouter();

  // Realtime: refresh whenever any match changes state or scores change
  useEffect(() => {
    const supabase = createClient();
    const matchChannel = supabase
      .channel(`leaderboard-matches-${tripId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'matches', filter: `trip_id=eq.${tripId}` },
        () => { router.refresh(); },
      )
      .subscribe();
    const scoreChannel = supabase
      .channel(`leaderboard-scores-${tripId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hole_scores' },
        () => { router.refresh(); },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(matchChannel);
      supabase.removeChannel(scoreChannel);
    };
  }, [tripId, router]);

  const { teamAScore, teamBScore, totalPossible, pointsRemaining, teamAClinched, teamBClinched } = hero;
  const aWidth = totalPossible > 0 ? (teamAScore / totalPossible) * 100 : 0;
  const bWidth = totalPossible > 0 ? (teamBScore / totalPossible) * 100 : 0;
  const remWidth = 100 - aWidth - bWidth;

  return (
    <div className="flex flex-col gap-10 pt-10">
      {/* Cup hero */}
      <CupHero hero={hero} teamAName={teamAName} teamBName={teamBName} aWidth={aWidth} bWidth={bWidth} remWidth={remWidth} />

      {/* Live Now */}
      {liveMatches.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-gold animate-pulse" />
            <p className="label text-xs text-gold">LIVE NOW</p>
          </div>
          <div className="flex flex-col gap-3">
            {liveMatches.map((m) => (
              <LiveMatchCard key={m.matchId} match={m} teamAName={teamAName} teamBName={teamBName} />
            ))}
          </div>
        </section>
      )}

      {/* Completed Today */}
      {completedToday.length > 0 && (
        <section className="flex flex-col gap-3">
          <p className="label text-xs text-paper/40">COMPLETED TODAY</p>
          <div className="flex flex-col gap-2">
            {completedToday.map((m) => (
              <CompletedMatchCard key={m.matchId} match={m} teamAName={teamAName} teamBName={teamBName} />
            ))}
          </div>
        </section>
      )}

      {/* Past Sessions */}
      {pastSessions.length > 0 && (
        <section className="flex flex-col gap-4">
          <p className="label text-xs text-paper/40">PAST SESSIONS</p>
          {pastSessions.map((sg) => (
            <PastSessionGroup key={sg.sessionId} group={sg} teamAName={teamAName} teamBName={teamBName} />
          ))}
        </section>
      )}

      {/* Empty state */}
      {liveMatches.length === 0 && completedToday.length === 0 && pastSessions.length === 0 && (
        <div className="rounded-card border border-paper/10 bg-navy-2/40 p-6 text-center">
          <p className="text-paper/60 text-sm">No matches yet. Once lineup locking happens, scores will appear here.</p>
        </div>
      )}
    </div>
  );
}

// ── Cup Hero ──────────────────────────────────────────────────────────────────

function CupHero({
  hero,
  teamAName,
  teamBName,
  aWidth,
  bWidth,
  remWidth,
}: {
  hero: CupHeroData;
  teamAName: string;
  teamBName: string;
  aWidth: number;
  bWidth: number;
  remWidth: number;
}) {
  const { teamAScore, teamBScore, teamAClinched, teamBClinched, outcome, outcomeReason,
    teamAPointsNeeded, teamBPointsNeeded, pointsRemaining } = hero;

  let clinchText: string | null = null;
  if (outcome === 'A') clinchText = `${teamAName} wins the cup!`;
  else if (outcome === 'B') clinchText = `${teamBName} wins the cup!`;
  else if (outcome === 'halved') clinchText = 'Cup halved — no defending champion';
  else if (teamAClinched) clinchText = `${teamAName} has clinched!`;
  else if (teamBClinched) clinchText = `${teamBName} has clinched!`;

  const leadText = teamAScore > teamBScore
    ? `${teamAName} leads ${teamAScore}–${teamBScore}`
    : teamBScore > teamAScore
    ? `${teamBName} leads ${teamBScore}–${teamAScore}`
    : `Tied ${teamAScore}–${teamBScore}`;

  const neededText = !outcome
    ? teamAScore > teamBScore
      ? `${teamBName} needs ${teamBPointsNeeded} pts to tie`
      : teamBScore > teamAScore
      ? `${teamAName} needs ${teamAPointsNeeded} pts to tie`
      : `${pointsRemaining} pts remaining`
    : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Score display */}
      <div className="flex items-end justify-between">
        <div className="flex flex-col gap-1">
          <span className="label text-xs text-gold">{teamAName.toUpperCase()}</span>
          <span className="text-5xl font-bold text-gold tabular-nums">{teamAScore}</span>
        </div>
        <div className="text-paper/40 text-lg pb-2 label">VS</div>
        <div className="flex flex-col gap-1 items-end">
          <span className="label text-xs text-aqua">{teamBName.toUpperCase()}</span>
          <span className="text-5xl font-bold text-aqua tabular-nums">{teamBScore}</span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-3 rounded-full overflow-hidden flex bg-navy-2">
        {aWidth > 0 && (
          <div className="h-full bg-gold transition-all" style={{ width: `${aWidth}%` }} />
        )}
        {remWidth > 0 && (
          <div className="h-full bg-paper/10" style={{ width: `${remWidth}%` }} />
        )}
        {bWidth > 0 && (
          <div className="h-full bg-aqua transition-all" style={{ width: `${bWidth}%` }} />
        )}
      </div>

      {/* Text below bar */}
      <div className="flex flex-col gap-1">
        {clinchText ? (
          <p className="label text-gold text-sm">{clinchText}</p>
        ) : (
          <>
            <p className="text-paper text-sm font-medium">{leadText}</p>
            {neededText && <p className="text-paper/50 text-xs">{neededText}</p>}
          </>
        )}
        {outcomeReason === 'retained_on_tie' && (
          <p className="text-paper/40 text-xs">Retained on tie</p>
        )}
      </div>
    </div>
  );
}

// ── Live Match Card ───────────────────────────────────────────────────────────

function LiveMatchCard({
  match,
  teamAName,
  teamBName,
}: {
  match: LiveMatchData;
  teamAName: string;
  teamBName: string;
}) {
  return (
    <a
      href={`/trips/${match.tripId}/matches/${match.matchId}`}
      className="block rounded-card border border-gold/30 bg-navy-2/60 p-4 hover:border-gold/60 transition-colors"
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="label text-xs rounded-pill bg-gold/10 text-gold px-2.5 py-1">
              {FORMAT_LABELS[match.format] ?? match.format}
            </span>
            <span className="text-paper/40 text-xs">{match.pointValue} pts · {match.holesTotal} holes</span>
          </div>
          <p className="text-paper/40 text-xs mt-1">{match.sessionName}</p>
        </div>
        <span className="label text-gold text-sm shrink-0">{match.stateText}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="label text-xs text-gold mb-1">{teamAName.toUpperCase()}</p>
          <p className="text-paper text-sm">{match.playersA.join(' & ') || 'TBD'}</p>
        </div>
        <div>
          <p className="label text-xs text-aqua mb-1">{teamBName.toUpperCase()}</p>
          <p className="text-paper text-sm">{match.playersB.join(' & ') || 'TBD'}</p>
        </div>
      </div>
      {match.holesThrough > 0 && (
        <p className="text-paper/30 text-xs mt-2">Thru {match.holesThrough}</p>
      )}
    </a>
  );
}

// ── Completed Match Card ──────────────────────────────────────────────────────

function CompletedMatchCard({
  match,
  teamAName,
  teamBName,
}: {
  match: CompletedMatchData;
  teamAName: string;
  teamBName: string;
}) {
  const resultBadge = match.pointsA === match.pointsB
    ? `Halved → +${match.pointsA} each`
    : match.pointsA > match.pointsB
    ? `${teamAName} ${match.finalStateText} → +${match.pointsA}`
    : `${teamBName} ${match.finalStateText} → +${match.pointsB}`;

  return (
    <a
      href={`/trips/${match.tripId}/matches/${match.matchId}`}
      className="block rounded-card border border-paper/10 bg-navy-2/30 p-3 hover:border-paper/20 transition-colors"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="label text-xs text-paper/40">
            {FORMAT_LABELS[match.format] ?? match.format} · {match.pointValue} pts
          </span>
        </div>
        <span className="text-paper/60 text-xs">{resultBadge}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
        <p className="text-paper/60">{match.playersA.join(' & ') || 'TBD'}</p>
        <p className="text-paper/60">{match.playersB.join(' & ') || 'TBD'}</p>
      </div>
    </a>
  );
}

// ── Past Session Group ────────────────────────────────────────────────────────

function PastSessionGroup({
  group,
  teamAName,
  teamBName,
}: {
  group: SessionGroup;
  teamAName: string;
  teamBName: string;
}) {
  return (
    <details className="group rounded-card border border-paper/10 bg-navy-2/30">
      <summary className="flex items-center justify-between p-4 cursor-pointer list-none">
        <div className="flex flex-col gap-0.5">
          <span className="text-paper text-sm font-medium">{group.name}</span>
          <span className="text-paper/40 text-xs">{formatDate(group.date)}</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-gold font-bold tabular-nums">{group.pointsA}</span>
            <span className="text-paper/30">–</span>
            <span className="text-aqua font-bold tabular-nums">{group.pointsB}</span>
          </div>
          <span className="text-paper/40 group-open:rotate-180 transition-transform">▾</span>
        </div>
      </summary>
      <div className="px-4 pb-4 flex flex-col gap-2 border-t border-paper/10 pt-3">
        {group.matches.map((m) => (
          <CompletedMatchCard key={m.matchId} match={m} teamAName={teamAName} teamBName={teamBName} />
        ))}
      </div>
    </details>
  );
}
