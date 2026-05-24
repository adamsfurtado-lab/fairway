// Row types and domain enums for use across the app.
// Row types are derived from the generated Database type so they stay in sync
// automatically after each `npx supabase gen types typescript` run.

export type { Database, Json } from './types.gen';
import type { Database } from './types.gen';

// ── Domain enums ────────────────────────────────────────────────────────────
// These are text columns with CHECK constraints — supabase gen types doesn't
// infer them as union literals, so we define them here.

export type TripStatus = 'setup' | 'drafting' | 'live' | 'archived';
export type MembershipStatus = 'pending' | 'active' | 'rejected' | 'archived';
export type MembershipRole = 'super_admin' | 'trip_admin' | 'captain' | 'player';
export type TeamId = 'A' | 'B';
export type NotificationPreference = 'all' | 'important' | 'off';
export type PendingSignupStatus = 'awaiting_review' | 'approved' | 'rejected';
export type HandicapSource = 'ghin' | 'manual' | 'admin_override';

// ── Row types ────────────────────────────────────────────────────────────────
// Derived from the generated Database shape — no manual maintenance needed.

export type OrganizationRow         = Database['public']['Tables']['organizations']['Row'];
export type UserProfileRow          = Database['public']['Tables']['user_profiles']['Row'];
export type TripRow                 = Database['public']['Tables']['trips']['Row'];
export type TripMembershipRow       = Database['public']['Tables']['trip_memberships']['Row'];
export type PendingSignupRow        = Database['public']['Tables']['pending_signups']['Row'];
export type AuditLogRow             = Database['public']['Tables']['audit_log']['Row'];
export type AnnouncementTemplateRow = Database['public']['Tables']['announcement_templates']['Row'];
export type CourseRow               = Database['public']['Tables']['courses']['Row'];
export type CourseHoleRow           = Database['public']['Tables']['course_holes']['Row'];
export type PlayerCourseHandicapRow = Database['public']['Tables']['player_course_handicaps']['Row'];
export type DraftWorksheetRow       = Database['public']['Tables']['draft_worksheets']['Row'];
export type DraftPickRow            = Database['public']['Tables']['draft_picks']['Row'];
export type DraftStateRow           = Database['public']['Tables']['draft_state']['Row'];
export type HypeVideoRow            = Database['public']['Tables']['hype_videos']['Row'];
export type SessionRow              = Database['public']['Tables']['sessions']['Row'];
export type FormatGroupRow          = Database['public']['Tables']['format_groups']['Row'];
export type MatchRow                = Database['public']['Tables']['matches']['Row'];
export type MatchPlayerRow          = Database['public']['Tables']['match_players']['Row'];
export type StrokeAllocationRow     = Database['public']['Tables']['stroke_allocations']['Row'];
export type AgendaItemRow           = Database['public']['Tables']['agenda_items']['Row'];
export type CarpoolRow              = Database['public']['Tables']['carpools']['Row'];
export type CarpoolPassengerRow     = Database['public']['Tables']['carpool_passengers']['Row'];
export type HoleScoreRow            = Database['public']['Tables']['hole_scores']['Row'];
export type AnnouncementRow          = Database['public']['Tables']['announcements']['Row'];
export type ScheduledAnnouncementRow = Database['public']['Tables']['scheduled_announcements']['Row'];
export type PushSubscriptionRow      = Database['public']['Tables']['push_subscriptions']['Row'];
export type NotificationRow          = Database['public']['Tables']['notifications']['Row'];
export type ChatChannelRow           = Database['public']['Tables']['chat_channels']['Row'];
export type ChatMessageRow           = Database['public']['Tables']['chat_messages']['Row'];
export type ChatReactionRow          = Database['public']['Tables']['chat_reactions']['Row'];
export type FileCategoryRow          = Database['public']['Tables']['file_categories']['Row'];
export type FileRow                  = Database['public']['Tables']['files']['Row'];
export type BalanceLineItemRow       = Database['public']['Tables']['balance_line_items']['Row'];
export type PaymentReminderRow       = Database['public']['Tables']['payment_reminders']['Row'];
