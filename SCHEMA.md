# Fairway — Database Schema

Postgres via Supabase. All tables use `bigint` ids unless noted. All currency stored as `integer cents`. All timestamps are `timestamptz` in UTC.

RLS is enabled on every trip-scoped table. Policy templates in `ARCHITECTURE.md`.

## Core entities

### organizations
Single row in v1, exists for future-proofing.
```sql
CREATE TABLE organizations (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  super_admin_user_id UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### users
Managed by Supabase Auth (`auth.users`). We have a `user_profiles` table for app-level data.

```sql
CREATE TABLE user_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  ghin_number TEXT,
  default_handicap_index NUMERIC(4,1),  -- -5.0 to 54.0, one decimal
  avatar_url TEXT,
  notification_preference TEXT DEFAULT 'important' CHECK (notification_preference IN ('all', 'important', 'off')),
  sms_disabled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### trips
```sql
CREATE TABLE trips (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  year INTEGER NOT NULL,
  slug TEXT UNIQUE NOT NULL,  -- for invite URLs
  start_date DATE,
  end_date DATE,
  venue TEXT,
  logo_url TEXT,
  team_a_name TEXT DEFAULT 'Blue',
  team_b_name TEXT DEFAULT 'Red',
  team_a_color TEXT DEFAULT '#1E88E5',
  team_b_color TEXT DEFAULT '#DC2626',
  status TEXT NOT NULL DEFAULT 'setup' CHECK (status IN ('setup', 'drafting', 'live', 'archived')),
  team_size INTEGER,
  handicap_freeze_date DATE,
  deposit_amount_cents INTEGER DEFAULT 0,
  venmo_handle TEXT,
  applecash_phone TEXT,
  applecash_email TEXT,
  invite_token TEXT NOT NULL,  -- rotatable
  invite_enabled BOOLEAN DEFAULT TRUE,
  imported_from_trip_id BIGINT REFERENCES trips(id),
  handicap_allowances JSONB NOT NULL DEFAULT '{
    "singles": 1.00,
    "bestball": 0.90,
    "foursomes": 0.50,
    "scramble_2": {"low": 0.35, "high": 0.15},
    "scramble_4": {"positions": [0.25, 0.20, 0.15, 0.10]}
  }'::jsonb,
  notification_settings JSONB NOT NULL DEFAULT '{
    "match_closeout": true,
    "session_completion": true,
    "cup_clinch": true,
    "sms_tier_1": true
  }'::jsonb,
  cup_tie_rule TEXT DEFAULT 'defender_retains' CHECK (cup_tie_rule IN ('defender_retains')),
  defending_team TEXT CHECK (defending_team IN ('A', 'B', NULL)),
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  created_by UUID REFERENCES auth.users(id)
);
```

### trip_memberships
The multi-tenancy junction table.
```sql
CREATE TABLE trip_memberships (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'rejected', 'archived')),
  roles TEXT[] NOT NULL DEFAULT ARRAY['player']::TEXT[],  -- can include: super_admin, trip_admin, captain, player
  team TEXT CHECK (team IN ('A', 'B', NULL)),
  is_captain BOOLEAN DEFAULT FALSE,
  frozen_handicap_index NUMERIC(4,1),
  frozen_at TIMESTAMPTZ,
  handicap_index_source TEXT CHECK (handicap_index_source IN ('ghin', 'manual', 'admin_override')),
  deposit_waived BOOLEAN DEFAULT FALSE,
  deposit_confirmed_at TIMESTAMPTZ,
  deposit_confirmed_by UUID REFERENCES auth.users(id),
  is_new_to_trip BOOLEAN DEFAULT TRUE,  -- 🆕 tag; cleared when carried over from prior year
  joined_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(trip_id, user_id)
);

CREATE INDEX ON trip_memberships(user_id, status);
CREATE INDEX ON trip_memberships(trip_id, status);
```

## Courses & rounds

### courses
Trip-scoped.
```sql
CREATE TABLE courses (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  city TEXT,
  state TEXT,
  par INTEGER NOT NULL DEFAULT 72,
  rating NUMERIC(4,1) NOT NULL,
  slope INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE course_holes (
  id BIGSERIAL PRIMARY KEY,
  course_id BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  hole_number INTEGER NOT NULL CHECK (hole_number BETWEEN 1 AND 18),
  par INTEGER NOT NULL,
  stroke_index INTEGER NOT NULL CHECK (stroke_index BETWEEN 1 AND 18),
  yardage INTEGER,
  UNIQUE(course_id, hole_number),
  UNIQUE(course_id, stroke_index)
);
```

### player_course_handicaps
Computed at trip freeze time, one row per (trip member, course).
```sql
CREATE TABLE player_course_handicaps (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  course_id BIGINT NOT NULL REFERENCES courses(id),
  course_handicap INTEGER NOT NULL,  -- rounded
  course_handicap_unrounded NUMERIC(5,2) NOT NULL,
  computed_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(trip_id, user_id, course_id)
);
```

### sessions
```sql
CREATE TABLE sessions (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  course_id BIGINT NOT NULL REFERENCES courses(id),
  name TEXT NOT NULL,  -- e.g., "Friday Morning"
  session_date DATE NOT NULL,
  start_type TEXT NOT NULL DEFAULT 'sequential' CHECK (start_type IN ('sequential', 'shotgun')),
  start_time TIME,  -- for sequential sessions, first tee time
  lineup_lock_status TEXT NOT NULL DEFAULT 'open' CHECK (lineup_lock_status IN ('open', 'a_locked', 'b_locked', 'locked')),
  holes_played TEXT NOT NULL DEFAULT 'all_18' CHECK (holes_played IN ('all_18', 'front_9', 'back_9')),
  sort_order INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### format_groups
```sql
CREATE TABLE format_groups (
  id BIGSERIAL PRIMARY KEY,
  session_id BIGINT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('best_ball', 'singles', 'foursomes', 'scramble_2', 'scramble_4')),
  holes INTEGER NOT NULL CHECK (holes IN (9, 18)),
  sort_order INTEGER NOT NULL
);
```

### matches
```sql
CREATE TABLE matches (
  id BIGSERIAL PRIMARY KEY,
  format_group_id BIGINT NOT NULL REFERENCES format_groups(id) ON DELETE CASCADE,
  trip_id BIGINT NOT NULL REFERENCES trips(id),  -- denormalized for RLS efficiency
  slot_number INTEGER NOT NULL,
  tee_time TIME,
  shotgun_hole INTEGER,
  point_value NUMERIC(4,2) NOT NULL,
  point_value_is_auto BOOLEAN DEFAULT TRUE,
  scorekeeper_user_id UUID REFERENCES auth.users(id),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'in_progress', 'final', 'conceded')),
  final_state_text TEXT,  -- e.g., "3&2", "1up", "halved"
  points_team_a NUMERIC(4,2),
  points_team_b NUMERIC(4,2),
  locked_by_team_a_at TIMESTAMPTZ,
  locked_by_team_b_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE TABLE match_players (
  id BIGSERIAL PRIMARY KEY,
  match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  team TEXT NOT NULL CHECK (team IN ('A', 'B')),
  slot_position INTEGER NOT NULL,
  UNIQUE(match_id, user_id)
);
```

### stroke_allocations
Precomputed at match lock time. Scoring reads from this, never recomputes live.
```sql
CREATE TABLE stroke_allocations (
  id BIGSERIAL PRIMARY KEY,
  match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id),  -- NULL for team-strokes (foursomes/scramble)
  team TEXT CHECK (team IN ('A', 'B')),
  hole_number INTEGER NOT NULL,
  strokes_received INTEGER NOT NULL DEFAULT 0 CHECK (strokes_received IN (0, 1, 2)),
  playing_handicap INTEGER NOT NULL  -- the PH used for this match for this player/team
);

CREATE INDEX ON stroke_allocations(match_id, user_id);
CREATE INDEX ON stroke_allocations(match_id, team);
```

### hole_scores
```sql
CREATE TABLE hole_scores (
  id BIGSERIAL PRIMARY KEY,
  match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  hole_number INTEGER NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id),  -- individual players record gross
  gross_score INTEGER NOT NULL,
  net_score INTEGER NOT NULL,  -- precomputed from gross - strokes_received
  entered_by UUID NOT NULL REFERENCES auth.users(id),
  entered_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(match_id, user_id, hole_number)
);
```

## Draft

### draft_worksheets
One row per trip.
```sql
CREATE TABLE draft_worksheets (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL UNIQUE REFERENCES trips(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'locked', 'revealed')),
  captain_a_locked_at TIMESTAMPTZ,
  captain_b_locked_at TIMESTAMPTZ,
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### draft_picks
Ordered list of reveals.
```sql
CREATE TABLE draft_picks (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  team TEXT NOT NULL CHECK (team IN ('A', 'B')),
  reveal_order INTEGER NOT NULL,  -- position in queue
  reveal_segment TEXT NOT NULL CHECK (reveal_segment IN ('captain', 'returning', 'new_pick')),
  segment_header TEXT,  -- optional text header shown before this pick
  revealed_at TIMESTAMPTZ,
  UNIQUE(trip_id, user_id),
  UNIQUE(trip_id, reveal_order)
);
```

### hype_videos
```sql
CREATE TABLE hype_videos (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  storage_url TEXT NOT NULL,
  duration_seconds INTEGER,
  uploaded_by UUID REFERENCES auth.users(id),
  uploaded_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(trip_id, user_id)
);
```

### draft_state
Single-row-per-trip state for TV/control panel sync.
```sql
CREATE TABLE draft_state (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL UNIQUE REFERENCES trips(id) ON DELETE CASCADE,
  current_view TEXT NOT NULL DEFAULT 'idle' CHECK (current_view IN ('idle', 'rosters', 'pick_hype_video', 'pick_reveal_card', 'final_board', 'coin_flip', 'round1_matchup_reveal')),
  current_pick_id BIGINT REFERENCES draft_picks(id),
  current_round1_match_id BIGINT REFERENCES matches(id),
  current_round1_slot INTEGER,  -- which slot in the match is being revealed
  round1_first_picker_team TEXT CHECK (round1_first_picker_team IN ('A', 'B', NULL)),
  video_muted BOOLEAN DEFAULT FALSE,
  reveal_hold_seconds INTEGER DEFAULT 6,
  updated_at TIMESTAMPTZ DEFAULT now()
);
```

### round1_blind_picks
Tracks blind-draw picks during the Round 1 reveal show.
```sql
CREATE TABLE round1_blind_picks (
  id BIGSERIAL PRIMARY KEY,
  match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  team TEXT NOT NULL CHECK (team IN ('A', 'B')),
  slot_position INTEGER NOT NULL,
  user_id UUID REFERENCES auth.users(id),  -- NULL until picked
  picked_at TIMESTAMPTZ,
  is_first_picker BOOLEAN NOT NULL,  -- did this team pick first for this match
  UNIQUE(match_id, team, slot_position)
);
```

## Notifications

### announcements
```sql
CREATE TABLE announcements (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  author_user_id UUID REFERENCES auth.users(id),
  kind TEXT NOT NULL CHECK (kind IN ('commissioner', 'captain_team', 'captain_trip', 'match_result', 'session_result', 'cup_clinch', 'system')),
  target_team TEXT CHECK (target_team IN ('A', 'B', NULL)),  -- NULL = trip-wide
  body TEXT NOT NULL,
  urgency TEXT NOT NULL DEFAULT 'normal' CHECK (urgency IN ('normal', 'urgent')),
  pinned BOOLEAN DEFAULT FALSE,
  attachment_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### scheduled_announcements
```sql
CREATE TABLE scheduled_announcements (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES auth.users(id),
  body TEXT NOT NULL,
  urgency TEXT NOT NULL DEFAULT 'normal',
  target_team TEXT,
  scheduled_for TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### announcement_templates
```sql
CREATE TABLE announcement_templates (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT REFERENCES trips(id) ON DELETE CASCADE,  -- NULL = global default
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- Seed with defaults:
INSERT INTO announcement_templates (trip_id, name, body) VALUES
  (NULL, 'Cars leaving in 15 min', 'Heads up — cars are leaving in 15 minutes. Be at the driveway.'),
  (NULL, 'Dinner tonight', 'Dinner tonight at [TIME] at [LOCATION]. Don''t be late.'),
  (NULL, 'Tee time change', 'Tee time change. New details: [DETAILS]'),
  (NULL, 'Weather update', 'Weather update: [DETAILS]. Plan accordingly.'),
  (NULL, 'Last call', 'Last call for [EVENT]. See you there.');
```

### notifications
Delivery log.
```sql
CREATE TABLE notifications (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  tier INTEGER NOT NULL CHECK (tier IN (1, 2, 3)),
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  channels_attempted TEXT[] NOT NULL,  -- e.g., {'in_app', 'push', 'sms'}
  channels_succeeded TEXT[],
  created_at TIMESTAMPTZ DEFAULT now(),
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ
);
```

## Chat

### chat_channels
```sql
CREATE TABLE chat_channels (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('main', 'team_a', 'team_b')),
  UNIQUE(trip_id, kind)
);

CREATE TABLE chat_messages (
  id BIGSERIAL PRIMARY KEY,
  channel_id BIGINT NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  trip_id BIGINT NOT NULL REFERENCES trips(id),  -- denormalized for RLS
  user_id UUID NOT NULL REFERENCES auth.users(id),
  body TEXT,
  attachment_url TEXT,
  gif_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  CHECK (body IS NOT NULL OR attachment_url IS NOT NULL OR gif_url IS NOT NULL)
);

CREATE TABLE chat_reactions (
  id BIGSERIAL PRIMARY KEY,
  message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  emoji TEXT NOT NULL,
  UNIQUE(message_id, user_id, emoji)
);
```

## Files

```sql
CREATE TABLE file_categories (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE files (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  category_id BIGINT REFERENCES file_categories(id),
  name TEXT NOT NULL,
  storage_url TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  uploaded_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);
```

## Agenda & Carpool

```sql
CREATE TABLE agenda_items (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_date DATE NOT NULL,
  start_time TIMETZ,
  end_time TIMETZ,
  title TEXT NOT NULL,
  location_text TEXT,
  location_lat NUMERIC(9,6),
  location_lng NUMERIC(9,6),
  notes TEXT,
  category TEXT CHECK (category IN ('travel', 'meal', 'play', 'misc')),
  type TEXT NOT NULL DEFAULT 'event' CHECK (type IN ('event', 'carpool')),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE carpools (
  id BIGSERIAL PRIMARY KEY,
  agenda_item_id BIGINT NOT NULL UNIQUE REFERENCES agenda_items(id) ON DELETE CASCADE,
  trip_id BIGINT NOT NULL REFERENCES trips(id),
  driver_user_id UUID NOT NULL REFERENCES auth.users(id),
  capacity INTEGER NOT NULL,
  from_location TEXT,
  to_location TEXT
);

CREATE TABLE carpool_passengers (
  id BIGSERIAL PRIMARY KEY,
  carpool_id BIGINT NOT NULL REFERENCES carpools(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'assigned')),
  claimed_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(carpool_id, user_id)
);
```

## Balances

```sql
CREATE TABLE balance_line_items (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,  -- always positive
  type TEXT NOT NULL CHECK (type IN ('debit', 'credit')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid')),
  paid_at TIMESTAMPTZ,
  paid_by UUID REFERENCES auth.users(id),  -- admin who confirmed
  rolled_forward_from_trip_id BIGINT REFERENCES trips(id),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX ON balance_line_items(trip_id, user_id, status);

CREATE TABLE payment_reminders (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  sent_by UUID NOT NULL REFERENCES auth.users(id),
  sent_to_user_ids UUID[] NOT NULL,
  message_body TEXT NOT NULL,
  sent_at TIMESTAMPTZ DEFAULT now()
);
```

## Auth & invites

```sql
CREATE TABLE pending_signups (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  phone TEXT NOT NULL,
  name TEXT NOT NULL,
  ghin_number TEXT,
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'awaiting_review' CHECK (status IN ('awaiting_review', 'approved', 'rejected')),
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(trip_id, user_id)
);
```

## Push subscriptions

```sql
CREATE TABLE push_subscriptions (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(endpoint)
);
```

## Audit log

```sql
CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  trip_id BIGINT REFERENCES trips(id),
  actor_user_id UUID REFERENCES auth.users(id),
  action TEXT NOT NULL,  -- e.g., 'handicap_override', 'lineup_lock', 'balance_marked_paid'
  target_entity_type TEXT,
  target_entity_id TEXT,
  before_json JSONB,
  after_json JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX ON audit_log(trip_id, created_at DESC);
CREATE INDEX ON audit_log(actor_user_id, created_at DESC);
```

## Materialized views

### leaderboard_state
Recomputed on match state changes.
```sql
CREATE MATERIALIZED VIEW leaderboard_state AS
SELECT
  t.id AS trip_id,
  COALESCE(SUM(m.points_team_a), 0) AS team_a_score,
  COALESCE(SUM(m.points_team_b), 0) AS team_b_score,
  COUNT(m.id) FILTER (WHERE m.state IN ('final', 'conceded')) AS matches_complete,
  COUNT(m.id) AS matches_total,
  COALESCE(SUM(m.point_value), 0) AS total_possible_points
FROM trips t
LEFT JOIN sessions s ON s.trip_id = t.id
LEFT JOIN format_groups fg ON fg.session_id = s.id
LEFT JOIN matches m ON m.format_group_id = fg.id
GROUP BY t.id;

CREATE UNIQUE INDEX ON leaderboard_state(trip_id);
```

## RLS policies (must be applied to every trip-scoped table)

Every table with `trip_id` needs RLS enabled and policies per operation. See `ARCHITECTURE.md` for the policy template.

Special cases:
- `pending_signups`: users can only see/write their own row; admins can see all in their trip
- `user_profiles`: users can only edit their own profile; other profiles are read-visible to trip co-members only
- `audit_log`: read-only, admins see everything in their trip, users see only their own actions
- `push_subscriptions`: users manage their own only

## Constraints & triggers to implement

1. **Stroke allocation recompute trigger** — when a match is locked, fire Edge Function to populate `stroke_allocations`
2. **Net score computation trigger** — when a `hole_scores` row is inserted/updated, compute `net_score = gross - strokes_received`
3. **Match state recompute** — when a `hole_scores` row changes, recompute match state (up/down/even, detect closeout)
4. **Leaderboard refresh** — when a match becomes final, refresh `leaderboard_state` materialized view
5. **Cup clinch detection** — after leaderboard refresh, check if either team has clinched; if so, fire cup_clinch announcement
6. **Deposit confirmation** — when `trip_memberships.deposit_confirmed_at` is set, flip status to 'active', create Active announcement
7. **Balance rollover** — on trip creation with `imported_from_trip_id`, carry forward unpaid `balance_line_items` from source trip

## Migrations

Use Supabase CLI migrations checked into repo under `supabase/migrations/`. Each migration is idempotent and reversible. Seed data (announcement templates) in `supabase/seed.sql`.
