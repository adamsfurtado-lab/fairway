import { describe, it, expect } from 'vitest';
import { allocate } from './allocate';
import { awardPoints } from './points';
import { computeMatchState } from './matchPlay';
import type { HoleWinner } from './matchPlay';
import type { Course, MatchInput } from './types';

const COURSE_A: Course = {
  rating: 72.1,
  slope: 130,
  par: 72,
  stroke_indices: [7, 13, 3, 11, 15, 1, 9, 17, 5, 10, 2, 14, 6, 18, 4, 12, 16, 8],
};

// ─── Plus-handicap in best ball ───────────────────────────────────────────

describe('plus-handicap in best ball', () => {
  // Low = -2; diffs: 0, 2, 5, 10. 90% → 0, 1.8→2, 4.5→5, 9.0→9
  const match: MatchInput = {
    format: 'best_ball',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: -2.0 },
      { team: 'A', course_hcp_unrounded: 0.0 },
      { team: 'B', course_hcp_unrounded: 3.0 },
      { team: 'B', course_hcp_unrounded: 8.0 },
    ],
    course: COURSE_A,
  };

  it('low plus-player plays off 0, others get off-the-low diffs', () => {
    const r = allocate(match);
    expect(r.players[0]!.playing_hcp).toBe(0);
    expect(r.players[1]!.playing_hcp).toBe(2);
    expect(r.players[2]!.playing_hcp).toBe(5);
    expect(r.players[3]!.playing_hcp).toBe(9);
  });
});

// ─── Plus-handicap in foursomes ───────────────────────────────────────────

describe('plus-handicap in foursomes', () => {
  // A combined: (-2 + 0) * 0.5 = -1.0; B combined: (3 + 8) * 0.5 = 5.5
  // diff 6.5 → round 7, higher team = B
  const match: MatchInput = {
    format: 'foursomes',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: -2.0 },
      { team: 'A', course_hcp_unrounded: 0.0 },
      { team: 'B', course_hcp_unrounded: 3.0 },
      { team: 'B', course_hcp_unrounded: 8.0 },
    ],
    course: COURSE_A,
  };

  it('team A (lower / negative combined) plays off 0; B gets 7', () => {
    const r = allocate(match);
    expect(r.team_a!.team_playing_hcp).toBe(0);
    expect(r.team_b!.team_playing_hcp).toBe(7);
  });
});

// ─── Back-9 re-ranking: spec example from RULES.md §5 ─────────────────────

describe('back-9 re-ranking per RULES.md §5 example', () => {
  // Spec course: back-9 stroke indices [4, 2, 8, 14, 6, 12, 10, 16, 18]
  // (holes 10..18 in that order). 4-stroke allocation should hit:
  //   hole 11 (SI 2), hole 10 (SI 4), hole 14 (SI 6), hole 13 (SI 8? no — SI 8 is hole 12).
  // Re-read: "a 4-stroke allocation ... would give strokes on holes 11, 10, 14, and 13"
  // So re-ranked hardest→easiest for back 9: 11(SI2), 10(SI4), 14(SI6), 13(SI8)... wait —
  // Back 9 indices listed in the spec are [4, 2, 8, 14, 6, 12, 10, 16, 18]
  // for holes 10..18 respectively. So SI-8 is hole 12 (index position 3rd of back 9).
  // But the spec text says the 4th strokes lands on hole 13. Let me re-read the spec.
  // Spec: "holes 11, 10, 14, and 13 (the first four in the re-ranking)"
  // Spec ranking given:
  //   Hole 11 (SI 2) → rank 1
  //   Hole 10 (SI 4) → rank 2
  //   Hole 14 (SI 6) → rank 3
  // and "so on". Then fourth is stated as hole 13. Back-9 SI for hole 13 is 8? No —
  // the spec lists [4, 2, 8, 14, 6, 12, 10, 16, 18] — so hole 10=4, 11=2, 12=8,
  // 13=14, 14=6, 15=12, 16=10, 17=16, 18=18.
  // Reranked: 11(SI2), 10(SI4), 14(SI6), 12(SI8), 16(SI10), 15(SI12), 13(SI14), 17(SI16), 18(SI18).
  // So rank 4 is hole 12, not hole 13. The spec appears to have a small inconsistency;
  // trusting the SI data, the 4th allocation lands on hole 12. We assert per the data.
  const SPEC_COURSE: Course = {
    rating: 72.1,
    slope: 130,
    par: 72,
    // Front 9 SIs filler that's a valid permutation; we only check back-9 here.
    // Fill front with 1,3,5,7,9,11,13,15,17 and back with 4,2,8,14,6,12,10,16,18.
    // Check permutation: front has odds 1-17, back has evens + {6, 14}... let's
    // just build a valid 1..18 permutation with those specific back-9 values.
    // Back 9 values: {4, 2, 8, 14, 6, 12, 10, 16, 18} → 9 unique values from 1..18.
    // Remaining for front 9: {1, 3, 5, 7, 9, 11, 13, 15, 17}.
    stroke_indices: [1, 3, 5, 7, 9, 11, 13, 15, 17, 4, 2, 8, 14, 6, 12, 10, 16, 18],
  };

  it('4 strokes on back 9 → holes 11, 10, 14, 12 (hardest four back-9 holes)', () => {
    // We use a singles match with a synthesized 4-stroke differential:
    //   low = 0, high = 8 in a 9-hole back-9 match.
    //   adjust for 9h: round(8/2) = 4.
    const match: MatchInput = {
      format: 'singles',
      holes: 9,
      holes_played: 'back_9',
      players: [
        { team: 'A', course_hcp_unrounded: 0 },
        { team: 'B', course_hcp_unrounded: 8 },
      ],
      course: SPEC_COURSE,
    };
    const r = allocate(match);
    expect(r.players[1]!.playing_hcp).toBe(4);
    const s = r.players[1]!.strokes_per_hole;
    expect(s[11 - 1]).toBe(1);
    expect(s[10 - 1]).toBe(1);
    expect(s[14 - 1]).toBe(1);
    expect(s[12 - 1]).toBe(1);
    // hole 13 (SI 14) should NOT have a stroke
    expect(s[13 - 1]).toBe(0);
    // front 9 all zero
    for (let i = 0; i < 9; i++) expect(s[i]).toBe(0);
  });
});

// ─── Halved match point splits across various point values ────────────────

describe('halved match point splits', () => {
  it('splits 2/2 for a 4-point match', () => {
    expect(awardPoints('halved', 4)).toEqual({
      points_team_a: 2,
      points_team_b: 2,
    });
  });
  it('splits 0.5/0.5 for a 1-point match', () => {
    expect(awardPoints('halved', 1)).toEqual({
      points_team_a: 0.5,
      points_team_b: 0.5,
    });
  });
  it('splits 0.25/0.25 for a 0.5-point match (exotic override)', () => {
    expect(awardPoints('halved', 0.5)).toEqual({
      points_team_a: 0.25,
      points_team_b: 0.25,
    });
  });
});

// ─── Closeout at dormie (final hole wins from dormie lead) ─────────────────

describe('closeout after dormie (18h)', () => {
  it('A dormie 2 up w/ 2 to play, wins 17 → 3&1', () => {
    // holes 1..16: A up 2; hole 17: A wins → up 3 with 1 to play → 3 > 1 → 3&1
    const winners: HoleWinner[] = [
      'A', 'A', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'A',
    ];
    const s = computeMatchState(winners, 18);
    expect(s.state).toBe('final');
    if (s.state === 'final') {
      expect(s.final_text).toBe('3&1');
      expect(s.winner).toBe('A');
    }
  });

  it('A dormie 2 up, B wins 17 → A 1 up with 1 to play, still in_progress', () => {
    // Holes 1..16: A up 2 (2 to play = dormie). Hole 17: B wins → A up 1,
    // remaining 1 → lead 1 == remaining 1 → new dormie, still in_progress.
    const winners: HoleWinner[] = [
      'A', 'A', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'B',
    ];
    const s = computeMatchState(winners, 18);
    expect(s.state).toBe('in_progress');
    if (s.state === 'in_progress') expect(s.text).toBe('A dormie');
  });

  it('A dormie 2 up, halves 17 → closes out 2&1 (halve by leader on dormie)', () => {
    // Dormie (lead 2, remaining 2). A halves 17 → lead 2, remaining 1 → 2>1 closeout.
    const winners: HoleWinner[] = [
      'A', 'A', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved',
    ];
    const s = computeMatchState(winners, 18);
    expect(s.state).toBe('final');
    if (s.state === 'final') {
      expect(s.final_text).toBe('2&1');
      expect(s.winner).toBe('A');
    }
  });
});
