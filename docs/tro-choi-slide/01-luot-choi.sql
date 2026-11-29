-- Trò chơi trong slide (Chế độ bài tập) · Bước 2: lượt chơi trong lớp học (đã áp dụng, migration 0014).
-- Áp dụng qua Lovable (dự án quản lý schema), không đặt vào drizzle/ bằng tay.
-- Cả hai bảng chỉ cấp quyền cho service_role: server functions trong src/lib/slides/game-run.functions.ts
-- kiểm tra giáo viên sở hữu lớp học (classrooms.owner_id) hoặc quyền tham gia của tổ/học sinh
-- rồi mới đọc/ghi, nên đáp án không bao giờ tới trình duyệt học sinh trước khi giáo viên bấm F2.
-- Bổ sung ở 02-hien-thi-va-anh.sql.

CREATE TABLE public.slide_game_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  slide_id text NOT NULL CHECK (char_length(slide_id) BETWEEN 1 AND 100),
  game jsonb NOT NULL,
  released_at timestamptz NOT NULL DEFAULT now(),
  answers_shown boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (classroom_id, slide_id)
);
CREATE INDEX slide_game_runs_classroom_idx ON public.slide_game_runs (classroom_id, released_at DESC);
GRANT ALL ON public.slide_game_runs TO service_role;
ALTER TABLE public.slide_game_runs ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.slide_game_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.slide_game_runs(id) ON DELETE CASCADE,
  team_number integer CHECK (team_number IS NULL OR team_number BETWEEN 1 AND 10),
  name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 80),
  exam_student_id uuid REFERENCES public.exam_students(id) ON DELETE SET NULL,
  access_hash text NOT NULL DEFAULT '' CHECK (char_length(access_hash) <= 64),
  step integer NOT NULL DEFAULT 0 CHECK (step >= 0),
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  timings jsonb NOT NULL DEFAULT '[]'::jsonb,
  completed_at timestamptz,
  revision integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX slide_game_players_team_idx ON public.slide_game_players (run_id, team_number) WHERE team_number IS NOT NULL;
CREATE UNIQUE INDEX slide_game_players_exam_idx ON public.slide_game_players (run_id, exam_student_id) WHERE exam_student_id IS NOT NULL;
CREATE INDEX slide_game_players_run_idx ON public.slide_game_players (run_id, created_at);
GRANT ALL ON public.slide_game_players TO service_role;
ALTER TABLE public.slide_game_players ENABLE ROW LEVEL SECURITY;
