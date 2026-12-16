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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      classroom_teams: {
        Row: {
          access_hash: string
          activity3_answers: NonNullable<Json>
          activity3_completed_at: string | null
          activity3_step: number
          answers: NonNullable<Json>
          classroom_id: string
          goal_answers: NonNullable<Json>
          goal_completed_at: string | null
          goal_revision: number
          goal_step: number
          goal_timings: NonNullable<Json>
          id: string
          number: number
          photo_answers: NonNullable<Json>
          photo_completed_at: string | null
          photo_step: number
          practice_answers: NonNullable<Json>
          practice_completed_at: string | null
          practice_revision: number
          practice_step: number
          practice_timings: NonNullable<Json>
          quiz_answers: NonNullable<Json>
          quiz_completed_at: string | null
          quiz_revision: number
          quiz_step: number
          quiz_timings: NonNullable<Json>
          step: number
          submitted_at: string | null
          timings: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          access_hash: string
          activity3_answers?: NonNullable<Json>
          activity3_completed_at?: string | null
          activity3_step?: number
          answers?: NonNullable<Json>
          classroom_id: string
          goal_answers?: NonNullable<Json>
          goal_completed_at?: string | null
          goal_revision?: number
          goal_step?: number
          goal_timings?: NonNullable<Json>
          id?: string
          number: number
          photo_answers?: NonNullable<Json>
          photo_completed_at?: string | null
          photo_step?: number
          practice_answers?: NonNullable<Json>
          practice_completed_at?: string | null
          practice_revision?: number
          practice_step?: number
          practice_timings?: NonNullable<Json>
          quiz_answers?: NonNullable<Json>
          quiz_completed_at?: string | null
          quiz_revision?: number
          quiz_step?: number
          quiz_timings?: NonNullable<Json>
          step?: number
          submitted_at?: string | null
          timings?: NonNullable<Json>
        }
        Update: {
          access_hash?: string
          activity3_answers?: NonNullable<Json>
          activity3_completed_at?: string | null
          activity3_step?: number
          answers?: NonNullable<Json>
          classroom_id?: string
          goal_answers?: NonNullable<Json>
          goal_completed_at?: string | null
          goal_revision?: number
          goal_step?: number
          goal_timings?: NonNullable<Json>
          id?: string
          number?: number
          photo_answers?: NonNullable<Json>
          photo_completed_at?: string | null
          photo_step?: number
          practice_answers?: NonNullable<Json>
          practice_completed_at?: string | null
          practice_revision?: number
          practice_step?: number
          practice_timings?: NonNullable<Json>
          quiz_answers?: NonNullable<Json>
          quiz_completed_at?: string | null
          quiz_revision?: number
          quiz_step?: number
          quiz_timings?: NonNullable<Json>
          step?: number
          submitted_at?: string | null
          timings?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "classroom_teams_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
      classrooms: {
        Row: {
          activity1_answers_visible: boolean
          activity2_started_at: string | null
          activity3_answers_visible: boolean
          activity3_started_at: string | null
          answers_visible: boolean
          closed: boolean
          code: string
          correct_visible: boolean
          created_at: string
          current_activity: number
          current_step: number
          id: string
          lesson_content: NonNullable<Json>
          lesson_key: string
          lesson_mode: string
          lesson_title: string
          owner_id: string
          photo_answers_visible: boolean
          photo_started_at: string | null
          practice1_answers_visible: boolean
          practice1_started_at: string | null
          presentation_review: boolean
          presentation_step: number
          quiz_answers_visible: boolean
          quiz_started_at: string | null
          started_at: string | null
          team_count: number
          title: string
        }
        ComputedFields: never
        Insert: {
          activity1_answers_visible?: boolean
          activity2_started_at?: string | null
          activity3_answers_visible?: boolean
          activity3_started_at?: string | null
          answers_visible?: boolean
          closed?: boolean
          code: string
          correct_visible?: boolean
          created_at?: string
          current_activity?: number
          current_step?: number
          id?: string
          lesson_content?: NonNullable<Json>
          lesson_key?: string
          lesson_mode?: string
          lesson_title?: string
          owner_id: string
          photo_answers_visible?: boolean
          photo_started_at?: string | null
          practice1_answers_visible?: boolean
          practice1_started_at?: string | null
          presentation_review?: boolean
          presentation_step?: number
          quiz_answers_visible?: boolean
          quiz_started_at?: string | null
          started_at?: string | null
          team_count: number
          title: string
        }
        Update: {
          activity1_answers_visible?: boolean
          activity2_started_at?: string | null
          activity3_answers_visible?: boolean
          activity3_started_at?: string | null
          answers_visible?: boolean
          closed?: boolean
          code?: string
          correct_visible?: boolean
          created_at?: string
          current_activity?: number
          current_step?: number
          id?: string
          lesson_content?: NonNullable<Json>
          lesson_key?: string
          lesson_mode?: string
          lesson_title?: string
          owner_id?: string
          photo_answers_visible?: boolean
          photo_started_at?: string | null
          practice1_answers_visible?: boolean
          practice1_started_at?: string | null
          presentation_review?: boolean
          presentation_step?: number
          quiz_answers_visible?: boolean
          quiz_started_at?: string | null
          started_at?: string | null
          team_count?: number
          title?: string
        }
        Relationships: []
      }
      exam_answer_events: {
        Row: {
          answer: NonNullable<Json>
          at: string
          attempt_id: string
          id: number
          item_index: number
        }
        ComputedFields: never
        Insert: {
          answer: NonNullable<Json>
          at?: string
          attempt_id: string
          id?: never
          item_index: number
        }
        Update: {
          answer?: NonNullable<Json>
          at?: string
          attempt_id?: string
          id?: never
          item_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "exam_answer_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_answers: {
        Row: {
          answer: NonNullable<Json>
          answer_at_completion: Json | null
          attempt_id: string
          item_index: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: NonNullable<Json>
          answer_at_completion?: Json | null
          attempt_id: string
          item_index: number
          updated_at?: string
        }
        Update: {
          answer?: NonNullable<Json>
          answer_at_completion?: Json | null
          attempt_id?: string
          item_index?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_answers_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_assignments: {
        Row: {
          class_id: string
          closes_at: string
          created_at: string
          duration_minutes: number
          id: string
          matrix_id: string | null
          max_attempts: number
          opens_at: string
          owner_id: string
          settings: NonNullable<Json>
          shuffle_options: boolean
          shuffle_order: boolean
          shuffle_statements: boolean
          slots: NonNullable<Json>
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          closes_at: string
          created_at?: string
          duration_minutes: number
          id?: string
          matrix_id?: string | null
          max_attempts?: number
          opens_at: string
          owner_id?: string
          settings?: NonNullable<Json>
          shuffle_options?: boolean
          shuffle_order?: boolean
          shuffle_statements?: boolean
          slots: NonNullable<Json>
          title: string
          updated_at?: string
        }
        Update: {
          class_id?: string
          closes_at?: string
          created_at?: string
          duration_minutes?: number
          id?: string
          matrix_id?: string | null
          max_attempts?: number
          opens_at?: string
          owner_id?: string
          settings?: NonNullable<Json>
          shuffle_options?: boolean
          shuffle_order?: boolean
          shuffle_statements?: boolean
          slots?: NonNullable<Json>
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_assignments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_assignments_matrix_id_fkey"
            columns: ["matrix_id"]
            isOneToOne: false
            referencedRelation: "exam_matrices"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_attempts: {
        Row: {
          assignment_id: string
          attempt_no: number
          code: string
          completed_all_at: string | null
          correct_count: number | null
          counts_toward_attempts: boolean
          created_at: string
          deadline_at: string
          disconnect_count: number
          edit_count: number
          edit_warned_at: string | null
          finished_at: string | null
          id: string
          items: NonNullable<Json>
          last_heartbeat_at: string | null
          owner_id: string
          reached_at: string | null
          reached_index: number
          results: Json | null
          rules_accepted_at: string
          score: number | null
          session_hash: string | null
          started_at: string
          status: string
          student_id: string
          user_agent: string
          violation_count: number
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          attempt_no: number
          code: string
          completed_all_at?: string | null
          correct_count?: number | null
          counts_toward_attempts?: boolean
          created_at?: string
          deadline_at: string
          disconnect_count?: number
          edit_count?: number
          edit_warned_at?: string | null
          finished_at?: string | null
          id?: string
          items: NonNullable<Json>
          last_heartbeat_at?: string | null
          owner_id: string
          reached_at?: string | null
          reached_index?: number
          results?: Json | null
          rules_accepted_at: string
          score?: number | null
          session_hash?: string | null
          started_at?: string
          status?: string
          student_id: string
          user_agent?: string
          violation_count?: number
        }
        Update: {
          assignment_id?: string
          attempt_no?: number
          code?: string
          completed_all_at?: string | null
          correct_count?: number | null
          counts_toward_attempts?: boolean
          created_at?: string
          deadline_at?: string
          disconnect_count?: number
          edit_count?: number
          edit_warned_at?: string | null
          finished_at?: string | null
          id?: string
          items?: NonNullable<Json>
          last_heartbeat_at?: string | null
          owner_id?: string
          reached_at?: string | null
          reached_index?: number
          results?: Json | null
          rules_accepted_at?: string
          score?: number | null
          session_hash?: string | null
          started_at?: string
          status?: string
          student_id?: string
          user_agent?: string
          violation_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "exam_attempts_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "exam_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_banks: {
        Row: {
          created_at: string
          description: string
          id: string
          owner_id: string
          position: number
          purpose: string
          title: string
          topic: string
          topic_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          id?: string
          owner_id?: string
          position?: number
          purpose?: string
          title: string
          topic?: string
          topic_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          owner_id?: string
          position?: number
          purpose?: string
          title?: string
          topic?: string
          topic_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_banks_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "exam_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_classes: {
        Row: {
          archived: boolean
          created_at: string
          default_password_enc: string | null
          id: string
          name: string
          owner_id: string
          school_year: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          created_at?: string
          default_password_enc?: string | null
          id?: string
          name: string
          owner_id?: string
          school_year?: string
          subject?: string
        }
        Update: {
          archived?: boolean
          created_at?: string
          default_password_enc?: string | null
          id?: string
          name?: string
          owner_id?: string
          school_year?: string
          subject?: string
        }
        Relationships: []
      }
      exam_connection_events: {
        Row: {
          assignment_id: string
          attempt_id: string
          drop_number: number
          duration_ms: number
          ended_at: string
          id: number
          outcome: string
          owner_id: string
          started_at: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          attempt_id: string
          drop_number: number
          duration_ms: number
          ended_at: string
          id?: never
          outcome: string
          owner_id: string
          started_at: string
          student_id: string
        }
        Update: {
          assignment_id?: string
          attempt_id?: string
          drop_number?: number
          duration_ms?: number
          ended_at?: string
          id?: never
          outcome?: string
          owner_id?: string
          started_at?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_connection_events_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "exam_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_connection_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_connection_events_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_device_bindings: {
        Row: {
          bound_at: string
          created_at: string
          device_id: string
          id: string
          locked_until: string
          owner_id: string
          release_reason: string | null
          released_at: string | null
          session_id: string | null
          status: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          bound_at?: string
          created_at?: string
          device_id: string
          id?: string
          locked_until?: string
          owner_id: string
          release_reason?: string | null
          released_at?: string | null
          session_id?: string | null
          status: string
          student_id: string
        }
        Update: {
          bound_at?: string
          created_at?: string
          device_id?: string
          id?: string
          locked_until?: string
          owner_id?: string
          release_reason?: string | null
          released_at?: string | null
          session_id?: string | null
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_device_bindings_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "exam_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_device_bindings_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_device_logs: {
        Row: {
          at: string
          device_id: string | null
          event: string
          id: string
          owner_id: string
          reason: string
          student_id: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          device_id?: string | null
          event: string
          id?: string
          owner_id: string
          reason?: string
          student_id?: string | null
        }
        Update: {
          at?: string
          device_id?: string | null
          event?: string
          id?: string
          owner_id?: string
          reason?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exam_device_logs_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "exam_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_device_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_device_settings: {
        Row: {
          class_id: string | null
          enabled: boolean
          id: string
          lock_duration_hours: number
          owner_id: string
          require_approval: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          class_id?: string | null
          enabled?: boolean
          id?: string
          lock_duration_hours?: number
          owner_id: string
          require_approval?: boolean
          updated_at?: string
        }
        Update: {
          class_id?: string | null
          enabled?: boolean
          id?: string
          lock_duration_hours?: number
          owner_id?: string
          require_approval?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_device_settings_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_devices: {
        Row: {
          browser: string
          created_at: string
          device_hash: string
          device_type: string
          id: string
          label: string
          last_seen_at: string
          owner_id: string
          status: string
          user_agent: string
        }
        ComputedFields: never
        Insert: {
          browser?: string
          created_at?: string
          device_hash: string
          device_type?: string
          id?: string
          label?: string
          last_seen_at?: string
          owner_id: string
          status?: string
          user_agent?: string
        }
        Update: {
          browser?: string
          created_at?: string
          device_hash?: string
          device_type?: string
          id?: string
          label?: string
          last_seen_at?: string
          owner_id?: string
          status?: string
          user_agent?: string
        }
        Relationships: []
      }
      exam_lesson_assignments: {
        Row: {
          class_id: string
          created_at: string
          id: string
          lesson_key: string
          opens_at: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          lesson_key: string
          opens_at?: string
          owner_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          lesson_key?: string
          opens_at?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_lesson_assignments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_lesson_views: {
        Row: {
          first_opened_at: string
          last_opened_at: string
          lesson_assignment_id: string
          open_count: number
          owner_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          first_opened_at?: string
          last_opened_at?: string
          lesson_assignment_id: string
          open_count?: number
          owner_id: string
          student_id: string
        }
        Update: {
          first_opened_at?: string
          last_opened_at?: string
          lesson_assignment_id?: string
          open_count?: number
          owner_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_lesson_views_lesson_assignment_id_fkey"
            columns: ["lesson_assignment_id"]
            isOneToOne: false
            referencedRelation: "exam_lesson_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_lesson_views_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_login_logs: {
        Row: {
          at: string
          id: string
          student_id: string | null
          success: boolean
          user_agent: string
          username: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          id?: string
          student_id?: string | null
          success: boolean
          user_agent?: string
          username: string
        }
        Update: {
          at?: string
          id?: string
          student_id?: string | null
          success?: boolean
          user_agent?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_login_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_matrices: {
        Row: {
          created_at: string
          description: string
          id: string
          owner_id: string
          purpose: string
          shuffle_options: boolean
          shuffle_order: boolean
          shuffle_statements: boolean
          slots: NonNullable<Json>
          source_bank_id: string | null
          source_file: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          id?: string
          owner_id?: string
          purpose?: string
          shuffle_options?: boolean
          shuffle_order?: boolean
          shuffle_statements?: boolean
          slots?: NonNullable<Json>
          source_bank_id?: string | null
          source_file?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          owner_id?: string
          purpose?: string
          shuffle_options?: boolean
          shuffle_order?: boolean
          shuffle_statements?: boolean
          slots?: NonNullable<Json>
          source_bank_id?: string | null
          source_file?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_matrices_source_bank_id_fkey"
            columns: ["source_bank_id"]
            isOneToOne: false
            referencedRelation: "exam_banks"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_notifications: {
        Row: {
          assignment_id: string | null
          body: string
          created_at: string
          id: number
          kind: string
          lesson_assignment_id: string | null
          owner_id: string
          read_at: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_id?: string | null
          body?: string
          created_at?: string
          id?: never
          kind: string
          lesson_assignment_id?: string | null
          owner_id: string
          read_at?: string | null
          student_id: string
        }
        Update: {
          assignment_id?: string | null
          body?: string
          created_at?: string
          id?: never
          kind?: string
          lesson_assignment_id?: string | null
          owner_id?: string
          read_at?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_notifications_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "exam_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_notifications_lesson_assignment_id_fkey"
            columns: ["lesson_assignment_id"]
            isOneToOne: false
            referencedRelation: "exam_lesson_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_notifications_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_paper_sheets: {
        Row: {
          assignment_id: string
          attempt_id: string | null
          code: string
          created_at: string
          exam_code: string
          id: string
          items: NonNullable<Json>
          marks: Json | null
          owner_id: string
          scanned_at: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          attempt_id?: string | null
          code: string
          created_at?: string
          exam_code?: string
          id?: string
          items: NonNullable<Json>
          marks?: Json | null
          owner_id: string
          scanned_at?: string | null
          student_id: string
        }
        Update: {
          assignment_id?: string
          attempt_id?: string | null
          code?: string
          created_at?: string
          exam_code?: string
          id?: string
          items?: NonNullable<Json>
          marks?: Json | null
          owner_id?: string
          scanned_at?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_paper_sheets_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "exam_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_paper_sheets_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_paper_sheets_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_questions: {
        Row: {
          bank_id: string
          body: NonNullable<Json>
          created_at: string
          hidden: boolean
          id: string
          kind: string
          level: string
          owner_id: string
          position: number
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bank_id: string
          body: NonNullable<Json>
          created_at?: string
          hidden?: boolean
          id?: string
          kind: string
          level?: string
          owner_id?: string
          position?: number
          topic?: string
          updated_at?: string
        }
        Update: {
          bank_id?: string
          body?: NonNullable<Json>
          created_at?: string
          hidden?: boolean
          id?: string
          kind?: string
          level?: string
          owner_id?: string
          position?: number
          topic?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_questions_bank_id_fkey"
            columns: ["bank_id"]
            isOneToOne: false
            referencedRelation: "exam_banks"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_retake_grants: {
        Row: {
          assignment_id: string
          created_at: string
          expires_at: string | null
          id: string
          owner_id: string
          reason: string
          revoked_at: string | null
          student_id: string
          used_at: string | null
          used_attempt_id: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          created_at?: string
          expires_at?: string | null
          id?: string
          owner_id: string
          reason?: string
          revoked_at?: string | null
          student_id: string
          used_at?: string | null
          used_attempt_id?: string | null
        }
        Update: {
          assignment_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          owner_id?: string
          reason?: string
          revoked_at?: string | null
          student_id?: string
          used_at?: string | null
          used_attempt_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exam_retake_grants_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "exam_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_retake_grants_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_retake_grants_used_attempt_id_fkey"
            columns: ["used_attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_student_sessions: {
        Row: {
          created_at: string
          device_id: string | null
          expires_at: string
          last_seen_at: string
          student_id: string
          token_hash: string
          user_agent: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id?: string | null
          expires_at: string
          last_seen_at?: string
          student_id: string
          token_hash: string
          user_agent?: string
        }
        Update: {
          created_at?: string
          device_id?: string | null
          expires_at?: string
          last_seen_at?: string
          student_id?: string
          token_hash?: string
          user_agent?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_student_sessions_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "exam_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_student_sessions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_students: {
        Row: {
          birth_date: string | null
          class_id: string
          created_at: string
          full_name: string
          id: string
          locked: boolean
          owner_id: string
          password_by_student: boolean
          password_enc: string | null
          password_hash: string
          password_set_at: string
          student_code: string | null
          username: string
        }
        ComputedFields: never
        Insert: {
          birth_date?: string | null
          class_id: string
          created_at?: string
          full_name: string
          id?: string
          locked?: boolean
          owner_id: string
          password_by_student?: boolean
          password_enc?: string | null
          password_hash: string
          password_set_at?: string
          student_code?: string | null
          username: string
        }
        Update: {
          birth_date?: string | null
          class_id?: string
          created_at?: string
          full_name?: string
          id?: string
          locked?: boolean
          owner_id?: string
          password_by_student?: boolean
          password_enc?: string | null
          password_hash?: string
          password_set_at?: string
          student_code?: string | null
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_students_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_topics: {
        Row: {
          created_at: string
          id: string
          level: string
          owner_id: string
          parent_id: string | null
          position: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          level: string
          owner_id?: string
          parent_id?: string | null
          position?: number
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          level?: string
          owner_id?: string
          parent_id?: string | null
          position?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_topics_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "exam_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_violations: {
        Row: {
          at: string
          attempt_id: string
          away_ms: number | null
          counted: boolean
          id: number
          kind: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          attempt_id: string
          away_ms?: number | null
          counted?: boolean
          id?: never
          kind: string
          owner_id: string
        }
        Update: {
          at?: string
          attempt_id?: string
          away_ms?: number | null
          counted?: boolean
          id?: never
          kind?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_violations_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      gb_bonus: {
        Row: {
          auto_minus: number
          auto_plus: number
          book_id: string
          converted: number
          minus: number
          note: string
          plus: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_minus?: number
          auto_plus?: number
          book_id: string
          converted?: number
          minus?: number
          note?: string
          plus?: number
          student_id: string
          updated_at?: string
        }
        Update: {
          auto_minus?: number
          auto_plus?: number
          book_id?: string
          converted?: number
          minus?: number
          note?: string
          plus?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gb_bonus_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "gb_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gb_bonus_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      gb_bonus_log: {
        Row: {
          at: string
          book_id: string
          id: string
          minus_new: number
          minus_old: number
          note: string
          owner_id: string
          plus_new: number
          plus_old: number
          student_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          book_id: string
          id?: string
          minus_new: number
          minus_old: number
          note?: string
          owner_id: string
          plus_new: number
          plus_old: number
          student_id: string
        }
        Update: {
          at?: string
          book_id?: string
          id?: string
          minus_new?: number
          minus_old?: number
          note?: string
          owner_id?: string
          plus_new?: number
          plus_old?: number
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gb_bonus_log_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "gb_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gb_bonus_log_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      gb_books: {
        Row: {
          bonus_rule: Json | null
          bonus_target: string | null
          class_id: string
          columns: NonNullable<Json>
          created_at: string
          id: string
          owner_id: string
          school_year: string
          semester: number
          smas_map: Json | null
          smas_template: string | null
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bonus_rule?: Json | null
          bonus_target?: string | null
          class_id: string
          columns: NonNullable<Json>
          created_at?: string
          id?: string
          owner_id: string
          school_year?: string
          semester: number
          smas_map?: Json | null
          smas_template?: string | null
          subject: string
          updated_at?: string
        }
        Update: {
          bonus_rule?: Json | null
          bonus_target?: string | null
          class_id?: string
          columns?: NonNullable<Json>
          created_at?: string
          id?: string
          owner_id?: string
          school_year?: string
          semester?: number
          smas_map?: Json | null
          smas_template?: string | null
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gb_books_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      gb_scores: {
        Row: {
          book_id: string
          column_key: string
          num: number | null
          student_id: string
          txt: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          column_key: string
          num?: number | null
          student_id: string
          txt?: string | null
          updated_at?: string
        }
        Update: {
          book_id?: string
          column_key?: string
          num?: number | null
          student_id?: string
          txt?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gb_scores_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "gb_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gb_scores_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      gb_subscores: {
        Row: {
          book_id: string
          column_key: string
          green: boolean
          num: number
          slot: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          column_key: string
          green?: boolean
          num: number
          slot: number
          student_id: string
          updated_at?: string
        }
        Update: {
          book_id?: string
          column_key?: string
          green?: boolean
          num?: number
          slot?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gb_subscores_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "gb_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gb_subscores_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_absences: {
        Row: {
          class_id: string
          created_at: string
          day: string
          id: string
          kind: string
          owner_id: string
          reason: string
          session: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          day: string
          id?: string
          kind: string
          owner_id: string
          reason?: string
          session?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          class_id?: string
          created_at?: string
          day?: string
          id?: string
          kind?: string
          owner_id?: string
          reason?: string
          session?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_absences_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hr_absences_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_attendance_days: {
        Row: {
          class_id: string
          day: string
          owner_id: string
          session: string
          taken_at: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          day: string
          owner_id: string
          session?: string
          taken_at?: string
        }
        Update: {
          class_id?: string
          day?: string
          owner_id?: string
          session?: string
          taken_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_attendance_days_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_behavior_events: {
        Row: {
          class_id: string
          created_at: string
          day: string
          id: string
          kind: string
          note: string
          owner_id: string
          student_id: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          day: string
          id?: string
          kind: string
          note?: string
          owner_id: string
          student_id: string
          subject?: string
        }
        Update: {
          class_id?: string
          created_at?: string
          day?: string
          id?: string
          kind?: string
          note?: string
          owner_id?: string
          student_id?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_behavior_events_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hr_behavior_events_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_class_settings: {
        Row: {
          alert_consecutive: number
          alert_unexcused_month: number
          class_id: string
          created_at: string
          owner_id: string
          term2_start: string | null
          two_sessions: boolean
          updated_at: string
          weekly_rule: Json | null
          year_end: string | null
          year_start: string | null
        }
        ComputedFields: never
        Insert: {
          alert_consecutive?: number
          alert_unexcused_month?: number
          class_id: string
          created_at?: string
          owner_id: string
          term2_start?: string | null
          two_sessions?: boolean
          updated_at?: string
          weekly_rule?: Json | null
          year_end?: string | null
          year_start?: string | null
        }
        Update: {
          alert_consecutive?: number
          alert_unexcused_month?: number
          class_id?: string
          created_at?: string
          owner_id?: string
          term2_start?: string | null
          two_sessions?: boolean
          updated_at?: string
          weekly_rule?: Json | null
          year_end?: string | null
          year_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hr_class_settings_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: true
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_evaluations: {
        Row: {
          class_id: string
          comment: string
          conduct_level: string | null
          owner_id: string
          student_id: string
          study_level: string | null
          term: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          comment?: string
          conduct_level?: string | null
          owner_id: string
          student_id: string
          study_level?: string | null
          term: number
          updated_at?: string
        }
        Update: {
          class_id?: string
          comment?: string
          conduct_level?: string | null
          owner_id?: string
          student_id?: string
          study_level?: string | null
          term?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_evaluations_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hr_evaluations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_guardians: {
        Row: {
          created_at: string
          full_name: string
          id: string
          is_primary: boolean
          owner_id: string
          phone: string
          position: number
          relation: string
          student_id: string
          zalo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          id?: string
          is_primary?: boolean
          owner_id: string
          phone?: string
          position?: number
          relation?: string
          student_id: string
          zalo?: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          is_primary?: boolean
          owner_id?: string
          phone?: string
          position?: number
          relation?: string
          student_id?: string
          zalo?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_guardians_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_incidents: {
        Row: {
          action: string
          category: string
          class_id: string
          content: string
          created_at: string
          day: string
          id: string
          owner_id: string
          points: number
          student_id: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          category: string
          class_id: string
          content: string
          created_at?: string
          day: string
          id?: string
          owner_id: string
          points?: number
          student_id: string
          type: string
          updated_at?: string
        }
        Update: {
          action?: string
          category?: string
          class_id?: string
          content?: string
          created_at?: string
          day?: string
          id?: string
          owner_id?: string
          points?: number
          student_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_incidents_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hr_incidents_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_parent_contacts: {
        Row: {
          channel: string
          class_id: string
          content: string
          created_at: string
          day: string
          follow_up: string | null
          follow_up_done: boolean
          guardian_name: string
          id: string
          owner_id: string
          result: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          class_id: string
          content: string
          created_at?: string
          day: string
          follow_up?: string | null
          follow_up_done?: boolean
          guardian_name?: string
          id?: string
          owner_id: string
          result?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          channel?: string
          class_id?: string
          content?: string
          created_at?: string
          day?: string
          follow_up?: string | null
          follow_up_done?: boolean
          guardian_name?: string
          id?: string
          owner_id?: string
          result?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_parent_contacts_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hr_parent_contacts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_student_profiles: {
        Row: {
          care_note: string
          class_role: string
          current_address: string
          ethnicity: string
          gender: string | null
          group_name: string
          owner_id: string
          permanent_address: string
          photo: string | null
          private_note: string
          seat: string
          status: string
          status_date: string | null
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          care_note?: string
          class_role?: string
          current_address?: string
          ethnicity?: string
          gender?: string | null
          group_name?: string
          owner_id: string
          permanent_address?: string
          photo?: string | null
          private_note?: string
          seat?: string
          status?: string
          status_date?: string | null
          student_id: string
          updated_at?: string
        }
        Update: {
          care_note?: string
          class_role?: string
          current_address?: string
          ethnicity?: string
          gender?: string | null
          group_name?: string
          owner_id?: string
          permanent_address?: string
          photo?: string | null
          private_note?: string
          seat?: string
          status?: string
          status_date?: string | null
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_student_profiles_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_weekly_results: {
        Row: {
          class_id: string
          level: string
          locked_at: string
          note: string
          owner_id: string
          points: number
          student_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          level: string
          locked_at?: string
          note?: string
          owner_id: string
          points: number
          student_id: string
          week_start: string
        }
        Update: {
          class_id?: string
          level?: string
          locked_at?: string
          note?: string
          owner_id?: string
          points?: number
          student_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_weekly_results_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hr_weekly_results_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hw_assignments: {
        Row: {
          class_id: string
          closes_at: string
          created_at: string
          id: string
          note: string
          opens_at: string
          owner_id: string
          questions: NonNullable<Json>
          show_key: string
          target_all: boolean
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          closes_at: string
          created_at?: string
          id?: string
          note?: string
          opens_at?: string
          owner_id: string
          questions: NonNullable<Json>
          show_key?: string
          target_all?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          class_id?: string
          closes_at?: string
          created_at?: string
          id?: string
          note?: string
          opens_at?: string
          owner_id?: string
          questions?: NonNullable<Json>
          show_key?: string
          target_all?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hw_assignments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      hw_photos: {
        Row: {
          assignment_id: string
          created_at: string
          id: string
          owner_id: string
          path: string
          question_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          created_at?: string
          id?: string
          owner_id: string
          path: string
          question_id: string
          student_id: string
        }
        Update: {
          assignment_id?: string
          created_at?: string
          id?: string
          owner_id?: string
          path?: string
          question_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hw_photos_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "hw_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hw_photos_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hw_submissions: {
        Row: {
          answers: NonNullable<Json>
          assignment_id: string
          id: string
          objective_score: number | null
          owner_id: string
          student_id: string
          teacher_note: string
          teacher_score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          assignment_id: string
          id?: string
          objective_score?: number | null
          owner_id: string
          student_id: string
          teacher_note?: string
          teacher_score?: number | null
          updated_at?: string
        }
        Update: {
          answers?: NonNullable<Json>
          assignment_id?: string
          id?: string
          objective_score?: number | null
          owner_id?: string
          student_id?: string
          teacher_note?: string
          teacher_score?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hw_submissions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "hw_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hw_submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      hw_targets: {
        Row: {
          assignment_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          student_id: string
        }
        Update: {
          assignment_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hw_targets_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "hw_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hw_targets_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_ai_prepared: {
        Row: {
          answer: string
          owner_id: string
          question_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          owner_id?: string
          question_key: string
          updated_at?: string
        }
        Update: {
          answer?: string
          owner_id?: string
          question_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      lesson_ai_solutions: {
        Row: {
          answer: string
          classroom_id: string
          id: string
          question_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          classroom_id: string
          id?: string
          question_key: string
          updated_at?: string
        }
        Update: {
          answer?: string
          classroom_id?: string
          id?: string
          question_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_ai_solutions_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson111_students: {
        Row: {
          access_hash: string
          answers: NonNullable<Json>
          classroom_id: string
          id: string
          name: string | null
          slot: number
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          access_hash: string
          answers?: NonNullable<Json>
          classroom_id: string
          id?: string
          name?: string | null
          slot: number
          submitted_at?: string | null
        }
        Update: {
          access_hash?: string
          answers?: NonNullable<Json>
          classroom_id?: string
          id?: string
          name?: string | null
          slot?: number
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lesson111_students_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          id: string
          lesson_key: string
          owner_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          lesson_key: string
          owner_id: string
          title: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          lesson_key?: string
          owner_id?: string
          title?: string
        }
        Relationships: []
      }
      offline_test_papers: {
        Row: {
          bytes: number | null
          created_at: string
          id: string
          owner_id: string
          pages: number
          path: string | null
          score: number | null
          student_id: string
          test_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bytes?: number | null
          created_at?: string
          id?: string
          owner_id: string
          pages?: number
          path?: string | null
          score?: number | null
          student_id: string
          test_id: string
          updated_at?: string
        }
        Update: {
          bytes?: number | null
          created_at?: string
          id?: string
          owner_id?: string
          pages?: number
          path?: string | null
          score?: number | null
          student_id?: string
          test_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "offline_test_papers_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offline_test_papers_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "offline_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      offline_tests: {
        Row: {
          class_id: string
          created_at: string
          id: string
          owner_id: string
          released_at: string | null
          subject: string
          test_date: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          owner_id: string
          released_at?: string | null
          subject?: string
          test_date?: string
          title: string
          updated_at?: string
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          owner_id?: string
          released_at?: string | null
          subject?: string
          test_date?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "offline_tests_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "exam_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      slide_game_photos: {
        Row: {
          created_at: string
          id: string
          player_id: string
          run_id: string
          src: string
          step: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          player_id: string
          run_id: string
          src: string
          step: number
        }
        Update: {
          created_at?: string
          id?: string
          player_id?: string
          run_id?: string
          src?: string
          step?: number
        }
        Relationships: [
          {
            foreignKeyName: "slide_game_photos_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "slide_game_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slide_game_photos_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "slide_game_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      slide_game_players: {
        Row: {
          access_hash: string
          answers: NonNullable<Json>
          completed_at: string | null
          created_at: string
          exam_student_id: string | null
          id: string
          name: string
          player_key: string
          revision: number
          run_id: string
          step: number
          team_number: number | null
          timings: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          access_hash?: string
          answers?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          exam_student_id?: string | null
          id?: string
          name?: string
          player_key?: string
          revision?: number
          run_id: string
          step?: number
          team_number?: number | null
          timings?: NonNullable<Json>
        }
        Update: {
          access_hash?: string
          answers?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          exam_student_id?: string | null
          id?: string
          name?: string
          player_key?: string
          revision?: number
          run_id?: string
          step?: number
          team_number?: number | null
          timings?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "slide_game_players_exam_student_id_fkey"
            columns: ["exam_student_id"]
            isOneToOne: false
            referencedRelation: "exam_students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slide_game_players_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "slide_game_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      slide_game_runs: {
        Row: {
          answers_shown: boolean
          classroom_id: string
          created_at: string
          game: NonNullable<Json>
          id: string
          released_at: string
          shown_at: string
          slide_id: string
          started_at: string | null
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          answers_shown?: boolean
          classroom_id: string
          created_at?: string
          game: NonNullable<Json>
          id?: string
          released_at?: string
          shown_at?: string
          slide_id: string
          started_at?: string | null
          visible?: boolean
        }
        Update: {
          answers_shown?: boolean
          classroom_id?: string
          created_at?: string
          game?: NonNullable<Json>
          id?: string
          released_at?: string
          shown_at?: string
          slide_id?: string
          started_at?: string | null
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "slide_game_runs_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      begin_classroom_activity: {
        Args: { activity: number; room_id: string }
        Returns: string
      }
      begin_classroom_assignment: { Args: { room_id: string }; Returns: string }
      exam_device_approve: {
        Args: { p_binding_id: string; p_lock_hours: number; p_owner: string }
        Returns: boolean
      }
      exam_device_lock: { Args: { p_keys: string[] }; Returns: undefined }
      exam_device_login: {
        Args: {
          p_browser: string
          p_device_hash: string
          p_device_type: string
          p_label: string
          p_lock_hours: number
          p_owner: string
          p_require_approval: boolean
          p_session_expires: string
          p_student: string
          p_token_hash: string
          p_user_agent: string
        }
        Returns: Json
      }
      exam_device_release: {
        Args: { p_action: string; p_binding_ids: string[]; p_owner: string }
        Returns: number
      }
      exam_topic_is_mine: { Args: { _topic_id: string }; Returns: boolean }
      set_classroom_activity: {
        Args: { activity: number; room_id: string }
        Returns: number
      }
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
