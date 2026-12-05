-- Gỡ bỏ kiểm soát đăng nhập theo thiết bị (đảo ngược 13-kiem-soat-thiet-bi.sql).
-- Không đụng tới dữ liệu học sinh, lớp, bài thi. Phiên đăng nhập hiện có vẫn giữ nguyên.
-- Nên tắt kiểm soát (hoặc gỡ code) trước khi chạy file này.
DROP FUNCTION IF EXISTS public.exam_device_approve(uuid, uuid, integer);
DROP FUNCTION IF EXISTS public.exam_device_release(uuid, uuid[], text);
DROP FUNCTION IF EXISTS public.exam_device_login(uuid, uuid, text, text, text, text, text, text, timestamptz, integer, boolean);
DROP FUNCTION IF EXISTS public.exam_device_lock(text[]);
DROP INDEX IF EXISTS public.exam_student_sessions_device_idx;
ALTER TABLE public.exam_student_sessions DROP COLUMN IF EXISTS device_id;
DROP TABLE IF EXISTS public.exam_device_logs;
DROP TABLE IF EXISTS public.exam_device_settings;
DROP TABLE IF EXISTS public.exam_device_bindings;
DROP TABLE IF EXISTS public.exam_devices;
