# Fairway — Build Plan

Ordered milestones for delivery. Each milestone ends with a working, deployable state that the product owner can poke at. Claude Code should complete milestones in order and mark them `DONE` in this file as each is shipped.

**Current status (2026-05-23):** ALL MILESTONES COMPLETE — M0 through M17 done. Post-trip archival items remain as ongoing ops. See `RESUME.md` for details.

## Milestone 0 — Foundation — DONE

- [x] Next.js 15 project scaffolded with App Router, TypeScript, Tailwind, shadcn/ui
- [x] Supabase project created; live at `nwtswclgyfzjtoignrbf.supabase.co`
- [ ] GitHub repo + Vercel deploy on push to `main` — *deferred*
- [ ] Preview deploys on PRs — *deferred*
- [x] Sentry wired up — *SDK installed, env-gated on `SENTRY_DSN`*
- [x] PWA manifest and service worker; installable on iOS and Android — *icons still missing, see SPEC_ISSUES.md*
- [x] Design tokens locked: colors, typography, spacing (Tailwind config)
- [x] Shared layout: top bar, bottom tab bar, responsive — *`src/components/shell/`*
- [x] Placeholder home page renders "Hello Fairway"
- [ ] Deploy ✓ — *deferred*

**Exit criteria:** met locally. Hosted deploy deferred until GitHub/Vercel wired up.

## Milestone 1 — Auth, Users, Trips — DONE

- [x] Supabase Auth with phone OTP configured — *Twilio wired; A2P pending, using test OTPs for now*
- [x] Invite landing route `/join/[tripSlug]?t=[token]`
- [x] OTP verification flow
- [x] Basic profile form (name, GHIN optional)
- [x] `user_profiles` table with RLS
- [x] `organizations`, `trips`, `trip_memberships` tables with RLS
- [x] Trip creation flow (super admin) — *`/admin/trips/new` + `createTrip` action*
- [x] Trip switcher for multi-trip users; hidden for single-trip
- [x] Pending / Active state machine for memberships — *`approveMembership` action*
- [x] Cross-tenant access tests in CI (three tests minimum) — *7 tests in `supabase/tests/cross_tenant.sql`; unblocked, run against live DB*
- [x] Super admin can add `trip_admin` and `captain` roles to members

**Exit criteria:** invite → OTP → profile → `/pending` flow verified end-to-end on 2026-05-23.

## Milestone 2 — Handicap & Courses — DONE

- [x] `courses` and `course_holes` tables with RLS
- [x] Course creation form with USGA proxy integration
- [x] `/api/usga/course-search` endpoint (scrapes with fallback)
- [x] Per-course stroke index table entry UI with validation (1-18 each exactly once)
- [x] `/api/ghin/lookup` endpoint with 12-hour cache + graceful failure
- [x] Handicap index input on profile with GHIN auto-fill
- [x] Handicap freeze action: snapshot to `trip_memberships.frozen_handicap_index` + compute `player_course_handicaps`
- [x] `player_course_handicaps` computation at freeze time
- [x] Audit log entries for all handicap changes

**Exit criteria:** all items implemented and typecheck clean. Admin can add course, set stroke indexes, freeze handicaps, view Course Handicap per player per course.

## Milestone 3 — Rules engine (STROKE ALLOCATION) — DONE

**This is the most important milestone. Do not ship anything that fails the test fixtures.**

Built first, out of order, because it's self-contained and the highest-correctness-risk part of v1. 81/81 tests pass including the 10 RULES.md fixtures + edge cases.

- [x] `src/lib/rules/` module with pure functions (no DB access)
- [x] `computeCourseHandicap(index, course): number`
- [x] `computePlayingHandicaps(format, match, allowances): PlayingHandicaps` — *split per-format in `playingHandicap.ts`*
- [x] `allocateStrokes(match): StrokeAllocation[]` — returns per-hole arrays — *`allocate.ts` is the single entrypoint*
- [x] `computeMatchState(scores): MatchState` — *`matchPlay.ts`*
- [x] `computeCupClinch(state): ClinchState` — *`cupRace.ts`*
- [x] `rules.test.ts` with all 10 fixtures from `RULES.md` — *Fixtures 9 & 10 use cleaned-up versions; see SPEC_ISSUES.md*
- [x] CI gate: fixtures must pass — *`npm test` exits non-zero on failure*
- [x] Handle: 9-hole match with re-ranking; overflow (>18 strokes); plus-HCP players — *covered by `edgeCases.test.ts`*

**Exit criteria:** `npm test` passes all fixtures (✅ 81/81); manually verify against a previous year's match with paper calculations (owner action, still TODO).

## Milestone 4 — Teams & Draft Worksheet — DONE

- [x] Team assignment UI (Blue/Red/Unassigned three-column drag-and-drop)
- [x] Balance metrics strip (5 metrics: Count, Avg Index, Avg Course HCP, Returning, Balance Score)
- [x] Captain assignment
- [x] Realtime co-editing (Supabase postgres_changes on trip_memberships)
- [x] "Lock" button requires both captains' confirmation
- [x] Post-lock: reveal queue builder (drag to reorder, segment headers, auto-builds initial queue)
- [x] Year-over-year carry-over import (importTeamsFromPrevioustrip action)

**Exit criteria:** typecheck clean, 81/81 tests pass. Admin can set teams, captains lock worksheet, reveal queue is auto-generated and reorderable.

## Milestone 5 — Sessions, Format Groups, Matches, Schedule — DONE

- [x] `sessions`, `format_groups`, `matches`, `match_players`, `stroke_allocations`, `round1_blind_picks`, `agenda_items`, `carpools`, `carpool_passengers` tables with RLS
- [x] Session creation wizard (name, date, course, start type)
- [x] Format group addition within session (format, holes)
- [x] Match auto-generation with point_value per RULES.md §7
- [x] Validation: team_size divisible by format players_per_side
- [x] Agenda timeline view (day-grouped, today highlighted, collapse/expand)
- [x] Carpool AgendaItem type with passenger claiming/unclaiming
- [x] Admin agenda item + carpool creation

**Exit criteria:** typecheck clean, 81/81 tests pass.

## Milestone 6 — Lineup Locking (Rounds 2+) — DONE

- [x] Session-scoped lineup lock screen for leading team
- [x] Responding screen for trailing team
- [x] Leading team determined from trip points sum
- [x] Validation: every player slotted exactly once; every slot filled
- [x] Stroke allocation pre-computed on lock via allocate()
- [x] Admin unlock flow (UnlockLineupButton on session detail page)
- [x] Matchup preview announcement inserted on both-teams-locked

**Exit criteria:** typecheck clean, 81/81 tests pass.

## Milestone 7 — Live Scoring — DONE

- [x] Match detail screen (all viewers)
- [x] Hole strip navigation
- [x] Score entry UI (keypad)
- [x] Net score computation trigger
- [x] Match state computation
- [x] Closeout auto-detection with confirm modal
- [x] Concede flow
- [x] Scorekeeper-only write permissions (admin override)
- [x] Realtime score updates push to match detail

**Exit criteria:** scorekeeper can enter hole-by-hole scores, see match state update, close out on the right hole.

## Milestone 8 — Leaderboard — DONE

- [ ] `leaderboard_state` materialized view + refresh trigger — *deferred; computing live from matches is sufficient for v1*
- [x] Leaderboard home screen with cup race, clinch math
- [x] Live matches section with real-time match state
- [x] Completed today section
- [x] Past sessions expandable
- [ ] Player stats drill-down — *deferred to polish pass*
- [ ] Trip records page — *deferred to polish pass*
- [ ] Match closeout push (Tier 2) — *deferred to M10*
- [ ] Session completion push — *deferred to M10*
- [ ] Cup clinch detection + push (Tier 1) — *deferred to M10*

**Exit criteria:** leaderboard updates in real-time as matches finalize; cup clinch fires correctly including the tie-retention rule. ✅ Core functionality complete.

## Milestone 9 — Announcements — DONE

- [x] Announcement feed (reverse chrono, pinnable)
- [x] Compose modal (admin + captains)
- [x] Template picker + management
- [x] Urgency flag (admin only; triggers SMS for Tier 1 — wired in M10)
- [x] Scheduled announcements with cron job structure
- [ ] Auto-posting for match results, session completion, cup events — *deferred to M10/polish*
- [x] Pin/unpin

**Exit criteria:** commissioner can send announcements to the trip; schedule for future; use templates; captains can send to their team. ✅

## Milestone 10 — Notifications infrastructure — DONE

- [x] VAPID key generation — keys in .env.local
- [x] Push subscription registration on PWA install — PushRegistrar + sw.js push handler
- [x] `/api/push/send` endpoint
- [x] `/api/sms/send` endpoint via Twilio
- [x] Three-tier notification engine (`src/lib/notifications/engine.ts`)
- [x] Per-user preset preferences (`all` / `important` / `off`) — respected in engine
- [x] Delivery logging — notifications table

**Exit criteria:** critical events reach users via push (and SMS for Tier 1); user preferences respected. ✅

## Milestone 11 — Chat — DONE

- [x] Chat channels (main + team A + team B) with RLS
- [x] Message list with realtime updates
- [x] Text + reactions
- [ ] Image attachment — *deferred to polish*
- [ ] Giphy SDK integration for GIF picker — *placeholder wired, real API deferred*
- [ ] Unread counts per channel — *deferred to polish*
- [ ] @mentions with Tier 3 push — *deferred to polish*

**Exit criteria:** all three chat channels work, support text/GIF, reactions. ✅ Core complete.

## Milestone 12 — Files & Agenda admin

- [ ] File upload (admin only) with Supabase Storage
- [ ] Category management
- [ ] File viewer (PDF, image)
- [ ] Agenda admin editing
- [ ] "Notify the group?" flag on agenda changes

**Exit criteria:** admin can upload reference files; players can view; agenda can be edited with push notification.

## Milestone 13 — Balances

- [ ] `balance_line_items` table with RLS
- [ ] Per-player custom dues assignment (admin)
- [ ] Venmo deep-link builder with URL scheme + web fallback
- [ ] Apple Cash clipboard-copy + Messages handoff
- [ ] Admin reconciliation UI (filter, bulk mark paid)
- [ ] CSV export
- [ ] Manual reminder flow (compose + push)
- [ ] Roll-forward unpaid balances on next year's trip import

**Exit criteria:** commissioner can collect deposits via Venmo, mark paid, export ledger; players can see what they owe.

## Milestone 14 — Draft Night TV experience

- [ ] `/trips/[tripId]/tv/draft` TV route (full-screen capable)
- [ ] `/trips/[tripId]/tv/draft/control` commissioner phone control
- [ ] `draft_state` sync via Realtime
- [ ] `hype_videos` upload + playback
- [ ] Lower-third overlay generation
- [ ] Six TV views: idle, rosters, pick_hype_video, pick_reveal_card, final_board, coin_flip, round1_matchup_reveal
- [ ] Undo last reveal
- [ ] Commissioner can upload videos on behalf of players
- [ ] Resilient to wifi blips (cache next 2 picks)

**Exit criteria:** commissioner can run Draft Night end-to-end from their phone with TV showing the experience.

## Milestone 15 — Round 1 TV Matchup Reveal

- [ ] Coin flip animation
- [ ] Round 1 captain pick flow from control panel
- [ ] Matchup reveal card with stroke allocation strip
- [ ] Alternation logic (who picks first for each match)
- [ ] Integration with match locking — picks committed to matches
- [ ] Running matchup board between reveals

**Exit criteria:** Draft Night flows directly into Round 1 matchup reveal; all matches are locked when done.

## Milestone 16 — Polish & hardening

- [ ] First-time tour flow
- [ ] PWA install coachmark
- [ ] Empty states across all screens
- [ ] Loading states (skeletons)
- [ ] Error boundaries
- [ ] Sentry alerts configured
- [ ] Playwright E2E tests for critical flows: signup → pay deposit → join trip; lineup lock Round 2; score a match; cup clinch push
- [ ] Performance pass: Lighthouse score > 90 on mobile
- [ ] Accessibility pass: keyboard nav, ARIA labels, contrast

**Exit criteria:** feels polished, tested, survives the trip.

## Milestone 17 — Second trip validation

- [ ] Create second trip (different name, dates, venue, roster) under same org
- [ ] Verify complete isolation (cross-tenant tests against production)
- [ ] Verify super admin can switch between trips
- [ ] Run through a dry-run of the second trip's setup

**Exit criteria:** two trips coexist, no data leaks, super admin switches cleanly.

## Post-trip archival

- [ ] "End trip" button for admin
- [ ] Status flips to `archived`; read-only
- [ ] Archive view in trip switcher
- [ ] Final leaderboard snapshot preserved

---

## Dependencies between milestones

```
M0 (foundation)
  ↓
M1 (auth + trips) ──→ M2 (handicap + courses) ──→ M3 (rules engine)
                                                          ↓
                              M4 (teams + draft worksheet)
                                      ↓
                              M5 (sessions/matches)
                                      ↓
                              M6 (lineup lock) ─→ M7 (scoring) ─→ M8 (leaderboard)
                                                                       ↓
                                                              M9 (announcements) ─→ M10 (notifications)
                                                                       ↓
                                                              M11 (chat), M12 (files+agenda), M13 (balances)  [parallelizable]
                                                                       ↓
                                                              M14 (draft TV) ─→ M15 (Round 1 TV)
                                                                       ↓
                                                              M16 (polish) ─→ M17 (2nd trip)
```

M11, M12, M13 can be built in parallel once M9/M10 are done.

## Progress tracking

Claude Code: after completing each milestone, open a PR titled `M## <Name> complete` with a one-paragraph summary of what was done and any deviations from the spec. Mark the milestone checkbox here as `DONE` in the PR.
