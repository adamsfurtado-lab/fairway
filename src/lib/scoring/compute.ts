// Pure scoring computation functions for M7. No DB access.
// Takes hole_scores + stroke_allocations already loaded from DB
// and returns hole winners + match state.

import type { TeamId } from '@/lib/rules/types';
import {
  holeWinnerSingles,
  holeWinnerBestBall,
  holeWinnerTeamBall,
  computeMatchState,
  type HoleWinner,
  type MatchState,
} from '@/lib/rules/matchPlay';

export type { MatchState };

export type ScoredPlayer = {
  userId: string;
  team: TeamId;
  gross: number;
  strokesReceived: number; // from stroke_allocations
};

export type ScoredTeam = {
  team: TeamId;
  gross: number;
  strokesReceived: number; // team strokes received (foursomes/scramble)
};

export type HoleEntry =
  | { kind: 'individual'; hole: number; players: ScoredPlayer[] }
  | { kind: 'team'; hole: number; teams: ScoredTeam[] };

type Format = 'best_ball' | 'singles' | 'foursomes' | 'scramble_2' | 'scramble_4';

function isTeamFormat(format: Format): boolean {
  return format === 'foursomes' || format === 'scramble_2' || format === 'scramble_4';
}

export function computeHoleWinner(format: Format, entry: HoleEntry): HoleWinner {
  if (entry.kind === 'team') {
    const a = entry.teams.find((t) => t.team === 'A');
    const b = entry.teams.find((t) => t.team === 'B');
    if (!a || !b) throw new Error('team format hole entry missing a team');
    return holeWinnerTeamBall({
      hole: entry.hole,
      a_gross: a.gross,
      a_team_strokes_received: a.strokesReceived,
      b_gross: b.gross,
      b_team_strokes_received: b.strokesReceived,
    });
  }

  if (format === 'singles') {
    const a = entry.players.find((p) => p.team === 'A');
    const b = entry.players.find((p) => p.team === 'B');
    if (!a || !b) throw new Error('singles hole entry missing a player');
    return holeWinnerSingles({
      hole: entry.hole,
      a_gross: a.gross,
      a_strokes_received: a.strokesReceived,
      b_gross: b.gross,
      b_strokes_received: b.strokesReceived,
    });
  }

  // best_ball
  return holeWinnerBestBall({
    hole: entry.hole,
    gross: entry.players.map((p) => ({
      team: p.team,
      gross: p.gross,
      strokes_received: p.strokesReceived,
    })),
  });
}

export type HoleResult = {
  holeNumber: number;
  winner: HoleWinner;
  complete: boolean; // all expected scores entered for this hole
};

export type MatchSnapshot = {
  holeResults: HoleResult[];
  matchState: MatchState;
  pointsTeamA: number;
  pointsTeamB: number;
};

// Compute the full match snapshot from raw DB records.
// holesTotal: 9 or 18
// format: the match format
// pointValue: the match's point_value
// holeScores: all hole_score rows for this match
// strokeAllocations: all stroke_allocation rows for this match
// matchPlayersCount: how many players on each side (1 for singles, 2 for best_ball, etc.)
export function computeMatchSnapshot(opts: {
  holesTotal: 9 | 18;
  format: Format;
  pointValue: number;
  holeScores: Array<{
    holeNumber: number;
    userId: string | null;
    team: string | null;
    gross: number;
  }>;
  strokeAllocations: Array<{
    holeNumber: number;
    userId: string | null;
    team: string | null;
    strokesReceived: number;
  }>;
  playersPerSide: number;
}): MatchSnapshot {
  const { holesTotal, format, pointValue, holeScores, strokeAllocations, playersPerSide } = opts;
  const teamFormat = isTeamFormat(format);
  const expectedScoresPerHole = teamFormat ? 2 : playersPerSide * 2; // 2 teams or N players

  // Group scores by hole
  const scoresByHole = new Map<number, typeof holeScores>();
  for (const s of holeScores) {
    const arr = scoresByHole.get(s.holeNumber) ?? [];
    arr.push(s);
    scoresByHole.set(s.holeNumber, arr);
  }

  // Group allocations by (hole, userId/team)
  const allocKey = (holeNum: number, userId: string | null, team: string | null) =>
    `${holeNum}:${userId ?? team}`;
  const allocMap = new Map<string, number>();
  for (const a of strokeAllocations) {
    allocMap.set(allocKey(a.holeNumber, a.userId, a.team), a.strokesReceived);
  }

  const holeResults: HoleResult[] = [];
  const holeWinners: HoleWinner[] = [];

  const holesInPlay = holesTotal === 18
    ? Array.from({ length: 18 }, (_, i) => i + 1)
    : holesTotal === 9
      ? [] // determined by holes_played — pass full range, consumers filter
      : [];

  const allHoles = holesTotal === 9
    ? Array.from({ length: 9 }, (_, i) => i + 1) // simplified; real impl uses session.holes_played
    : Array.from({ length: 18 }, (_, i) => i + 1);

  for (const holeNum of allHoles) {
    const scores = scoresByHole.get(holeNum) ?? [];
    const complete = scores.length >= expectedScoresPerHole;

    let winner: HoleWinner = 'halved';
    if (complete) {
      try {
        if (teamFormat) {
          const entry: HoleEntry = {
            kind: 'team',
            hole: holeNum,
            teams: (['A', 'B'] as TeamId[]).map((t) => {
              const score = scores.find((s) => s.team === t);
              const strokes = allocMap.get(allocKey(holeNum, null, t)) ?? 0;
              return { team: t, gross: score?.gross ?? 0, strokesReceived: strokes };
            }),
          };
          winner = computeHoleWinner(format, entry);
        } else {
          const entry: HoleEntry = {
            kind: 'individual',
            hole: holeNum,
            players: scores.map((s) => ({
              userId: s.userId ?? '',
              team: (s.team ?? 'A') as TeamId,
              gross: s.gross,
              strokesReceived: allocMap.get(allocKey(holeNum, s.userId, null)) ?? 0,
            })),
          };
          winner = computeHoleWinner(format, entry);
        }
        holeWinners.push(winner);
      } catch {
        // incomplete data; treat as not complete
      }
    }

    holeResults.push({ holeNumber: holeNum, winner, complete });
  }

  const matchState = computeMatchState(holeWinners, holesTotal);

  let pointsTeamA = 0;
  let pointsTeamB = 0;
  if (matchState.state === 'final') {
    if (matchState.winner === 'A') {
      pointsTeamA = pointValue;
    } else if (matchState.winner === 'B') {
      pointsTeamB = pointValue;
    } else {
      pointsTeamA = pointValue / 2;
      pointsTeamB = pointValue / 2;
    }
  }

  return { holeResults, matchState, pointsTeamA, pointsTeamB };
}
