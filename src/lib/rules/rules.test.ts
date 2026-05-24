import { describe, it, expect } from 'vitest';
import { allocate } from './allocate';
import { computeCourseHandicap } from './courseHandicap';
import type { Course, MatchInput } from './types';

// The canonical test course from RULES.md §9.
const COURSE_A: Course = {
  rating: 72.1,
  slope: 130,
  par: 72,
  stroke_indices: [7, 13, 3, 11, 15, 1, 9, 17, 5, 10, 2, 14, 6, 18, 4, 12, 16, 8],
};

// ─── Fixture 1: Course Handicap ────────────────────────────────────────────

describe('Fixture 1: course handicap', () => {
  it('index 12.4 on course A → 14', () => {
    expect(computeCourseHandicap(12.4, COURSE_A)).toBe(14);
  });

  it('scratch player (index 0.0) → 0', () => {
    expect(computeCourseHandicap(0.0, COURSE_A)).toBe(0);
  });

  it('plus handicap (index -2.3) → -3', () => {
    expect(computeCourseHandicap(-2.3, COURSE_A)).toBe(-3);
  });
});

// ─── Fixture 2: Singles 18-hole ────────────────────────────────────────────

describe('Fixture 2: singles 18h — 4 vs 12', () => {
  const match: MatchInput = {
    format: 'singles',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: 4.0 },
      { team: 'B', course_hcp_unrounded: 12.0 },
    ],
    course: COURSE_A,
  };

  it('low player plays off 0, high receives the differential (8)', () => {
    const r = allocate(match);
    expect(r.players[0]!.playing_hcp).toBe(0);
    expect(r.players[1]!.playing_hcp).toBe(8);
  });

  it('B receives 1 stroke on SI 1..8 holes', () => {
    const r = allocate(match);
    const b = r.players[1]!.strokes_per_hole;
    // SI 1..8 on COURSE_A → holes: 6, 11, 3, 15, 9, 13, 1, 18
    [6, 11, 3, 15, 9, 13, 1, 18].forEach((h) => expect(b[h - 1]).toBe(1));
    // No stroke on hole 2 (SI 13).
    expect(b[2 - 1]).toBe(0);
    expect(b.reduce((a, n) => a + n, 0)).toBe(8);
  });

  it('A has no strokes anywhere', () => {
    const r = allocate(match);
    expect(r.players[0]!.strokes_per_hole.every((n) => n === 0)).toBe(true);
  });
});

// ─── Fixture 3: Best Ball 18-hole ──────────────────────────────────────────

describe('Fixture 3: best ball 18h — (4,12) vs (8,15)', () => {
  const match: MatchInput = {
    format: 'best_ball',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: 4.0 },
      { team: 'A', course_hcp_unrounded: 12.0 },
      { team: 'B', course_hcp_unrounded: 8.0 },
      { team: 'B', course_hcp_unrounded: 15.0 },
    ],
    course: COURSE_A,
  };

  it('playing handicaps are 0, 7, 4, 10', () => {
    const r = allocate(match);
    expect(r.players[0]!.playing_hcp).toBe(0);
    expect(r.players[1]!.playing_hcp).toBe(7);
    expect(r.players[2]!.playing_hcp).toBe(4);
    expect(r.players[3]!.playing_hcp).toBe(10);
  });
});

// ─── Fixture 4: Best Ball 9-hole (front 9) ────────────────────────────────

describe('Fixture 4: best ball 9h front 9', () => {
  const match: MatchInput = {
    format: 'best_ball',
    holes: 9,
    holes_played: 'front_9',
    players: [
      { team: 'A', course_hcp_unrounded: 4.0 },
      { team: 'A', course_hcp_unrounded: 12.0 },
      { team: 'B', course_hcp_unrounded: 8.0 },
      { team: 'B', course_hcp_unrounded: 15.0 },
    ],
    course: COURSE_A,
  };

  it('9-hole playing handicaps are 0, 4, 2, 5', () => {
    const r = allocate(match);
    expect(r.players[0]!.playing_hcp).toBe(0);
    expect(r.players[1]!.playing_hcp).toBe(4); // round(7/2)
    expect(r.players[2]!.playing_hcp).toBe(2); // round(4/2)
    expect(r.players[3]!.playing_hcp).toBe(5); // round(10/2)
  });

  it('back 9 holes are zero for all players', () => {
    const r = allocate(match);
    for (const p of r.players) {
      for (let i = 9; i < 18; i++) expect(p.strokes_per_hole[i]).toBe(0);
    }
  });
});

// ─── Fixture 5: Foursomes 18-hole ──────────────────────────────────────────

describe('Fixture 5: foursomes 18h — (4,12) vs (8,15)', () => {
  const match: MatchInput = {
    format: 'foursomes',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: 4.0 },
      { team: 'A', course_hcp_unrounded: 12.0 },
      { team: 'B', course_hcp_unrounded: 8.0 },
      { team: 'B', course_hcp_unrounded: 15.0 },
    ],
    course: COURSE_A,
  };

  it('team handicaps are 0 and 4', () => {
    const r = allocate(match);
    expect(r.team_a!.team_playing_hcp).toBe(0);
    expect(r.team_b!.team_playing_hcp).toBe(4);
  });

  it("B's 4 team strokes go on SI 1..4 holes", () => {
    const r = allocate(match);
    const b = r.team_b!.strokes_per_hole;
    // SI 1..4 on COURSE_A → holes: 6, 11, 3, 15
    [6, 11, 3, 15].forEach((h) => expect(b[h - 1]).toBe(1));
    expect(b.reduce((a, n) => a + n, 0)).toBe(4);
  });

  it('team A has no team strokes', () => {
    const r = allocate(match);
    expect(r.team_a!.strokes_per_hole.every((n) => n === 0)).toBe(true);
  });
});

// ─── Fixture 6: Scramble 2-person ──────────────────────────────────────────

describe('Fixture 6: scramble_2 18h — (4,12) vs (8,15)', () => {
  const match: MatchInput = {
    format: 'scramble_2',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: 4.0 },
      { team: 'A', course_hcp_unrounded: 12.0 },
      { team: 'B', course_hcp_unrounded: 8.0 },
      { team: 'B', course_hcp_unrounded: 15.0 },
    ],
    course: COURSE_A,
  };

  it('team handicaps are 0 and 2', () => {
    const r = allocate(match);
    expect(r.team_a!.team_playing_hcp).toBe(0);
    expect(r.team_b!.team_playing_hcp).toBe(2);
  });
});

// ─── Fixture 7: Scramble 4-person ──────────────────────────────────────────

describe('Fixture 7: scramble_4 18h — (4,8,12,15) vs (5,10,14,18)', () => {
  const match: MatchInput = {
    format: 'scramble_4',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: 4.0 },
      { team: 'A', course_hcp_unrounded: 8.0 },
      { team: 'A', course_hcp_unrounded: 12.0 },
      { team: 'A', course_hcp_unrounded: 15.0 },
      { team: 'B', course_hcp_unrounded: 5.0 },
      { team: 'B', course_hcp_unrounded: 10.0 },
      { team: 'B', course_hcp_unrounded: 14.0 },
      { team: 'B', course_hcp_unrounded: 18.0 },
    ],
    course: COURSE_A,
  };

  it('team handicaps are 0 and 1', () => {
    const r = allocate(match);
    expect(r.team_a!.team_playing_hcp).toBe(0);
    expect(r.team_b!.team_playing_hcp).toBe(1);
  });
});

// ─── Fixture 8: Overflow (>18 strokes) ─────────────────────────────────────

describe('Fixture 8: singles 18h — 0 vs 22 (overflow)', () => {
  const match: MatchInput = {
    format: 'singles',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: 0.0 },
      { team: 'B', course_hcp_unrounded: 22.0 },
    ],
    course: COURSE_A,
  };

  it('high player playing_hcp = 22', () => {
    const r = allocate(match);
    expect(r.players[1]!.playing_hcp).toBe(22);
  });

  it('1 stroke everywhere + 2nd stroke on SI 1..4', () => {
    const r = allocate(match);
    const s = r.players[1]!.strokes_per_hole;
    s.forEach((n, idx) => {
      const si = COURSE_A.stroke_indices[idx]!;
      expect(n).toBe(si <= 4 ? 2 : 1);
    });
  });
});
