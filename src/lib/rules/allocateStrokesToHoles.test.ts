import { describe, it, expect } from 'vitest';
import { allocateStrokesToHoles } from './allocateStrokesToHoles';
import type { Course } from './types';

const COURSE_A: Course = {
  rating: 72.1,
  slope: 130,
  par: 72,
  stroke_indices: [7, 13, 3, 11, 15, 1, 9, 17, 5, 10, 2, 14, 6, 18, 4, 12, 16, 8],
};

describe('allocateStrokesToHoles — 18 holes', () => {
  it('N=0 allocates nothing', () => {
    expect(allocateStrokesToHoles(0, COURSE_A)).toEqual(new Array(18).fill(0));
  });

  it('N=8 puts one stroke on SI 1..8 holes', () => {
    // SI 1..8 holes: 6, 11, 3, 15, 9, 13, 1, 18
    const result = allocateStrokesToHoles(8, COURSE_A);
    expect(result[6 - 1]).toBe(1);
    expect(result[11 - 1]).toBe(1);
    expect(result[3 - 1]).toBe(1);
    expect(result[15 - 1]).toBe(1);
    expect(result[9 - 1]).toBe(1);
    expect(result[13 - 1]).toBe(1);
    expect(result[1 - 1]).toBe(1);
    expect(result[18 - 1]).toBe(1);
    // No strokes elsewhere.
    expect(result[2 - 1]).toBe(0);
    expect(result[4 - 1]).toBe(0);
    expect(result.reduce((a, b) => a + b, 0)).toBe(8);
  });

  it('N=22 → 1 per hole + 2nd stroke on SI 1..4', () => {
    const result = allocateStrokesToHoles(22, COURSE_A);
    result.forEach((s, idx) => {
      const si = COURSE_A.stroke_indices[idx]!;
      expect(s).toBe(si <= 4 ? 2 : 1);
    });
    expect(result.reduce((a, b) => a + b, 0)).toBe(22);
  });

  it('N=37 → 2 per hole + 3rd stroke on SI 1', () => {
    const result = allocateStrokesToHoles(37, COURSE_A);
    const si1Hole = COURSE_A.stroke_indices.indexOf(1);
    expect(result[si1Hole]).toBe(3);
    result.forEach((s, idx) => {
      if (idx !== si1Hole) expect(s).toBe(2);
    });
    expect(result.reduce((a, b) => a + b, 0)).toBe(37);
  });

  it('negative N normalizes to 0', () => {
    expect(allocateStrokesToHoles(-3, COURSE_A)).toEqual(new Array(18).fill(0));
  });
});

describe('allocateStrokesToHoles — 9 holes', () => {
  it('front 9, N=4 → strokes on the 4 hardest front-9 holes', () => {
    // Front 9 SIs: [7, 13, 3, 11, 15, 1, 9, 17, 5]
    // Re-ranked hardest→easiest: hole 6(SI1), hole 3(SI3), hole 9(SI5), hole 1(SI7), ...
    const result = allocateStrokesToHoles(4, COURSE_A, 'front_9');
    expect(result[6 - 1]).toBe(1);
    expect(result[3 - 1]).toBe(1);
    expect(result[9 - 1]).toBe(1);
    expect(result[1 - 1]).toBe(1);
    // Back 9 untouched.
    for (let i = 9; i < 18; i++) expect(result[i]).toBe(0);
    expect(result.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it('back 9, N=4 → strokes on the 4 hardest back-9 holes', () => {
    // Back 9 SIs: [10, 2, 14, 6, 18, 4, 12, 16, 8] for holes 10..18
    // Hardest→easiest: hole 11(SI2), hole 15(SI4), hole 13(SI6), hole 18(SI8)
    const result = allocateStrokesToHoles(4, COURSE_A, 'back_9');
    expect(result[11 - 1]).toBe(1);
    expect(result[15 - 1]).toBe(1);
    expect(result[13 - 1]).toBe(1);
    expect(result[18 - 1]).toBe(1);
    // Front 9 untouched.
    for (let i = 0; i < 9; i++) expect(result[i]).toBe(0);
    expect(result.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it('front 9, N=11 → wraps, 2nd stroke on the 2 hardest', () => {
    const result = allocateStrokesToHoles(11, COURSE_A, 'front_9');
    // Hardest 2: hole 6(SI1), hole 3(SI3) → 2 strokes each
    expect(result[6 - 1]).toBe(2);
    expect(result[3 - 1]).toBe(2);
    // Other front 9 holes: 1 stroke each (7 of them)
    const otherFront = [1, 2, 4, 5, 7, 8, 9];
    for (const h of otherFront) expect(result[h - 1]).toBe(1);
    // Back 9 untouched.
    for (let i = 9; i < 18; i++) expect(result[i]).toBe(0);
    expect(result.reduce((a, b) => a + b, 0)).toBe(11);
  });
});
