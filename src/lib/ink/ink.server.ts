// "Chấm bài tự luận" on the server: which photos of handwriting the site holds, links to look at
// them, and what was read on each. The readings are JSON in the private bucket "app-data" (no
// schema change): <owner>/ink/<key>.json one file a photo, <owner>/ink-index.json what the list
// shows. Photos are only read, never moved or changed.
import { examDb } from "@/lib/exam/db.server";
import { everyRow } from "@/lib/exam/rows";
import { readKept, writeKept } from "@/lib/kept/kept.server";
import {
  approveGraded,
  fromGrading,
  indexSchema,
  inkSchema,
  keyOf,
  oldReads,
  turnInk,
  sumOf,
  type InkIndex,
  type InkItem,
  type InkLine,
  type InkPhoto,
  type InkSource,
} from "./ink";
import { modelSchema, START, type InkModel } from "./model";

const LINK_SECONDS = 6 * 3600;
const BUCKETS: Record<InkSource, string> = { hw: "homework-photos", mark: "hand-marking" };
const file = (owner: string, key: string) => `${owner}/ink/${key}.json`;
const indexFile = (owner: string) => `${owner}/ink-index.json`;

async function homeworkPhotos(owner: string): Promise<InkItem[]> {
  const db = examDb();
  const { data: hws } = await db
    .from("hw_assignments")
    .select("id,title,questions")
    .eq("owner_id", owner);
  const rows = (hws ?? []) as { id: string; title: string; questions: { id?: string }[] | null }[];
  if (!rows.length) return [];
  const photos = await everyRow<{
    assignment_id: string;
    question_id: string;
    path: string;
    created_at: string;
  }>(
    () =>
      db
        .from("hw_photos")
        .select("assignment_id,question_id,path,created_at")
        .in(
          "assignment_id",
          rows.map((r) => r.id),
        ),
    "id",
  );
  if (!photos) throw new Error("Chưa đọc được danh sách ảnh, hãy thử lại");
  const byId = new Map(rows.map((r) => [r.id, r]));
  return photos.flatMap((p) => {
    const hw = byId.get(p.assignment_id);
    if (!hw || !p.path.startsWith(`${owner}/`)) return [];
    const n = (hw.questions ?? []).findIndex((q) => q?.id === p.question_id);
    return [
      {
        key: keyOf("hw", p.path),
        src: "hw" as const,
        path: p.path,
        title: hw.title,
        sub: n >= 0 ? `Câu ${n + 1}` : "",
        at: Date.parse(p.created_at) || 0,
      },
    ];
  });
}

async function markingPhotos(owner: string): Promise<InkItem[]> {
  const m = await import("@/lib/marking/marking.server");
  const jobs = await m.listOf(owner);
  const out: InkItem[] = [];
  for (const j of jobs) {
    const r = await m.read(owner, j.id, false).catch(() => null);
    for (const p of r?.papers ?? []) {
      if (p.scan) continue; // a page marked on paper: the teacher's pen is on it
      p.pages.forEach((page, i) => {
        if (!page.path.startsWith(`${owner}/`)) return;
        out.push({
          key: keyOf("mark", page.path),
          src: "mark",
          path: page.path,
          title: j.title,
          sub: `${p.name ? `${p.name} · ` : ""}Trang ${i + 1}`,
          at: p.at,
        });
      });
    }
  }
  return out;
}

async function readIndex(owner: string): Promise<InkIndex> {
  const v = indexSchema.safeParse(await readKept(indexFile(owner)));
  return v.success ? v.data : {};
}

/** Every photo of handwriting on the site, newest first, and what is known of each. */
export async function listSources(owner: string) {
  const [hw, mark, index] = await Promise.all([
    homeworkPhotos(owner),
    markingPhotos(owner),
    readIndex(owner),
  ]);
  const items = [...hw, ...mark].sort((a, b) => b.at - a.at);
  return { items, index };
}

/** Links to look at these photos; only the owner's own photos get one. */
export async function linksFor(owner: string, photos: { src: InkSource; path: string }[]) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const urls: Record<string, string> = {};
  for (const src of ["hw", "mark"] as const) {
    const paths = photos
      .filter((p) => p.src === src && p.path.startsWith(`${owner}/`) && !p.path.includes(".."))
      .map((p) => p.path);
    if (!paths.length) continue;
    const { data } = await supabaseAdmin.storage
      .from(BUCKETS[src])
      .createSignedUrls(paths, LINK_SECONDS);
    for (const r of data ?? []) if (r.path && r.signedUrl) urls[r.path] = r.signedUrl;
  }
  return urls;
}

export async function readInk(owner: string, key: string): Promise<InkPhoto | null> {
  const v = inkSchema.safeParse(await readKept(file(owner, key)));
  return v.success ? v.data : null;
}

/** Several readings at once, for the training data. */
export async function readInks(owner: string, keys: string[]) {
  const { inParallel } = await import("@/lib/offline/offline");
  const got = await inParallel(keys, 12, async (k) => [k, await readInk(owner, k)] as const);
  return Object.fromEntries(got.filter(([, v]) => v)) as Record<string, InkPhoto>;
}

/** Keeps a reading and what the list shows of it. The photo must be the owner's. */
export async function saveInk(owner: string, key: string, photo: InkPhoto) {
  if (keyOf(photo.src, photo.path) !== key || !photo.path.startsWith(`${owner}/`))
    throw new Error("Ảnh này không thuộc tài khoản của bạn");
  await writeKept(file(owner, key), photo);
  const index = await readIndex(owner);
  const sum = sumOf(photo);
  await writeKept(indexFile(owner), { ...index, [key]: sum });
  return sum;
}

const modelFile = (owner: string) => `${owner}/ink-model.json`;
/** Where the teacher's own reading model is kept; the starting model until one is set. */
export async function readModel(owner: string): Promise<InkModel> {
  const v = modelSchema.safeParse(await readKept(modelFile(owner)));
  return v.success ? v.data : START;
}
export async function saveModel(owner: string, m: InkModel) {
  await writeKept(modelFile(owner), m);
}

// ---------- lines read while marking ----------

async function writeMany(owner: string, photos: { key: string; photo: InkPhoto }[]) {
  if (!photos.length) return;
  for (const { key, photo } of photos) await writeKept(file(owner, key), photo);
  const index = await readIndex(owner);
  for (const { key, photo } of photos) index[key] = sumOf(photo);
  await writeKept(indexFile(owner), index);
}

/**
 * Keeps what a marking request read on its photos. A photo whose lines the teacher has already
 * looked at keeps them. Never fails the marking: what cannot be kept is left out.
 */
export async function saveGraded(
  owner: string,
  src: InkSource,
  items: { path: string; title: string; lines: InkLine[] }[],
  by: string,
) {
  const out: { key: string; photo: InkPhoto }[] = [];
  for (const i of items) {
    if (!i.path.startsWith(`${owner}/`) || i.path.includes("..")) continue;
    const key = keyOf(src, i.path);
    const had = await readInk(owner, key).catch(() => null);
    const photo = fromGrading(
      had,
      { src, path: i.path, title: i.title.slice(0, 200), by: by.slice(0, 40) },
      i.lines,
      Date.now(),
    );
    if (photo) out.push({ key, photo });
  }
  await writeMany(owner, out);
  return out.length;
}

/** The photos of a homework by their ids, with what to call them. */
async function hwPhotos(owner: string, ids: string[]) {
  if (!ids.length) return new Map<string, { path: string; title: string }>();
  const db = examDb();
  const { data } = await db
    .from("hw_photos")
    .select("id,path,assignment_id,question_id")
    .in("id", ids);
  const rows = (data ?? []) as {
    id: string;
    path: string;
    assignment_id: string;
    question_id: string;
  }[];
  const { data: hws } = await db
    .from("hw_assignments")
    .select("id,title,questions")
    .eq("owner_id", owner)
    .in("id", [...new Set(rows.map((r) => r.assignment_id))]);
  const hw = new Map(
    ((hws ?? []) as { id: string; title: string; questions: { id?: string }[] | null }[]).map(
      (h) => [h.id, h],
    ),
  );
  return new Map(
    rows.flatMap((r) => {
      const h = hw.get(r.assignment_id);
      if (!h || !r.path.startsWith(`${owner}/`)) return [];
      const n = (h.questions ?? []).findIndex((q) => q?.id === r.question_id);
      return [[r.id, { path: r.path, title: `${h.title}${n >= 0 ? ` · Câu ${n + 1}` : ""}` }]];
    }),
  );
}
/** Where a homework photo's lines are kept, for the teacher to correct them beside the marks. */
export async function hwRef(owner: string, id: string) {
  const k = (await hwPhotos(owner, [id])).get(id);
  return k ? { ...k, key: keyOf("hw", k.path) } : null;
}
export async function saveGradedHw(
  owner: string,
  photos: { id: string; lines: InkLine[] }[],
  by: string,
) {
  const known = await hwPhotos(
    owner,
    photos.map((p) => p.id),
  );
  return saveGraded(
    owner,
    "hw",
    photos.flatMap((p) => {
      const k = known.get(p.id);
      return k ? [{ ...k, lines: p.lines }] : [];
    }),
    by,
  );
}

/** The teacher approved the marks of these photos: their lines read while marking are taken. */
export async function approveFor(owner: string, src: InkSource, paths: string[]) {
  const out: { key: string; photo: InkPhoto }[] = [];
  for (const path of new Set(paths)) {
    const key = keyOf(src, path);
    const had = await readInk(owner, key).catch(() => null);
    const next = had && approveGraded(had);
    if (next) out.push({ key, photo: next });
  }
  await writeMany(owner, out);
}
/** The same for homework: the photos of these students' answers to these questions. */
export async function approveHw(
  owner: string,
  assignmentId: string,
  pairs: { studentId: string; questionId?: string }[],
) {
  if (!pairs.length) return;
  const { data } = await examDb()
    .from("hw_photos")
    .select("student_id,question_id,path")
    .eq("assignment_id", assignmentId)
    .in("student_id", [...new Set(pairs.map((p) => p.studentId))]);
  const want = (r: { student_id: string; question_id: string }) =>
    pairs.some(
      (p) => p.studentId === r.student_id && (!p.questionId || p.questionId === r.question_id),
    );
  const paths = ((data ?? []) as { student_id: string; question_id: string; path: string }[])
    .filter(want)
    .map((r) => r.path);
  await approveFor(owner, "hw", paths);
}

/** What the AI copied while marking homework before lines were kept: how much of it could be used. */
export async function oldReadings(owner: string) {
  const db = examDb();
  const { data: hws } = await db.from("hw_assignments").select("id").eq("owner_id", owner);
  const ids = ((hws ?? []) as { id: string }[]).map((h) => h.id);
  if (!ids.length) return oldReads([]);
  const photos = await everyRow<{ assignment_id: string; student_id: string; question_id: string }>(
    () =>
      db.from("hw_photos").select("assignment_id,student_id,question_id").in("assignment_id", ids),
    "id",
  );
  if (!photos) throw new Error("Chưa đọc được danh sách ảnh, hãy thử lại");
  const count = new Map<string, number>();
  for (const p of photos) {
    const k = `${p.assignment_id} ${p.student_id} ${p.question_id}`;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const { readRecord } = await import("@/lib/homework/ai-mark.server");
  const items: { read: string; photos: number }[] = [];
  for (const id of ids) {
    const r = await readRecord(owner, id);
    for (const [s, list] of Object.entries(r.judged))
      for (const [q, j] of Object.entries(list))
        items.push({ read: j.read, photos: count.get(`${id} ${s} ${q}`) ?? 0 });
  }
  return oldReads(items);
}

// ---------- photos of "Chấm bài viết tay" turned after they were read ----------

const safe = (owner: string, path: string) => path.startsWith(`${owner}/`) && !path.includes("..");

/**
 * A photo was turned `quarters` times clockwise into a new file: its lines go with it, boxes turned,
 * text and the teacher's work kept. The old file and its reading stay where they are; only the list
 * forgets the old one. Nothing is written over lines the new photo already has.
 */
export async function moveInk(
  owner: string,
  from: string,
  to: string,
  quarters: number,
  size?: { w: number; h: number },
) {
  if (!safe(owner, from) || !safe(owner, to) || from === to) return false;
  const had = await readInk(owner, keyOf("mark", from));
  if (!had?.lines.length) return false;
  const key = keyOf("mark", to);
  if ((await readInk(owner, key))?.lines.length) return false;
  const photo = turnInk(had, quarters, to, size);
  await writeKept(file(owner, key), photo);
  const index = await readIndex(owner);
  delete index[keyOf("mark", from)];
  index[key] = sumOf(photo);
  await writeKept(indexFile(owner), index);
  return true;
}

/**
 * Readings left behind by a photo of the same paper that was turned before lines followed turns:
 * the other photos of this paper with lines, and links to look at them. Paths look like
 * <owner>/<job>/img/<paper>-<n>.jpg.
 */
export async function inkOrphans(owner: string, path: string) {
  const m = path.match(/^(.+\/img)\/([0-9a-f-]{36})-[^/]+$/);
  if (!m || !safe(owner, path)) return [];
  const [, folder, paper] = m as unknown as [string, string, string];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.storage
    .from(BUCKETS.mark)
    .list(folder, { limit: 100, search: paper });
  const others = (data ?? [])
    .map((f) => `${folder}/${f.name}`)
    .filter((p) => p !== path && p.startsWith(`${folder}/${paper}-`));
  const out: { path: string; ink: InkPhoto; url: string }[] = [];
  for (const p of others) {
    const ink = await readInk(owner, keyOf("mark", p));
    if (!ink?.lines.length) continue;
    const urls = await linksFor(owner, [{ src: "mark", path: p }]);
    if (urls[p]) out.push({ path: p, ink, url: urls[p]! });
  }
  return out;
}
