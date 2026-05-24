import type { TeamId } from './types';

export type CupInput = {
  total_possible: number;
  team_a_score: number;
  team_b_score: number;
  defending_team?: TeamId | null;
  /** Whether every match in the trip is final. Controls tie-retention. */
  all_matches_complete?: boolean;
};

export type CupState = {
  total_possible: number;
  team_a_score: number;
  team_b_score: number;
  points_remaining: number;
  clinch_threshold: number;
  team_a_points_needed: number;
  team_b_points_needed: number;
  team_a_clinched: boolean;
  team_b_clinched: boolean;
};

export type CupOutcome =
  | { winner: TeamId; reason: 'clinched' }
  | { winner: TeamId; reason: 'retained_on_tie' }
  | { winner: 'halved'; reason: 'fresh_tie_no_defender' }
  | { winner: null; reason: 'in_progress' };

function threshold(totalPossible: number): number {
  // Strictly more than half. For an even total, half + 0.5. For an odd total,
  // any score > total/2 clinches; half + 0.5 still works (e.g., 27 → 14).
  return totalPossible / 2 + 0.5;
}

export function computeCupState(input: CupInput): CupState {
  const t = threshold(input.total_possible);
  const remaining =
    input.total_possible - input.team_a_score - input.team_b_score;
  return {
    total_possible: input.total_possible,
    team_a_score: input.team_a_score,
    team_b_score: input.team_b_score,
    points_remaining: remaining,
    clinch_threshold: t,
    team_a_points_needed: Math.max(0, t - input.team_a_score),
    team_b_points_needed: Math.max(0, t - input.team_b_score),
    team_a_clinched: input.team_a_score >= t,
    team_b_clinched: input.team_b_score >= t,
  };
}

export function hasTeamAClinched(input: CupInput): boolean {
  return computeCupState(input).team_a_clinched;
}

export function hasTeamBClinched(input: CupInput): boolean {
  return computeCupState(input).team_b_clinched;
}

export function cupOutcome(input: CupInput): CupOutcome {
  const s = computeCupState(input);
  if (s.team_a_clinched) return { winner: 'A', reason: 'clinched' };
  if (s.team_b_clinched) return { winner: 'B', reason: 'clinched' };
  if (!input.all_matches_complete) return { winner: null, reason: 'in_progress' };
  // All matches complete, no clinch → tie.
  if (input.defending_team) {
    return { winner: input.defending_team, reason: 'retained_on_tie' };
  }
  return { winner: 'halved', reason: 'fresh_tie_no_defender' };
}
