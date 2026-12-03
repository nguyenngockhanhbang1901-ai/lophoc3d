-- Sổ điểm cá nhân · Điểm phụ của cột ĐĐG thường xuyên và điểm cộng/trừ tự động.
-- 1) gb_subscores: các điểm phụ (1.1, 1.2, …) của một cột TX; ô TX hiện trung bình (hoặc tổng)
--    của chúng. green = điểm 10 tự đổi từ điểm cộng (tô xanh, chỉ mất khi giáo viên xóa).
-- 2) gb_bonus: bỏ mức trần 10 của điểm cộng/trừ nhập tay (cột numeric(4,2) giữ nguyên, tối đa
--    99,99); thêm phần tự cộng/trừ theo ghi nhận phát biểu (auto_plus, auto_minus) và phần đã đổi
--    thành điểm 10 xanh (converted).

CREATE TABLE public.gb_subscores (
  book_id uuid NOT NULL REFERENCES public.gb_books(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.exam_students(id) ON DELETE CASCADE,
  column_key text NOT NULL CHECK (column_key ~ '^[a-z0-9_]{1,20}$'),
  slot smallint NOT NULL CHECK (slot >= 0 AND slot < 30),
  num numeric(4, 2) NOT NULL CHECK (num >= 0 AND num <= 10),
  green boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (book_id, student_id, column_key, slot)
);
CREATE INDEX gb_subscores_student_idx ON public.gb_subscores (student_id);
GRANT ALL ON public.gb_subscores TO service_role;
ALTER TABLE public.gb_subscores ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.gb_bonus DROP CONSTRAINT IF EXISTS gb_bonus_plus_check;
ALTER TABLE public.gb_bonus DROP CONSTRAINT IF EXISTS gb_bonus_minus_check;
ALTER TABLE public.gb_bonus ADD CONSTRAINT gb_bonus_plus_check CHECK (plus >= 0);
ALTER TABLE public.gb_bonus ADD CONSTRAINT gb_bonus_minus_check CHECK (minus >= 0);
ALTER TABLE public.gb_bonus
  ADD COLUMN auto_plus numeric(7, 2) NOT NULL DEFAULT 0 CHECK (auto_plus >= 0),
  ADD COLUMN auto_minus numeric(7, 2) NOT NULL DEFAULT 0 CHECK (auto_minus >= 0),
  ADD COLUMN converted numeric(7, 2) NOT NULL DEFAULT 0 CHECK (converted >= 0);
