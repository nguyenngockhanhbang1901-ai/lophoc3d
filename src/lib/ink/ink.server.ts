// "Chấm bài tự luận" on the server: which photos of handwriting the site holds, links to look at
// them, and what was read on each. The readings are JSON in the private bucket "app-data" (no
// schema change): <owner>/ink/<key>.json one file a photo, <owner>/ink-index.json what the list
// shows. Photos are only read, never moved or changed.
import { examDb } from "@/lib/exam/db.server";
import { everyRow } from "@/lib/exam/rows";
import { readKept, writeKept } from "@/lib/kept/kept.server";
import {
  indexSchema,
  inkSchema,
  keyOf,
  sumOf,
  type InkIndex,
  type InkItem,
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
