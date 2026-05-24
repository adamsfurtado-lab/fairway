import { describe, it, expect } from 'vitest';
import { awardPoints, computePointValue } from './points';

describe('computePointValue', () => {
  it('1v1 9h = 1', () => expect(computePointValue(1, 9)).toBe(1));
  it('2v2 9h = 2', () => expect(computePointValue(2, 9)).toBe(2));
  it('2v2 18h = 4', () => expect(computePointValue(2, 18)).toBe(4));
  it('4v4 9h = 4', () => expect(computePointValue(4, 9)).toBe(4));
  it('4v4 18h = 8', () => expect(computePointValue(4, 18)).toBe(8));
});

describe('awardPoints', () => {
  it('A wins 4-point match', () => {
    expect(awardPoints('A', 4)).toEqual({
      points_team_a: 4,
      points_team_b: 0,
    });
  });

  it('B wins 1-point match', () => {
    expect(awardPoints('B', 1)).toEqual({
      points_team_a: 0,
      points_team_b: 1,
    });
  });

  it('halved 4-point match splits 2/2', () => {
    expect(awardPoints('halved', 4)).toEqual({
      points_team_a: 2,
      points_team_b: 2,
    });
  });

  it('halved 1-point match splits 0.5/0.5', () => {
    expect(awardPoints('halved', 1)).toEqual({
      points_team_a: 0.5,
      points_team_b: 0.5,
    });
  });
});
