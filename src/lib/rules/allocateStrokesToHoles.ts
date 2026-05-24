import type { Course, HolesPlayed } from './types';

/**
 * Allocate N strokes across the course holes and return a length-18 array
 * (indexed by hole number - 1) with the stroke count per hole.
 *
 * - For 18-hole matches: holes sorted by stroke_index ascending; strokes assigned
 *   round-robin starting from the hardest hole. Supports N > 18 (second stroke
 *   on hardest (N-18) holes) and N > 36 (third stroke).
 * - For 9-hole matches: same logic but restricted to the 9 played holes,
 *   re-ranked among themselves. Non-played holes return 0.
 * - Negative N is normalized to 0 (plus-handicap players receive no strokes in
 *   off-the-low formats; the differential is always >= 0 upstream).
 */
export function allocateStrokesToHoles(
  N: number,
  course: Course,
  holesPlayed?: HolesPlayed,
): number[] {
  const result = new Array<number>(18).fill(0);
  if (N <= 0) return result;

  // Determine which course-hole indices (0..17) are in play.
  let playedHoleIndices: number[];
  if (holesPlayed === 'front_9') {
    playedHoleIndices = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  } else if (holesPlayed === 'back_9') {
    playedHoleIndices = [9, 10, 11, 12, 13, 14, 15, 16, 17];
  } else {
    playedHoleIndices = Array.from({ length: 18 }, (_, i) => i);
  }

  // Sort played holes by the course's original stroke_index ascending
  // (hardest first). Stable sort: when stroke_index ties (shouldn't happen
  // given validation, but defensive), preserve hole order.
  const ranked = [...playedHoleIndices].sort((x, y) => {
    const sx = course.stroke_indices[x]!;
    const sy = course.stroke_indices[y]!;
    return sx - sy || x - y;
  });

  const nHoles = ranked.length;
  let remaining = N;
  while (remaining > 0) {
    const pass = Math.min(remaining, nHoles);
    for (let i = 0; i < pass; i++) {
      result[ranked[i]!]! += 1;
    }
    remaining -= pass;
  }
  return result;
}
