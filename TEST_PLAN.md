# Fairway — Manual End-to-End Test Plan

Run this before every trip and after any significant code change. Work through each section top to bottom with two browser windows: one as **admin**, one as a **regular player** (incognito or a second device).

---

## Setup checklist (before testing)

- [ ] `npm run dev` is running at `http://localhost:3000`
- [ ] A test trip exists in the DB (slug: `rhody-cup-ii`, status: `live`)
- [ ] You have two test accounts: one with `trip_admin` role, one with `player` role
- [ ] Both accounts are active members of the same test trip

---

## Section 1 — Auth & Onboarding

### 1.1 New user invite flow
1. As admin → go to `/admin/trips/{id}/members`
2. Add a new email that hasn't signed up
3. User receives SMS/OTP (or use Supabase test phone in dev)
4. User follows invite link → enters OTP → sets profile name
5. **Expected:** lands on `/trips/{id}` with welcome banner showing trip name and tab guide
6. Dismiss banner → confirm it doesn't reappear on reload (localStorage key set)

### 1.2 Returning user login
1. Log out → return to `/`
2. Enter existing phone → OTP → **Expected:** redirect to live trip home

### 1.3 Unauthenticated access
1. Open incognito → go to `/trips/{id}/matches/1`
2. **Expected:** redirected to `/` (not a 500 error)

---

## Section 2 — Home / Leaderboard

### 2.1 Cup score
1. As player → go to `/trips/{id}`
2. **Expected:** see cup score card (e.g. "BLUE 3 — RED 2"), progress bar, correct team names
3. If a match is in progress → see "LIVE" badge on the match card

### 2.2 Match cards
1. Tap a completed match card
2. **Expected:** links to match detail with final score shown

### 2.3 Archived trip banner
1. As admin → archive the trip (`/admin` → END TRIP → confirm)
2. Return to `/trips/{id}`
3. **Expected:** "This trip is archived — read only" banner at top
4. Un-archive isn't needed for test — reset status in Supabase dashboard if needed

---

## Section 3 — Schedule & Matches

### 3.1 Session list
1. As player → go to `/trips/{id}/schedule`
2. **Expected:** list of sessions with date, course, format groups visible

### 3.2 Match detail (viewer)
1. Tap a match that's in `pending` or `in_progress`
2. **Expected:** see both teams' players, hole grid, running state "AS thru X" or "Blue 1UP thru X"

### 3.3 Live scoring (scorekeeper)
1. As a player who is scorekeeper → go to match detail
2. Tap hole 1 → entry card appears with par, SI, player names, stroke markers
3. Enter scores for both players → tap "Save & next hole"
4. **Expected:** hole 1 shows entered scores; match state updates ("Blue 1UP thru 1")
5. Enter all 9/18 holes → **Expected:** match auto-closes with final result

### 3.4 Concede
1. On an in-progress match → tap "Concede" button
2. Select the winning team → confirm
3. **Expected:** match marked as final with "CONCEDED" text

---

## Section 4 — Chat

### 4.1 Trip-wide channel
1. Player opens `/trips/{id}/chat`
2. **Expected:** channel list shows at least "GENERAL" channel
3. Tap channel → type a message → send
4. **Expected:** message appears with player name and timestamp

### 4.2 Realtime
1. Open two browser windows on the same chat channel (two different users)
2. Send message in one window
3. **Expected:** message appears in other window within 1–2 seconds without refresh

### 4.3 Team channel
1. If a team channel exists → as Team A player, open Team A channel
2. **Expected:** Team B player cannot see this channel (not in their list)

---

## Section 5 — Announcements

### 5.1 Admin posts
1. Admin → `/trips/{id}/announcements` → tap "+" button
2. Write body → set urgency to URGENT → post
3. **Expected:** announcement appears at top with gold border; "COMMISSIONER" badge

### 5.2 Captain posts to team only
1. As a captain → tap "+" → select scope "MY TEAM"
2. Post the announcement
3. **Expected:** shows team badge (e.g. "→ BLUE only")
4. As opposing team member → **Expected:** this announcement NOT visible in feed

### 5.3 Scheduled announcement
1. Admin → compose → toggle "SCHEDULE FOR LATER" → pick time 5 mins out
2. **Expected:** scheduled announcement saved (check admin DB or wait for delivery)

---

## Section 6 — Balance

### 6.1 Player view
1. Player → `/trips/{id}/balance`
2. **Expected:** shows total amount owed (or "All paid — thank you" if zero)
3. If amount owed → "PAY WITH VENMO" button appears

### 6.2 Admin adds line item
1. Admin → `/admin/trips/{id}/balance`
2. Click "+ ADD" for a player → enter description "$50 side bet" → amount 50 → type "debit"
3. **Expected:** line item appears under that player

### 6.3 Mark paid
1. Admin → find a debit line item → click "MARK PAID"
2. **Expected:** item moves to "Paid" section for that player

### 6.4 Export CSV
1. Admin → click "EXPORT CSV"
2. **Expected:** browser downloads a `.csv` file; open in Numbers/Excel, verify columns are correct and amounts are numeric

### 6.5 Venmo deep-link (on real device only)
1. Player with outstanding balance → tap "PAY WITH VENMO"
2. **Expected:** opens Venmo app (or App Store) with correct amount pre-filled

---

## Section 7 — Files

### 7.1 Category view
1. Player → `/trips/{id}/more` → FILES
2. **Expected:** category grid shows all categories with file counts

### 7.2 File download
1. Tap a category with files → tap a file
2. **Expected:** file opens or downloads

### 7.3 Admin upload (if bucket exists)
1. Admin → `/admin/trips/{id}/files`
2. Select a category → upload a small PDF
3. **Expected:** file appears in the category immediately

---

## Section 8 — Notifications

### 8.1 Push subscription prompt
1. First visit on a real device (Chrome/Safari) → **Expected:** browser asks permission for notifications
2. Allow → **Expected:** no error; subscription saved

### 8.2 PWA install coachmark
1. Visit on mobile Chrome → **Expected:** bottom banner "Add FAIRWAY to your home screen" appears
2. Tap ADD → **Expected:** browser install prompt fires
3. Dismiss → **Expected:** banner disappears; localStorage key set; doesn't reappear

---

## Section 9 — Draft Night TV

### 9.1 TV view — idle state
1. Admin → go to `/trips/{id}/tv/draft` on a large screen
2. **Expected:** fullscreen dark screen with "DRAFT NIGHT {YEAR}" pulsing title, no nav bar

### 9.2 Control panel
1. On a phone → go to `/trips/{id}/tv/draft/control`
2. **Expected:** admin-only; see current state indicator, big REVEAL NEXT button, pick queue

### 9.3 Draft flow
1. Control panel → tap "INIT" (or skip to rosters via Skip-to-View)
2. Skip to "ROSTERS" → TV shows two-column roster
3. From control panel → REVEAL NEXT → **Expected:** TV switches to hype video or reveal card
4. Continue advancing through all picks → **Expected:** TV shows final board when done

### 9.4 Round 1 mode
1. Control panel → skip to "COIN FLIP" → **Expected:** TV shows spinning coin animation
2. On control panel → tap "TEAM A WINS" → **Expected:** TV shows "TEAM A WON THE FLIP"
3. Control panel → assign players to Match 1 (checkboxes) → COMMIT & REVEAL
4. **Expected:** TV shows Round 1 matchup card with both pairs

### 9.5 Undo
1. After a reveal → control panel → UNDO
2. **Expected:** last pick un-revealed, re-appears in queue

---

## Section 10 — Admin

### 10.1 Trip switching (super admin)
1. As super admin → `/admin`
2. **Expected:** all trips in the org are listed with status badges (LIVE, SETUP, etc.)
3. "SUPER ADMIN" chip on trips where you have that role

### 10.2 Member management
1. Admin → `/admin/trips/{id}/members` → change a player's team
2. **Expected:** player's team updates; visible on leaderboard and lineup pages

### 10.3 Handicap admin
1. Admin → `/admin/trips/{id}/handicaps`
2. **Expected:** grid of all players with handicap indices and course handicaps

---

## Section 11 — Multi-tenancy isolation

### 11.1 Cross-trip data leak
1. As Trip A player → attempt to access `/trips/{tripB_id}/` (different trip)
2. **Expected:** redirect to `/` (not the other trip's data)

### 11.2 Admin cannot access another org's trip
1. Admin for Trip A → attempt `/admin/trips/{tripB_id}/members`
2. **Expected:** redirect or 404 (never shows Trip B data)

---

## Pass / Fail summary

| Section | Result | Notes |
|---------|--------|-------|
| 1 — Auth | | |
| 2 — Leaderboard | | |
| 3 — Scoring | | |
| 4 — Chat | | |
| 5 — Announcements | | |
| 6 — Balance | | |
| 7 — Files | | |
| 8 — Notifications | | |
| 9 — Draft Night TV | | |
| 10 — Admin | | |
| 11 — Isolation | | |
