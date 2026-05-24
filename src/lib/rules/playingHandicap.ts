import type { Player, TeamId } from './types';
import { roundHalfAwayFromZero } from './rounding';

// All format functions return strokes-received in the match (off-the-low semantics
// where applicable). The low player/team always plays off 0.

export type PlayerStrokeCount = { team: TeamId; playing_hcp: number };
export type TeamStrokeCount = { team_playing_hcp: number };

/**
 * Singles: 100% allowance, applied as "off the low" differential.
 * Low player plays off 0; high player receives round(diff * 1.00).
 * (See SPEC_ISSUES.md — RULES.md §3 text formula is wrong; fixture is right.)
 */
export function playingHandicapSingles(players: Player[]): PlayerStrokeCount[] {
  if (players.length !== 2) {
    throw new Error(`singles expects 2 players, got ${players.length}`);
  }
  const low = Math.min(...players.map((p) => p.course_hcp_unrounded));
  return players.map((p) => ({
    team: p.team,
    playing_hcp: roundHalfAwayFromZero((p.course_hcp_unrounded - low) * 1.0),
  }));
}

/**
 * Best Ball / Fourball: 90% of unrounded differences from the low player.
 * Differences computed on unrounded values, rounded at the end.
 */
export function playingHandicapBestBall(players: Player[]): PlayerStrokeCount[] {
  if (players.length !== 4) {
    throw new Error(`best_ball expects 4 players, got ${players.length}`);
  }
  const low = Math.min(...players.map((p) => p.course_hcp_unrounded));
  return players.map((p) => ({
    team: p.team,
    playing_hcp: roundHalfAwayFromZero((p.course_hcp_unrounded - low) * 0.9),
  }));
}

function splitByTeam(players: Player[]): { a: Player[]; b: Player[] } {
  const a = players.filter((p) => p.team === 'A');
  const b = players.filter((p) => p.team === 'B');
  return { a, b };
}

function teamResult(
  teamACombined: number,
  teamBCombined: number,
): { team_a: TeamStrokeCount; team_b: TeamStrokeCount } {
  const diff = Math.abs(teamACombined - teamBCombined);
  const rounded = roundHalfAwayFromZero(diff);
  if (teamACombined > teamBCombined) {
    return {
      team_a: { team_playing_hcp: rounded },
      team_b: { team_playing_hcp: 0 },
    };
  }
  return {
    team_a: { team_playing_hcp: 0 },
    team_b: { team_playing_hcp: rounded },
  };
}

/**
 * Foursomes / Alternate Shot: combine partners' unrounded Course Handicaps at 50%,
 * compare between teams, higher team receives round(diff) as TEAM strokes.
 */
export function playingHandicapFoursomes(players: Player[]): {
  team_a: TeamStrokeCount;
  team_b: TeamStrokeCount;
} {
  const { a, b } = splitByTeam(players);
  if (a.length !== 2 || b.length !== 2) {
    throw new Error(`foursomes expects 2v2, got A=${a.length} B=${b.length}`);
  }
  const aCombined =
    (a[0]!.course_hcp_unrounded + a[1]!.course_hcp_unrounded) * 0.5;
  const bCombined =
    (b[0]!.course_hcp_unrounded + b[1]!.course_hcp_unrounded) * 0.5;
  return teamResult(aCombined, bCombined);
}

/**
 * Scramble 2-person: 35% low + 15% high per team; higher team receives round(diff).
 */
export function playingHandicapScramble2(players: Player[]): {
  team_a: TeamStrokeCount;
  team_b: TeamStrokeCount;
} {
  const { a, b } = splitByTeam(players);
  if (a.length !== 2 || b.length !== 2) {
    throw new Error(`scramble_2 expects 2v2, got A=${a.length} B=${b.length}`);
  }
  const aSorted = [...a].sort(
    (x, y) => x.course_hcp_unrounded - y.course_hcp_unrounded,
  );
  const bSorted = [...b].sort(
    (x, y) => x.course_hcp_unrounded - y.course_hcp_unrounded,
  );
  const aCombined =
    aSorted[0]!.course_hcp_unrounded * 0.35 +
    aSorted[1]!.course_hcp_unrounded * 0.15;
  const bCombined =
    bSorted[0]!.course_hcp_unrounded * 0.35 +
    bSorted[1]!.course_hcp_unrounded * 0.15;
  return teamResult(aCombined, bCombined);
}

/**
 * Scramble 4-person: 25/20/15/10 sorted low to high per team; higher team receives round(diff).
 */
export function playingHandicapScramble4(players: Player[]): {
  team_a: TeamStrokeCount;
  team_b: TeamStrokeCount;
} {
  const { a, b } = splitByTeam(players);
  if (a.length !== 4 || b.length !== 4) {
    throw new Error(`scramble_4 expects 4v4, got A=${a.length} B=${b.length}`);
  }
  const weights = [0.25, 0.2, 0.15, 0.1];
  const weighted = (team: Player[]) => {
    const sorted = [...team].sort(
      (x, y) => x.course_hcp_unrounded - y.course_hcp_unrounded,
    );
    return sorted.reduce(
      (acc, p, i) => acc + p.course_hcp_unrounded * weights[i]!,
      0,
    );
  };
  return teamResult(weighted(a), weighted(b));
}
