import type { MatchWinner } from './matchPlay';

/**
 * Auto-calculated point value per RULES.md §7:
 *   point_value = players_per_side * (holes / 9)
 *
 * Examples:
 *   1v1, 9h → 1; 2v2, 9h → 2; 2v2, 18h → 4; 4v4, 9h → 4; 4v4, 18h → 8
 */
export function computePointValue(playersPerSide: number, holes: 9 | 18): number {
  return playersPerSide * (holes / 9);
}

export type PointsAwarded = { points_team_a: number; points_team_b: number };

export function awardPoints(winner: MatchWinner, pointValue: number): PointsAwarded {
  if (winner === 'A') return { points_team_a: pointValue, points_team_b: 0 };
  if (winner === 'B') return { points_team_a: 0, points_team_b: pointValue };
  return { points_team_a: pointValue / 2, points_team_b: pointValue / 2 };
}
