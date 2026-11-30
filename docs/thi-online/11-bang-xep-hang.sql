-- Thi online · Bảng xếp hạng trực tiếp cho giáo viên.
-- reached_at: lúc học sinh trả lời câu xa nhất lần đầu (mỗi lần tiến thêm một câu), để xếp hạng
-- theo thời gian làm bài riêng của từng em (tính từ lúc em bắt đầu, không tính giờ chung).

ALTER TABLE public.exam_attempts ADD COLUMN reached_at timestamptz;
