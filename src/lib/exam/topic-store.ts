// Teacher reads/writes of the classification tree (khối, chương, bài) through owner RLS.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Topic, TopicLevel } from "./topics";

function db(): SupabaseClient {
  return supabase as unknown as SupabaseClient;
}

function fail(what: string, error: { message?: string; code?: string } | null): never {
  const msg = error?.message ?? "";
  // only a missing table means the tree's database change has not been applied yet
  if (
    /does not exist|could not find the table|schema cache/i.test(msg) &&
    msg.includes("exam_topics")
  )
    throw new Error(`${what}. Bảng dữ liệu cây phân loại chưa được tạo.`);
  if (/row-level security|permission denied/i.test(msg))
    throw new Error(`${what}: không có quyền với mục này (hãy đăng nhập lại).`);
  throw new Error(msg ? `${what} (${msg})` : what);
}

export async function listTopics(): Promise<Topic[]> {
  const { data, error } = await db()
    .from("exam_topics")
    .select("id,parent_id,level,title,position")
    .order("position");
  if (error) fail("Không tải được cây phân loại", error);
  return (data ?? []) as Topic[];
}

export async function addTopic(
  level: TopicLevel,
  title: string,
  parentId: string | null,
  position: number,
): Promise<string> {
  const clean = title.trim().slice(0, 150);
  if (!clean) throw new Error("Hãy nhập tên");
  const { data, error } = await db()
    .from("exam_topics")
    .insert({ level, title: clean, parent_id: parentId, position })
    .select("id")
    .single();
  if (error || !data) fail("Không thêm được", error);
  return (data as { id: string }).id;
}

export async function renameTopic(id: string, title: string): Promise<void> {
  const clean = title.trim().slice(0, 150);
  if (!clean) throw new Error("Hãy nhập tên");
  const { error } = await db()
    .from("exam_topics")
    .update({ title: clean, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) fail("Không đổi được tên", error);
}

export async function setTopicPosition(id: string, position: number): Promise<void> {
  const { error } = await db().from("exam_topics").update({ position }).eq("id", id);
  if (error) fail("Không sắp xếp được", error);
}

export async function deleteTopic(id: string): Promise<void> {
  const { error } = await db().from("exam_topics").delete().eq("id", id);
  if (error)
    fail(
      error.code === "23503"
        ? "Nhánh này vẫn còn mục con, hãy xóa hoặc chuyển chúng trước"
        : "Không xóa được",
      error,
    );
}

/** Assignments and matrices whose slots draw from any of these topics or dạng toán. */
export async function branchUsage(
  topicIds: string[],
  bankIds: string[],
): Promise<{ assignments: string[]; matrices: string[] }> {
  const ids = new Set([...topicIds, ...bankIds]);
  const uses = (slots: unknown) =>
    Array.isArray(slots) &&
    slots.some((s: { bankId?: string; topicId?: string }) =>
      [s?.bankId, s?.topicId].some((x) => x && ids.has(x)),
    );
  const [a, m] = await Promise.all([
    db().from("exam_assignments").select("title,slots"),
    db().from("exam_matrices").select("title,slots").eq("purpose", "bank"),
  ]);
  if (a.error || m.error)
    fail("Không kiểm tra được nhánh đang được dùng ở đâu", a.error ?? m.error);
  const titles = (rows: unknown) =>
    ((rows ?? []) as { title: string; slots: unknown }[])
      .filter((r) => uses(r.slots))
      .map((r) => r.title);
  return { assignments: titles(a.data), matrices: titles(m.data) };
}

/**
 * Delete a whole branch: its dạng toán (their questions go with them) and then its topics,
 * deepest first so no topic is removed while something still sits under it.
 */
export async function deleteBranch(topicIds: string[], bankIds: string[]): Promise<void> {
  if (bankIds.length) {
    const { error } = await db().from("exam_banks").delete().in("id", bankIds);
    if (error) fail("Không xóa được dạng toán trong nhánh", error);
  }
  for (const id of topicIds) {
    const { error } = await db().from("exam_topics").delete().eq("id", id);
    if (error) fail("Không xóa được nhánh", error);
  }
}
