# Fairway — Rules & Math

**This file is the contract for correctness.** Every implementation detail here is intentional. If your implementation doesn't match this spec, the spec is right and your implementation is wrong — fix it.

All stroke allocation logic must be covered by the test fixtures at the bottom of this file. CI must fail if any fixture fails.

## 1. Handicap Index

- A player's Handicap Index is a decimal, one decimal place, range −5.0 to 54.0
- Source priority: GHIN lookup > manual entry > admin override
- Every trip has a `handicap_freeze_date` set by the commissioner
- At freeze: each active trip member's current index is snapshotted to `trip_memberships.frozen_handicap_index`
- For the whole trip, all stroke calculations read `frozen_handicap_index` — never the live index
- No mid-trip overrides. The commissioner cannot bypass this. It is a hard rule.
- Audit every index change with source and actor

## 2. Course Handicap

For each player and each course played in the trip, compute:

```
course_handicap_unrounded = frozen_index * (slope / 113) + (rating - par)
course_handicap = round(course_handicap_unrounded)
```

- `round()` is standard banker's rounding (round half to even) or nearest-integer (your call, be consistent)
- Stored in `player_course_handicaps` table, computed at freeze time, one row per (trip_member, course)

## 3. Playing Handicap

Format-specific. Uses unrounded Course Handicap internally; rounds at the end.

### Singles (100% allowance)

```
for each player:
  playing_hcp = round(course_hcp_unrounded * 1.00)
```

### Best Ball / Fourball (90% of differences from low)

This is the WHS 2024 "off the low" method. Critical detail: compute differences on **unrounded** values, then round at the end.

```
low_unrounded = min(p.course_hcp_unrounded for all 4 players)
for each player:
  diff = p.course_hcp_unrounded - low_unrounded
  playing_hcp = round(diff * 0.90)
# Low player plays off zero (playing_hcp = 0)
```

### Foursomes / Alternate Shot (50% combined, team strokes)

Per WHS: combine partners' unrounded Course Handicaps at 50%, compare between teams, higher team receives the difference.

```
for each team:
  team_combined = (partner1.course_hcp_unrounded + partner2.course_hcp_unrounded) * 0.5

diff = abs(team_a_combined - team_b_combined)
higher_team = team_a if team_a_combined > team_b_combined else team_b
higher_team.team_playing_hcp = round(diff)
lower_team.team_playing_hcp = 0
# These strokes are TEAM strokes, allocated to the team's ball on specific holes
```

### Scramble 2-person (35% low + 15% high)

```
for each team:
  sorted = sort_ascending(team.players, by=course_hcp_unrounded)
  team_combined = sorted[0].course_hcp_unrounded * 0.35 + sorted[1].course_hcp_unrounded * 0.15

diff = abs(team_a_combined - team_b_combined)
higher_team.team_playing_hcp = round(diff)
lower_team.team_playing_hcp = 0
```

### Scramble 4-person (25% + 20% + 15% + 10%, sorted low to high)

```
for each team:
  sorted = sort_ascending(team.players, by=course_hcp_unrounded)
  team_combined = (sorted[0].course_hcp_unrounded * 0.25 +
                   sorted[1].course_hcp_unrounded * 0.20 +
                   sorted[2].course_hcp_unrounded * 0.15 +
                   sorted[3].course_hcp_unrounded * 0.10)

diff = abs(team_a_combined - team_b_combined)
higher_team.team_playing_hcp = round(diff)
lower_team.team_playing_hcp = 0
```

## 4. Nine-Hole Adjustment

For any 9-hole match:

```
match_playing_hcp = round(full_18_playing_hcp / 2)
```

Applied after the format-specific calculation but before stroke allocation.

## 5. Stroke Allocation to Holes

Once a player or team has `N` strokes to allocate, distribute them across the holes being played.

### For 18-hole matches

- The course has `course_holes` with `stroke_index` 1 through 18
- Sort holes by `stroke_index` ascending (1 = hardest)
- If `N <= 18`: allocate 1 stroke to each of the first N holes in that order
- If `N > 18`: allocate 1 stroke to all 18, then an additional stroke to the first `(N - 18)` lowest-index holes
- If `N > 36`: allocate 2 strokes to all 18, then a third stroke to the first `(N - 36)` holes (edge case; rare but possible)

### For 9-hole matches

- The match plays 9 holes. The session specifies which 9 (`holes_played`: `front_9` | `back_9`)
- Take those 9 holes' stroke indices (which are 1-18 integers from the full course)
- **Re-rank within the 9 played holes**: the hole with the lowest original stroke index within the 9 becomes rank 1 for allocation purposes
- Allocate strokes based on this re-ranking, using the same "if N > 9 wrap" logic

Example: playing back 9 (holes 10-18). If those holes have original stroke indices [4, 2, 8, 14, 6, 12, 10, 16, 18], the re-ranking from hardest to easiest is:
- Hole 11 (SI 2) → rank 1
- Hole 10 (SI 4) → rank 2
- Hole 14 (SI 6) → rank 3
- ...and so on

A 4-stroke allocation over those 9 holes would give strokes on holes 11, 10, 14, and 13 (the first four in the re-ranking).

## 6. Match Play Scoring

### Net score per hole

```
net_score = gross_score - strokes_received_on_this_hole
```

### Who wins the hole

- **Singles**: lowest net wins the hole. Tie = halved hole.
- **Best Ball (Fourball)**: for each team, take the lower net of the two partners. Team with lower of those two values wins. Tie = halved.
- **Foursomes**: one ball per team. Net = gross + team strokes received on this hole (from team playing handicap). Lower net wins. Tie = halved.
- **Scramble**: one ball per team. Net = gross + team strokes received on this hole. Lower net wins. Tie = halved.

### Match state

Track holes won / lost / halved. Match state display:
- "All Square" or "AS" when tied
- "N Up" or "N Down" otherwise, from Team A's perspective

### Closeout detection

A match is mathematically closed out when one team leads by more holes than remain to be played.
- Example: Team A 3 up with 2 to play. Team B cannot tie. Match closes as "3&2".

When the scorekeeper enters the score for the hole that triggers the closeout condition, the app prompts: "Close out match as X&Y?" The scorekeeper confirms.

On confirmation: `matches.state = 'final'`, `matches.final_state_text = '3&2'`, points awarded.

### Conceded matches

Scorekeeper can manually mark a match as conceded at any time, entering the state (e.g., "Red concedes on 15, Blue wins 4&3"). Same point consequences as played-out closeouts.

### Halved match

If all holes played and match is tied: `final_state_text = 'halved'`. Points split evenly.

## 7. Points

### Auto-calculated point value

```
point_value = players_per_side * (holes / 9)
```

- 1v1, 9 holes: 1 point
- 2v2, 9 holes: 2 points
- 2v2, 18 holes: 4 points
- 4v4, 9 holes: 4 points

Commissioner can override per match. Override is persisted and flagged (`point_value_is_auto = false`).

### Halving split

Halved match splits the point value evenly. Result is stored in `points_team_a` and `points_team_b`:
- Blue wins: `points_team_a = point_value, points_team_b = 0`
- Red wins: `points_team_a = 0, points_team_b = point_value`
- Halved: `points_team_a = point_value / 2, points_team_b = point_value / 2`

## 8. Cup race / clinch math

```
total_possible = sum(match.point_value for all matches in trip)
team_a_score = sum(match.points_team_a for final matches)
team_b_score = sum(match.points_team_b for final matches)
points_remaining = total_possible - team_a_score - team_b_score

clinch_threshold = (total_possible / 2) + 0.5  // strictly more than half

team_a_points_needed = max(0, clinch_threshold - team_a_score)
team_b_points_needed = max(0, clinch_threshold - team_b_score)

team_a_clinched = team_a_score >= clinch_threshold
team_b_clinched = team_b_score >= clinch_threshold
```

### Tie rule

If trip ends at exactly `total_possible / 2` each: the defending team retains the cup.
- `trips.defending_team` tracks who's defending
- Set when importing from previous trip (winner of prior trip defends)
- First trip with no prior has `defending_team = NULL`; cup is freshly won

## 9. Test Fixtures (REQUIRED)

Create `src/lib/rules/rules.test.ts` with at least these fixtures. CI must run this file and fail if any assertion fails.

### Setup

```typescript
const COURSE_A = {
  rating: 72.1,
  slope: 130,
  par: 72,
  stroke_indices: [7, 13, 3, 11, 15, 1, 9, 17, 5, 10, 2, 14, 6, 18, 4, 12, 16, 8],
  // hole 1 has SI 7, hole 2 has SI 13, etc.
};
```

### Fixture 1: Course Handicap computation

```typescript
test('course handicap for index 12.4 on course A', () => {
  // 12.4 * (130 / 113) + (72.1 - 72)
  // = 12.4 * 1.15044 + 0.1
  // = 14.265 + 0.1
  // = 14.365 → rounds to 14
  expect(computeCourseHandicap(12.4, COURSE_A)).toBe(14);
});

test('scratch player (index 0.0)', () => {
  // 0.0 * 1.15044 + 0.1 = 0.1 → rounds to 0
  expect(computeCourseHandicap(0.0, COURSE_A)).toBe(0);
});

test('plus handicap (index -2.3)', () => {
  // -2.3 * 1.15044 + 0.1 = -2.646 + 0.1 = -2.546 → rounds to -3
  expect(computeCourseHandicap(-2.3, COURSE_A)).toBe(-3);
});
```

### Fixture 2: Singles 18-hole

```typescript
test('singles 18h: 4 HCP vs 12 HCP', () => {
  const match = {
    format: 'singles',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: 4.0 },
      { team: 'B', course_hcp_unrounded: 12.0 },
    ],
    course: COURSE_A,
  };
  const result = allocate(match);

  // Player A: playing_hcp = round(4.0 * 1.00) = 4; plays off low-8 SI holes? No—singles uses 100% full
  // Wait: under "off the low" thinking for SINGLES match play,
  // the HIGH player receives the DIFFERENCE. Low plays off 0.
  // So: B playing_hcp = 12 - 4 = 8 strokes received
  //     A playing_hcp = 0 strokes received

  expect(result.players[0].playing_hcp).toBe(0);
  expect(result.players[1].playing_hcp).toBe(8);

  // B gets 1 stroke on each of the 8 lowest-SI holes (SI 1-8)
  // Looking at COURSE_A stroke indices, those are holes: 6(SI1), 11(SI2), 3(SI3), 15(SI4), 9(SI5), 13(SI6), 1(SI7), 18(SI8)
  const b_strokes = result.players[1].strokes_per_hole;
  expect(b_strokes[6-1]).toBe(1);
  expect(b_strokes[11-1]).toBe(1);
  expect(b_strokes[3-1]).toBe(1);
  expect(b_strokes[15-1]).toBe(1);
  expect(b_strokes[9-1]).toBe(1);
  expect(b_strokes[13-1]).toBe(1);
  expect(b_strokes[1-1]).toBe(1);
  expect(b_strokes[18-1]).toBe(1);
  // No strokes elsewhere
  expect(b_strokes[2-1]).toBe(0);
});
```

**Important clarification on Singles:** WHS says "100% allowance" for singles, meaning each player plays at 100% of their Course Handicap. Then in match play, the differential ("off the low") is the effective stroke count. The test above reflects this: HIGH minus LOW strokes received by the high player.

### Fixture 3: Best Ball 18h

```typescript
test('best ball 18h: 4, 12 vs 8, 15 HCP', () => {
  const match = {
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
  const result = allocate(match);

  // low unrounded = 4.0 (player 0)
  // player 0: diff = 0 → playing_hcp = 0
  // player 1: diff = 8 * 0.90 = 7.2 → round to 7
  // player 2: diff = 4 * 0.90 = 3.6 → round to 4
  // player 3: diff = 11 * 0.90 = 9.9 → round to 10

  expect(result.players[0].playing_hcp).toBe(0);
  expect(result.players[1].playing_hcp).toBe(7);
  expect(result.players[2].playing_hcp).toBe(4);
  expect(result.players[3].playing_hcp).toBe(10);
});
```

### Fixture 4: Best Ball 9h (front 9)

```typescript
test('best ball 9h front 9: same quad', () => {
  const match = {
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
  const result = allocate(match);

  // 18-hole PHs: 0, 7, 4, 10
  // 9-hole PHs: 0, round(7/2)=4, round(4/2)=2, round(10/2)=5
  expect(result.players[0].playing_hcp).toBe(0);
  expect(result.players[1].playing_hcp).toBe(4);
  expect(result.players[2].playing_hcp).toBe(2);
  expect(result.players[3].playing_hcp).toBe(5);

  // Strokes allocated ONLY on front 9 (holes 1-9)
  expect(result.players[1].strokes_per_hole[10-1]).toBe(0);  // back 9 untouched
});
```

### Fixture 5: Foursomes 18h

```typescript
test('foursomes 18h: (4, 12) vs (8, 15)', () => {
  const match = {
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
  const result = allocate(match);

  // Team A combined: (4 + 12) * 0.5 = 8.0
  // Team B combined: (8 + 15) * 0.5 = 11.5
  // Diff: 3.5
  // Higher team (B) gets round(3.5) = 4 team strokes (allowance already applied via the 0.5)
  // Wait: the allowance for foursomes IS 50%. So the combined is already allowance-adjusted.
  // The resulting differential IS the strokes.

  expect(result.team_a.team_playing_hcp).toBe(0);
  expect(result.team_b.team_playing_hcp).toBe(4);
  // B's team strokes go on the 4 lowest-SI holes (SI 1-4)
});
```

### Fixture 6: Scramble 2-person

```typescript
test('scramble 2-person: (4, 12) vs (8, 15)', () => {
  const match = {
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
  const result = allocate(match);

  // Team A: 4*0.35 + 12*0.15 = 1.4 + 1.8 = 3.2
  // Team B: 8*0.35 + 15*0.15 = 2.8 + 2.25 = 5.05
  // Diff: 1.85 → round to 2

  expect(result.team_a.team_playing_hcp).toBe(0);
  expect(result.team_b.team_playing_hcp).toBe(2);
});
```

### Fixture 7: Scramble 4-person

```typescript
test('scramble 4-person: (4,8,12,15) vs (5,10,14,18)', () => {
  const match = {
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
  const result = allocate(match);

  // Team A: 4*0.25 + 8*0.20 + 12*0.15 + 15*0.10 = 1.0 + 1.6 + 1.8 + 1.5 = 5.9
  // Team B: 5*0.25 + 10*0.20 + 14*0.15 + 18*0.10 = 1.25 + 2.0 + 2.1 + 1.8 = 7.15
  // Diff: 1.25 → round to 1

  expect(result.team_a.team_playing_hcp).toBe(0);
  expect(result.team_b.team_playing_hcp).toBe(1);
});
```

### Fixture 8: Overflow (> 18 strokes)

```typescript
test('singles 18h: 0 vs 22 HCP (stroke overflow)', () => {
  const match = {
    format: 'singles',
    holes: 18,
    players: [
      { team: 'A', course_hcp_unrounded: 0.0 },
      { team: 'B', course_hcp_unrounded: 22.0 },
    ],
    course: COURSE_A,
  };
  const result = allocate(match);

  expect(result.players[1].playing_hcp).toBe(22);

  // N = 22; 1 stroke on all 18 holes, plus 2nd stroke on SI 1-4 holes
  const strokes = result.players[1].strokes_per_hole;
  strokes.forEach((s, idx) => {
    const hole = idx + 1;
    const si = COURSE_A.stroke_indices[idx];
    if (si <= 4) {
      expect(s).toBe(2);
    } else {
      expect(s).toBe(1);
    }
  });
});
```

### Fixture 9: Cup clinch math

```typescript
test('cup clinch: Blue clinches with 14.5 of 28 total', () => {
  const state = {
    total_possible: 28,
    team_a_score: 14.5,
    team_b_score: 10,
  };
  expect(hasTeamAClinched(state)).toBe(true);
});

test('cup tie: Blue defending retains at 14-14', () => {
  const state = {
    total_possible: 28,
    team_a_score: 14,
    team_b_score: 14,
    defending_team: 'A',
    matches_complete: state.matches_total,
  };
  expect(cupOutcome(state)).toEqual({ winner: 'A', reason: 'retained_on_tie' });
});
```

### Fixture 10: Match state computation

```typescript
test('match state: 3 up with 2 to play closes out', () => {
  const hole_results = [
    { hole: 1, winner: 'A' },
    { hole: 2, winner: 'A' },
    { hole: 3, winner: null },  // halved
    { hole: 4, winner: 'A' },
    ...
    { hole: 16, winner: 'A' },
  ];
  // Team A 3 up thru 16, 2 to play → cannot be caught
  expect(computeMatchState(hole_results)).toEqual({
    state: 'final',
    final_text: '3&2',
    winner: 'A',
  });
});
```

## 10. Correctness checklist (must verify before shipping)

- [ ] All 10 fixtures pass in CI
- [ ] Manual verification: run the app against a real-world match you played last year, compare the stroke allocation to what you had on paper
- [ ] Edge cases validated: scratch-plus player (+2), 36+ Course Handicap, tied-handicap players
- [ ] 9-hole front/back alternation validated on a course with asymmetric stroke index
- [ ] Cup tie retention verified
- [ ] Halved match points split correctly across variable point values (0.5/0.5, 1/1, 2/2, 0.25/0.25 for 0.5-pt matches if such exist)
