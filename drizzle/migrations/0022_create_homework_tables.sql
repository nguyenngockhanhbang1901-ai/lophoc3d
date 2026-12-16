-- Bài tập về nhà. Chỉ service_role đọc/ghi (giống các bảng học sinh khác); ảnh nằm trong Storage.
CREATE TABLE public.hw_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.exam_classes(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  questions jsonb NOT NULL,
  opens_at timestamptz NOT NULL DEFAULT now(),
  closes_at timestamptz NOT NULL,
  target_all boolean NOT NULL DEFAULT true,
  show_key text NOT NULL DEFAULT 'after_close' CHECK (show_key IN ('never', 'after_close')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (closes_at > opens_at)
);
CREATE INDEX hw_assignments_owner_idx ON public.hw_assignments (owner_id, created_at DESC);
CREATE INDEX hw_assignments_class_idx ON public.hw_assignments (class_id, opens_at);

CREATE TABLE public.hw_targets (
  assignment_id uuid NOT NULL REFERENCES public.hw_assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.exam_students(id) ON DELETE CASCADE,
  PRIMARY KEY (assignment_id, student_id)
);
CREATE INDEX hw_targets_student_idx ON public.hw_targets (student_id);

CREATE TABLE public.hw_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.hw_assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.exam_students(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  objective_score numeric(5,2),
  teacher_score numeric(4,2) CHECK (teacher_score IS NULL OR (teacher_score >= 0 AND teacher_score <= 10)),
  teacher_note text NOT NULL DEFAULT '' CHECK (char_length(teacher_note) <= 2000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, student_id)
);
CREATE INDEX hw_submissions_student_idx ON public.hw_submissions (student_id);

CREATE TABLE public.hw_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.hw_assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.exam_students(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id text NOT NULL CHECK (char_length(question_id) BETWEEN 1 AND 60),
  path text NOT NULL CHECK (char_length(path) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hw_photos_assignment_idx ON public.hw_photos (assignment_id, student_id);

GRANT ALL ON public.hw_assignments TO service_role;
GRANT ALL ON public.hw_targets TO service_role;
GRANT ALL ON public.hw_submissions TO service_role;
GRANT ALL ON public.hw_photos TO service_role;
ALTER TABLE public.hw_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hw_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hw_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hw_photos ENABLE ROW LEVEL SECURITY;