import { roundHalfAwayFromZero } from './rounding';

// Per RULES.md §4: for any 9-hole match, the full-18 playing handicap is
// halved (round-half-away-from-zero) before stroke allocation.
export function adjustForNineHoles(playing_hcp: number): number {
  return roundHalfAwayFromZero(playing_hcp / 2);
}
