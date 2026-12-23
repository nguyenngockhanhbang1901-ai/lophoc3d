// "Sửa bài trực tuyến" in the private Storage bucket "board-lessons" (made on first use, no
// schema change): <owner>/list.json, <owner>/<id>/items.json, <owner>/<id>/state.json, and
// links/<share key>.json saying whose lesson a student's link opens.
import type { z } from "zod";
import {
  boardItemSchema,
  boardStateSchema,
  emptyState,
  forStudent,
  writtenCount,
  type BoardItem,
  type BoardState,
  type BoardSummary,
} from "./board";

const BUCKET = "board-lessons";

let client: Promise<typeof import("@/integrations/supabase/client.server")> | null = null;
const admin = () => (client ??= import("@/integrations/supabase/client.server"));
async function bucket() {
  const { supabaseAdmin } = await admin();
  return supabaseAdmin.storage.from(BUCKET);
}
async function ensure() {
  const { supabaseAdmin } = await admin();
  const { data } = await supabaseAdmin.storage.getBucket(BUCKET);
  if (data) return;
  const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: false });
  if (error && !/already exists/i.test(error.message))
    throw new Error("Không tạo được kho sửa bài");
}
async function put(path: string, value: unknown) {
  const { error } = await (
    await bucket()
  ).upload(path, new Blob([JSON.stringify(value)]), {
    contentType: "application/json",
    upsert: true,
    cacheControl: "0",
  });
  if (error) throw new Error("Không lưu được bài sửa");
}
async function get(path: string): Promise<unknown> {
  const { data } = await (await bucket()).download(path);
  if (!data) return null;
  try {
    return JSON.parse(await data.text());
  } catch {
    return null;
  }
}

export async function listOf(owner: string): Promise<BoardSummary[]> {
  const v = await get(`${owner}/list.json`);
  return Array.isArray(v) ? (v as BoardSummary[]) : [];
}
async function changeList(owner: string, fn: (l: BoardSummary[]) => BoardSummary[]) {
  const next = fn(await listOf(owner));
  await put(`${owner}/list.json`, next);
  return next;
}
async function owned(owner: string, id: string): Promise<BoardSummary> {
  const row = (await listOf(owner)).find((r) => r.id === id);
  if (!row) throw new Error("Không tìm thấy bài sửa này");
  return row;
}

export async function create(owner: string, title: string, items: BoardItem[]) {
  await ensure();
  const id = crypto.randomUUID();
  await put(`${owner}/${id}/items.json`, items);
  await put(`${owner}/${id}/state.json`, emptyState(items[0]!.id));
  await changeList(owner, (l) => [
    { id, title, at: Date.now(), count: items.length, written: 0, share: null },
    ...l,
  ]);
  return { id };
}

async function load(owner: string, id: string): Promise<{ items: BoardItem[]; state: BoardState }> {
  const [i, s] = await Promise.all([
    get(`${owner}/${id}/items.json`),
    get(`${owner}/${id}/state.json`),
  ]);
  const items = boardItemSchema.array().safeParse(i);
  if (!items.success || !items.data.length) throw new Error("Không đọc được bài sửa này");
  const state = boardStateSchema.safeParse(s);
  return { items: items.data, state: state.success ? state.data : emptyState(items.data[0]!.id) };
}

export async function read(owner: string, id: string) {
  const row = await owned(owner, id);
  return { ...(await load(owner, id)), title: row.title, share: row.share };
}

export async function saveState(
  owner: string,
  id: string,
  state: z.infer<typeof boardStateSchema>,
) {
  const row = await owned(owner, id);
  await put(`${owner}/${id}/state.json`, state);
  const written = writtenCount(state);
  if (written !== row.written)
    await changeList(owner, (l) => l.map((r) => (r.id === id ? { ...r, written } : r)));
}

export async function rename(owner: string, id: string, title: string) {
  return changeList(owner, (l) => l.map((r) => (r.id === id ? { ...r, title } : r)));
}

export async function remove(owner: string, id: string) {
  const row = await owned(owner, id);
  const next = await changeList(owner, (l) => l.filter((r) => r.id !== id));
  await (
    await bucket()
  ).remove([
    `${owner}/${id}/items.json`,
    `${owner}/${id}/state.json`,
    ...(row.share ? [`links/${row.share}.json`] : []),
  ]);
  return next;
}

/** Students may watch through a link nobody can guess; closing it kills the old link. */
export async function share(owner: string, id: string, on: boolean): Promise<string | null> {
  const row = await owned(owner, id);
  if (on === !!row.share) return row.share;
  const key = on
    ? [...crypto.getRandomValues(new Uint8Array(16))]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
    : null;
  if (key) await put(`links/${key}.json`, { owner, id });
  await changeList(owner, (l) => l.map((r) => (r.id === id ? { ...r, share: key } : r)));
  if (row.share) await (await bucket()).remove([`links/${row.share}.json`]);
  return key;
}

/** For the students' page: never the key or solution of a question the teacher has not shown. */
export async function watch(key: string, part: "all" | "state") {
  const link = (await get(`links/${key}.json`)) as { owner?: string; id?: string } | null;
  if (!link?.owner || !link.id) throw new Error("Link này không còn dùng được");
  const { items, state } = await load(link.owner, link.id);
  const shown = new Set(state.shown);
  // the state alone still carries the questions opened so far
  const send = part === "all" ? items : items.filter((i) => shown.has(i.id));
  const title =
    part === "all" ? ((await listOf(link.owner)).find((r) => r.id === link.id)?.title ?? "") : "";
  return { title, items: send.map((i) => forStudent(i, shown.has(i.id))), state };
}

/** An exam already given: its questions with the share of the class that got each one wrong. */
export async function fromAssignment(owner: string, assignmentId: string): Promise<BoardItem[]> {
  const { questionAnalysis } = await import("@/lib/exam/analysis.server");
  const a = await questionAnalysis(owner, assignmentId);
  const items = a.questions.flatMap((q, i): BoardItem[] =>
    q.body
      ? [
          {
            id: q.questionId,
            label: `Câu ${i + 1}`,
            body: q.body,
            pictures: [],
            solution: [],
            wrong: q.seen ? Math.round(((q.seen - q.correct) / q.seen) * 100) : null,
          },
        ]
      : [],
  );
  if (!items.length) throw new Error("Bài này chưa có học sinh nào làm, hoặc không còn câu hỏi");
  return items;
}
