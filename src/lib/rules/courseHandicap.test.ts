import { describe, it, expect } from 'vitest';
import { computeCourseHandicap } from './courseHandicap';

const COURSE_A = {
  rating: 72.1,
  slope: 130,
  par: 72,
};

// RULES.md Fixture 1.
describe('course handicap', () => {
  it('index 12.4 on course A → 14', () => {
    // 12.4 * (130/113) + 0.1 = 14.265... + 0.1 = 14.365 → 14
    expect(computeCourseHandicap(12.4, COURSE_A)).toBe(14);
  });

  it('scratch player index 0.0 → 0', () => {
    // 0 + 0.1 = 0.1 → 0
    expect(computeCourseHandicap(0.0, COURSE_A)).toBe(0);
  });

  it('plus-handicap index -2.3 → -3', () => {
    // -2.3 * 1.1504... + 0.1 = -2.646... + 0.1 = -2.546 → -3
    expect(computeCourseHandicap(-2.3, COURSE_A)).toBe(-3);
  });
});
