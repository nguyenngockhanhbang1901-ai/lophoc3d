// The teacher's maps live in the existing `lessons` table (no schema change), one row per map:
// key "mindmap:goc-<id>" = the teacher's changed copy of a map of the book, "mindmap:<uuid>" = one
// of their own. content = the map plus `place` (grade, chapter) for the list.
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import type { SlideStore } from "@/lib/slides/storage";
import { parseMapDoc, type MapDoc } from "./map";

export const MAP_PREFIX = "mindmap:";
export const MAP_KEY_PATTERN = `${MAP_PREFIX}%`;
export const MAX_MAP_CHARS = 6_000_000;
export const isMapKey = (key: string) => key.startsWith(MAP_PREFIX);
export const bookKey = (id: string) => `${MAP_PREFIX}goc-${id}`;
/** The book's map a changed copy belongs to, else null. */
export const bookIdOf = (key: string) =>
  /^mindmap:goc-(1[0-2]-(?:b\d+|c\d+|all))$/.exec(key)?.[1] ?? null;
export const newMapKey = () => `${MAP_PREFIX}${crypto.randomUUID()}`;

/** chapter 0: not in any chapter of the book */
export interface Place {
  grade: number;
  chapter: number;
}
export interface MapRow {
  key: string;
  title: string;
  place: Place;
}
const placeSchema = z.object({
  grade: z.number().int().min(10).max(12),
  chapter: z.number().int().min(0).max(20),
});
const placeOf = (v: unknown): Place => {
  const r = placeSchema.safeParse(v);
  return r.success ? r.data : { grade: 10, chapter: 0 };
};

export async function listMaps(client: SlideStore, ownerId: string): Promise<MapRow[]> {
  const { data, error } = await client
    .from("lessons")
    .select("lesson_key,title,place:content->place")
    .eq("owner_id", ownerId)
    .like("lesson_key", MAP_KEY_PATTERN)
    .order("created_at");
  if (error) throw new Error("Không tải được danh sách sơ đồ");
  return (
    (data ?? []) as unknown as {
      lesson_key: string;
      title: string;
      place?: unknown;
      content?: { place?: unknown };
    }[]
  )
    .filter((r) => isMapKey(r.lesson_key))
    .map((r) => ({
      key: r.lesson_key,
      title: r.title,
      place: placeOf(r.place ?? r.content?.place),
    }));
}

export async function loadMaps(
  client: SlideStore,
  ownerId: string,
  keys: string[],
): Promise<Map<string, MapDoc>> {
  if (!keys.length) return new Map();
  const { data, error } = await client
    .from("lessons")
    .select("lesson_key,content")
    .eq("owner_id", ownerId)
    .in("lesson_key", keys);
  if (error) throw new Error("Không mở được sơ đồ");
  const out = new Map<string, MapDoc>();
  for (const r of (data ?? []) as { lesson_key: string; content: unknown }[]) {
    const doc = parseMapDoc(r.content);
    if (doc) out.set(r.lesson_key, doc);
  }
  return out;
}

export async function saveMap(
  client: SlideStore,
  ownerId: string,
  row: MapRow,
  doc: MapDoc,
): Promise<void> {
  if (!isMapKey(row.key)) throw new Error("Khóa sơ đồ không hợp lệ");
  if (JSON.stringify(doc).length > MAX_MAP_CHARS)
    throw new Error("Sơ đồ quá nặng vì nhiều ảnh, hãy bớt ảnh rồi lưu lại");
  const { error } = await client.from("lessons").upsert(
    {
      owner_id: ownerId,
      lesson_key: row.key,
      title: row.title.trim().slice(0, 200) || "Sơ đồ mới",
      content: { ...doc, place: row.place } as unknown as NonNullable<Json>,
    },
    { onConflict: "owner_id,lesson_key" },
  );
  if (error) throw new Error("Không lưu được sơ đồ");
}

/** Only maps: a lesson can never be removed from here. */
export async function deleteMap(client: SlideStore, ownerId: string, key: string): Promise<void> {
  if (!isMapKey(key)) throw new Error("Chỉ xóa được sơ đồ");
  const { error } = await client
    .from("lessons")
    .delete()
    .eq("owner_id", ownerId)
    .eq("lesson_key", key);
  if (error) throw new Error("Không xóa được sơ đồ");
}
