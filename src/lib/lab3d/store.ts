// The teacher's saved figures live in the existing `lessons` table (no schema change), one row per
// figure under the key "hinh3d:<uuid>": the commands, how it is looked at, and a small picture.
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import type { SlideStore } from "@/lib/slides/storage";
import type { Line } from "./session";
import type { View } from "./draw";

export const LAB_PREFIX = "hinh3d:";
export const LAB_KEY_PATTERN = `${LAB_PREFIX}%`;
export const isLabKey = (key: string) => key.startsWith(LAB_PREFIX);
export const newLabKey = () => `${LAB_PREFIX}${crypto.randomUUID()}`;

const docSchema = z.object({
  v: z.literal(1),
  lines: z.array(z.object({ t: z.string().max(600), s: z.literal(true).optional() })).max(200),
  view: z.object({ yaw: z.number(), pitch: z.number(), zoom: z.number() }).optional(),
});
export interface LabDoc {
  lines: Line[];
  view?: View;
}
export interface LabRow {
  key: string;
  title: string;
}
export function parseLab(raw: unknown): LabDoc | null {
  const r = docSchema.safeParse(raw);
  if (!r.success) return null;
  return {
    lines: r.data.lines.map((l) => (l.s ? { t: l.t, s: true } : { t: l.t })),
    ...(r.data.view ? { view: r.data.view } : {}),
  };
}

export async function listLabs(client: SlideStore, ownerId: string): Promise<LabRow[]> {
  const { data, error } = await client
    .from("lessons")
    .select("lesson_key,title")
    .eq("owner_id", ownerId)
    .like("lesson_key", LAB_KEY_PATTERN)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Không tải được danh sách hình");
  return (data ?? [])
    .filter((r) => isLabKey(r.lesson_key))
    .map((r) => ({ key: r.lesson_key, title: r.title }));
}
export async function loadLab(client: SlideStore, ownerId: string, key: string): Promise<LabDoc> {
  const { data, error } = await client
    .from("lessons")
    .select("content")
    .eq("owner_id", ownerId)
    .eq("lesson_key", key)
    .maybeSingle();
  const doc = data ? parseLab(data.content) : null;
  if (error || !doc) throw new Error("Không mở được hình này");
  return doc;
}
export async function saveLab(
  client: SlideStore,
  ownerId: string,
  row: LabRow,
  doc: LabDoc,
): Promise<void> {
  if (!isLabKey(row.key)) throw new Error("Khóa hình không hợp lệ");
  const { error } = await client.from("lessons").upsert(
    {
      owner_id: ownerId,
      lesson_key: row.key,
      title: row.title.trim().slice(0, 200) || "Hình mới",
      content: { v: 1, ...doc } as unknown as NonNullable<Json>,
    },
    { onConflict: "owner_id,lesson_key" },
  );
  if (error) throw new Error("Không lưu được hình");
}
/** Only figures of this page: a lesson can never be removed from here. */
export async function deleteLab(client: SlideStore, ownerId: string, key: string): Promise<void> {
  if (!isLabKey(key)) throw new Error("Chỉ xóa được hình đã dựng");
  const { error } = await client
    .from("lessons")
    .delete()
    .eq("owner_id", ownerId)
    .eq("lesson_key", key);
  if (error) throw new Error("Không xóa được hình");
}
