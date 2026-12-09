-- Chấm điểm & trả bài: bài kiểm tra trên giấy đã scan, mỗi học sinh một file PDF riêng trong Storage. Chỉ service_role đọc/ghi.
CREATE TABLE public.offline_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.exam_classes(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  subject text NOT NULL DEFAULT '' CHECK (char_length(subject) <= 100),
  test_date date NOT NULL DEFAULT current_date,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX offline_tests_owner_idx ON public.offline_tests (owner_id, created_at DESC);
CREATE INDEX offline_tests_class_idx ON public.offline_tests (class_id, test_date DESC);

CREATE TABLE public.offline_test_papers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.offline_tests(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.exam_students(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pages integer NOT NULL DEFAULT 1 CHECK (pages BETWEEN 1 AND 50),
  score numeric(4,2) CHECK (score IS NULL OR (score >= 0 AND score <= 10)),
  path text CHECK (path IS NULL OR char_length(path) <= 300),
  bytes integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (test_id, student_id)
);
CREATE INDEX offline_test_papers_student_idx ON public.offline_test_papers (student_id);

GRANT ALL ON public.offline_tests TO service_role;
GRANT ALL ON public.offline_test_papers TO service_role;
ALTER TABLE public.offline_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_test_papers ENABLE ROW LEVEL SECURITY;