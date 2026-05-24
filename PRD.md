# Fairway — Product Requirements Document

**Version:** 1.0 (locked spec)
**Owner:** Adam Furtado
**Status:** Ready for implementation

## 1. Summary

Fairway is a mobile-first Progressive Web App that runs an annual Ryder Cup-style golf trip end to end. It manages: handicap ingestion, team drafting, nightly lineup locking, live handicap-aware scoring across four formats, cup-race leaderboard, announcements, chat, trip agenda, file reference, and per-player balance tracking with payment links.

The app is **multi-tenant** from day one: a single super admin runs multiple trips under one domain, each trip isolated from the others.

Draft Night is a **TV experience** built into the app: the commissioner casts the app to a big screen and walks the room through captain reveals, returning-player intros, draft picks (with player hype videos), and Round 1 matchup reveals in one continuous show.

## 2. Principles

- **Correctness > features.** Stroke allocation must be provably correct against USGA rules. A single visible error destroys trust for the trip.
- **Captains operate in seconds.** Nightly lineup locking is a few dropdowns and a Submit button.
- **No math at the course.** Every hole shows the viewing player exactly which strokes they get. Under-the-hood calculation is invisible.
- **TV is part of the product.** Draft Night and Round 1 Reveal are staged TV experiences, not incidental views.
- **PWA, not native.** One codebase, iOS + Android, no app stores.
- **Free tier friendly, not free tier trapped.** Runs at $0/month for v1; stack scales without rearchitecture.
- **Multi-tenant from day one.** Never retrofit this.

## 3. User roles

All roles are additive — one user can hold multiple. Role checks happen at API and DB (RLS) layers.

| Role | Scope | Power |
|------|-------|-------|
| Super Admin | Platform | Create trips, see everything across trips, billing, cross-trip admin |
| Trip Admin | Single trip | Admin a trip — announcements, schedule, files, dues, manual reconciliation, overrides |
| Captain | Single trip, one team | Own a team: draft worksheet access, lineup locking, score edits within team's matches |
| Player | Single trip | Participate: view everything in their trip, chat, see balance, enter scores when scorekeeping |

The product owner is Super Admin + Trip Admin + Captain + Player simultaneously for his own trip.

## 4. Top-level features (v1)

1. **Handicap management** — GHIN lookup with manual fallback, freeze at configurable date, per-course course handicap, audit log
2. **Course management** — manual entry with USGA auto-populate proxy, 18-row stroke index table, per-trip scoping
3. **Teams & Pre-Draft** — 2 teams, 1 captain each, live collaborative draft worksheet with balance metrics, year-over-year carry-over
4. **Draft Night (TV)** — captains reveal, returning players intro, new picks with hype videos, Round 1 matchup reveal — all one show with commissioner controlling from phone
5. **Sessions, Format Groups, Matches** — hierarchical structure supporting 9-hole and 18-hole, shotgun and sequential, per-match point value with auto-calc
6. **Four formats** — Best Ball (90%), Singles (100%), Foursomes (50% combined, team strokes), Scramble 2/4 (weighted)
7. **Stroke allocation** — correct by-hole visualization; precomputed at match lock time; re-ranked for 9-hole matches
8. **Lineup locking** — blind draw for Round 1 (TV event), winner-first async for Rounds 2+
9. **Live scoring** — hole-by-hole, out-of-order editable, auto-closeout detection, conceded match support
10. **Leaderboard** — cup-race score with clinch math, live matches, per-player stats drill-down
11. **Notifications** — three tiers, per-user preset preferences, SMS fallback for critical events
12. **Announcements** — admin + captain composable, templated, scheduleable, persistent feed
13. **Chat** — main trip room + per-team rooms, text + images + reactions + GIFs
14. **Files** — admin-uploaded reference library by category
15. **Agenda** — day-grouped timeline + carpool management with tap-to-Maps
16. **Balances** — per-player custom dues, Venmo deep links, Apple Cash degraded, admin manual reconciliation, CSV export
17. **Onboarding** — generic invite link → phone OTP → Pending → deposit confirmation by admin → Active
18. **PWA install & first-time tour**
19. **Post-trip archival** — read-only after commissioner ends trip

## 5. Non-goals (v1)

- Side bets — full feature moved to v2 backlog
- Historical cross-trip leaderboards
- Automated handicap re-sync mid-trip (frozen means frozen)
- In-app payment processing (Venmo/Apple Cash only, no Stripe)
- Refereeing or dispute resolution
- Live-bidding draft logic (draft is Wizard-of-Oz; app is the reveal layer)
- Native iOS/Android apps
- Email-based flows (phone OTP only)

## 6. v2 Backlog

Items cut from v1 for scope control. Claude Code: do not implement these.

- **Side bets** — H2H, hole-specific (LD/CTP), custom, pools/pots, settlement flow, live feed, dispute resolution
- Additional formats: Modified Stableford, Wolf, Greensomes, Chapman, skins with carryovers
- Co-captains (more than one captain per team)
- DMs in chat
- Per-user notification granular toggles (just presets in v1)
- Auction draft, more than two teams, draft timer
- Mid-trip handicap overrides
- Commissioner-approval flag on captain-composed trip-wide announcements
- Cup-clinch TV moment (leaderboard is mobile-only in v1)
- Threading / replies in chat
- Native app wrapper
- Stat tracking across multiple years

## 7. Success metrics

| Metric | Target |
|--------|--------|
| Captain time to lock a lineup | < 60 seconds |
| Stroke allocation errors surfaced during play | 0 |
| Collection rate on deposit by trip start | 100% (baseline: chase for weeks) |
| Second-trip adoption | Runs on same codebase, no fork |
| Player DAU during trip | > 90% |
| Year-2 reuse | Same trip runs on Fairway again with imported roster/teams/captains |

## 8. Sections reference

Detailed specifications live in:
- `RULES.md` — handicap and format math, test fixtures
- `SCHEMA.md` — database tables, RLS policies
- `SCREENS.md` — every screen, state, copy
- `ARCHITECTURE.md` — stack, services, infrastructure
- `BUILD_PLAN.md` — delivery milestones
