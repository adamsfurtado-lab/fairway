import { describe, it, expect } from 'vitest';
import {
  computeMatchState,
  holeWinnerBestBall,
  holeWinnerSingles,
  holeWinnerTeamBall,
} from './matchPlay';
import type { HoleWinner } from './matchPlay';

describe('holeWinnerSingles', () => {
  it('A wins when A net < B net', () => {
    expect(
      holeWinnerSingles({
        hole: 1,
        a_gross: 4,
        a_strokes_received: 0,
        b_gross: 5,
        b_strokes_received: 0,
      }),
    ).toBe('A');
  });

  it('halved when nets tie', () => {
    expect(
      holeWinnerSingles({
        hole: 1,
        a_gross: 4,
        a_strokes_received: 0,
        b_gross: 5,
        b_strokes_received: 1,
      }),
    ).toBe('halved');
  });

  it('strokes flip the winner', () => {
    // B gross 6 - 1 stroke = 5; A gross 5 - 0 = 5 → halved
    expect(
      holeWinnerSingles({
        hole: 1,
        a_gross: 5,
        a_strokes_received: 0,
        b_gross: 6,
        b_strokes_received: 1,
      }),
    ).toBe('halved');
  });
});

describe('holeWinnerBestBall', () => {
  it('team takes its lower net', () => {
    // A: 5 (no stroke) and 6-1=5 → low 5. B: 4 (no stroke) and 7-0=7 → low 4. B wins.
    expect(
      holeWinnerBestBall({
        hole: 1,
        gross: [
          { team: 'A', gross: 5, strokes_received: 0 },
          { team: 'A', gross: 6, strokes_received: 1 },
          { team: 'B', gross: 4, strokes_received: 0 },
          { team: 'B', gross: 7, strokes_received: 0 },
        ],
      }),
    ).toBe('B');
  });
});

describe('holeWinnerTeamBall (foursomes/scramble)', () => {
  it('team strokes flip the result', () => {
    // A: 5. B: 5 - 1 = 4. B wins.
    expect(
      holeWinnerTeamBall({
        hole: 1,
        a_gross: 5,
        a_team_strokes_received: 0,
        b_gross: 5,
        b_team_strokes_received: 1,
      }),
    ).toBe('B');
  });
});

describe('computeMatchState — 18 holes', () => {
  it('all square mid-match → "AS" in_progress', () => {
    const winners: HoleWinner[] = ['A', 'B', 'halved'];
    const s = computeMatchState(winners, 18);
    expect(s.state).toBe('in_progress');
    if (s.state === 'in_progress') expect(s.text).toBe('AS');
  });

  it('closeout 3&2 — A three up after 16 holes', () => {
    // 16 holes, A wins 3 more than B, 3 halves, remaining = 2, lead > remaining.
    // 9A, 6B, 1 halved = 16 total. A up 3.
    const winners: HoleWinner[] = [
      'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', // 9 A
      'B', 'B', 'B', 'B', 'B', 'B',               // 6 B
      'halved',                                   // 1 halved
    ];
    const s = computeMatchState(winners, 18);
    expect(s.state).toBe('final');
    if (s.state === 'final') {
      expect(s.final_text).toBe('3&2');
      expect(s.winner).toBe('A');
    }
  });

  it('goes the distance: A 1 up after 18', () => {
    const winners: HoleWinner[] = [
      'A', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved',
    ];
    const s = computeMatchState(winners, 18);
    expect(s.state).toBe('final');
    if (s.state === 'final') {
      expect(s.final_text).toBe('1 up');
      expect(s.winner).toBe('A');
    }
  });

  it('halved match after 18 with no decisive hole', () => {
    const winners: HoleWinner[] = new Array(18).fill('halved');
    const s = computeMatchState(winners, 18);
    expect(s.state).toBe('final');
    if (s.state === 'final') {
      expect(s.winner).toBe('halved');
      expect(s.final_text).toBe('halved');
    }
  });

  it('dormie in live text', () => {
    // A 2 up with 2 to play → dormie
    const winners: HoleWinner[] = [
      'A', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'halved', 'halved', 'halved', 'halved', 'halved',
      'A',
    ];
    const s = computeMatchState(winners, 18);
    expect(s.state).toBe('in_progress');
    if (s.state === 'in_progress') expect(s.text).toBe('A dormie');
  });
});

describe('computeMatchState — 9 holes', () => {
  it('closeout 2&1 at hole 8', () => {
    const winners: HoleWinner[] = [
      'A', 'A', 'halved', 'halved', 'halved', 'halved', 'halved', 'halved',
    ];
    // After 8 holes, A up 2, 1 remaining → 2 > 1 → closed out 2&1.
    const s = computeMatchState(winners, 9);
    expect(s.state).toBe('final');
    if (s.state === 'final') {
      expect(s.final_text).toBe('2&1');
      expect(s.winner).toBe('A');
    }
  });
});
