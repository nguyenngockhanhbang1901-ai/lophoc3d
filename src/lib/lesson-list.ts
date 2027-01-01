// The teacher's lessons by name. What is in them (slides, pictures) is large and read only for the one
// that is opened.
import type { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { LAB_KEY_PATTERN, isLabKey } from "@/lib/lab3d/store";
import { MAP_KEY_PATTERN, isMapKey } from "@/lib/mindmap/store";
import { MEDIA_KEY_PATTERNS, isMediaKey } from "@/lib/slides/media-library";

type Client = Pick<typeof supabase, "from">;
export type LessonTitle = Pick<Tables<"lessons">, "id" | "lesson_key" | "title" | "created_at">;

/** Oldest first; null when they could not be read. */
export async function listLessonTitles(client: Client): Promise<LessonTitle[] | null> {
  const { data } = await client
    .from("lessons")
    .select("id,lesson_key,title,created_at")
    // pictures, models, mind maps and saved figures share the table; they are not lessons
    .not("lesson_key", "like", MEDIA_KEY_PATTERNS[0] as string)
    .not("lesson_key", "like", MEDIA_KEY_PATTERNS[1] as string)
    .not("lesson_key", "like", MAP_KEY_PATTERN)
    .not("lesson_key", "like", LAB_KEY_PATTERN)
    .order("created_at");
  return (
    data?.filter(
      (l) => !isMediaKey(l.lesson_key) && !isMapKey(l.lesson_key) && !isLabKey(l.lesson_key),
    ) ?? null
  );
}

export async function lessonContentOf(
  client: Client,
  lesson: Pick<LessonTitle, "id">,
): Promise<Tables<"lessons">["content"]> {
  const { data } = await client.from("lessons").select("content").eq("id", lesson.id).maybeSingle();
  if (!data) throw new Error("Không mở được bài giảng, hãy thử lại");
  return data.content;
}
