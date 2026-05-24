import { describe, it, expect } from 'vitest';
import { CourseSchema, MatchInputSchema } from './types';

const COURSE_A = {
  rating: 72.1,
  slope: 130,
  par: 72,
  stroke_indices: [7, 13, 3, 11, 15, 1, 9, 17, 5, 10, 2, 14, 6, 18, 4, 12, 16, 8],
};

describe('CourseSchema', () => {
  it('accepts a valid course', () => {
    expect(() => CourseSchema.parse(COURSE_A)).not.toThrow();
  });

  it('rejects non-permutation stroke_indices', () => {
    const bad = { ...COURSE_A, stroke_indices: Array(18).fill(1) };
    expect(() => CourseSchema.parse(bad)).toThrow();
  });

  it('rejects wrong-length stroke_indices', () => {
    const bad = { ...COURSE_A, stroke_indices: [1, 2, 3] };
    expect(() => CourseSchema.parse(bad)).toThrow();
  });
});

describe('MatchInputSchema', () => {
  it('accepts 18-hole match with no holes_played', () => {
    const input = {
      format: 'singles' as const,
      holes: 18 as const,
      players: [
        { team: 'A' as const, course_hcp_unrounded: 4 },
        { team: 'B' as const, course_hcp_unrounded: 12 },
      ],
      course: COURSE_A,
    };
    expect(() => MatchInputSchema.parse(input)).not.toThrow();
  });

  it('requires holes_played for 9-hole match', () => {
    const input = {
      format: 'singles' as const,
      holes: 9 as const,
      players: [
        { team: 'A' as const, course_hcp_unrounded: 4 },
        { team: 'B' as const, course_hcp_unrounded: 12 },
      ],
      course: COURSE_A,
    };
    expect(() => MatchInputSchema.parse(input)).toThrow();
  });

  it('accepts 9-hole match with holes_played: front_9', () => {
    const input = {
      format: 'best_ball' as const,
      holes: 9 as const,
      holes_played: 'front_9' as const,
      players: [
        { team: 'A' as const, course_hcp_unrounded: 4 },
        { team: 'A' as const, course_hcp_unrounded: 12 },
        { team: 'B' as const, course_hcp_unrounded: 8 },
        { team: 'B' as const, course_hcp_unrounded: 15 },
      ],
      course: COURSE_A,
    };
    expect(() => MatchInputSchema.parse(input)).not.toThrow();
  });
});
