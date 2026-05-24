export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      agenda_items: {
        Row: {
          category: string | null
          created_at: string | null
          day_date: string
          end_time: string | null
          id: number
          location_lat: number | null
          location_lng: number | null
          location_text: string | null
          notes: string | null
          start_time: string | null
          title: string
          trip_id: number
          type: string
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          day_date: string
          end_time?: string | null
          id?: number
          location_lat?: number | null
          location_lng?: number | null
          location_text?: string | null
          notes?: string | null
          start_time?: string | null
          title: string
          trip_id: number
          type?: string
        }
        Update: {
          category?: string | null
          created_at?: string | null
          day_date?: string
          end_time?: string | null
          id?: number
          location_lat?: number | null
          location_lng?: number | null
          location_text?: string | null
          notes?: string | null
          start_time?: string | null
          title?: string
          trip_id?: number
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "agenda_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_templates: {
        Row: {
          body: string
          id: number
          name: string
          sort_order: number
          trip_id: number | null
        }
        Insert: {
          body: string
          id?: number
          name: string
          sort_order?: number
          trip_id?: number | null
        }
        Update: {
          body?: string
          id?: number
          name?: string
          sort_order?: number
          trip_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "announcement_templates_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          attachment_url: string | null
          author_user_id: string | null
          body: string
          created_at: string | null
          id: number
          kind: string
          pinned: boolean | null
          target_team: string | null
          trip_id: number
          urgency: string
        }
        Insert: {
          attachment_url?: string | null
          author_user_id?: string | null
          body: string
          created_at?: string | null
          id?: number
          kind: string
          pinned?: boolean | null
          target_team?: string | null
          trip_id: number
          urgency?: string
        }
        Update: {
          attachment_url?: string | null
          author_user_id?: string | null
          body?: string
          created_at?: string | null
          id?: number
          kind?: string
          pinned?: boolean | null
          target_team?: string | null
          trip_id?: number
          urgency?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_user_id: string | null
          after_json: Json | null
          before_json: Json | null
          created_at: string
          id: number
          target_entity_id: string | null
          target_entity_type: string | null
          trip_id: number | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          after_json?: Json | null
          before_json?: Json | null
          created_at?: string
          id?: number
          target_entity_id?: string | null
          target_entity_type?: string | null
          trip_id?: number | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          after_json?: Json | null
          before_json?: Json | null
          created_at?: string
          id?: number
          target_entity_id?: string | null
          target_entity_type?: string | null
          trip_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      balance_line_items: {
        Row: {
          amount_cents: number
          created_at: string | null
          created_by: string | null
          description: string
          id: number
          paid_at: string | null
          paid_by: string | null
          rolled_forward_from_trip_id: number | null
          status: string
          trip_id: number
          type: string
          user_id: string
        }
        Insert: {
          amount_cents: number
          created_at?: string | null
          created_by?: string | null
          description: string
          id?: number
          paid_at?: string | null
          paid_by?: string | null
          rolled_forward_from_trip_id?: number | null
          status?: string
          trip_id: number
          type: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string | null
          created_by?: string | null
          description?: string
          id?: number
          paid_at?: string | null
          paid_by?: string | null
          rolled_forward_from_trip_id?: number | null
          status?: string
          trip_id?: number
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "balance_line_items_rolled_forward_from_trip_id_fkey"
            columns: ["rolled_forward_from_trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "balance_line_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      carpool_passengers: {
        Row: {
          carpool_id: number
          claimed_at: string | null
          id: number
          status: string
          user_id: string
        }
        Insert: {
          carpool_id: number
          claimed_at?: string | null
          id?: number
          status?: string
          user_id: string
        }
        Update: {
          carpool_id?: number
          claimed_at?: string | null
          id?: number
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "carpool_passengers_carpool_id_fkey"
            columns: ["carpool_id"]
            isOneToOne: false
            referencedRelation: "carpools"
            referencedColumns: ["id"]
          },
        ]
      }
      carpools: {
        Row: {
          agenda_item_id: number
          capacity: number
          driver_user_id: string
          from_location: string | null
          id: number
          to_location: string | null
          trip_id: number
        }
        Insert: {
          agenda_item_id: number
          capacity: number
          driver_user_id: string
          from_location?: string | null
          id?: number
          to_location?: string | null
          trip_id: number
        }
        Update: {
          agenda_item_id?: number
          capacity?: number
          driver_user_id?: string
          from_location?: string | null
          id?: number
          to_location?: string | null
          trip_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "carpools_agenda_item_id_fkey"
            columns: ["agenda_item_id"]
            isOneToOne: true
            referencedRelation: "agenda_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carpools_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_channels: {
        Row: {
          id: number
          kind: string
          trip_id: number
        }
        Insert: {
          id?: number
          kind: string
          trip_id: number
        }
        Update: {
          id?: number
          kind?: string
          trip_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "chat_channels_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          attachment_url: string | null
          body: string | null
          channel_id: number
          created_at: string | null
          gif_url: string | null
          id: number
          trip_id: number
          user_id: string
        }
        Insert: {
          attachment_url?: string | null
          body?: string | null
          channel_id: number
          created_at?: string | null
          gif_url?: string | null
          id?: number
          trip_id: number
          user_id: string
        }
        Update: {
          attachment_url?: string | null
          body?: string | null
          channel_id?: number
          created_at?: string | null
          gif_url?: string | null
          id?: number
          trip_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_reactions: {
        Row: {
          emoji: string
          id: number
          message_id: number
          user_id: string
        }
        Insert: {
          emoji: string
          id?: number
          message_id: number
          user_id: string
        }
        Update: {
          emoji?: string
          id?: number
          message_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      course_holes: {
        Row: {
          course_id: number
          hole_number: number
          id: number
          par: number
          stroke_index: number
          yardage: number | null
        }
        Insert: {
          course_id: number
          hole_number: number
          id?: number
          par: number
          stroke_index: number
          yardage?: number | null
        }
        Update: {
          course_id?: number
          hole_number?: number
          id?: number
          par?: number
          stroke_index?: number
          yardage?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "course_holes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          city: string | null
          created_at: string | null
          id: number
          name: string
          par: number
          rating: number
          slope: number
          state: string | null
          trip_id: number
        }
        Insert: {
          city?: string | null
          created_at?: string | null
          id?: number
          name: string
          par?: number
          rating: number
          slope: number
          state?: string | null
          trip_id: number
        }
        Update: {
          city?: string | null
          created_at?: string | null
          id?: number
          name?: string
          par?: number
          rating?: number
          slope?: number
          state?: string | null
          trip_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "courses_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      draft_picks: {
        Row: {
          id: number
          reveal_order: number
          reveal_segment: string
          revealed_at: string | null
          segment_header: string | null
          team: string
          trip_id: number
          user_id: string
        }
        Insert: {
          id?: number
          reveal_order: number
          reveal_segment: string
          revealed_at?: string | null
          segment_header?: string | null
          team: string
          trip_id: number
          user_id: string
        }
        Update: {
          id?: number
          reveal_order?: number
          reveal_segment?: string
          revealed_at?: string | null
          segment_header?: string | null
          team?: string
          trip_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "draft_picks_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      draft_state: {
        Row: {
          current_pick_id: number | null
          current_round1_match_id: number | null
          current_round1_slot: number | null
          current_view: string
          id: number
          reveal_hold_seconds: number | null
          round1_first_picker_team: string | null
          trip_id: number
          updated_at: string | null
          video_muted: boolean | null
        }
        Insert: {
          current_pick_id?: number | null
          current_round1_match_id?: number | null
          current_round1_slot?: number | null
          current_view?: string
          id?: number
          reveal_hold_seconds?: number | null
          round1_first_picker_team?: string | null
          trip_id: number
          updated_at?: string | null
          video_muted?: boolean | null
        }
        Update: {
          current_pick_id?: number | null
          current_round1_match_id?: number | null
          current_round1_slot?: number | null
          current_view?: string
          id?: number
          reveal_hold_seconds?: number | null
          round1_first_picker_team?: string | null
          trip_id?: number
          updated_at?: string | null
          video_muted?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "draft_state_current_pick_id_fkey"
            columns: ["current_pick_id"]
            isOneToOne: false
            referencedRelation: "draft_picks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "draft_state_current_round1_match_id_fkey"
            columns: ["current_round1_match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "draft_state_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: true
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      draft_worksheets: {
        Row: {
          captain_a_locked_at: string | null
          captain_b_locked_at: string | null
          created_at: string | null
          id: number
          locked_at: string | null
          status: string
          trip_id: number
        }
        Insert: {
          captain_a_locked_at?: string | null
          captain_b_locked_at?: string | null
          created_at?: string | null
          id?: number
          locked_at?: string | null
          status?: string
          trip_id: number
        }
        Update: {
          captain_a_locked_at?: string | null
          captain_b_locked_at?: string | null
          created_at?: string | null
          id?: number
          locked_at?: string | null
          status?: string
          trip_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "draft_worksheets_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: true
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      file_categories: {
        Row: {
          id: number
          name: string
          sort_order: number
          trip_id: number
        }
        Insert: {
          id?: number
          name: string
          sort_order?: number
          trip_id: number
        }
        Update: {
          id?: number
          name?: string
          sort_order?: number
          trip_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "file_categories_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      files: {
        Row: {
          category_id: number | null
          content_type: string
          created_at: string | null
          id: number
          name: string
          size_bytes: number
          storage_url: string
          trip_id: number
          uploaded_by: string
        }
        Insert: {
          category_id?: number | null
          content_type: string
          created_at?: string | null
          id?: number
          name: string
          size_bytes: number
          storage_url: string
          trip_id: number
          uploaded_by: string
        }
        Update: {
          category_id?: number | null
          content_type?: string
          created_at?: string | null
          id?: number
          name?: string
          size_bytes?: number
          storage_url?: string
          trip_id?: number
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "files_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "file_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      format_groups: {
        Row: {
          format: string
          holes: number
          id: number
          session_id: number
          sort_order: number
        }
        Insert: {
          format: string
          holes: number
          id?: number
          session_id: number
          sort_order: number
        }
        Update: {
          format?: string
          holes?: number
          id?: number
          session_id?: number
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "format_groups_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      hole_scores: {
        Row: {
          entered_at: string | null
          entered_by: string
          gross_score: number
          hole_number: number
          id: number
          match_id: number
          net_score: number
          updated_at: string | null
          user_id: string
        }
        Insert: {
          entered_at?: string | null
          entered_by: string
          gross_score: number
          hole_number: number
          id?: number
          match_id: number
          net_score: number
          updated_at?: string | null
          user_id: string
        }
        Update: {
          entered_at?: string | null
          entered_by?: string
          gross_score?: number
          hole_number?: number
          id?: number
          match_id?: number
          net_score?: number
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hole_scores_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      hype_videos: {
        Row: {
          duration_seconds: number | null
          id: number
          storage_url: string
          trip_id: number
          uploaded_at: string | null
          uploaded_by: string | null
          user_id: string
        }
        Insert: {
          duration_seconds?: number | null
          id?: number
          storage_url: string
          trip_id: number
          uploaded_at?: string | null
          uploaded_by?: string | null
          user_id: string
        }
        Update: {
          duration_seconds?: number | null
          id?: number
          storage_url?: string
          trip_id?: number
          uploaded_at?: string | null
          uploaded_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hype_videos_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      match_players: {
        Row: {
          id: number
          match_id: number
          slot_position: number
          team: string
          user_id: string
        }
        Insert: {
          id?: number
          match_id: number
          slot_position: number
          team: string
          user_id: string
        }
        Update: {
          id?: number
          match_id?: number
          slot_position?: number
          team?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_players_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          completed_at: string | null
          final_state_text: string | null
          format_group_id: number
          id: number
          locked_by_team_a_at: string | null
          locked_by_team_b_at: string | null
          point_value: number
          point_value_is_auto: boolean | null
          points_team_a: number | null
          points_team_b: number | null
          scorekeeper_user_id: string | null
          shotgun_hole: number | null
          slot_number: number
          state: string
          tee_time: string | null
          trip_id: number
        }
        Insert: {
          completed_at?: string | null
          final_state_text?: string | null
          format_group_id: number
          id?: number
          locked_by_team_a_at?: string | null
          locked_by_team_b_at?: string | null
          point_value: number
          point_value_is_auto?: boolean | null
          points_team_a?: number | null
          points_team_b?: number | null
          scorekeeper_user_id?: string | null
          shotgun_hole?: number | null
          slot_number: number
          state?: string
          tee_time?: string | null
          trip_id: number
        }
        Update: {
          completed_at?: string | null
          final_state_text?: string | null
          format_group_id?: number
          id?: number
          locked_by_team_a_at?: string | null
          locked_by_team_b_at?: string | null
          point_value?: number
          point_value_is_auto?: boolean | null
          points_team_a?: number | null
          points_team_b?: number | null
          scorekeeper_user_id?: string | null
          shotgun_hole?: number | null
          slot_number?: number
          state?: string
          tee_time?: string | null
          trip_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "matches_format_group_id_fkey"
            columns: ["format_group_id"]
            isOneToOne: false
            referencedRelation: "format_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          channels_attempted: string[]
          channels_succeeded: string[] | null
          created_at: string | null
          delivered_at: string | null
          event_type: string
          id: number
          payload: Json
          read_at: string | null
          tier: number
          trip_id: number
          user_id: string
        }
        Insert: {
          channels_attempted?: string[]
          channels_succeeded?: string[] | null
          created_at?: string | null
          delivered_at?: string | null
          event_type: string
          id?: number
          payload?: Json
          read_at?: string | null
          tier: number
          trip_id: number
          user_id: string
        }
        Update: {
          channels_attempted?: string[]
          channels_succeeded?: string[] | null
          created_at?: string | null
          delivered_at?: string | null
          event_type?: string
          id?: number
          payload?: Json
          read_at?: string | null
          tier?: number
          trip_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: number
          name: string
          super_admin_user_id: string
        }
        Insert: {
          created_at?: string
          id?: number
          name: string
          super_admin_user_id: string
        }
        Update: {
          created_at?: string
          id?: number
          name?: string
          super_admin_user_id?: string
        }
        Relationships: []
      }
      payment_reminders: {
        Row: {
          id: number
          message_body: string
          sent_at: string | null
          sent_by: string
          sent_to_user_ids: string[]
          trip_id: number
        }
        Insert: {
          id?: number
          message_body: string
          sent_at?: string | null
          sent_by: string
          sent_to_user_ids: string[]
          trip_id: number
        }
        Update: {
          id?: number
          message_body?: string
          sent_at?: string | null
          sent_by?: string
          sent_to_user_ids?: string[]
          trip_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_reminders_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_signups: {
        Row: {
          created_at: string
          ghin_number: string | null
          id: number
          name: string
          phone: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          trip_id: number
          user_id: string
        }
        Insert: {
          created_at?: string
          ghin_number?: string | null
          id?: number
          name: string
          phone: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          trip_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          ghin_number?: string | null
          id?: number
          name?: string
          phone?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          trip_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_signups_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      player_course_handicaps: {
        Row: {
          computed_at: string | null
          course_handicap: number
          course_handicap_unrounded: number
          course_id: number
          id: number
          trip_id: number
          user_id: string
        }
        Insert: {
          computed_at?: string | null
          course_handicap: number
          course_handicap_unrounded: number
          course_id: number
          id?: number
          trip_id: number
          user_id: string
        }
        Update: {
          computed_at?: string | null
          course_handicap?: number
          course_handicap_unrounded?: number
          course_id?: number
          id?: number
          trip_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_course_handicaps_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_course_handicaps_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth_key: string
          created_at: string | null
          endpoint: string
          id: number
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth_key: string
          created_at?: string | null
          endpoint: string
          id?: number
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth_key?: string
          created_at?: string | null
          endpoint?: string
          id?: number
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      round1_blind_picks: {
        Row: {
          id: number
          is_first_picker: boolean
          match_id: number
          picked_at: string | null
          slot_position: number
          team: string
          user_id: string | null
        }
        Insert: {
          id?: number
          is_first_picker: boolean
          match_id: number
          picked_at?: string | null
          slot_position: number
          team: string
          user_id?: string | null
        }
        Update: {
          id?: number
          is_first_picker?: boolean
          match_id?: number
          picked_at?: string | null
          slot_position?: number
          team?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "round1_blind_picks_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_announcements: {
        Row: {
          author_user_id: string
          body: string
          cancelled_at: string | null
          created_at: string | null
          id: number
          scheduled_for: string
          sent_at: string | null
          target_team: string | null
          trip_id: number
          urgency: string
        }
        Insert: {
          author_user_id: string
          body: string
          cancelled_at?: string | null
          created_at?: string | null
          id?: number
          scheduled_for: string
          sent_at?: string | null
          target_team?: string | null
          trip_id: number
          urgency?: string
        }
        Update: {
          author_user_id?: string
          body?: string
          cancelled_at?: string | null
          created_at?: string | null
          id?: number
          scheduled_for?: string
          sent_at?: string | null
          target_team?: string | null
          trip_id?: number
          urgency?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_announcements_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          course_id: number
          created_at: string | null
          holes_played: string
          id: number
          lineup_lock_status: string
          name: string
          session_date: string
          sort_order: number
          start_time: string | null
          start_type: string
          trip_id: number
        }
        Insert: {
          course_id: number
          created_at?: string | null
          holes_played?: string
          id?: number
          lineup_lock_status?: string
          name: string
          session_date: string
          sort_order: number
          start_time?: string | null
          start_type?: string
          trip_id: number
        }
        Update: {
          course_id?: number
          created_at?: string | null
          holes_played?: string
          id?: number
          lineup_lock_status?: string
          name?: string
          session_date?: string
          sort_order?: number
          start_time?: string | null
          start_type?: string
          trip_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      stroke_allocations: {
        Row: {
          hole_number: number
          id: number
          match_id: number
          playing_handicap: number
          strokes_received: number
          team: string | null
          user_id: string | null
        }
        Insert: {
          hole_number: number
          id?: number
          match_id: number
          playing_handicap: number
          strokes_received?: number
          team?: string | null
          user_id?: string | null
        }
        Update: {
          hole_number?: number
          id?: number
          match_id?: number
          playing_handicap?: number
          strokes_received?: number
          team?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stroke_allocations_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_memberships: {
        Row: {
          deposit_confirmed_at: string | null
          deposit_confirmed_by: string | null
          deposit_waived: boolean
          frozen_at: string | null
          frozen_handicap_index: number | null
          handicap_index_source: string | null
          id: number
          is_captain: boolean
          is_new_to_trip: boolean
          joined_at: string
          roles: string[]
          status: string
          team: string | null
          trip_id: number
          user_id: string
        }
        Insert: {
          deposit_confirmed_at?: string | null
          deposit_confirmed_by?: string | null
          deposit_waived?: boolean
          frozen_at?: string | null
          frozen_handicap_index?: number | null
          handicap_index_source?: string | null
          id?: number
          is_captain?: boolean
          is_new_to_trip?: boolean
          joined_at?: string
          roles?: string[]
          status?: string
          team?: string | null
          trip_id: number
          user_id: string
        }
        Update: {
          deposit_confirmed_at?: string | null
          deposit_confirmed_by?: string | null
          deposit_waived?: boolean
          frozen_at?: string | null
          frozen_handicap_index?: number | null
          handicap_index_source?: string | null
          id?: number
          is_captain?: boolean
          is_new_to_trip?: boolean
          joined_at?: string
          roles?: string[]
          status?: string
          team?: string | null
          trip_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_memberships_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          applecash_email: string | null
          applecash_phone: string | null
          created_at: string
          created_by: string | null
          cup_tie_rule: string
          defending_team: string | null
          deposit_amount_cents: number
          end_date: string | null
          ended_at: string | null
          handicap_allowances: Json
          handicap_freeze_date: string | null
          id: number
          imported_from_trip_id: number | null
          invite_enabled: boolean
          invite_token: string
          logo_url: string | null
          name: string
          notification_settings: Json
          org_id: number
          slug: string
          start_date: string | null
          status: string
          team_a_color: string
          team_a_name: string
          team_b_color: string
          team_b_name: string
          team_size: number | null
          venmo_handle: string | null
          venue: string | null
          year: number
        }
        Insert: {
          applecash_email?: string | null
          applecash_phone?: string | null
          created_at?: string
          created_by?: string | null
          cup_tie_rule?: string
          defending_team?: string | null
          deposit_amount_cents?: number
          end_date?: string | null
          ended_at?: string | null
          handicap_allowances?: Json
          handicap_freeze_date?: string | null
          id?: number
          imported_from_trip_id?: number | null
          invite_enabled?: boolean
          invite_token: string
          logo_url?: string | null
          name: string
          notification_settings?: Json
          org_id: number
          slug: string
          start_date?: string | null
          status?: string
          team_a_color?: string
          team_a_name?: string
          team_b_color?: string
          team_b_name?: string
          team_size?: number | null
          venmo_handle?: string | null
          venue?: string | null
          year: number
        }
        Update: {
          applecash_email?: string | null
          applecash_phone?: string | null
          created_at?: string
          created_by?: string | null
          cup_tie_rule?: string
          defending_team?: string | null
          deposit_amount_cents?: number
          end_date?: string | null
          ended_at?: string | null
          handicap_allowances?: Json
          handicap_freeze_date?: string | null
          id?: number
          imported_from_trip_id?: number | null
          invite_enabled?: boolean
          invite_token?: string
          logo_url?: string | null
          name?: string
          notification_settings?: Json
          org_id?: number
          slug?: string
          start_date?: string | null
          status?: string
          team_a_color?: string
          team_a_name?: string
          team_b_color?: string
          team_b_name?: string
          team_size?: number | null
          venmo_handle?: string | null
          venue?: string | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "trips_imported_from_trip_id_fkey"
            columns: ["imported_from_trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trips_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          default_handicap_index: number | null
          ghin_number: string | null
          name: string
          notification_preference: string
          phone: string
          sms_disabled: boolean
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          default_handicap_index?: number | null
          ghin_number?: string | null
          name: string
          notification_preference?: string
          phone: string
          sms_disabled?: boolean
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          default_handicap_index?: number | null
          ghin_number?: string | null
          name?: string
          notification_preference?: string
          phone?: string
          sms_disabled?: boolean
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_post_to_channel: { Args: { p_channel_id: number }; Returns: boolean }
      get_message_trip_id: { Args: { p_message_id: number }; Returns: number }
      is_scorekeeper_or_admin_via_match: {
        Args: { p_match_id: number }
        Returns: boolean
      }
      is_super_admin_for_trip: { Args: { p_trip_id: number }; Returns: boolean }
      is_trip_admin: { Args: { p_trip_id: number }; Returns: boolean }
      is_trip_admin_via_carpool: {
        Args: { p_carpool_id: number }
        Returns: boolean
      }
      is_trip_admin_via_course: {
        Args: { p_course_id: number }
        Returns: boolean
      }
      is_trip_admin_via_match: {
        Args: { p_match_id: number }
        Returns: boolean
      }
      is_trip_admin_via_session: {
        Args: { p_session_id: number }
        Returns: boolean
      }
      is_trip_member: { Args: { p_trip_id: number }; Returns: boolean }
      is_trip_member_via_carpool: {
        Args: { p_carpool_id: number }
        Returns: boolean
      }
      is_trip_member_via_channel: {
        Args: { p_channel_id: number }
        Returns: boolean
      }
      is_trip_member_via_course: {
        Args: { p_course_id: number }
        Returns: boolean
      }
      is_trip_member_via_match: {
        Args: { p_match_id: number }
        Returns: boolean
      }
      is_trip_member_via_message: {
        Args: { p_message_id: number }
        Returns: boolean
      }
      is_trip_member_via_session: {
        Args: { p_session_id: number }
        Returns: boolean
      }
      is_trip_org_super_admin: { Args: { p_org_id: number }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
