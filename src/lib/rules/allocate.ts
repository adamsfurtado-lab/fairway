import type {
  AllocationResult,
  MatchInput,
  Player,
  PlayerAllocation,
  TeamAllocation,
  TeamId,
} from './types';
import { MatchInputSchema } from './types';
import {
  playingHandicapBestBall,
  playingHandicapFoursomes,
  playingHandicapScramble2,
  playingHandicapScramble4,
  playingHandicapSingles,
} from './playingHandicap';
import { adjustForNineHoles } from './nineHoleAdjust';
import { allocateStrokesToHoles } from './allocateStrokesToHoles';

/**
 * allocate() is the single entrypoint the rest of the app uses to turn a
 * MatchInput into per-player / per-team playing handicaps and per-hole stroke
 * allocations. Pure function; safe to call at match lock time and cache.
 */
export function allocate(input: MatchInput): AllocationResult {
  // Validate at the boundary.
  const parsed = MatchInputSchema.parse(input);

  const { format, players, course } = parsed;
  const holes = parsed.holes;
  const holesPlayed = parsed.holes === 9 ? parsed.holes_played : undefined;

  if (format === 'singles') {
    return allocatePerPlayer(
      playingHandicapSingles(players),
      players,
      holes,
      holesPlayed,
      course,
    );
  }
  if (format === 'best_ball') {
    return allocatePerPlayer(
      playingHandicapBestBall(players),
      players,
      holes,
      holesPlayed,
      course,
    );
  }

  // Team formats share the same shape after playing-handicap computation.
  const teamResult =
    format === 'foursomes'
      ? playingHandicapFoursomes(players)
      : format === 'scramble_2'
        ? playingHandicapScramble2(players)
        : playingHandicapScramble4(players);

  return allocatePerTeam(teamResult, players, holes, holesPlayed, course);
}

function allocatePerPlayer(
  counts: { team: TeamId; playing_hcp: number }[],
  players: Player[],
  holes: 9 | 18,
  holesPlayed: 'front_9' | 'back_9' | undefined,
  course: MatchInput['course'],
): AllocationResult {
  const playerAllocs: PlayerAllocation[] = counts.map((c, i) => {
    const full_ph = c.playing_hcp;
    const match_ph = holes === 9 ? adjustForNineHoles(full_ph) : full_ph;
    const strokes_per_hole = allocateStrokesToHoles(
      match_ph,
      course,
      holesPlayed,
    );
    return {
      team: c.team,
      course_hcp_unrounded: players[i]!.course_hcp_unrounded,
      playing_hcp: match_ph,
      strokes_per_hole,
    };
  });
  return { players: playerAllocs };
}

function allocatePerTeam(
  teamResult: { team_a: { team_playing_hcp: number }; team_b: { team_playing_hcp: number } },
  players: Player[],
  holes: 9 | 18,
  holesPlayed: 'front_9' | 'back_9' | undefined,
  course: MatchInput['course'],
): AllocationResult {
  const adjust = (ph: number) => (holes === 9 ? adjustForNineHoles(ph) : ph);
  const aPH = adjust(teamResult.team_a.team_playing_hcp);
  const bPH = adjust(teamResult.team_b.team_playing_hcp);
  const team_a: TeamAllocation = {
    team_playing_hcp: aPH,
    strokes_per_hole: allocateStrokesToHoles(aPH, course, holesPlayed),
  };
  const team_b: TeamAllocation = {
    team_playing_hcp: bPH,
    strokes_per_hole: allocateStrokesToHoles(bPH, course, holesPlayed),
  };
  // For team formats we still echo each player with playing_hcp=0 so the UI
  // has a canonical player list; stroke allocation lives on the team.
  const playerAllocs: PlayerAllocation[] = players.map((p) => ({
    team: p.team,
    course_hcp_unrounded: p.course_hcp_unrounded,
    playing_hcp: 0,
    strokes_per_hole: new Array(18).fill(0),
  }));
  return { players: playerAllocs, team_a, team_b };
}

export type { AllocationResult, MatchInput };
