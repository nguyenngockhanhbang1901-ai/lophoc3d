-- Thi online · Sửa lỗi "infinite recursion detected in policy for relation exam_topics":
-- quy tắc thêm/sửa khối, chương, bài tra lại chính bảng exam_topics nên Postgres báo lặp vô hạn.
-- Việc kiểm tra "mục cha có phải của mình" chuyển vào một hàm SECURITY DEFINER (không chạy RLS).

CREATE OR REPLACE FUNCTION public.exam_topic_is_mine(_topic_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.exam_topics t
    WHERE t.id = _topic_id AND t.owner_id = (select auth.uid())
  );
$$;
REVOKE ALL ON FUNCTION public.exam_topic_is_mine(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.exam_topic_is_mine(uuid) TO authenticated;

DROP POLICY IF EXISTS "Teachers add their topics" ON public.exam_topics;
CREATE POLICY "Teachers add their topics" ON public.exam_topics
  FOR INSERT TO authenticated WITH CHECK (
    owner_id = (select auth.uid())
    AND (parent_id IS NULL OR public.exam_topic_is_mine(parent_id))
  );

DROP POLICY IF EXISTS "Teachers change their topics" ON public.exam_topics;
CREATE POLICY "Teachers change their topics" ON public.exam_topics
  FOR UPDATE TO authenticated USING (owner_id = (select auth.uid()))
  WITH CHECK (
    owner_id = (select auth.uid())
    AND (parent_id IS NULL OR public.exam_topic_is_mine(parent_id))
  );
