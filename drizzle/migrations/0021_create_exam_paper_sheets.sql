-- Thi trên giấy: mỗi học sinh một đề in riêng (bốc từ ma trận), quét phiếu tô để chấm.
-- Bảng chỉ cấp quyền cho service_role (giống các bảng học sinh khác).
CREATE TABLE public.exam_paper_sheets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL REFERENCES public.exam_assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.exam_students(id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^[0-9]{6}$'),
  exam_code text NOT NULL DEFAULT '' CHECK (char_length(exam_code) <= 200),
  items jsonb NOT NULL,
  marks jsonb,
  scanned_at timestamptz,
  attempt_id uuid REFERENCES public.exam_attempts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, student_id),
  UNIQUE (assignment_id, code)
);
CREATE INDEX exam_paper_sheets_owner_idx ON public.exam_paper_sheets (owner_id, assignment_id);
GRANT ALL ON public.exam_paper_sheets TO service_role;
ALTER TABLE public.exam_paper_sheets ENABLE ROW LEVEL SECURITY;