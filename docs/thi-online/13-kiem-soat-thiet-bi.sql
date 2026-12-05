-- Thi online · Kiểm soát đăng nhập theo thiết bị (tài khoản học sinh thi online).
-- Áp dụng qua Lovable (dự án quản lý schema), không đặt vào drizzle/ bằng tay.
-- Gỡ bỏ: docs/thi-online/13-kiem-soat-thiet-bi-rollback.sql.
--
-- Nguyên tắc:
--  * Mỗi tài khoản học sinh có tối đa MỘT liên kết thiết bị đang hoạt động, mỗi thiết bị
--    (theo từng giáo viên) có tối đa MỘT tài khoản đang hoạt động: hai unique partial index.
--  * "Thiết bị" = mã ngẫu nhiên trình duyệt lưu trong IndexedDB; chỉ lưu HMAC của mã đó.
--  * Mọi thay đổi liên kết đi qua các hàm exam_device_* bên dưới, chạy trong một giao dịch
--    có khóa (pg_advisory_xact_lock theo học sinh và theo thiết bị), nên hai lần đăng nhập
--    đồng thời không thể cùng vượt qua kiểm tra. Hàm chỉ service_role được gọi.
--  * Phiên đăng nhập được tạo NGAY TRONG hàm (cùng giao dịch với liên kết); khi liên kết bị
--    giải phóng/thu hồi, các phiên của học sinh bị xóa ngay → mọi server function dùng
--    sessionStudent từ chối ngay ở yêu cầu kế tiếp.
--  * Bảng chỉ cấp quyền cho service_role (giống các bảng học sinh khác): học sinh và cả
--    trình duyệt giáo viên đều không đọc/ghi trực tiếp; giáo viên đi qua server functions
--    đã kiểm tra chủ sở hữu.

-- 1. Thiết bị (theo từng giáo viên) -------------------------------------------------------
CREATE TABLE public.exam_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_hash text NOT NULL CHECK (device_hash ~ '^[0-9a-f]{64}$'),
  label text NOT NULL DEFAULT '' CHECK (char_length(label) <= 80),
  device_type text NOT NULL DEFAULT 'other' CHECK (device_type IN ('phone', 'tablet', 'computer', 'other')),
  browser text NOT NULL DEFAULT '' CHECK (char_length(browser) <= 40),
  user_agent text NOT NULL DEFAULT '' CHECK (char_length(user_agent) <= 300),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, device_hash)
);
GRANT ALL ON public.exam_devices TO service_role;
ALTER TABLE public.exam_devices ENABLE ROW LEVEL SECURITY;

-- 2. Liên kết học sinh ↔ thiết bị ---------------------------------------------------------
CREATE TABLE public.exam_device_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.exam_students(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.exam_devices(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('active', 'pending', 'released')),
  bound_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  release_reason text CHECK (release_reason IS NULL OR release_reason IN ('transferred', 'replaced', 'unlocked', 'revoked', 'approved_elsewhere', 'cancelled')),
  session_id text CHECK (session_id IS NULL OR session_id ~ '^[0-9a-f]{64}$'), -- token_hash của phiên gần nhất
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX exam_device_bindings_one_active_per_student
  ON public.exam_device_bindings (student_id) WHERE status = 'active';
CREATE UNIQUE INDEX exam_device_bindings_one_active_per_device
  ON public.exam_device_bindings (device_id) WHERE status = 'active';
CREATE UNIQUE INDEX exam_device_bindings_one_pending_per_student
  ON public.exam_device_bindings (student_id) WHERE status = 'pending';
CREATE INDEX exam_device_bindings_owner_idx ON public.exam_device_bindings (owner_id, status);
GRANT ALL ON public.exam_device_bindings TO service_role;
ALTER TABLE public.exam_device_bindings ENABLE ROW LEVEL SECURITY;

-- 3. Cấu hình: một dòng mặc định của giáo viên (class_id NULL) + dòng riêng từng lớp -------
CREATE TABLE public.exam_device_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  class_id uuid REFERENCES public.exam_classes(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  lock_duration_hours integer NOT NULL DEFAULT 24 CHECK (lock_duration_hours BETWEEN 1 AND 720),
  require_approval boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX exam_device_settings_owner_default
  ON public.exam_device_settings (owner_id) WHERE class_id IS NULL;
CREATE UNIQUE INDEX exam_device_settings_owner_class
  ON public.exam_device_settings (owner_id, class_id) WHERE class_id IS NOT NULL;
GRANT ALL ON public.exam_device_settings TO service_role;
ALTER TABLE public.exam_device_settings ENABLE ROW LEVEL SECURITY;

-- 4. Nhật ký -------------------------------------------------------------------------------
CREATE TABLE public.exam_device_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.exam_students(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.exam_devices(id) ON DELETE SET NULL,
  event text NOT NULL CHECK (event IN ('login', 'bind', 'transfer', 'refused', 'pending', 'approve', 'unlock', 'revoke', 'unblock')),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 40),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_device_logs_owner_idx ON public.exam_device_logs (owner_id, at DESC);
CREATE INDEX exam_device_logs_student_idx ON public.exam_device_logs (student_id, at DESC);
GRANT ALL ON public.exam_device_logs TO service_role;
ALTER TABLE public.exam_device_logs ENABLE ROW LEVEL SECURITY;

-- 5. Phiên đăng nhập nhớ thiết bị đã dùng --------------------------------------------------
ALTER TABLE public.exam_student_sessions
  ADD COLUMN device_id uuid REFERENCES public.exam_devices(id) ON DELETE CASCADE;
CREATE INDEX exam_student_sessions_device_idx ON public.exam_student_sessions (device_id);

-- 6. Khóa giao dịch theo học sinh và thiết bị (luôn cùng thứ tự để tránh deadlock) ----------
CREATE FUNCTION public.exam_device_lock(p_keys text[])
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE k text;
BEGIN
  FOR k IN SELECT DISTINCT x FROM unnest(p_keys) AS x WHERE x IS NOT NULL ORDER BY x LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('exam-device:' || k, 0));
  END LOOP;
END $$;

-- 7. Đăng nhập: kiểm tra, tạo/xác nhận/chuyển liên kết và tạo phiên trong cùng giao dịch ---
-- Trả về jsonb { ok, reason, locked_until }.
-- reason khi bị từ chối: device_blocked | device_taken | account_elsewhere | not_approved
CREATE FUNCTION public.exam_device_login(
  p_owner uuid,
  p_student uuid,
  p_device_hash text,
  p_label text,
  p_device_type text,
  p_browser text,
  p_user_agent text,
  p_token_hash text,
  p_session_expires timestamptz,
  p_lock_hours integer,
  p_require_approval boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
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
END $$;

-- 8. Giáo viên mở khóa / thu hồi (một hoặc nhiều liên kết). Phiên của học sinh bị xóa ngay.
-- p_action: 'unlock' (gỡ liên kết, học sinh đăng nhập lại ở bất kỳ máy nào)
--           'revoke' (gỡ liên kết và chặn luôn thiết bị đó cho đến khi giáo viên bỏ chặn)
--           'cancel' (hủy yêu cầu chờ duyệt)
CREATE FUNCTION public.exam_device_release(p_owner uuid, p_binding_ids uuid[], p_action text)
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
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
END $$;

-- 9. Giáo viên duyệt yêu cầu chuyển thiết bị (bỏ qua thời gian khóa vì giáo viên quyết định).
CREATE FUNCTION public.exam_device_approve(p_owner uuid, p_binding_id uuid, p_lock_hours integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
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
END $$;

REVOKE ALL ON FUNCTION public.exam_device_lock(text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.exam_device_login(uuid, uuid, text, text, text, text, text, text, timestamptz, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.exam_device_release(uuid, uuid[], text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.exam_device_approve(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_device_lock(text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.exam_device_login(uuid, uuid, text, text, text, text, text, text, timestamptz, integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.exam_device_release(uuid, uuid[], text) TO service_role;
GRANT EXECUTE ON FUNCTION public.exam_device_approve(uuid, uuid, integer) TO service_role;
