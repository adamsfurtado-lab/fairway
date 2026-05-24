# Fairway — Screens

Every screen, every state, every piece of copy. Claude Code should implement these specifications literally. If a design decision is unclear, it belongs in `SPEC_QUESTIONS.md` — don't invent.

Screens are grouped by surface (mobile vs TV) and role (player / captain / admin).

## Global navigation (mobile)

**Bottom tab bar** (Active users only):
1. **Home** (house icon) — leaderboard + today's agenda summary
2. **Schedule** (calendar icon) — full agenda
3. **Chat** (speech bubble) — chat channels
4. **More** (hamburger) — profile, balance, files, settings, admin (if applicable)

Pending users see only the "Balance" screen with payment call-to-action.

**Top bar** (all authenticated screens):
- Left: Trip name + year (if multi-trip user, tappable to open switcher)
- Right: notification bell (unread count badge), avatar (tap → profile)

---

## Auth & onboarding

### Invite landing `/join/[tripSlug]?t=[token]`
- Trip branding hero (name, logo, team colors)
- "Join the trip" headline
- Tagline (commissioner-configurable, default: "Enter your phone to get started")
- Phone input (auto-formatted)
- "Send code" button
- Legal footnote: "By continuing, you agree to the trip commissioner's terms"

### OTP verification
- "Enter the 6-digit code we sent to [phone]"
- 6-digit code input
- "Didn't get it? Resend" link with 30s cooldown
- Back button returns to phone entry

### Basic profile
- "Tell us who you are"
- Name field (required)
- GHIN number field (optional, with "What's this?" helper → modal explaining GHIN)
- "Continue" button
- GHIN lookup runs on blur; success shows index preview; failure shows "no problem, you can enter it manually next"

### Handicap entry (if GHIN not found or skipped)
- "What's your handicap index?"
- Numeric input, one decimal
- Range validation (-5.0 to 54.0)
- Helper text: "Don't know? Ask your commissioner — they can set it for you."
- "Continue" button

### Pending state
- Full-screen card
- Headline: "You're in line"
- Body: "[Commissioner name] needs to confirm your deposit before you get full access."
- Deposit amount prominently displayed
- Two payment buttons: "Pay with Venmo" (if handle configured) and "Pay with Apple Cash" (if recipient configured)
- Small text: "Already paid? Sit tight — [Commissioner] will confirm soon."
- Below: a read-only preview card saying "Here's what you'll see once you're in:" (small image showing blurred leaderboard)

### First-time tour (after Active)
- 4-step modal carousel
- Step 1 — Leaderboard: "Track the cup in real time. Team totals, live matches, per-player stats."
- Step 2 — Schedule: "Tee times, cars, dinners — it's all here."
- Step 3 — Chat: "Main trip chat and your team room. Keep it out of your texts."
- Step 4 — Balance: "See what you owe, pay with a tap."
- Final: "Got it" closes tour. "Take me to the app" lands on Home.

### PWA install coachmark
- Triggers on first open after OTP verification, OR on 3rd session if still not installed
- iOS: illustration showing "Share → Add to Home Screen"; tap-to-close and "Maybe later"
- Android: triggers native install prompt; fallback illustration if denied

---

## Home (Leaderboard)

### Default state (trip is live)
See the mock from the interview (`leaderboard_main`). Structure:
- Hero: Cup score (Blue vs Red), target threshold, points remaining, clinch math
- Progress bar: Blue | Red | Remaining (color-coded)
- "Live Now" section: current session's in-progress matches as cards
- "Completed Today" section: today's finished matches, muted
- Expandable "Past Sessions" below

### Match card (live)
- Players (both teams)
- Format + point value + holes through
- State badge: "BLUE 2 UP" / "RED 1 UP" / "AS" (all square)
- Tappable → match detail screen

### Match card (completed)
- Players
- Format + point value
- Result: "Blue 2&1 → +1 B" or "Halved → +0.5 / +0.5"

### Pre-live state (before first match)
- Hero: "First tee: [time] at [course]"
- Today's agenda preview
- Your first match preview (if any)

### Post-trip state (archived)
- Hero: "Final: Blue 15 – Red 13"
- "Cup won by Blue / retained by Blue"
- Trip summary stats (total matches, favorite hole, etc.)

---

## Schedule

### Structure
- Day-grouped timeline
- Today highlighted with colored accent, auto-scrolled to on open
- Past days collapsed by default
- Each agenda item: time | title | location | notes

### Agenda item types
- **Event** (default): title, time, location, notes
- **Carpool**: driver, capacity, filled slots, from → to, passengers listed
- **Session**: auto-generated from Session table; links to Session detail

### Carpool UI
- Pill indicator: "Joe driving • 3/4 seats filled"
- Passenger list with avatars
- "Claim a seat" button if slot available and user isn't yet in it
- Driver-assigned vs player-claimed indicator

### Tap behavior
- Tap location → open native Maps app with directions
- Tap carpool → expand to show passenger list + claim button
- Tap session → session detail

### Admin edit mode
- Trip admins see a "+" button to add agenda items
- Long-press or edit icon to modify/delete
- "Notify the group?" checkbox on save for meaningful changes

---

## Chat

### Channel list
- Three tabs or a top selector: "Main", "[Team A Name]", "[Team B Name]"
- Only see team channels you belong to
- Unread badge on each

### Message list
- Reverse chronological, auto-scroll to bottom on new message
- Each message: avatar, name, body, timestamp
- Images inline, GIFs inline (via Giphy)
- Reaction row at bottom of each message (tap to add)
- Long-press message → reactions picker, copy, delete (own messages or admin)

### Compose bar (bottom)
- Text input
- Attachment button (image)
- GIF picker button (opens Giphy search modal)
- Send button (disabled until content present)

### GIF picker
- Search input with "Search GIFs" placeholder
- Trending grid below
- Categories: Reactions, Sports, Celebration, Confused
- Tap GIF → attaches to message and closes picker

---

## Profile & Settings

### Profile (own)
- Avatar, name, phone
- Handicap Index (editable pre-freeze, read-only after)
- GHIN number (editable)
- "Edit avatar" → image picker

### Notification preferences
- Preset selector: "All" / "Important" / "Off"
- Subtitle explaining what each does
- SMS toggle: "Also text me for urgent notifications" (default on)

### Settings
- Trip switcher (if multi-trip)
- Install app (if not installed)
- Show tour again
- Sign out
- About / version

---

## Balance

### Player view
- Hero: "$X outstanding" or "All paid — thank you"
- Open line items list: description, amount, date added
- "Pay with Venmo" / "Pay with Apple Cash" buttons (prominent)
- Paid line items collapsible below

### Venmo button behavior
- Tap → opens Venmo via URL scheme with pre-filled amount and memo
- Fallback: web link if scheme fails

### Apple Cash button behavior
- Tap → copies recipient + amount + memo to clipboard
- Opens iMessage to commissioner's number
- Toast: "Amount copied. In Messages, tap Apple Cash to send."

---

## Admin screens (trip admin)

### Admin dashboard
- Stats: pending members, unpaid dues, open line items, total owed
- Pending queue prominent
- Quick actions: send reminder, new announcement, export ledger

### Pending queue
- List of users awaiting review
- Each row: avatar, name, phone, signup time, deposit status (paid / not paid)
- Actions: Approve + mark deposit paid, Approve + waive deposit, Reject

### Balance admin
- Full matrix of players × line items
- Filter: player, status, category
- Bulk actions: mark selected paid, add line item to selected
- Stats bar: total owed, total collected, % collected
- Export button (CSV)

### Trip settings
- Name, year, venue, dates
- Team names and colors, logos
- Deposit amount
- Handicap freeze date
- Handicap allowances (4 fields)
- Notification settings
- Payment handles (Venmo, Apple Cash)
- Cup defender (for tie rule)
- Danger zone: archive trip, delete trip

### Courses
- List of courses added to trip
- "+ Add course" → course search via USGA proxy → autofill + manual stroke index entry
- Edit / duplicate / delete per course

### Sessions
- List of sessions with course and date
- "+ New session" → wizard: name, date, course, start type (sequential/shotgun), then add format groups
- Per session: edit format groups, matches, tee times

### Match creation
- Within session → format group → "+ Match"
- Point value auto-calculated, overridable
- Tee time or shotgun hole
- Scorekeeper dropdown (defaults to low-HCP in match after lineup lock)

---

## Teams & Draft

### Teams setup (admin)
- Two team cards (Blue, Red) side-by-side
- Captain dropdown per team (from trip members)
- Team size input (must be equal for both)
- Imported-from-previous-trip button prominent at top

### Draft Worksheet (captains + admin)
See mock: `draft_worksheet_mockup`. Three-column layout.
- Balance metrics strip at top (5 cards)
- Three columns: Team A | Unassigned | Team B
- Drag-and-drop to move players
- Captain badge, 🆕 new tag
- Presence indicator (who's viewing)
- "Share link" button (for sharing worksheet access with other captain)
- "Lock & generate reveal queue" button (requires both captains' explicit lock)

### Draft Reveal Queue (admin post-lock)
- Ordered list of all picks
- Drag to reorder
- Segment headers (CAPTAINS / RETURNING / NEW DRAFTS / ROUND 1)
- Per-pick: video status (uploaded / missing)
- "Launch Draft Night" button

---

## Draft Night TV & Control (new surface)

### TV route `/trips/[tripId]/tv/draft`
- Fullscreen by default
- Subscribes to `draft_state` table
- Renders the view specified in `draft_state.current_view`:
  - `idle`: title card "Draft Night 2026 — standing by"
  - `rosters`: roster view (see `draft_night_tv_mockup_concept_a`)
  - `pick_hype_video`: video playback with lower-third overlay (see `draft_night_hype_video_frame`)
  - `pick_reveal_card`: full-screen pick card (see `draft_night_reveal_moment_concept_b`)
  - `final_board`: both teams' final rosters with balance metrics
  - `coin_flip`: animated coin flip for Round 1 start
  - `round1_matchup_reveal`: matchup card with Blue pair vs Red pair and stroke allocation strip

### Control route `/trips/[tripId]/tv/draft/control`
- "Reveal Next" primary button (big)
- Secondary: Undo last reveal, video volume, mute toggle, skip-to-card
- Queue of remaining picks (drag to reorder last-second)
- Segment progress indicator (Captains / Returning / Picks / Round 1)
- For Round 1 mode: current match slot picker, pick-a-player dropdown (captain-scoped)
- Video status panel: upload / replace video for any player

### Round 1 Matchup Reveal flow
When in Round 1 mode:
1. Coin flip animation on TV
2. Winning team's captain is notified; control panel shows "Your pick" UI
3. Captain picks → TV shows teaser card ("Blue sends out Mike Gehard")
4. Other captain notified, sees first captain's pick, picks their first slot
5. Full matchup reveal card (see spec, includes stroke allocation strip)
6. Auto-collapse to running matchup board
7. Next match: alternation of who picks first

---

## Lineup Locking (mobile)

### Winner-first lock (Rounds 2+)

**Leading captain view** (Blue leading):
- Header: "YOU LEAD 1.5-0.5" + session name
- Banner: "Blue is on the clock. Slot all your players. Bryon matches up after you submit."
- One card per match: format, tee time, slot dropdowns (empty)
- No pre-fill
- Bottom: "Sitting out" section (if applicable — in Fairway v1, team size must match, so this shouldn't appear)
- "Lock Blue lineup →" button at bottom

**Losing captain view** (Red trailing):
- Header: "YOU TRAIL 0.5-1.5"
- Banner: "Blue has locked. Match up."
- Each match card shows Blue's pair in a highlighted box above Red's empty slots
- Combined HDCPs displayed for Alt Shot / Scramble format matches
- "Lock Red lineup →" button at bottom

### Matchup analysis (post-lock)
- After both captains lock, all players see a generated matchup preview
- Per match: Blue pair, Red pair, combined HDCPs, net differential, favored team
- Pushed as a Tier 2 announcement

### Round 1 (TV-driven, not phone-driven in v1)
- Round 1 matchup setting happens on the TV via the Draft Night control panel
- Captains don't use phone-only lineup lock for Round 1

---

## Match Detail & Scoring

### Match detail (all viewers)
- Header: format, point value, holes, state badge
- Players (both teams, with handicaps)
- "Low player: [Name] playing off scratch" — the handicap reference point
- 18-tile (or 9-tile) hole-by-hole view, each showing: par, SI, per-viewer strokes received
- Gross scores by hole (populated after scorekeeper enters)
- Running match state (Up/Down/AS thru N)

### Scorekeeper view (same screen + entry controls)
- Hole strip at top: 1-18 (or 9) with entered/empty status
- Tap a hole to enter: becomes the "active hole"
- Active hole card:
  - Hole metadata (par, SI, yardage)
  - Stroke markers next to player names
  - Score entry: keypad buttons 3-7 common, "..." for other
  - Hole result displayed when all scores entered
- "Save & next hole" or "Save & stay"
- Close-out confirmation modal when triggered
- "Concede / close out" button always available at bottom

### Match locked (final)
- "Final: Blue 3&2" or "Halved"
- Score card read-only
- "Points: Blue +2, Red 0"

---

## Stats & Records

### Trip records page
- Most points in a session
- Longest win streak
- Biggest closeout (highest X&Y)
- Most matches played per day

### Player stats drill-down
- Tappable from any player name
- Header: avatar, name, handicap
- Per-trip section: W-L-H, matches played, points earned, avg strokes given/received
- Career section: across all trips the player has joined (carries over)

---

## Announcements

### Feed
- Reverse chronological
- Pinned announcements at top
- Each post: author avatar + name + role badge, body, timestamp, image if present
- Kind badge: "COMMISSIONER" / "CAPTAIN (BLUE)" / "MATCH RESULT" / "CUP CLINCH"
- Tap to expand, show reactions if v2 brings them

### Compose (admin + captains)
- "+" button on feed → compose modal
- Body text field
- Scope selector (captains only): "My team" or "Entire trip"
- Urgency toggle: "Send as urgent (SMS)" (admin only)
- Template picker: "Use a template" → populates body
- "Schedule for later" toggle → date/time picker
- "Send" or "Schedule"

### Templates management (admin)
- List of trip-specific templates + global defaults
- Add / edit / delete
- Reorder

---

## Files

### Category grid
- Category cards with count of files
- "+ New category" (admin)
- Tap category → file list

### File list
- Each file: name, uploaded by, size, type icon
- Tap → open in-browser (PDF viewer for PDFs, full-screen for images)
- Admin: "+ Upload" button, long-press to delete

---

## TV routes (summary)

Only one TV route in v1: Draft Night. Leaderboard TV is deferred to v2.

## Empty, loading, error states

Every screen needs:
- Loading state (skeleton or spinner)
- Empty state (first-run copy with a clear next action)
- Error state (friendly copy + retry button)

Standard empty-state copy examples:
- Leaderboard (pre-trip): "The cup race begins [date]."
- Chat: "Nobody's said anything yet. Go first."
- Files: "No files yet. The commissioner will add reference material here."
- Balance: "You're all paid. See you on the first tee."
