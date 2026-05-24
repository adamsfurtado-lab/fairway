import type { TeamId } from './types';

export type HoleWinner = TeamId | 'halved';
export type MatchWinner = TeamId | 'halved';

export type HoleScoreBestBall = {
  hole: number;
  gross: { team: TeamId; gross: number; strokes_received: number }[];
};

export type HoleScoreSingles = {
  hole: number;
  a_gross: number;
  a_strokes_received: number;
  b_gross: number;
  b_strokes_received: number;
};

export type HoleScoreTeamBall = {
  hole: number;
  a_gross: number;
  a_team_strokes_received: number;
  b_gross: number;
  b_team_strokes_received: number;
};

export function netScore(gross: number, strokesReceived: number): number {
  return gross - strokesReceived;
}

function winnerFromNets(aNet: number, bNet: number): HoleWinner {
  if (aNet < bNet) return 'A';
  if (bNet < aNet) return 'B';
  return 'halved';
}

export function holeWinnerSingles(h: HoleScoreSingles): HoleWinner {
  return winnerFromNets(
    netScore(h.a_gross, h.a_strokes_received),
    netScore(h.b_gross, h.b_strokes_received),
  );
}

export function holeWinnerTeamBall(h: HoleScoreTeamBall): HoleWinner {
  return winnerFromNets(
    netScore(h.a_gross, h.a_team_strokes_received),
    netScore(h.b_gross, h.b_team_strokes_received),
  );
}

/**
 * Best Ball: for each team, each partner's net is `gross - their own strokes`;
 * the team's score on the hole is the LOWER of its two partners' nets.
 */
export function holeWinnerBestBall(h: HoleScoreBestBall): HoleWinner {
  const aNets = h.gross
    .filter((g) => g.team === 'A')
    .map((g) => netScore(g.gross, g.strokes_received));
  const bNets = h.gross
    .filter((g) => g.team === 'B')
    .map((g) => netScore(g.gross, g.strokes_received));
  if (aNets.length === 0 || bNets.length === 0) {
    throw new Error('best ball hole needs at least one score per side');
  }
  return winnerFromNets(Math.min(...aNets), Math.min(...bNets));
}

export type MatchStateLive = {
  state: 'in_progress';
  up_down: number; // from A's perspective; positive = A up, negative = B up
  holes_played: number;
  holes_remaining: number;
  text: string; // "AS", "2 up", "1 down", "dormie"
};

export type MatchStateFinal = {
  state: 'final';
  winner: MatchWinner;
  final_text: string; // "3&2", "4&3", "1 up", "halved"
  up_down: number;
  holes_played: number;
  holes_remaining: number;
};

export type MatchState = MatchStateLive | MatchStateFinal;

/**
 * Compute match state from an ordered sequence of hole winners.
 * `holesTotal` = 9 or 18.
 *
 * A match is CLOSED OUT when a team's lead exceeds the number of holes still
 * to play; the final text is "N&M" where N is the lead and M is the holes
 * remaining at the moment of closeout.
 */
export function computeMatchState(
  holeWinners: HoleWinner[],
  holesTotal: 9 | 18,
): MatchState {
  let up = 0; // A's perspective
  for (let i = 0; i < holeWinners.length; i++) {
    const w = holeWinners[i]!;
    if (w === 'A') up += 1;
    else if (w === 'B') up -= 1;
    const played = i + 1;
    const remaining = holesTotal - played;
    const lead = Math.abs(up);
    // Early closeout only fires when there's still at least one hole that
    // would be skipped. On the final hole, result is "N up", not "N&0".
    if (remaining > 0 && lead > remaining) {
      return {
        state: 'final',
        winner: up > 0 ? 'A' : 'B',
        final_text: formatClosedOut(lead, remaining),
        up_down: up,
        holes_played: played,
        holes_remaining: remaining,
      };
    }
  }

  const holesPlayed = holeWinners.length;
  const holesRemaining = holesTotal - holesPlayed;
  if (holesRemaining === 0) {
    if (up === 0) {
      return {
        state: 'final',
        winner: 'halved',
        final_text: 'halved',
        up_down: 0,
        holes_played: holesPlayed,
        holes_remaining: 0,
      };
    }
    return {
      state: 'final',
      winner: up > 0 ? 'A' : 'B',
      final_text: `${Math.abs(up)} up`,
      up_down: up,
      holes_played: holesPlayed,
      holes_remaining: 0,
    };
  }

  return {
    state: 'in_progress',
    up_down: up,
    holes_played: holesPlayed,
    holes_remaining: holesRemaining,
    text: liveText(up, holesRemaining),
  };
}

function formatClosedOut(lead: number, holesRemaining: number): string {
  return `${lead}&${holesRemaining}`;
}

function liveText(up: number, holesRemaining: number): string {
  if (up === 0) return 'AS';
  const lead = Math.abs(up);
  if (lead === holesRemaining) {
    // "dormie" = lead equals holes remaining
    return up > 0 ? 'A dormie' : 'B dormie';
  }
  return up > 0 ? `${lead} up` : `${lead} down`;
}

