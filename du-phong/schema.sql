-- Cấu trúc cơ sở dữ liệu của web dự phòng, chép từ cấu trúc của web chính ngày 1/1/2027.
-- Chỉ có bảng, khóa và quyền; không có dữ liệu nào. du-phong/csdl.mjs chạy tệp này một lần
-- trên cơ sở dữ liệu trống của web dự phòng. Không chạy trên Lovable.

set check_function_bodies = off;

create table public.classroom_teams (
  id uuid default gen_random_uuid() not null,
  classroom_id uuid not null,
  number integer not null,
  access_hash text not null,
  answers jsonb default '[]'::jsonb not null,
  step integer default 0 not null,
  submitted_at timestamp with time zone,
  timings jsonb default '[]'::jsonb not null,
  goal_answers jsonb default '[]'::jsonb not null,
  goal_step integer default 0 not null,
  goal_timings jsonb default '[]'::jsonb not null,
  goal_completed_at timestamp with time zone,
  goal_revision integer default 0 not null,
  practice_answers jsonb default '[]'::jsonb not null,
  practice_step integer default 0 not null,
  practice_timings jsonb default '[]'::jsonb not null,
  practice_completed_at timestamp with time zone,
  practice_revision integer default 0 not null,
  photo_answers jsonb default '[]'::jsonb not null,
  photo_step integer default 0 not null,
  photo_completed_at timestamp with time zone,
  activity3_answers jsonb default '[]'::jsonb not null,
  activity3_step integer default 0 not null,
  activity3_completed_at timestamp with time zone,
  quiz_answers jsonb default '[]'::jsonb not null,
  quiz_step integer default 0 not null,
  quiz_timings jsonb default '[]'::jsonb not null,
  quiz_completed_at timestamp with time zone,
  quiz_revision integer default 0 not null
);
create table public.classrooms (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  title text not null,
  code text not null,
  team_count integer not null,
  lesson_key text default '12'::text not null,
  lesson_mode text default 'default'::text not null,
  lesson_title text default ''::text not null,
  lesson_content jsonb default '{}'::jsonb not null,
  closed boolean default false not null,
  current_activity integer default 1 not null,
  current_step integer default 0 not null,
  presentation_step integer default 0 not null,
  presentation_review boolean default false not null,
  started_at timestamp with time zone,
  activity2_started_at timestamp with time zone,
  practice1_started_at timestamp with time zone,
  photo_started_at timestamp with time zone,
  activity3_started_at timestamp with time zone,
  answers_visible boolean default false not null,
  correct_visible boolean default false not null,
  activity1_answers_visible boolean default false not null,
  practice1_answers_visible boolean default false not null,
  photo_answers_visible boolean default false not null,
  activity3_answers_visible boolean default false not null,
  created_at timestamp with time zone default now() not null,
  quiz_started_at timestamp with time zone,
  quiz_answers_visible boolean default false not null
);
create table public.exam_answer_events (
  id bigint generated always as identity not null,
  attempt_id uuid not null,
  item_index integer not null,
  answer jsonb not null,
  at timestamp with time zone default now() not null
);
create table public.exam_answers (
  attempt_id uuid not null,
  item_index integer not null,
  answer jsonb not null,
  answer_at_completion jsonb,
  updated_at timestamp with time zone default now() not null
);
create table public.exam_assignments (
  id uuid default gen_random_uuid() not null,
  owner_id uuid default auth.uid() not null,
  class_id uuid not null,
  matrix_id uuid,
  title text not null,
  slots jsonb not null,
  shuffle_options boolean default true not null,
  shuffle_order boolean default false not null,
  opens_at timestamp with time zone not null,
  closes_at timestamp with time zone not null,
  duration_minutes integer not null,
  max_attempts integer default 1 not null,
  settings jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  shuffle_statements boolean default false not null
);
create table public.exam_attempts (
  id uuid default gen_random_uuid() not null,
  assignment_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  attempt_no integer not null,
  status text default 'in_progress'::text not null,
  counts_toward_attempts boolean default true not null,
  code text not null,
  items jsonb not null,
  reached_index integer default 0 not null,
  rules_accepted_at timestamp with time zone not null,
  started_at timestamp with time zone default now() not null,
  deadline_at timestamp with time zone not null,
  completed_all_at timestamp with time zone,
  finished_at timestamp with time zone,
  score numeric(6,2),
  correct_count integer,
  results jsonb,
  violation_count integer default 0 not null,
  disconnect_count integer default 0 not null,
  user_agent text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  last_heartbeat_at timestamp with time zone,
  session_hash text,
  edit_warned_at timestamp with time zone,
  edit_count integer default 0 not null,
  reached_at timestamp with time zone
);
create table public.exam_banks (
  id uuid default gen_random_uuid() not null,
  owner_id uuid default auth.uid() not null,
  title text not null,
  topic text default ''::text not null,
  description text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  purpose text default 'bank'::text not null,
  topic_id uuid,
  "position" integer default 0 not null
);
create table public.exam_classes (
  id uuid default gen_random_uuid() not null,
  owner_id uuid default auth.uid() not null,
  name text not null,
  school_year text default ''::text not null,
  subject text default ''::text not null,
  archived boolean default false not null,
  created_at timestamp with time zone default now() not null,
  default_password_enc text
);
create table public.exam_connection_events (
  id bigint generated always as identity not null,
  attempt_id uuid not null,
  assignment_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  started_at timestamp with time zone not null,
  ended_at timestamp with time zone not null,
  duration_ms integer not null,
  drop_number integer not null,
  outcome text not null
);
create table public.exam_device_bindings (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  student_id uuid not null,
  device_id uuid not null,
  status text not null,
  bound_at timestamp with time zone default now() not null,
  locked_until timestamp with time zone default now() not null,
  released_at timestamp with time zone,
  release_reason text,
  session_id text,
  created_at timestamp with time zone default now() not null
);
create table public.exam_device_logs (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  student_id uuid,
  device_id uuid,
  event text not null,
  reason text default ''::text not null,
  at timestamp with time zone default now() not null
);
create table public.exam_device_settings (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  class_id uuid,
  enabled boolean default false not null,
  lock_duration_hours integer default 24 not null,
  require_approval boolean default false not null,
  updated_at timestamp with time zone default now() not null
);
create table public.exam_devices (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  device_hash text not null,
  label text default ''::text not null,
  device_type text default 'other'::text not null,
  browser text default ''::text not null,
  user_agent text default ''::text not null,
  status text default 'active'::text not null,
  created_at timestamp with time zone default now() not null,
  last_seen_at timestamp with time zone default now() not null
);
create table public.exam_lesson_assignments (
  id uuid default gen_random_uuid() not null,
  class_id uuid not null,
  owner_id uuid not null,
  lesson_key text not null,
  opens_at timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null
);
create table public.exam_lesson_views (
  lesson_assignment_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  first_opened_at timestamp with time zone default now() not null,
  last_opened_at timestamp with time zone default now() not null,
  open_count integer default 1 not null
);
create table public.exam_login_logs (
  id uuid default gen_random_uuid() not null,
  student_id uuid,
  username text not null,
  success boolean not null,
  user_agent text default ''::text not null,
  at timestamp with time zone default now() not null
);
create table public.exam_matrices (
  id uuid default gen_random_uuid() not null,
  owner_id uuid default auth.uid() not null,
  title text not null,
  description text default ''::text not null,
  slots jsonb default '[]'::jsonb not null,
  shuffle_options boolean default true not null,
  shuffle_order boolean default false not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  purpose text default 'bank'::text not null,
  source_file text default ''::text not null,
  source_bank_id uuid,
  shuffle_statements boolean default false not null
);
create table public.exam_notifications (
  id bigint generated always as identity not null,
  student_id uuid not null,
  owner_id uuid not null,
  assignment_id uuid,
  kind text not null,
  body text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  read_at timestamp with time zone,
  lesson_assignment_id uuid
);
create table public.exam_paper_sheets (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  assignment_id uuid not null,
  student_id uuid not null,
  code text not null,
  exam_code text default ''::text not null,
  items jsonb not null,
  marks jsonb,
  scanned_at timestamp with time zone,
  attempt_id uuid,
  created_at timestamp with time zone default now() not null
);
create table public.exam_questions (
  id uuid default gen_random_uuid() not null,
  bank_id uuid not null,
  owner_id uuid default auth.uid() not null,
  "position" integer default 0 not null,
  kind text not null,
  level text default 'nb'::text not null,
  topic text default ''::text not null,
  body jsonb not null,
  hidden boolean default false not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.exam_retake_grants (
  id uuid default gen_random_uuid() not null,
  assignment_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  reason text default ''::text not null,
  expires_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  used_at timestamp with time zone,
  used_attempt_id uuid,
  revoked_at timestamp with time zone
);
create table public.exam_student_sessions (
  token_hash text not null,
  student_id uuid not null,
  user_agent text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  last_seen_at timestamp with time zone default now() not null,
  expires_at timestamp with time zone not null,
  device_id uuid
);
create table public.exam_students (
  id uuid default gen_random_uuid() not null,
  class_id uuid not null,
  owner_id uuid not null,
  full_name text not null,
  birth_date date,
  student_code text,
  username text not null,
  password_hash text not null,
  locked boolean default false not null,
  password_set_at timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null,
  password_enc text,
  password_by_student boolean default false not null
);
create table public.exam_topics (
  id uuid default gen_random_uuid() not null,
  owner_id uuid default auth.uid() not null,
  parent_id uuid,
  level text not null,
  title text not null,
  "position" integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.exam_violations (
  id bigint generated always as identity not null,
  attempt_id uuid not null,
  owner_id uuid not null,
  kind text not null,
  counted boolean default true not null,
  away_ms integer,
  at timestamp with time zone default now() not null
);
create table public.gb_bonus (
  book_id uuid not null,
  student_id uuid not null,
  plus numeric(4,2) default 0 not null,
  minus numeric(4,2) default 0 not null,
  note text default ''::text not null,
  updated_at timestamp with time zone default now() not null,
  auto_plus numeric(7,2) default 0 not null,
  auto_minus numeric(7,2) default 0 not null,
  converted numeric(7,2) default 0 not null
);
create table public.gb_bonus_log (
  id uuid default gen_random_uuid() not null,
  book_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  plus_old numeric(4,2) not null,
  plus_new numeric(4,2) not null,
  minus_old numeric(4,2) not null,
  minus_new numeric(4,2) not null,
  note text default ''::text not null,
  at timestamp with time zone default now() not null
);
create table public.gb_books (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  class_id uuid not null,
  subject text not null,
  semester smallint not null,
  school_year text default ''::text not null,
  columns jsonb not null,
  bonus_target text,
  bonus_rule jsonb,
  smas_template text,
  smas_map jsonb,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.gb_scores (
  book_id uuid not null,
  student_id uuid not null,
  column_key text not null,
  num numeric(4,2),
  txt text,
  updated_at timestamp with time zone default now() not null
);
create table public.gb_subscores (
  book_id uuid not null,
  student_id uuid not null,
  column_key text not null,
  slot smallint not null,
  num numeric(4,2) not null,
  green boolean default false not null,
  updated_at timestamp with time zone default now() not null
);
create table public.hr_absences (
  id uuid default gen_random_uuid() not null,
  class_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  day date not null,
  session text default 'ca_ngay'::text not null,
  kind text not null,
  reason text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.hr_attendance_days (
  class_id uuid not null,
  owner_id uuid not null,
  day date not null,
  session text default 'ca_ngay'::text not null,
  taken_at timestamp with time zone default now() not null
);
create table public.hr_behavior_events (
  id uuid default gen_random_uuid() not null,
  class_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  day date not null,
  kind text not null,
  subject text default ''::text not null,
  note text default ''::text not null,
  created_at timestamp with time zone default now() not null
);
create table public.hr_class_settings (
  class_id uuid not null,
  owner_id uuid not null,
  year_start date,
  term2_start date,
  year_end date,
  two_sessions boolean default false not null,
  alert_consecutive integer default 3 not null,
  alert_unexcused_month integer default 2 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  weekly_rule jsonb
);
create table public.hr_evaluations (
  class_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  term smallint not null,
  study_level text,
  conduct_level text,
  comment text default ''::text not null,
  updated_at timestamp with time zone default now() not null
);
create table public.hr_guardians (
  id uuid default gen_random_uuid() not null,
  student_id uuid not null,
  owner_id uuid not null,
  full_name text not null,
  relation text default ''::text not null,
  phone text default ''::text not null,
  zalo text default ''::text not null,
  is_primary boolean default false not null,
  "position" integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table public.hr_incidents (
  id uuid default gen_random_uuid() not null,
  class_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  day date not null,
  type text not null,
  category text not null,
  content text not null,
  action text default ''::text not null,
  points integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.hr_parent_contacts (
  id uuid default gen_random_uuid() not null,
  class_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  day date not null,
  guardian_name text default ''::text not null,
  channel text not null,
  content text not null,
  result text default ''::text not null,
  follow_up date,
  follow_up_done boolean default false not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.hr_student_profiles (
  student_id uuid not null,
  owner_id uuid not null,
  gender text,
  ethnicity text default ''::text not null,
  permanent_address text default ''::text not null,
  current_address text default ''::text not null,
  class_role text default ''::text not null,
  group_name text default ''::text not null,
  seat text default ''::text not null,
  care_note text default ''::text not null,
  private_note text default ''::text not null,
  photo text,
  status text default 'dang_hoc'::text not null,
  status_date date,
  updated_at timestamp with time zone default now() not null
);
create table public.hr_weekly_results (
  class_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  week_start date not null,
  points integer not null,
  level text not null,
  note text default ''::text not null,
  locked_at timestamp with time zone default now() not null
);
create table public.hw_assignments (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  class_id uuid not null,
  title text not null,
  note text default ''::text not null,
  questions jsonb not null,
  opens_at timestamp with time zone default now() not null,
  closes_at timestamp with time zone not null,
  target_all boolean default true not null,
  show_key text default 'after_close'::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.hw_photos (
  id uuid default gen_random_uuid() not null,
  assignment_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  question_id text not null,
  path text not null,
  created_at timestamp with time zone default now() not null
);
create table public.hw_submissions (
  id uuid default gen_random_uuid() not null,
  assignment_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  answers jsonb default '{}'::jsonb not null,
  objective_score numeric(5,2),
  teacher_score numeric(4,2),
  teacher_note text default ''::text not null,
  updated_at timestamp with time zone default now() not null
);
create table public.hw_targets (
  assignment_id uuid not null,
  student_id uuid not null
);
create table public.lesson111_students (
  id uuid default gen_random_uuid() not null,
  classroom_id uuid not null,
  slot integer not null,
  access_hash text not null,
  name text,
  answers jsonb default '[]'::jsonb not null,
  submitted_at timestamp with time zone
);
create table public.lesson_ai_prepared (
  owner_id uuid default auth.uid() not null,
  question_key text not null,
  answer text not null,
  updated_at timestamp with time zone default now() not null
);
create table public.lesson_ai_solutions (
  id uuid default gen_random_uuid() not null,
  classroom_id uuid not null,
  question_key text not null,
  answer text not null,
  updated_at timestamp with time zone default now() not null
);
create table public.lessons (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  lesson_key text not null,
  title text not null,
  content jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);
create table public.offline_test_papers (
  id uuid default gen_random_uuid() not null,
  test_id uuid not null,
  student_id uuid not null,
  owner_id uuid not null,
  pages integer default 1 not null,
  score numeric(4,2),
  path text,
  bytes integer,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.offline_tests (
  id uuid default gen_random_uuid() not null,
  owner_id uuid not null,
  class_id uuid not null,
  title text not null,
  subject text default ''::text not null,
  test_date date default CURRENT_DATE not null,
  released_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table public.slide_game_photos (
  id uuid default gen_random_uuid() not null,
  run_id uuid not null,
  player_id uuid not null,
  step integer not null,
  src text not null,
  created_at timestamp with time zone default now() not null
);
create table public.slide_game_players (
  id uuid default gen_random_uuid() not null,
  run_id uuid not null,
  team_number integer,
  name text default ''::text not null,
  exam_student_id uuid,
  access_hash text default ''::text not null,
  step integer default 0 not null,
  answers jsonb default '[]'::jsonb not null,
  timings jsonb default '[]'::jsonb not null,
  completed_at timestamp with time zone,
  revision integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  player_key text default ''::text not null
);
create table public.slide_game_runs (
  id uuid default gen_random_uuid() not null,
  classroom_id uuid not null,
  slide_id text not null,
  game jsonb not null,
  released_at timestamp with time zone default now() not null,
  answers_shown boolean default false not null,
  created_at timestamp with time zone default now() not null,
  visible boolean default true not null,
  shown_at timestamp with time zone default now() not null,
  started_at timestamp with time zone
);
alter table public.classroom_teams add constraint "classroom_teams_pkey" PRIMARY KEY (id);
alter table public.classroom_teams add constraint "classroom_teams_classroom_id_number_key" UNIQUE (classroom_id, number);
alter table public.classrooms add constraint "classrooms_pkey" PRIMARY KEY (id);
alter table public.classrooms add constraint "classrooms_code_key" UNIQUE (code);
alter table public.classrooms add constraint "classrooms_current_activity_check" CHECK (((current_activity >= 1) AND (current_activity <= 6)));
alter table public.classrooms add constraint "classrooms_lesson_mode_check" CHECK ((lesson_mode = ANY (ARRAY['default'::text, 'lecture'::text, 'presentation'::text])));
alter table public.classrooms add constraint "classrooms_team_count_check" CHECK (((team_count >= 1) AND (team_count <= 10)));
alter table public.exam_answer_events add constraint "exam_answer_events_pkey" PRIMARY KEY (id);
alter table public.exam_answers add constraint "exam_answers_pkey" PRIMARY KEY (attempt_id, item_index);
alter table public.exam_answers add constraint "exam_answers_item_index_check" CHECK (((item_index >= 0) AND (item_index <= 199)));
alter table public.exam_assignments add constraint "exam_assignments_pkey" PRIMARY KEY (id);
alter table public.exam_assignments add constraint "exam_assignments_check" CHECK ((closes_at > opens_at));
alter table public.exam_assignments add constraint "exam_assignments_duration_minutes_check" CHECK (((duration_minutes >= 1) AND (duration_minutes <= 300)));
alter table public.exam_assignments add constraint "exam_assignments_max_attempts_check" CHECK (((max_attempts >= 1) AND (max_attempts <= 20)));
alter table public.exam_assignments add constraint "exam_assignments_slots_check" CHECK (((jsonb_typeof(slots) = 'array'::text) AND ((jsonb_array_length(slots) >= 1) AND (jsonb_array_length(slots) <= 200))));
alter table public.exam_assignments add constraint "exam_assignments_title_check" CHECK (((char_length(title) >= 1) AND (char_length(title) <= 150)));
alter table public.exam_attempts add constraint "exam_attempts_pkey" PRIMARY KEY (id);
alter table public.exam_attempts add constraint "exam_attempts_status_check" CHECK ((status = ANY (ARRAY['in_progress'::text, 'submitted'::text, 'timeout'::text, 'violation'::text, 'cancelled_network'::text, 'cancelled_edit'::text])));
alter table public.exam_attempts add constraint "exam_attempts_user_agent_check" CHECK ((char_length(user_agent) <= 300));
alter table public.exam_banks add constraint "exam_banks_pkey" PRIMARY KEY (id);
alter table public.exam_banks add constraint "exam_banks_description_check" CHECK ((char_length(description) <= 1000));
alter table public.exam_banks add constraint "exam_banks_purpose_check" CHECK ((purpose = ANY (ARRAY['bank'::text, 'word_exam'::text])));
alter table public.exam_banks add constraint "exam_banks_title_check" CHECK (((char_length(title) >= 1) AND (char_length(title) <= 150)));
alter table public.exam_banks add constraint "exam_banks_topic_check" CHECK ((char_length(topic) <= 150));
alter table public.exam_classes add constraint "exam_classes_pkey" PRIMARY KEY (id);
alter table public.exam_classes add constraint "exam_classes_default_password_enc_check" CHECK (((default_password_enc IS NULL) OR (char_length(default_password_enc) <= 400)));
alter table public.exam_classes add constraint "exam_classes_name_check" CHECK (((char_length(name) >= 1) AND (char_length(name) <= 100)));
alter table public.exam_classes add constraint "exam_classes_school_year_check" CHECK ((char_length(school_year) <= 20));
alter table public.exam_classes add constraint "exam_classes_subject_check" CHECK ((char_length(subject) <= 60));
alter table public.exam_connection_events add constraint "exam_connection_events_pkey" PRIMARY KEY (id);
alter table public.exam_connection_events add constraint "exam_connection_events_drop_number_check" CHECK ((drop_number >= 1));
alter table public.exam_connection_events add constraint "exam_connection_events_duration_ms_check" CHECK ((duration_ms >= 0));
alter table public.exam_connection_events add constraint "exam_connection_events_outcome_check" CHECK ((outcome = ANY (ARRAY['continue'::text, 'new_exam'::text, 'new_exam_counted'::text])));
alter table public.exam_device_bindings add constraint "exam_device_bindings_pkey" PRIMARY KEY (id);
alter table public.exam_device_bindings add constraint "exam_device_bindings_release_reason_check" CHECK (((release_reason IS NULL) OR (release_reason = ANY (ARRAY['transferred'::text, 'replaced'::text, 'unlocked'::text, 'revoked'::text, 'approved_elsewhere'::text, 'cancelled'::text]))));
alter table public.exam_device_bindings add constraint "exam_device_bindings_session_id_check" CHECK (((session_id IS NULL) OR (session_id ~ '^[0-9a-f]{64}$'::text)));
alter table public.exam_device_bindings add constraint "exam_device_bindings_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'pending'::text, 'released'::text])));
alter table public.exam_device_logs add constraint "exam_device_logs_pkey" PRIMARY KEY (id);
alter table public.exam_device_logs add constraint "exam_device_logs_event_check" CHECK ((event = ANY (ARRAY['login'::text, 'bind'::text, 'transfer'::text, 'refused'::text, 'pending'::text, 'approve'::text, 'unlock'::text, 'revoke'::text, 'unblock'::text])));
alter table public.exam_device_logs add constraint "exam_device_logs_reason_check" CHECK ((char_length(reason) <= 40));
alter table public.exam_device_settings add constraint "exam_device_settings_pkey" PRIMARY KEY (id);
alter table public.exam_device_settings add constraint "exam_device_settings_lock_duration_hours_check" CHECK (((lock_duration_hours >= 1) AND (lock_duration_hours <= 720)));
alter table public.exam_devices add constraint "exam_devices_pkey" PRIMARY KEY (id);
alter table public.exam_devices add constraint "exam_devices_browser_check" CHECK ((char_length(browser) <= 40));
alter table public.exam_devices add constraint "exam_devices_device_hash_check" CHECK ((device_hash ~ '^[0-9a-f]{64}$'::text));
alter table public.exam_devices add constraint "exam_devices_device_type_check" CHECK ((device_type = ANY (ARRAY['phone'::text, 'tablet'::text, 'computer'::text, 'other'::text])));
alter table public.exam_devices add constraint "exam_devices_label_check" CHECK ((char_length(label) <= 80));
alter table public.exam_devices add constraint "exam_devices_owner_id_device_hash_key" UNIQUE (owner_id, device_hash);
alter table public.exam_devices add constraint "exam_devices_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'blocked'::text])));
alter table public.exam_devices add constraint "exam_devices_user_agent_check" CHECK ((char_length(user_agent) <= 300));
alter table public.exam_lesson_assignments add constraint "exam_lesson_assignments_pkey" PRIMARY KEY (id);
alter table public.exam_lesson_assignments add constraint "exam_lesson_assignments_class_id_lesson_key_key" UNIQUE (class_id, lesson_key);
alter table public.exam_lesson_assignments add constraint "exam_lesson_assignments_lesson_key_check" CHECK ((char_length(lesson_key) <= 120));
alter table public.exam_lesson_views add constraint "exam_lesson_views_pkey" PRIMARY KEY (lesson_assignment_id, student_id);
alter table public.exam_login_logs add constraint "exam_login_logs_pkey" PRIMARY KEY (id);
alter table public.exam_login_logs add constraint "exam_login_logs_user_agent_check" CHECK ((char_length(user_agent) <= 300));
alter table public.exam_login_logs add constraint "exam_login_logs_username_check" CHECK ((char_length(username) <= 64));
alter table public.exam_matrices add constraint "exam_matrices_pkey" PRIMARY KEY (id);
alter table public.exam_matrices add constraint "exam_matrices_description_check" CHECK ((char_length(description) <= 1000));
alter table public.exam_matrices add constraint "exam_matrices_purpose_check" CHECK ((purpose = ANY (ARRAY['bank'::text, 'word_exam'::text])));
alter table public.exam_matrices add constraint "exam_matrices_slots_check" CHECK (((jsonb_typeof(slots) = 'array'::text) AND (jsonb_array_length(slots) <= 200)));
alter table public.exam_matrices add constraint "exam_matrices_source_file_check" CHECK ((char_length(source_file) <= 200));
alter table public.exam_matrices add constraint "exam_matrices_title_check" CHECK (((char_length(title) >= 1) AND (char_length(title) <= 150)));
alter table public.exam_notifications add constraint "exam_notifications_pkey" PRIMARY KEY (id);
alter table public.exam_notifications add constraint "exam_notifications_body_check" CHECK ((char_length(body) <= 500));
alter table public.exam_notifications add constraint "exam_notifications_kind_check" CHECK ((kind = ANY (ARRAY['new_assignment'::text, 'retake_granted'::text, 'retake_revoked'::text, 'new_lesson'::text])));
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_pkey" PRIMARY KEY (id);
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_assignment_id_code_key" UNIQUE (assignment_id, code);
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_assignment_id_student_id_key" UNIQUE (assignment_id, student_id);
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_code_check" CHECK ((code ~ '^[0-9]{6}$'::text));
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_exam_code_check" CHECK ((char_length(exam_code) <= 200));
alter table public.exam_questions add constraint "exam_questions_pkey" PRIMARY KEY (id);
alter table public.exam_questions add constraint "exam_questions_body_check" CHECK ((pg_column_size(body) <= 600000));
alter table public.exam_questions add constraint "exam_questions_kind_check" CHECK ((kind = ANY (ARRAY['mcq'::text, 'tf'::text, 'short'::text])));
alter table public.exam_questions add constraint "exam_questions_level_check" CHECK ((level = ANY (ARRAY['nb'::text, 'th'::text, 'vd'::text, 'vdc'::text])));
alter table public.exam_questions add constraint "exam_questions_topic_check" CHECK ((char_length(topic) <= 150));
alter table public.exam_retake_grants add constraint "exam_retake_grants_pkey" PRIMARY KEY (id);
alter table public.exam_retake_grants add constraint "exam_retake_grants_reason_check" CHECK ((char_length(reason) <= 300));
alter table public.exam_student_sessions add constraint "exam_student_sessions_pkey" PRIMARY KEY (token_hash);
alter table public.exam_student_sessions add constraint "exam_student_sessions_user_agent_check" CHECK ((char_length(user_agent) <= 300));
alter table public.exam_students add constraint "exam_students_pkey" PRIMARY KEY (id);
alter table public.exam_students add constraint "exam_students_full_name_check" CHECK (((char_length(full_name) >= 1) AND (char_length(full_name) <= 100)));
alter table public.exam_students add constraint "exam_students_password_enc_check" CHECK (((password_enc IS NULL) OR (char_length(password_enc) <= 400)));
alter table public.exam_students add constraint "exam_students_student_code_check" CHECK (((student_code IS NULL) OR (char_length(student_code) <= 30)));
alter table public.exam_students add constraint "exam_students_username_check" CHECK ((username ~ '^[a-z0-9]{3,32}$'::text));
alter table public.exam_students add constraint "exam_students_username_key" UNIQUE (username);
alter table public.exam_topics add constraint "exam_topics_pkey" PRIMARY KEY (id);
alter table public.exam_topics add constraint "exam_topics_check" CHECK (((level = 'grade'::text) = (parent_id IS NULL)));
alter table public.exam_topics add constraint "exam_topics_level_check" CHECK ((level = ANY (ARRAY['grade'::text, 'chapter'::text, 'lesson'::text])));
alter table public.exam_topics add constraint "exam_topics_title_check" CHECK (((char_length(title) >= 1) AND (char_length(title) <= 150)));
alter table public.exam_violations add constraint "exam_violations_pkey" PRIMARY KEY (id);
alter table public.exam_violations add constraint "exam_violations_kind_check" CHECK ((kind = ANY (ARRAY['fullscreen_exit'::text, 'tab_hidden'::text, 'window_blur'::text, 'second_device'::text, 'edit_warning'::text])));
alter table public.gb_bonus add constraint "gb_bonus_pkey" PRIMARY KEY (book_id, student_id);
alter table public.gb_bonus add constraint "gb_bonus_auto_minus_check" CHECK ((auto_minus >= (0)::numeric));
alter table public.gb_bonus add constraint "gb_bonus_auto_plus_check" CHECK ((auto_plus >= (0)::numeric));
alter table public.gb_bonus add constraint "gb_bonus_converted_check" CHECK ((converted >= (0)::numeric));
alter table public.gb_bonus add constraint "gb_bonus_minus_check" CHECK ((minus >= (0)::numeric));
alter table public.gb_bonus add constraint "gb_bonus_note_check" CHECK ((char_length(note) <= 300));
alter table public.gb_bonus add constraint "gb_bonus_plus_check" CHECK ((plus >= (0)::numeric));
alter table public.gb_bonus_log add constraint "gb_bonus_log_pkey" PRIMARY KEY (id);
alter table public.gb_bonus_log add constraint "gb_bonus_log_note_check" CHECK ((char_length(note) <= 300));
alter table public.gb_books add constraint "gb_books_pkey" PRIMARY KEY (id);
alter table public.gb_books add constraint "gb_books_bonus_target_check" CHECK (((bonus_target IS NULL) OR (char_length(bonus_target) <= 20)));
alter table public.gb_books add constraint "gb_books_class_id_subject_semester_key" UNIQUE (class_id, subject, semester);
alter table public.gb_books add constraint "gb_books_school_year_check" CHECK ((char_length(school_year) <= 20));
alter table public.gb_books add constraint "gb_books_semester_check" CHECK ((semester = ANY (ARRAY[1, 2])));
alter table public.gb_books add constraint "gb_books_smas_template_check" CHECK (((smas_template IS NULL) OR (char_length(smas_template) <= 3000000)));
alter table public.gb_books add constraint "gb_books_subject_check" CHECK (((char_length(subject) >= 1) AND (char_length(subject) <= 60)));
alter table public.gb_scores add constraint "gb_scores_pkey" PRIMARY KEY (book_id, student_id, column_key);
alter table public.gb_scores add constraint "gb_scores_column_key_check" CHECK ((column_key ~ '^[a-z0-9_]{1,20}$'::text));
alter table public.gb_scores add constraint "gb_scores_num_check" CHECK (((num IS NULL) OR ((num >= (0)::numeric) AND (num <= (10)::numeric))));
alter table public.gb_scores add constraint "gb_scores_txt_check" CHECK (((txt IS NULL) OR (char_length(txt) <= 255)));
alter table public.gb_subscores add constraint "gb_subscores_pkey" PRIMARY KEY (book_id, student_id, column_key, slot);
alter table public.gb_subscores add constraint "gb_subscores_column_key_check" CHECK ((column_key ~ '^[a-z0-9_]{1,20}$'::text));
alter table public.gb_subscores add constraint "gb_subscores_num_check" CHECK (((num >= (0)::numeric) AND (num <= (10)::numeric)));
alter table public.gb_subscores add constraint "gb_subscores_slot_check" CHECK (((slot >= 0) AND (slot < 60)));
alter table public.hr_absences add constraint "hr_absences_pkey" PRIMARY KEY (id);
alter table public.hr_absences add constraint "hr_absences_kind_check" CHECK ((kind = ANY (ARRAY['co_phep'::text, 'khong_phep'::text, 'di_muon'::text])));
alter table public.hr_absences add constraint "hr_absences_reason_check" CHECK ((char_length(reason) <= 200));
alter table public.hr_absences add constraint "hr_absences_session_check" CHECK ((session = ANY (ARRAY['ca_ngay'::text, 'sang'::text, 'chieu'::text])));
alter table public.hr_absences add constraint "hr_absences_student_id_day_session_key" UNIQUE (student_id, day, session);
alter table public.hr_attendance_days add constraint "hr_attendance_days_pkey" PRIMARY KEY (class_id, day, session);
alter table public.hr_attendance_days add constraint "hr_attendance_days_session_check" CHECK ((session = ANY (ARRAY['ca_ngay'::text, 'sang'::text, 'chieu'::text])));
alter table public.hr_behavior_events add constraint "hr_behavior_events_pkey" PRIMARY KEY (id);
alter table public.hr_behavior_events add constraint "hr_behavior_events_kind_check" CHECK ((kind ~ '^[a-z_]{2,30}$'::text));
alter table public.hr_behavior_events add constraint "hr_behavior_events_note_check" CHECK ((char_length(note) <= 200));
alter table public.hr_behavior_events add constraint "hr_behavior_events_subject_check" CHECK ((char_length(subject) <= 60));
alter table public.hr_class_settings add constraint "hr_class_settings_pkey" PRIMARY KEY (class_id);
alter table public.hr_class_settings add constraint "hr_class_settings_alert_consecutive_check" CHECK (((alert_consecutive >= 1) AND (alert_consecutive <= 30)));
alter table public.hr_class_settings add constraint "hr_class_settings_alert_unexcused_month_check" CHECK (((alert_unexcused_month >= 1) AND (alert_unexcused_month <= 30)));
alter table public.hr_class_settings add constraint "hr_class_settings_check" CHECK (((term2_start IS NULL) OR (year_start IS NULL) OR (term2_start > year_start)));
alter table public.hr_class_settings add constraint "hr_class_settings_check1" CHECK (((year_end IS NULL) OR (term2_start IS NULL) OR (year_end > term2_start)));
alter table public.hr_evaluations add constraint "hr_evaluations_pkey" PRIMARY KEY (class_id, student_id, term);
alter table public.hr_evaluations add constraint "hr_evaluations_comment_check" CHECK ((char_length(comment) <= 2000));
alter table public.hr_evaluations add constraint "hr_evaluations_conduct_level_check" CHECK (((conduct_level IS NULL) OR (conduct_level = ANY (ARRAY['tot'::text, 'kha'::text, 'dat'::text, 'chua_dat'::text]))));
alter table public.hr_evaluations add constraint "hr_evaluations_study_level_check" CHECK (((study_level IS NULL) OR (study_level = ANY (ARRAY['tot'::text, 'kha'::text, 'dat'::text, 'chua_dat'::text]))));
alter table public.hr_evaluations add constraint "hr_evaluations_term_check" CHECK ((term = ANY (ARRAY[1, 2, 3])));
alter table public.hr_guardians add constraint "hr_guardians_pkey" PRIMARY KEY (id);
alter table public.hr_guardians add constraint "hr_guardians_full_name_check" CHECK (((char_length(full_name) >= 1) AND (char_length(full_name) <= 100)));
alter table public.hr_guardians add constraint "hr_guardians_phone_check" CHECK ((char_length(phone) <= 20));
alter table public.hr_guardians add constraint "hr_guardians_relation_check" CHECK ((char_length(relation) <= 30));
alter table public.hr_guardians add constraint "hr_guardians_zalo_check" CHECK ((char_length(zalo) <= 20));
alter table public.hr_incidents add constraint "hr_incidents_pkey" PRIMARY KEY (id);
alter table public.hr_incidents add constraint "hr_incidents_action_check" CHECK ((char_length(action) <= 300));
alter table public.hr_incidents add constraint "hr_incidents_category_check" CHECK ((category ~ '^[a-z_]{2,30}$'::text));
alter table public.hr_incidents add constraint "hr_incidents_content_check" CHECK (((char_length(content) >= 1) AND (char_length(content) <= 500)));
alter table public.hr_incidents add constraint "hr_incidents_points_check" CHECK (((points >= '-100'::integer) AND (points <= 100)));
alter table public.hr_incidents add constraint "hr_incidents_type_check" CHECK ((type = ANY (ARRAY['khen'::text, 'vi_pham'::text])));
alter table public.hr_parent_contacts add constraint "hr_parent_contacts_pkey" PRIMARY KEY (id);
alter table public.hr_parent_contacts add constraint "hr_parent_contacts_channel_check" CHECK ((channel = ANY (ARRAY['dien_thoai'::text, 'zalo'::text, 'gap_mat'::text, 'hop_phu_huynh'::text, 'khac'::text])));
alter table public.hr_parent_contacts add constraint "hr_parent_contacts_content_check" CHECK (((char_length(content) >= 1) AND (char_length(content) <= 2000)));
alter table public.hr_parent_contacts add constraint "hr_parent_contacts_guardian_name_check" CHECK ((char_length(guardian_name) <= 100));
alter table public.hr_parent_contacts add constraint "hr_parent_contacts_result_check" CHECK ((char_length(result) <= 1000));
alter table public.hr_student_profiles add constraint "hr_student_profiles_pkey" PRIMARY KEY (student_id);
alter table public.hr_student_profiles add constraint "hr_student_profiles_care_note_check" CHECK ((char_length(care_note) <= 300));
alter table public.hr_student_profiles add constraint "hr_student_profiles_class_role_check" CHECK ((char_length(class_role) <= 50));
alter table public.hr_student_profiles add constraint "hr_student_profiles_current_address_check" CHECK ((char_length(current_address) <= 200));
alter table public.hr_student_profiles add constraint "hr_student_profiles_ethnicity_check" CHECK ((char_length(ethnicity) <= 30));
alter table public.hr_student_profiles add constraint "hr_student_profiles_gender_check" CHECK (((gender IS NULL) OR (gender = ANY (ARRAY['nam'::text, 'nu'::text]))));
alter table public.hr_student_profiles add constraint "hr_student_profiles_group_name_check" CHECK ((char_length(group_name) <= 30));
alter table public.hr_student_profiles add constraint "hr_student_profiles_permanent_address_check" CHECK ((char_length(permanent_address) <= 200));
alter table public.hr_student_profiles add constraint "hr_student_profiles_photo_check" CHECK (((photo IS NULL) OR (char_length(photo) <= 60000)));
alter table public.hr_student_profiles add constraint "hr_student_profiles_private_note_check" CHECK ((char_length(private_note) <= 2000));
alter table public.hr_student_profiles add constraint "hr_student_profiles_seat_check" CHECK ((char_length(seat) <= 10));
alter table public.hr_student_profiles add constraint "hr_student_profiles_status_check" CHECK ((status = ANY (ARRAY['dang_hoc'::text, 'chuyen_den'::text, 'chuyen_di'::text, 'nghi_hoc'::text])));
alter table public.hr_weekly_results add constraint "hr_weekly_results_pkey" PRIMARY KEY (class_id, student_id, week_start);
alter table public.hr_weekly_results add constraint "hr_weekly_results_level_check" CHECK ((level = ANY (ARRAY['tot'::text, 'kha'::text, 'dat'::text, 'chua_dat'::text])));
alter table public.hr_weekly_results add constraint "hr_weekly_results_note_check" CHECK ((char_length(note) <= 300));
alter table public.hw_assignments add constraint "hw_assignments_pkey" PRIMARY KEY (id);
alter table public.hw_assignments add constraint "hw_assignments_check" CHECK ((closes_at > opens_at));
alter table public.hw_assignments add constraint "hw_assignments_note_check" CHECK ((char_length(note) <= 2000));
alter table public.hw_assignments add constraint "hw_assignments_show_key_check" CHECK ((show_key = ANY (ARRAY['never'::text, 'after_close'::text])));
alter table public.hw_assignments add constraint "hw_assignments_title_check" CHECK (((char_length(title) >= 1) AND (char_length(title) <= 200)));
alter table public.hw_photos add constraint "hw_photos_pkey" PRIMARY KEY (id);
alter table public.hw_photos add constraint "hw_photos_path_check" CHECK ((char_length(path) <= 300));
alter table public.hw_photos add constraint "hw_photos_question_id_check" CHECK (((char_length(question_id) >= 1) AND (char_length(question_id) <= 60)));
alter table public.hw_submissions add constraint "hw_submissions_pkey" PRIMARY KEY (id);
alter table public.hw_submissions add constraint "hw_submissions_assignment_id_student_id_key" UNIQUE (assignment_id, student_id);
alter table public.hw_submissions add constraint "hw_submissions_teacher_note_check" CHECK ((char_length(teacher_note) <= 2000));
alter table public.hw_submissions add constraint "hw_submissions_teacher_score_check" CHECK (((teacher_score IS NULL) OR ((teacher_score >= (0)::numeric) AND (teacher_score <= (10)::numeric))));
alter table public.hw_targets add constraint "hw_targets_pkey" PRIMARY KEY (assignment_id, student_id);
alter table public.lesson111_students add constraint "lesson111_students_pkey" PRIMARY KEY (id);
alter table public.lesson111_students add constraint "lesson111_students_classroom_id_slot_key" UNIQUE (classroom_id, slot);
alter table public.lesson_ai_prepared add constraint "lesson_ai_prepared_pkey" PRIMARY KEY (owner_id, question_key);
alter table public.lesson_ai_prepared add constraint "lesson_ai_prepared_answer_check" CHECK ((char_length(answer) <= 20000));
alter table public.lesson_ai_solutions add constraint "lesson_ai_solutions_pkey" PRIMARY KEY (id);
alter table public.lesson_ai_solutions add constraint "lesson_ai_solutions_classroom_id_question_key_key" UNIQUE (classroom_id, question_key);
alter table public.lessons add constraint "lessons_pkey" PRIMARY KEY (id);
alter table public.lessons add constraint "lessons_owner_id_lesson_key_key" UNIQUE (owner_id, lesson_key);
alter table public.offline_test_papers add constraint "offline_test_papers_pkey" PRIMARY KEY (id);
alter table public.offline_test_papers add constraint "offline_test_papers_pages_check" CHECK (((pages >= 1) AND (pages <= 50)));
alter table public.offline_test_papers add constraint "offline_test_papers_path_check" CHECK (((path IS NULL) OR (char_length(path) <= 300)));
alter table public.offline_test_papers add constraint "offline_test_papers_score_check" CHECK (((score IS NULL) OR ((score >= (0)::numeric) AND (score <= (10)::numeric))));
alter table public.offline_test_papers add constraint "offline_test_papers_test_id_student_id_key" UNIQUE (test_id, student_id);
alter table public.offline_tests add constraint "offline_tests_pkey" PRIMARY KEY (id);
alter table public.offline_tests add constraint "offline_tests_subject_check" CHECK ((char_length(subject) <= 100));
alter table public.offline_tests add constraint "offline_tests_title_check" CHECK (((char_length(title) >= 1) AND (char_length(title) <= 200)));
alter table public.slide_game_photos add constraint "slide_game_photos_pkey" PRIMARY KEY (id);
alter table public.slide_game_photos add constraint "slide_game_photos_src_check" CHECK ((char_length(src) <= 400000));
alter table public.slide_game_photos add constraint "slide_game_photos_step_check" CHECK ((step >= 0));
alter table public.slide_game_players add constraint "slide_game_players_pkey" PRIMARY KEY (id);
alter table public.slide_game_players add constraint "slide_game_players_access_hash_check" CHECK ((char_length(access_hash) <= 64));
alter table public.slide_game_players add constraint "slide_game_players_name_check" CHECK ((char_length(name) <= 80));
alter table public.slide_game_players add constraint "slide_game_players_player_key_check" CHECK ((char_length(player_key) <= 120));
alter table public.slide_game_players add constraint "slide_game_players_step_check" CHECK ((step >= 0));
alter table public.slide_game_players add constraint "slide_game_players_team_number_check" CHECK (((team_number IS NULL) OR ((team_number >= 1) AND (team_number <= 10))));
alter table public.slide_game_runs add constraint "slide_game_runs_pkey" PRIMARY KEY (id);
alter table public.slide_game_runs add constraint "slide_game_runs_classroom_id_slide_id_key" UNIQUE (classroom_id, slide_id);
alter table public.slide_game_runs add constraint "slide_game_runs_slide_id_check" CHECK (((char_length(slide_id) >= 1) AND (char_length(slide_id) <= 100)));
alter table public.classroom_teams add constraint "classroom_teams_classroom_id_fkey" FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE CASCADE;
alter table public.exam_answer_events add constraint "exam_answer_events_attempt_id_fkey" FOREIGN KEY (attempt_id) REFERENCES public.exam_attempts(id) ON DELETE CASCADE;
alter table public.exam_answers add constraint "exam_answers_attempt_id_fkey" FOREIGN KEY (attempt_id) REFERENCES public.exam_attempts(id) ON DELETE CASCADE;
alter table public.exam_assignments add constraint "exam_assignments_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.exam_assignments add constraint "exam_assignments_matrix_id_fkey" FOREIGN KEY (matrix_id) REFERENCES public.exam_matrices(id) ON DELETE SET NULL;
alter table public.exam_assignments add constraint "exam_assignments_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_attempts add constraint "exam_attempts_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public.exam_assignments(id) ON DELETE CASCADE;
alter table public.exam_attempts add constraint "exam_attempts_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_attempts add constraint "exam_attempts_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_banks add constraint "exam_banks_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_banks add constraint "exam_banks_topic_id_fkey" FOREIGN KEY (topic_id) REFERENCES public.exam_topics(id);
alter table public.exam_classes add constraint "exam_classes_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_connection_events add constraint "exam_connection_events_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public.exam_assignments(id) ON DELETE CASCADE;
alter table public.exam_connection_events add constraint "exam_connection_events_attempt_id_fkey" FOREIGN KEY (attempt_id) REFERENCES public.exam_attempts(id) ON DELETE CASCADE;
alter table public.exam_connection_events add constraint "exam_connection_events_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_connection_events add constraint "exam_connection_events_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_device_bindings add constraint "exam_device_bindings_device_id_fkey" FOREIGN KEY (device_id) REFERENCES public.exam_devices(id) ON DELETE CASCADE;
alter table public.exam_device_bindings add constraint "exam_device_bindings_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_device_bindings add constraint "exam_device_bindings_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_device_logs add constraint "exam_device_logs_device_id_fkey" FOREIGN KEY (device_id) REFERENCES public.exam_devices(id) ON DELETE SET NULL;
alter table public.exam_device_logs add constraint "exam_device_logs_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_device_logs add constraint "exam_device_logs_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_device_settings add constraint "exam_device_settings_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.exam_device_settings add constraint "exam_device_settings_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_devices add constraint "exam_devices_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_lesson_assignments add constraint "exam_lesson_assignments_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.exam_lesson_assignments add constraint "exam_lesson_assignments_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_lesson_views add constraint "exam_lesson_views_lesson_assignment_id_fkey" FOREIGN KEY (lesson_assignment_id) REFERENCES public.exam_lesson_assignments(id) ON DELETE CASCADE;
alter table public.exam_lesson_views add constraint "exam_lesson_views_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_lesson_views add constraint "exam_lesson_views_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_login_logs add constraint "exam_login_logs_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_matrices add constraint "exam_matrices_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_matrices add constraint "exam_matrices_source_bank_id_fkey" FOREIGN KEY (source_bank_id) REFERENCES public.exam_banks(id) ON DELETE SET NULL;
alter table public.exam_notifications add constraint "exam_notifications_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public.exam_assignments(id) ON DELETE CASCADE;
alter table public.exam_notifications add constraint "exam_notifications_lesson_assignment_id_fkey" FOREIGN KEY (lesson_assignment_id) REFERENCES public.exam_lesson_assignments(id) ON DELETE CASCADE;
alter table public.exam_notifications add constraint "exam_notifications_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_notifications add constraint "exam_notifications_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public.exam_assignments(id) ON DELETE CASCADE;
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_attempt_id_fkey" FOREIGN KEY (attempt_id) REFERENCES public.exam_attempts(id) ON DELETE SET NULL;
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_paper_sheets add constraint "exam_paper_sheets_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_questions add constraint "exam_questions_bank_id_fkey" FOREIGN KEY (bank_id) REFERENCES public.exam_banks(id) ON DELETE CASCADE;
alter table public.exam_questions add constraint "exam_questions_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_retake_grants add constraint "exam_retake_grants_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public.exam_assignments(id) ON DELETE CASCADE;
alter table public.exam_retake_grants add constraint "exam_retake_grants_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_retake_grants add constraint "exam_retake_grants_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_retake_grants add constraint "exam_retake_grants_used_attempt_id_fkey" FOREIGN KEY (used_attempt_id) REFERENCES public.exam_attempts(id) ON DELETE SET NULL;
alter table public.exam_student_sessions add constraint "exam_student_sessions_device_id_fkey" FOREIGN KEY (device_id) REFERENCES public.exam_devices(id) ON DELETE CASCADE;
alter table public.exam_student_sessions add constraint "exam_student_sessions_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.exam_students add constraint "exam_students_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.exam_students add constraint "exam_students_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_topics add constraint "exam_topics_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.exam_topics add constraint "exam_topics_parent_id_fkey" FOREIGN KEY (parent_id) REFERENCES public.exam_topics(id);
alter table public.exam_violations add constraint "exam_violations_attempt_id_fkey" FOREIGN KEY (attempt_id) REFERENCES public.exam_attempts(id) ON DELETE CASCADE;
alter table public.exam_violations add constraint "exam_violations_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.gb_bonus add constraint "gb_bonus_book_id_fkey" FOREIGN KEY (book_id) REFERENCES public.gb_books(id) ON DELETE CASCADE;
alter table public.gb_bonus add constraint "gb_bonus_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.gb_bonus_log add constraint "gb_bonus_log_book_id_fkey" FOREIGN KEY (book_id) REFERENCES public.gb_books(id) ON DELETE CASCADE;
alter table public.gb_bonus_log add constraint "gb_bonus_log_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.gb_bonus_log add constraint "gb_bonus_log_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.gb_books add constraint "gb_books_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.gb_books add constraint "gb_books_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.gb_scores add constraint "gb_scores_book_id_fkey" FOREIGN KEY (book_id) REFERENCES public.gb_books(id) ON DELETE CASCADE;
alter table public.gb_scores add constraint "gb_scores_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.gb_subscores add constraint "gb_subscores_book_id_fkey" FOREIGN KEY (book_id) REFERENCES public.gb_books(id) ON DELETE CASCADE;
alter table public.gb_subscores add constraint "gb_subscores_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hr_absences add constraint "hr_absences_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hr_absences add constraint "hr_absences_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_absences add constraint "hr_absences_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hr_attendance_days add constraint "hr_attendance_days_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hr_attendance_days add constraint "hr_attendance_days_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_behavior_events add constraint "hr_behavior_events_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hr_behavior_events add constraint "hr_behavior_events_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_behavior_events add constraint "hr_behavior_events_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hr_class_settings add constraint "hr_class_settings_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hr_class_settings add constraint "hr_class_settings_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_evaluations add constraint "hr_evaluations_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hr_evaluations add constraint "hr_evaluations_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_evaluations add constraint "hr_evaluations_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hr_guardians add constraint "hr_guardians_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_guardians add constraint "hr_guardians_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hr_incidents add constraint "hr_incidents_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hr_incidents add constraint "hr_incidents_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_incidents add constraint "hr_incidents_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hr_parent_contacts add constraint "hr_parent_contacts_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hr_parent_contacts add constraint "hr_parent_contacts_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_parent_contacts add constraint "hr_parent_contacts_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hr_student_profiles add constraint "hr_student_profiles_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_student_profiles add constraint "hr_student_profiles_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hr_weekly_results add constraint "hr_weekly_results_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hr_weekly_results add constraint "hr_weekly_results_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hr_weekly_results add constraint "hr_weekly_results_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hw_assignments add constraint "hw_assignments_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.hw_assignments add constraint "hw_assignments_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hw_photos add constraint "hw_photos_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public.hw_assignments(id) ON DELETE CASCADE;
alter table public.hw_photos add constraint "hw_photos_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hw_photos add constraint "hw_photos_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hw_submissions add constraint "hw_submissions_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public.hw_assignments(id) ON DELETE CASCADE;
alter table public.hw_submissions add constraint "hw_submissions_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.hw_submissions add constraint "hw_submissions_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.hw_targets add constraint "hw_targets_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public.hw_assignments(id) ON DELETE CASCADE;
alter table public.hw_targets add constraint "hw_targets_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.lesson111_students add constraint "lesson111_students_classroom_id_fkey" FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE CASCADE;
alter table public.lesson_ai_solutions add constraint "lesson_ai_solutions_classroom_id_fkey" FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE CASCADE;
alter table public.offline_test_papers add constraint "offline_test_papers_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.offline_test_papers add constraint "offline_test_papers_student_id_fkey" FOREIGN KEY (student_id) REFERENCES public.exam_students(id) ON DELETE CASCADE;
alter table public.offline_test_papers add constraint "offline_test_papers_test_id_fkey" FOREIGN KEY (test_id) REFERENCES public.offline_tests(id) ON DELETE CASCADE;
alter table public.offline_tests add constraint "offline_tests_class_id_fkey" FOREIGN KEY (class_id) REFERENCES public.exam_classes(id) ON DELETE CASCADE;
alter table public.offline_tests add constraint "offline_tests_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.slide_game_photos add constraint "slide_game_photos_player_id_fkey" FOREIGN KEY (player_id) REFERENCES public.slide_game_players(id) ON DELETE CASCADE;
alter table public.slide_game_photos add constraint "slide_game_photos_run_id_fkey" FOREIGN KEY (run_id) REFERENCES public.slide_game_runs(id) ON DELETE CASCADE;
alter table public.slide_game_players add constraint "slide_game_players_exam_student_id_fkey" FOREIGN KEY (exam_student_id) REFERENCES public.exam_students(id) ON DELETE SET NULL;
alter table public.slide_game_players add constraint "slide_game_players_run_id_fkey" FOREIGN KEY (run_id) REFERENCES public.slide_game_runs(id) ON DELETE CASCADE;
alter table public.slide_game_runs add constraint "slide_game_runs_classroom_id_fkey" FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE CASCADE;
CREATE INDEX classrooms_owner_idx ON public.classrooms USING btree (owner_id, created_at DESC);
CREATE INDEX exam_answer_events_attempt_idx ON public.exam_answer_events USING btree (attempt_id, at);
CREATE INDEX exam_assignments_class_idx ON public.exam_assignments USING btree (class_id, opens_at);
CREATE INDEX exam_assignments_owner_idx ON public.exam_assignments USING btree (owner_id);
CREATE INDEX exam_attempts_student_idx ON public.exam_attempts USING btree (student_id, created_at DESC);
CREATE UNIQUE INDEX exam_attempts_one_open_idx ON public.exam_attempts USING btree (assignment_id, student_id) WHERE (status = 'in_progress'::text);
CREATE INDEX exam_attempts_assignment_idx ON public.exam_attempts USING btree (assignment_id, student_id);
CREATE INDEX exam_banks_topic_idx ON public.exam_banks USING btree (topic_id, "position");
CREATE INDEX exam_banks_owner_idx ON public.exam_banks USING btree (owner_id);
CREATE INDEX exam_classes_owner_idx ON public.exam_classes USING btree (owner_id);
CREATE INDEX exam_connection_events_student_only_idx ON public.exam_connection_events USING btree (student_id);
CREATE INDEX exam_connection_events_attempt_idx ON public.exam_connection_events USING btree (attempt_id);
CREATE INDEX exam_connection_events_owner_idx ON public.exam_connection_events USING btree (owner_id);
CREATE INDEX exam_connection_events_student_idx ON public.exam_connection_events USING btree (assignment_id, student_id);
CREATE UNIQUE INDEX exam_device_bindings_one_active_per_student ON public.exam_device_bindings USING btree (student_id) WHERE (status = 'active'::text);
CREATE UNIQUE INDEX exam_device_bindings_one_pending_per_student ON public.exam_device_bindings USING btree (student_id) WHERE (status = 'pending'::text);
CREATE INDEX exam_device_bindings_owner_idx ON public.exam_device_bindings USING btree (owner_id, status);
CREATE UNIQUE INDEX exam_device_bindings_one_active_per_device ON public.exam_device_bindings USING btree (device_id) WHERE (status = 'active'::text);
CREATE INDEX exam_device_logs_student_idx ON public.exam_device_logs USING btree (student_id, at DESC);
CREATE INDEX exam_device_logs_owner_idx ON public.exam_device_logs USING btree (owner_id, at DESC);
CREATE UNIQUE INDEX exam_device_settings_owner_class ON public.exam_device_settings USING btree (owner_id, class_id) WHERE (class_id IS NOT NULL);
CREATE UNIQUE INDEX exam_device_settings_owner_default ON public.exam_device_settings USING btree (owner_id) WHERE (class_id IS NULL);
CREATE INDEX exam_lesson_assignments_owner_idx ON public.exam_lesson_assignments USING btree (owner_id);
CREATE INDEX exam_lesson_views_student_idx ON public.exam_lesson_views USING btree (student_id);
CREATE INDEX exam_lesson_views_owner_idx ON public.exam_lesson_views USING btree (owner_id);
CREATE INDEX exam_login_logs_username_idx ON public.exam_login_logs USING btree (username, at DESC);
CREATE INDEX exam_login_logs_student_idx ON public.exam_login_logs USING btree (student_id, at DESC);
CREATE INDEX exam_matrices_owner_idx ON public.exam_matrices USING btree (owner_id);
CREATE INDEX exam_matrices_source_bank_idx ON public.exam_matrices USING btree (source_bank_id);
CREATE INDEX exam_notifications_assignment_idx ON public.exam_notifications USING btree (assignment_id);
CREATE INDEX exam_notifications_student_idx ON public.exam_notifications USING btree (student_id, created_at DESC);
CREATE INDEX exam_notifications_owner_idx ON public.exam_notifications USING btree (owner_id);
CREATE INDEX exam_notifications_lesson_idx ON public.exam_notifications USING btree (lesson_assignment_id);
CREATE INDEX exam_paper_sheets_owner_idx ON public.exam_paper_sheets USING btree (owner_id, assignment_id);
CREATE INDEX exam_questions_owner_idx ON public.exam_questions USING btree (owner_id);
CREATE INDEX exam_questions_bank_idx ON public.exam_questions USING btree (bank_id, "position");
CREATE INDEX exam_retake_grants_attempt_idx ON public.exam_retake_grants USING btree (used_attempt_id);
CREATE INDEX exam_retake_grants_student_only_idx ON public.exam_retake_grants USING btree (student_id);
CREATE INDEX exam_retake_grants_owner_idx ON public.exam_retake_grants USING btree (owner_id);
CREATE INDEX exam_retake_grants_student_idx ON public.exam_retake_grants USING btree (assignment_id, student_id);
CREATE INDEX exam_student_sessions_device_idx ON public.exam_student_sessions USING btree (device_id);
CREATE INDEX exam_student_sessions_student_idx ON public.exam_student_sessions USING btree (student_id);
CREATE INDEX exam_students_owner_idx ON public.exam_students USING btree (owner_id);
CREATE INDEX exam_students_class_idx ON public.exam_students USING btree (class_id);
CREATE INDEX exam_topics_parent_idx ON public.exam_topics USING btree (parent_id);
CREATE INDEX exam_topics_owner_idx ON public.exam_topics USING btree (owner_id, "position");
CREATE INDEX exam_violations_owner_idx ON public.exam_violations USING btree (owner_id);
CREATE INDEX exam_violations_attempt_idx ON public.exam_violations USING btree (attempt_id, at);
CREATE INDEX gb_bonus_student_idx ON public.gb_bonus USING btree (student_id);
CREATE INDEX gb_bonus_log_student_idx ON public.gb_bonus_log USING btree (student_id);
CREATE INDEX gb_bonus_log_book_student_idx ON public.gb_bonus_log USING btree (book_id, student_id, at);
CREATE INDEX gb_books_owner_idx ON public.gb_books USING btree (owner_id);
CREATE INDEX gb_scores_student_idx ON public.gb_scores USING btree (student_id);
CREATE INDEX gb_subscores_student_idx ON public.gb_subscores USING btree (student_id);
CREATE INDEX hr_absences_class_day_idx ON public.hr_absences USING btree (class_id, day);
CREATE INDEX hr_behavior_events_student_idx ON public.hr_behavior_events USING btree (student_id);
CREATE INDEX hr_behavior_events_owner_idx ON public.hr_behavior_events USING btree (owner_id);
CREATE INDEX hr_behavior_events_class_day_idx ON public.hr_behavior_events USING btree (class_id, day);
CREATE INDEX hr_class_settings_owner_idx ON public.hr_class_settings USING btree (owner_id);
CREATE INDEX hr_evaluations_student_idx ON public.hr_evaluations USING btree (student_id);
CREATE INDEX hr_evaluations_owner_idx ON public.hr_evaluations USING btree (owner_id);
CREATE INDEX hr_guardians_student_idx ON public.hr_guardians USING btree (student_id, "position");
CREATE INDEX hr_incidents_owner_idx ON public.hr_incidents USING btree (owner_id);
CREATE INDEX hr_incidents_student_idx ON public.hr_incidents USING btree (student_id);
CREATE INDEX hr_incidents_class_day_idx ON public.hr_incidents USING btree (class_id, day);
CREATE INDEX hr_parent_contacts_student_idx ON public.hr_parent_contacts USING btree (student_id);
CREATE INDEX hr_parent_contacts_owner_idx ON public.hr_parent_contacts USING btree (owner_id);
CREATE INDEX hr_parent_contacts_class_day_idx ON public.hr_parent_contacts USING btree (class_id, day);
CREATE INDEX hr_student_profiles_owner_idx ON public.hr_student_profiles USING btree (owner_id);
CREATE INDEX hr_weekly_results_student_idx ON public.hr_weekly_results USING btree (student_id);
CREATE INDEX hr_weekly_results_owner_idx ON public.hr_weekly_results USING btree (owner_id);
CREATE INDEX hw_assignments_class_idx ON public.hw_assignments USING btree (class_id, opens_at);
CREATE INDEX hw_assignments_owner_idx ON public.hw_assignments USING btree (owner_id, created_at DESC);
CREATE INDEX hw_photos_assignment_idx ON public.hw_photos USING btree (assignment_id, student_id);
CREATE INDEX hw_submissions_student_idx ON public.hw_submissions USING btree (student_id);
CREATE INDEX hw_targets_student_idx ON public.hw_targets USING btree (student_id);
CREATE INDEX offline_test_papers_student_idx ON public.offline_test_papers USING btree (student_id);
CREATE INDEX offline_tests_owner_idx ON public.offline_tests USING btree (owner_id, created_at DESC);
CREATE INDEX offline_tests_class_idx ON public.offline_tests USING btree (class_id, test_date DESC);
CREATE INDEX slide_game_photos_player_idx ON public.slide_game_photos USING btree (player_id, step);
CREATE UNIQUE INDEX slide_game_players_key_idx ON public.slide_game_players USING btree (run_id, player_key) WHERE (player_key <> ''::text);
CREATE UNIQUE INDEX slide_game_players_exam_idx ON public.slide_game_players USING btree (run_id, exam_student_id) WHERE (exam_student_id IS NOT NULL);
CREATE INDEX slide_game_players_run_idx ON public.slide_game_players USING btree (run_id, created_at);
CREATE UNIQUE INDEX slide_game_players_team_idx ON public.slide_game_players USING btree (run_id, team_number) WHERE (team_number IS NOT NULL);
CREATE INDEX slide_game_runs_visible_idx ON public.slide_game_runs USING btree (classroom_id, visible, shown_at DESC);
CREATE INDEX slide_game_runs_classroom_idx ON public.slide_game_runs USING btree (classroom_id, released_at DESC);

CREATE OR REPLACE FUNCTION public.begin_classroom_activity(room_id uuid, activity integer)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF activity = 1 THEN
    UPDATE classrooms SET started_at = CASE WHEN started_at IS NULL OR started_at > now() THEN now() ELSE started_at END
      WHERE id = room_id AND owner_id = auth.uid() AND NOT closed RETURNING started_at INTO result;
  ELSIF activity = 2 THEN
    UPDATE classrooms SET activity2_started_at = CASE WHEN activity2_started_at IS NULL OR activity2_started_at > now() THEN now() ELSE activity2_started_at END
      WHERE id = room_id AND owner_id = auth.uid() AND NOT closed RETURNING activity2_started_at INTO result;
  ELSIF activity = 3 THEN
    UPDATE classrooms SET practice1_started_at = CASE WHEN practice1_started_at IS NULL OR practice1_started_at > now() THEN now() ELSE practice1_started_at END
      WHERE id = room_id AND owner_id = auth.uid() AND NOT closed RETURNING practice1_started_at INTO result;
  ELSIF activity = 4 THEN
    UPDATE classrooms SET photo_started_at = CASE WHEN photo_started_at IS NULL OR photo_started_at > now() THEN now() ELSE photo_started_at END
      WHERE id = room_id AND owner_id = auth.uid() AND NOT closed RETURNING photo_started_at INTO result;
  ELSIF activity = 5 THEN
    UPDATE classrooms SET activity3_started_at = CASE WHEN activity3_started_at IS NULL OR activity3_started_at > now() THEN now() ELSE activity3_started_at END
      WHERE id = room_id AND owner_id = auth.uid() AND NOT closed RETURNING activity3_started_at INTO result;
  ELSIF activity = 6 THEN
    UPDATE classrooms SET quiz_started_at = CASE WHEN quiz_started_at IS NULL OR quiz_started_at > now() THEN now() ELSE quiz_started_at END
      WHERE id = room_id AND owner_id = auth.uid() AND NOT closed RETURNING quiz_started_at INTO result;
  ELSE
    RAISE EXCEPTION 'invalid activity';
  END IF;
  RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.begin_classroom_assignment(room_id uuid)
 RETURNS timestamp with time zone
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.begin_classroom_activity(room_id, 1);
$function$;

CREATE OR REPLACE FUNCTION public.exam_device_approve(p_owner uuid, p_binding_id uuid, p_lock_hours integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  p public.exam_device_bindings;
  d public.exam_devices;
  old public.exam_device_bindings;
BEGIN
  SELECT * INTO p FROM public.exam_device_bindings
   WHERE id = p_binding_id AND owner_id = p_owner AND status = 'pending';
  IF p.id IS NULL THEN RETURN false; END IF;
  SELECT * INTO d FROM public.exam_devices WHERE id = p.device_id;
  PERFORM public.exam_device_lock(ARRAY['s:' || p.student_id::text, 'd:' || p_owner::text || ':' || d.device_hash]);
  -- đọc lại sau khi có khóa
  SELECT * INTO p FROM public.exam_device_bindings WHERE id = p_binding_id AND status = 'pending' FOR UPDATE;
  IF p.id IS NULL THEN RETURN false; END IF;
  FOR old IN SELECT * FROM public.exam_device_bindings
              WHERE status = 'active' AND (student_id = p.student_id OR device_id = p.device_id)
              FOR UPDATE LOOP
    UPDATE public.exam_device_bindings
       SET status = 'released', released_at = now(), release_reason = 'approved_elsewhere'
     WHERE id = old.id;
    DELETE FROM public.exam_student_sessions WHERE student_id = old.student_id;
  END LOOP;
  UPDATE public.exam_devices SET status = 'active' WHERE id = p.device_id;
  UPDATE public.exam_device_bindings
     SET status = 'active', bound_at = now(),
         locked_until = now() + make_interval(hours => greatest(1, least(720, p_lock_hours)))
   WHERE id = p.id;
  INSERT INTO public.exam_device_logs (owner_id, student_id, device_id, event)
  VALUES (p_owner, p.student_id, p.device_id, 'approve');
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.exam_device_lock(p_keys text[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE k text;
BEGIN
  FOR k IN SELECT DISTINCT x FROM unnest(p_keys) AS x WHERE x IS NOT NULL ORDER BY x LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('exam-device:' || k, 0));
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.exam_device_login(p_owner uuid, p_student uuid, p_device_hash text, p_label text, p_device_type text, p_browser text, p_user_agent text, p_token_hash text, p_session_expires timestamp with time zone, p_lock_hours integer, p_require_approval boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_device public.exam_devices;
  v_mine public.exam_device_bindings;     -- liên kết đang hoạt động của học sinh
  v_there public.exam_device_bindings;    -- liên kết đang hoạt động của thiết bị
  v_event text;
BEGIN
  PERFORM public.exam_device_lock(ARRAY['s:' || p_student::text, 'd:' || p_owner::text || ':' || p_device_hash]);

  INSERT INTO public.exam_devices (owner_id, device_hash, label, device_type, browser, user_agent)
  VALUES (p_owner, p_device_hash, left(coalesce(p_label, ''), 80), p_device_type,
          left(coalesce(p_browser, ''), 40), left(coalesce(p_user_agent, ''), 300))
  ON CONFLICT (owner_id, device_hash) DO UPDATE
    SET last_seen_at = now(), label = EXCLUDED.label, device_type = EXCLUDED.device_type,
        browser = EXCLUDED.browser, user_agent = EXCLUDED.user_agent
  RETURNING * INTO v_device;

  IF v_device.status = 'blocked' THEN
    INSERT INTO public.exam_device_logs (owner_id, student_id, device_id, event, reason)
    VALUES (p_owner, p_student, v_device.id, 'refused', 'device_blocked');
    RETURN jsonb_build_object('ok', false, 'reason', 'device_blocked');
  END IF;

  SELECT * INTO v_mine FROM public.exam_device_bindings
   WHERE student_id = p_student AND status = 'active' FOR UPDATE;
  SELECT * INTO v_there FROM public.exam_device_bindings
   WHERE device_id = v_device.id AND status = 'active' FOR UPDATE;

  -- Đúng thiết bị đã liên kết: xác nhận, ghi phiên mới.
  IF v_mine.id IS NOT NULL AND v_mine.device_id = v_device.id THEN
    UPDATE public.exam_device_bindings SET session_id = p_token_hash WHERE id = v_mine.id;
    INSERT INTO public.exam_student_sessions (token_hash, student_id, user_agent, expires_at, device_id)
    VALUES (p_token_hash, p_student, left(coalesce(p_user_agent, ''), 300), p_session_expires, v_device.id);
    INSERT INTO public.exam_device_logs (owner_id, student_id, device_id, event)
    VALUES (p_owner, p_student, v_device.id, 'login');
    RETURN jsonb_build_object('ok', true, 'locked_until', v_mine.locked_until);
  END IF;

  -- Thiết bị đang thuộc tài khoản khác và còn trong thời gian khóa.
  IF v_there.id IS NOT NULL AND v_there.locked_until > now() THEN
    INSERT INTO public.exam_device_logs (owner_id, student_id, device_id, event, reason)
    VALUES (p_owner, p_student, v_device.id, 'refused', 'device_taken');
    RETURN jsonb_build_object('ok', false, 'reason', 'device_taken', 'locked_until', v_there.locked_until);
  END IF;

  -- Tài khoản đang liên kết thiết bị khác và còn trong thời gian khóa.
  IF v_mine.id IS NOT NULL AND v_mine.locked_until > now() THEN
    INSERT INTO public.exam_device_logs (owner_id, student_id, device_id, event, reason)
    VALUES (p_owner, p_student, v_device.id, 'refused', 'account_elsewhere');
    RETURN jsonb_build_object('ok', false, 'reason', 'account_elsewhere', 'locked_until', v_mine.locked_until);
  END IF;

  -- Cần giáo viên duyệt: ghi yêu cầu chờ duyệt (một yêu cầu mỗi học sinh), từ chối lần này.
  IF p_require_approval THEN
    DELETE FROM public.exam_device_bindings WHERE student_id = p_student AND status = 'pending';
    INSERT INTO public.exam_device_bindings (owner_id, student_id, device_id, status)
    VALUES (p_owner, p_student, v_device.id, 'pending');
    INSERT INTO public.exam_device_logs (owner_id, student_id, device_id, event, reason)
    VALUES (p_owner, p_student, v_device.id, 'pending', 'not_approved');
    RETURN jsonb_build_object('ok', false, 'reason', 'not_approved');
  END IF;

  -- Hết khóa (hoặc chưa có liên kết): chuyển liên kết. Phiên cũ của những người bị gỡ bị xóa.
  v_event := CASE WHEN v_mine.id IS NULL THEN 'bind' ELSE 'transfer' END;
  IF v_mine.id IS NOT NULL THEN
    UPDATE public.exam_device_bindings
       SET status = 'released', released_at = now(), release_reason = 'transferred'
     WHERE id = v_mine.id;
  END IF;
  IF v_there.id IS NOT NULL THEN
    UPDATE public.exam_device_bindings
       SET status = 'released', released_at = now(), release_reason = 'replaced'
     WHERE id = v_there.id;
    DELETE FROM public.exam_student_sessions WHERE student_id = v_there.student_id;
  END IF;
  DELETE FROM public.exam_student_sessions WHERE student_id = p_student;
  DELETE FROM public.exam_device_bindings WHERE student_id = p_student AND status = 'pending';

  INSERT INTO public.exam_device_bindings (owner_id, student_id, device_id, status, bound_at, locked_until, session_id)
  VALUES (p_owner, p_student, v_device.id, 'active', now(),
          now() + make_interval(hours => greatest(1, least(720, p_lock_hours))), p_token_hash)
  RETURNING * INTO v_mine;
  INSERT INTO public.exam_student_sessions (token_hash, student_id, user_agent, expires_at, device_id)
  VALUES (p_token_hash, p_student, left(coalesce(p_user_agent, ''), 300), p_session_expires, v_device.id);
  INSERT INTO public.exam_device_logs (owner_id, student_id, device_id, event)
  VALUES (p_owner, p_student, v_device.id, v_event);
  RETURN jsonb_build_object('ok', true, 'locked_until', v_mine.locked_until);
END $function$;

CREATE OR REPLACE FUNCTION public.exam_device_release(p_owner uuid, p_binding_ids uuid[], p_action text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  b public.exam_device_bindings;
  n integer := 0;
BEGIN
  IF p_action NOT IN ('unlock', 'revoke', 'cancel') THEN
    RAISE EXCEPTION 'invalid action %', p_action;
  END IF;
  -- khóa tất cả học sinh liên quan một lần, theo thứ tự cố định
  PERFORM public.exam_device_lock(ARRAY(
    SELECT 's:' || student_id::text FROM public.exam_device_bindings
     WHERE id = ANY (p_binding_ids) AND owner_id = p_owner));
  FOR b IN SELECT * FROM public.exam_device_bindings
            WHERE id = ANY (p_binding_ids) AND owner_id = p_owner
              AND status = CASE WHEN p_action = 'cancel' THEN 'pending' ELSE 'active' END
            ORDER BY id LOOP
    UPDATE public.exam_device_bindings
       SET status = 'released', released_at = now(),
           release_reason = CASE p_action WHEN 'unlock' THEN 'unlocked' WHEN 'revoke' THEN 'revoked' ELSE 'cancelled' END
     WHERE id = b.id AND status = b.status;
    IF NOT FOUND THEN CONTINUE; END IF;
    IF p_action <> 'cancel' THEN
      DELETE FROM public.exam_student_sessions WHERE student_id = b.student_id;
    END IF;
    IF p_action = 'revoke' THEN
      UPDATE public.exam_devices SET status = 'blocked' WHERE id = b.device_id AND owner_id = p_owner;
    END IF;
    INSERT INTO public.exam_device_logs (owner_id, student_id, device_id, event, reason)
    VALUES (p_owner, b.student_id, b.device_id,
            CASE p_action WHEN 'revoke' THEN 'revoke' ELSE 'unlock' END,
            CASE p_action WHEN 'cancel' THEN 'cancelled' ELSE '' END);
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.exam_topic_is_mine(_topic_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.exam_topics t
    WHERE t.id = _topic_id AND t.owner_id = (select auth.uid())
  );
$function$;

CREATE OR REPLACE FUNCTION public.set_classroom_activity(room_id uuid, activity integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF activity < 1 OR activity > 6 THEN RAISE EXCEPTION 'invalid activity'; END IF;
  UPDATE classrooms SET current_activity = activity
    WHERE id = room_id AND owner_id = auth.uid() RETURNING current_activity INTO result;
  RETURN result;
END $function$;


-- Quyền
alter table public.classroom_teams enable row level security;
revoke all on public.classroom_teams from public, anon, authenticated, service_role;
grant all on public.classroom_teams to anon;
grant all on public.classroom_teams to authenticated;
grant all on public.classroom_teams to service_role;
alter table public.classrooms enable row level security;
revoke all on public.classrooms from public, anon, authenticated, service_role;
grant all on public.classrooms to anon;
grant all on public.classrooms to authenticated;
grant all on public.classrooms to service_role;
alter table public.exam_answer_events enable row level security;
revoke all on public.exam_answer_events from public, anon, authenticated, service_role;
grant all on public.exam_answer_events to anon;
grant all on public.exam_answer_events to authenticated;
grant all on public.exam_answer_events to service_role;
alter table public.exam_answers enable row level security;
revoke all on public.exam_answers from public, anon, authenticated, service_role;
grant all on public.exam_answers to anon;
grant all on public.exam_answers to authenticated;
grant all on public.exam_answers to service_role;
alter table public.exam_assignments enable row level security;
revoke all on public.exam_assignments from public, anon, authenticated, service_role;
grant all on public.exam_assignments to anon;
grant all on public.exam_assignments to authenticated;
grant all on public.exam_assignments to service_role;
alter table public.exam_attempts enable row level security;
revoke all on public.exam_attempts from public, anon, authenticated, service_role;
grant all on public.exam_attempts to anon;
grant all on public.exam_attempts to authenticated;
grant all on public.exam_attempts to service_role;
alter table public.exam_banks enable row level security;
revoke all on public.exam_banks from public, anon, authenticated, service_role;
grant all on public.exam_banks to anon;
grant all on public.exam_banks to authenticated;
grant all on public.exam_banks to service_role;
alter table public.exam_classes enable row level security;
revoke all on public.exam_classes from public, anon, authenticated, service_role;
grant all on public.exam_classes to anon;
grant all on public.exam_classes to authenticated;
grant all on public.exam_classes to service_role;
alter table public.exam_connection_events enable row level security;
revoke all on public.exam_connection_events from public, anon, authenticated, service_role;
grant all on public.exam_connection_events to anon;
grant all on public.exam_connection_events to authenticated;
grant all on public.exam_connection_events to service_role;
alter table public.exam_device_bindings enable row level security;
revoke all on public.exam_device_bindings from public, anon, authenticated, service_role;
grant all on public.exam_device_bindings to anon;
grant all on public.exam_device_bindings to authenticated;
grant all on public.exam_device_bindings to service_role;
alter table public.exam_device_logs enable row level security;
revoke all on public.exam_device_logs from public, anon, authenticated, service_role;
grant all on public.exam_device_logs to anon;
grant all on public.exam_device_logs to authenticated;
grant all on public.exam_device_logs to service_role;
alter table public.exam_device_settings enable row level security;
revoke all on public.exam_device_settings from public, anon, authenticated, service_role;
grant all on public.exam_device_settings to anon;
grant all on public.exam_device_settings to authenticated;
grant all on public.exam_device_settings to service_role;
alter table public.exam_devices enable row level security;
revoke all on public.exam_devices from public, anon, authenticated, service_role;
grant all on public.exam_devices to anon;
grant all on public.exam_devices to authenticated;
grant all on public.exam_devices to service_role;
alter table public.exam_lesson_assignments enable row level security;
revoke all on public.exam_lesson_assignments from public, anon, authenticated, service_role;
grant all on public.exam_lesson_assignments to anon;
grant all on public.exam_lesson_assignments to authenticated;
grant all on public.exam_lesson_assignments to service_role;
alter table public.exam_lesson_views enable row level security;
revoke all on public.exam_lesson_views from public, anon, authenticated, service_role;
grant all on public.exam_lesson_views to anon;
grant all on public.exam_lesson_views to authenticated;
grant all on public.exam_lesson_views to service_role;
alter table public.exam_login_logs enable row level security;
revoke all on public.exam_login_logs from public, anon, authenticated, service_role;
grant all on public.exam_login_logs to anon;
grant all on public.exam_login_logs to authenticated;
grant all on public.exam_login_logs to service_role;
alter table public.exam_matrices enable row level security;
revoke all on public.exam_matrices from public, anon, authenticated, service_role;
grant all on public.exam_matrices to anon;
grant all on public.exam_matrices to authenticated;
grant all on public.exam_matrices to service_role;
alter table public.exam_notifications enable row level security;
revoke all on public.exam_notifications from public, anon, authenticated, service_role;
grant all on public.exam_notifications to anon;
grant all on public.exam_notifications to authenticated;
grant all on public.exam_notifications to service_role;
alter table public.exam_paper_sheets enable row level security;
revoke all on public.exam_paper_sheets from public, anon, authenticated, service_role;
grant all on public.exam_paper_sheets to anon;
grant all on public.exam_paper_sheets to authenticated;
grant all on public.exam_paper_sheets to service_role;
alter table public.exam_questions enable row level security;
revoke all on public.exam_questions from public, anon, authenticated, service_role;
grant all on public.exam_questions to anon;
grant all on public.exam_questions to authenticated;
grant all on public.exam_questions to service_role;
alter table public.exam_retake_grants enable row level security;
revoke all on public.exam_retake_grants from public, anon, authenticated, service_role;
grant all on public.exam_retake_grants to anon;
grant all on public.exam_retake_grants to authenticated;
grant all on public.exam_retake_grants to service_role;
alter table public.exam_student_sessions enable row level security;
revoke all on public.exam_student_sessions from public, anon, authenticated, service_role;
grant all on public.exam_student_sessions to anon;
grant all on public.exam_student_sessions to authenticated;
grant all on public.exam_student_sessions to service_role;
alter table public.exam_students enable row level security;
revoke all on public.exam_students from public, anon, authenticated, service_role;
grant all on public.exam_students to anon;
grant all on public.exam_students to authenticated;
grant all on public.exam_students to service_role;
alter table public.exam_topics enable row level security;
revoke all on public.exam_topics from public, anon, authenticated, service_role;
grant all on public.exam_topics to anon;
grant all on public.exam_topics to authenticated;
grant all on public.exam_topics to service_role;
alter table public.exam_violations enable row level security;
revoke all on public.exam_violations from public, anon, authenticated, service_role;
grant all on public.exam_violations to anon;
grant all on public.exam_violations to authenticated;
grant all on public.exam_violations to service_role;
alter table public.gb_bonus enable row level security;
revoke all on public.gb_bonus from public, anon, authenticated, service_role;
grant all on public.gb_bonus to anon;
grant all on public.gb_bonus to authenticated;
grant all on public.gb_bonus to service_role;
alter table public.gb_bonus_log enable row level security;
revoke all on public.gb_bonus_log from public, anon, authenticated, service_role;
grant all on public.gb_bonus_log to anon;
grant all on public.gb_bonus_log to authenticated;
grant all on public.gb_bonus_log to service_role;
alter table public.gb_books enable row level security;
revoke all on public.gb_books from public, anon, authenticated, service_role;
grant all on public.gb_books to anon;
grant all on public.gb_books to authenticated;
grant all on public.gb_books to service_role;
alter table public.gb_scores enable row level security;
revoke all on public.gb_scores from public, anon, authenticated, service_role;
grant all on public.gb_scores to anon;
grant all on public.gb_scores to authenticated;
grant all on public.gb_scores to service_role;
alter table public.gb_subscores enable row level security;
revoke all on public.gb_subscores from public, anon, authenticated, service_role;
grant all on public.gb_subscores to anon;
grant all on public.gb_subscores to authenticated;
grant all on public.gb_subscores to service_role;
alter table public.hr_absences enable row level security;
revoke all on public.hr_absences from public, anon, authenticated, service_role;
grant all on public.hr_absences to anon;
grant all on public.hr_absences to authenticated;
grant all on public.hr_absences to service_role;
alter table public.hr_attendance_days enable row level security;
revoke all on public.hr_attendance_days from public, anon, authenticated, service_role;
grant all on public.hr_attendance_days to anon;
grant all on public.hr_attendance_days to authenticated;
grant all on public.hr_attendance_days to service_role;
alter table public.hr_behavior_events enable row level security;
revoke all on public.hr_behavior_events from public, anon, authenticated, service_role;
grant all on public.hr_behavior_events to anon;
grant all on public.hr_behavior_events to authenticated;
grant all on public.hr_behavior_events to service_role;
alter table public.hr_class_settings enable row level security;
revoke all on public.hr_class_settings from public, anon, authenticated, service_role;
grant all on public.hr_class_settings to anon;
grant all on public.hr_class_settings to authenticated;
grant all on public.hr_class_settings to service_role;
alter table public.hr_evaluations enable row level security;
revoke all on public.hr_evaluations from public, anon, authenticated, service_role;
grant all on public.hr_evaluations to anon;
grant all on public.hr_evaluations to authenticated;
grant all on public.hr_evaluations to service_role;
alter table public.hr_guardians enable row level security;
revoke all on public.hr_guardians from public, anon, authenticated, service_role;
grant all on public.hr_guardians to anon;
grant all on public.hr_guardians to authenticated;
grant all on public.hr_guardians to service_role;
alter table public.hr_incidents enable row level security;
revoke all on public.hr_incidents from public, anon, authenticated, service_role;
grant all on public.hr_incidents to anon;
grant all on public.hr_incidents to authenticated;
grant all on public.hr_incidents to service_role;
alter table public.hr_parent_contacts enable row level security;
revoke all on public.hr_parent_contacts from public, anon, authenticated, service_role;
grant all on public.hr_parent_contacts to anon;
grant all on public.hr_parent_contacts to authenticated;
grant all on public.hr_parent_contacts to service_role;
alter table public.hr_student_profiles enable row level security;
revoke all on public.hr_student_profiles from public, anon, authenticated, service_role;
grant all on public.hr_student_profiles to anon;
grant all on public.hr_student_profiles to authenticated;
grant all on public.hr_student_profiles to service_role;
alter table public.hr_weekly_results enable row level security;
revoke all on public.hr_weekly_results from public, anon, authenticated, service_role;
grant all on public.hr_weekly_results to anon;
grant all on public.hr_weekly_results to authenticated;
grant all on public.hr_weekly_results to service_role;
alter table public.hw_assignments enable row level security;
revoke all on public.hw_assignments from public, anon, authenticated, service_role;
grant all on public.hw_assignments to anon;
grant all on public.hw_assignments to authenticated;
grant all on public.hw_assignments to service_role;
alter table public.hw_photos enable row level security;
revoke all on public.hw_photos from public, anon, authenticated, service_role;
grant all on public.hw_photos to anon;
grant all on public.hw_photos to authenticated;
grant all on public.hw_photos to service_role;
alter table public.hw_submissions enable row level security;
revoke all on public.hw_submissions from public, anon, authenticated, service_role;
grant all on public.hw_submissions to anon;
grant all on public.hw_submissions to authenticated;
grant all on public.hw_submissions to service_role;
alter table public.hw_targets enable row level security;
revoke all on public.hw_targets from public, anon, authenticated, service_role;
grant all on public.hw_targets to anon;
grant all on public.hw_targets to authenticated;
grant all on public.hw_targets to service_role;
alter table public.lesson111_students enable row level security;
revoke all on public.lesson111_students from public, anon, authenticated, service_role;
grant all on public.lesson111_students to anon;
grant all on public.lesson111_students to authenticated;
grant all on public.lesson111_students to service_role;
alter table public.lesson_ai_prepared enable row level security;
revoke all on public.lesson_ai_prepared from public, anon, authenticated, service_role;
grant all on public.lesson_ai_prepared to anon;
grant all on public.lesson_ai_prepared to authenticated;
grant all on public.lesson_ai_prepared to service_role;
alter table public.lesson_ai_solutions enable row level security;
revoke all on public.lesson_ai_solutions from public, anon, authenticated, service_role;
grant all on public.lesson_ai_solutions to anon;
grant all on public.lesson_ai_solutions to authenticated;
grant all on public.lesson_ai_solutions to service_role;
alter table public.lessons enable row level security;
revoke all on public.lessons from public, anon, authenticated, service_role;
grant all on public.lessons to anon;
grant all on public.lessons to authenticated;
grant all on public.lessons to service_role;
alter table public.offline_test_papers enable row level security;
revoke all on public.offline_test_papers from public, anon, authenticated, service_role;
grant all on public.offline_test_papers to anon;
grant all on public.offline_test_papers to authenticated;
grant all on public.offline_test_papers to service_role;
alter table public.offline_tests enable row level security;
revoke all on public.offline_tests from public, anon, authenticated, service_role;
grant all on public.offline_tests to anon;
grant all on public.offline_tests to authenticated;
grant all on public.offline_tests to service_role;
alter table public.slide_game_photos enable row level security;
revoke all on public.slide_game_photos from public, anon, authenticated, service_role;
grant all on public.slide_game_photos to anon;
grant all on public.slide_game_photos to authenticated;
grant all on public.slide_game_photos to service_role;
alter table public.slide_game_players enable row level security;
revoke all on public.slide_game_players from public, anon, authenticated, service_role;
grant all on public.slide_game_players to anon;
grant all on public.slide_game_players to authenticated;
grant all on public.slide_game_players to service_role;
alter table public.slide_game_runs enable row level security;
revoke all on public.slide_game_runs from public, anon, authenticated, service_role;
grant all on public.slide_game_runs to anon;
grant all on public.slide_game_runs to authenticated;
grant all on public.slide_game_runs to service_role;
grant usage, select on all sequences in schema public to service_role, authenticated;
grant usage on schema public to anon, authenticated, service_role;
revoke execute on function public.begin_classroom_activity(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.begin_classroom_activity(uuid,integer) to authenticated;
grant execute on function public.begin_classroom_activity(uuid,integer) to service_role;
revoke execute on function public.begin_classroom_assignment(uuid) from public, anon, authenticated, service_role;
grant execute on function public.begin_classroom_assignment(uuid) to authenticated;
grant execute on function public.begin_classroom_assignment(uuid) to service_role;
revoke execute on function public.exam_device_approve(uuid,uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.exam_device_approve(uuid,uuid,integer) to service_role;
revoke execute on function public.exam_device_lock(text[]) from public, anon, authenticated, service_role;
grant execute on function public.exam_device_lock(text[]) to service_role;
revoke execute on function public.exam_device_login(uuid,uuid,text,text,text,text,text,text,timestamp with time zone,integer,boolean) from public, anon, authenticated, service_role;
grant execute on function public.exam_device_login(uuid,uuid,text,text,text,text,text,text,timestamp with time zone,integer,boolean) to service_role;
revoke execute on function public.exam_device_release(uuid,uuid[],text) from public, anon, authenticated, service_role;
grant execute on function public.exam_device_release(uuid,uuid[],text) to service_role;
revoke execute on function public.exam_topic_is_mine(uuid) from public, anon, authenticated, service_role;
grant execute on function public.exam_topic_is_mine(uuid) to anon;
grant execute on function public.exam_topic_is_mine(uuid) to authenticated;
grant execute on function public.exam_topic_is_mine(uuid) to service_role;
revoke execute on function public.set_classroom_activity(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.set_classroom_activity(uuid,integer) to authenticated;
grant execute on function public.set_classroom_activity(uuid,integer) to service_role;

create policy "Owners create lessons" on public.lessons for insert to authenticated with check ((owner_id = auth.uid()));
create policy "Owners update lessons" on public.lessons for update to authenticated using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Owners read lessons" on public.lessons for select to authenticated using ((owner_id = auth.uid()));
create policy "Owners read classrooms" on public.classrooms for select to authenticated using ((owner_id = auth.uid()));
create policy "Owners delete lessons" on public.lessons for delete to authenticated using ((owner_id = auth.uid()));
create policy "Owners create classrooms" on public.classrooms for insert to authenticated with check ((owner_id = auth.uid()));
create policy "Owners update classrooms" on public.classrooms for update to authenticated using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Owners delete classrooms" on public.classrooms for delete to authenticated using ((owner_id = auth.uid()));
create policy "Room owners read teams" on public.classroom_teams for select to authenticated using ((EXISTS ( SELECT 1
   FROM classrooms c
  WHERE ((c.id = classroom_teams.classroom_id) AND (c.owner_id = auth.uid())))));
create policy "Teachers read their prepared answers" on public.lesson_ai_prepared for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers add their prepared answers" on public.lesson_ai_prepared for insert to authenticated with check ((owner_id = auth.uid()));
create policy "Room owners read students" on public.lesson111_students for select to authenticated using ((EXISTS ( SELECT 1
   FROM classrooms c
  WHERE ((c.id = lesson111_students.classroom_id) AND (c.owner_id = auth.uid())))));
create policy "Room owners read AI solutions" on public.lesson_ai_solutions for select to authenticated using ((EXISTS ( SELECT 1
   FROM classrooms c
  WHERE ((c.id = lesson_ai_solutions.classroom_id) AND (c.owner_id = auth.uid())))));
create policy "Room owners save AI solutions" on public.lesson_ai_solutions for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM classrooms c
  WHERE ((c.id = lesson_ai_solutions.classroom_id) AND (c.owner_id = auth.uid())))));
create policy "Room owners replace AI solutions" on public.lesson_ai_solutions for update to authenticated using ((EXISTS ( SELECT 1
   FROM classrooms c
  WHERE ((c.id = lesson_ai_solutions.classroom_id) AND (c.owner_id = auth.uid()))))) with check ((EXISTS ( SELECT 1
   FROM classrooms c
  WHERE ((c.id = lesson_ai_solutions.classroom_id) AND (c.owner_id = auth.uid())))));
create policy "Room owners delete AI solutions" on public.lesson_ai_solutions for delete to authenticated using ((EXISTS ( SELECT 1
   FROM classrooms c
  WHERE ((c.id = lesson_ai_solutions.classroom_id) AND (c.owner_id = auth.uid())))));
create policy "Teachers change their prepared answers" on public.lesson_ai_prepared for update to authenticated using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Teachers remove their prepared answers" on public.lesson_ai_prepared for delete to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read their exam classes" on public.exam_classes for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers add their exam classes" on public.exam_classes for insert to authenticated with check ((owner_id = auth.uid()));
create policy "Teachers change their exam classes" on public.exam_classes for update to authenticated using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Teachers remove their exam classes" on public.exam_classes for delete to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read their banks" on public.exam_banks for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers add their banks" on public.exam_banks for insert to authenticated with check ((owner_id = auth.uid()));
create policy "Teachers change their banks" on public.exam_banks for update to authenticated using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Teachers remove their banks" on public.exam_banks for delete to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read their questions" on public.exam_questions for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers add their questions" on public.exam_questions for insert to authenticated with check (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM exam_banks b
  WHERE ((b.id = exam_questions.bank_id) AND (b.owner_id = auth.uid()))))));
create policy "Teachers change their questions" on public.exam_questions for update to authenticated using ((owner_id = auth.uid())) with check (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM exam_banks b
  WHERE ((b.id = exam_questions.bank_id) AND (b.owner_id = auth.uid()))))));
create policy "Teachers remove their questions" on public.exam_questions for delete to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read their matrices" on public.exam_matrices for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers add their matrices" on public.exam_matrices for insert to authenticated with check ((owner_id = auth.uid()));
create policy "Teachers change their matrices" on public.exam_matrices for update to authenticated using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Teachers remove their matrices" on public.exam_matrices for delete to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read their assignments" on public.exam_assignments for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers add their assignments" on public.exam_assignments for insert to authenticated with check (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM exam_classes c
  WHERE ((c.id = exam_assignments.class_id) AND (c.owner_id = auth.uid()))))));
create policy "Teachers change their assignments" on public.exam_assignments for update to authenticated using ((owner_id = auth.uid())) with check (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM exam_classes c
  WHERE ((c.id = exam_assignments.class_id) AND (c.owner_id = auth.uid()))))));
create policy "Teachers remove their assignments" on public.exam_assignments for delete to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read attempts of their classes" on public.exam_attempts for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read violations of their classes" on public.exam_violations for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read connection events of their classes" on public.exam_connection_events for select to authenticated using ((owner_id = auth.uid()));
create policy "Teachers read their retake grants" on public.exam_retake_grants for select to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "Teachers read notifications they caused" on public.exam_notifications for select to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "Teachers read their lesson assignments" on public.exam_lesson_assignments for select to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "Teachers read lesson views of their classes" on public.exam_lesson_views for select to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "Teachers read their topics" on public.exam_topics for select to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "Teachers remove their topics" on public.exam_topics for delete to authenticated using ((owner_id = ( SELECT auth.uid() AS uid)));
create policy "Teachers add their topics" on public.exam_topics for insert to authenticated with check (((owner_id = ( SELECT auth.uid() AS uid)) AND ((parent_id IS NULL) OR exam_topic_is_mine(parent_id))));
create policy "Teachers change their topics" on public.exam_topics for update to authenticated using ((owner_id = ( SELECT auth.uid() AS uid))) with check (((owner_id = ( SELECT auth.uid() AS uid)) AND ((parent_id IS NULL) OR exam_topic_is_mine(parent_id))));

-- Báo thay đổi ngay cho màn hình đang mở

-- Kho ảnh và tệp
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('app-data', 'app-data', false, null, null) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('board-lessons', 'board-lessons', false, null, null) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('exam-paper-scans', 'exam-paper-scans', false, 800000, array['image/jpeg']) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('hand-marking', 'hand-marking', false, null, null) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('homework-photos', 'homework-photos', false, 1500000, array['image/jpeg', 'image/png', 'image/webp']) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('lesson-media', 'lesson-media', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('lesson-versions', 'lesson-versions', false, null, null) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('offline-tests', 'offline-tests', false, 26214400, array['application/pdf']) on conflict (id) do nothing;
