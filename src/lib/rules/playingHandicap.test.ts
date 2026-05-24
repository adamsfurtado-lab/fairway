import { describe, it, expect } from 'vitest';
import {
  playingHandicapSingles,
  playingHandicapBestBall,
  playingHandicapFoursomes,
  playingHandicapScramble2,
  playingHandicapScramble4,
} from './playingHandicap';
import type { Player } from './types';

describe('playingHandicapSingles', () => {
  it('4 vs 12 → 0 and 8', () => {
    const players: Player[] = [
      { team: 'A', course_hcp_unrounded: 4 },
      { team: 'B', course_hcp_unrounded: 12 },
    ];
    const r = playingHandicapSingles(players);
    expect(r[0]!.playing_hcp).toBe(0);
    expect(r[1]!.playing_hcp).toBe(8);
  });
});

describe('playingHandicapBestBall', () => {
  it('(4,12) vs (8,15) → 0, 7, 4, 10', () => {
    const players: Player[] = [
      { team: 'A', course_hcp_unrounded: 4 },
      { team: 'A', course_hcp_unrounded: 12 },
      { team: 'B', course_hcp_unrounded: 8 },
      { team: 'B', course_hcp_unrounded: 15 },
    ];
    const r = playingHandicapBestBall(players);
    expect(r[0]!.playing_hcp).toBe(0); // 0 * 0.9 = 0
    expect(r[1]!.playing_hcp).toBe(7); // 8 * 0.9 = 7.2 → 7
    expect(r[2]!.playing_hcp).toBe(4); // 4 * 0.9 = 3.6 → 4
    expect(r[3]!.playing_hcp).toBe(10); // 11 * 0.9 = 9.9 → 10
  });
});

describe('playingHandicapFoursomes', () => {
  it('(4,12) vs (8,15) → team_a 0, team_b 4', () => {
    const players: Player[] = [
      { team: 'A', course_hcp_unrounded: 4 },
      { team: 'A', course_hcp_unrounded: 12 },
      { team: 'B', course_hcp_unrounded: 8 },
      { team: 'B', course_hcp_unrounded: 15 },
    ];
    // A combined: (4+12)*0.5 = 8.0
    // B combined: (8+15)*0.5 = 11.5
    // diff 3.5 → 4, higher = B
    const r = playingHandicapFoursomes(players);
    expect(r.team_a.team_playing_hcp).toBe(0);
    expect(r.team_b.team_playing_hcp).toBe(4);
  });
});

describe('playingHandicapScramble2', () => {
  it('(4,12) vs (8,15) → team_a 0, team_b 2', () => {
    const players: Player[] = [
      { team: 'A', course_hcp_unrounded: 4 },
      { team: 'A', course_hcp_unrounded: 12 },
      { team: 'B', course_hcp_unrounded: 8 },
      { team: 'B', course_hcp_unrounded: 15 },
    ];
    // A: 4*0.35 + 12*0.15 = 1.4 + 1.8 = 3.2
    // B: 8*0.35 + 15*0.15 = 2.8 + 2.25 = 5.05
    // diff 1.85 → 2
    const r = playingHandicapScramble2(players);
    expect(r.team_a.team_playing_hcp).toBe(0);
    expect(r.team_b.team_playing_hcp).toBe(2);
  });
});

describe('playingHandicapScramble4', () => {
  it('(4,8,12,15) vs (5,10,14,18) → team_a 0, team_b 1', () => {
    const players: Player[] = [
      { team: 'A', course_hcp_unrounded: 4 },
      { team: 'A', course_hcp_unrounded: 8 },
      { team: 'A', course_hcp_unrounded: 12 },
      { team: 'A', course_hcp_unrounded: 15 },
      { team: 'B', course_hcp_unrounded: 5 },
      { team: 'B', course_hcp_unrounded: 10 },
      { team: 'B', course_hcp_unrounded: 14 },
      { team: 'B', course_hcp_unrounded: 18 },
    ];
    // A: 4*0.25 + 8*0.20 + 12*0.15 + 15*0.10 = 1.0+1.6+1.8+1.5 = 5.9
    // B: 5*0.25 + 10*0.20 + 14*0.15 + 18*0.10 = 1.25+2.0+2.1+1.8 = 7.15
    // diff 1.25 → 1
    const r = playingHandicapScramble4(players);
    expect(r.team_a.team_playing_hcp).toBe(0);
    expect(r.team_b.team_playing_hcp).toBe(1);
  });
});
