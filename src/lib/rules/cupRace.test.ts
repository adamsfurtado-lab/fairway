import { describe, it, expect } from 'vitest';
import { computeCupState, cupOutcome } from './cupRace';

describe('Fixture 9: cup clinch math', () => {
  it('Team A clinches with 14.5 of 28 total', () => {
    const s = computeCupState({
      total_possible: 28,
      team_a_score: 14.5,
      team_b_score: 10,
    });
    expect(s.team_a_clinched).toBe(true);
    expect(s.team_b_clinched).toBe(false);
    expect(s.clinch_threshold).toBe(14.5);
    expect(s.points_remaining).toBe(3.5);
  });

  it('tie 14-14 with A defending → retained_on_tie', () => {
    const outcome = cupOutcome({
      total_possible: 28,
      team_a_score: 14,
      team_b_score: 14,
      defending_team: 'A',
      all_matches_complete: true,
    });
    expect(outcome).toEqual({ winner: 'A', reason: 'retained_on_tie' });
  });

  it('tie with no defender → fresh_tie_no_defender', () => {
    const outcome = cupOutcome({
      total_possible: 28,
      team_a_score: 14,
      team_b_score: 14,
      defending_team: null,
      all_matches_complete: true,
    });
    expect(outcome).toEqual({ winner: 'halved', reason: 'fresh_tie_no_defender' });
  });

  it('mid-trip, no clinch, not all complete → in_progress', () => {
    const outcome = cupOutcome({
      total_possible: 28,
      team_a_score: 10,
      team_b_score: 8,
      all_matches_complete: false,
    });
    expect(outcome).toEqual({ winner: null, reason: 'in_progress' });
  });

  it('points_needed zero once clinched', () => {
    const s = computeCupState({
      total_possible: 28,
      team_a_score: 15,
      team_b_score: 8,
    });
    expect(s.team_a_points_needed).toBe(0);
    expect(s.team_b_points_needed).toBe(14.5 - 8);
  });
});
