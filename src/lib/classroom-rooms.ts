// A room without the lesson in it. The lesson is copied into the room when it is opened and never
// changes afterwards, so screens that look at a room every second or two read it once and keep it.
import type { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Room = Tables<"classrooms">;
export type RoomLite = Omit<Room, "lesson_content">;
type Client = Pick<typeof supabase, "from">;

export const ROOM_LITE =
  "id,owner_id,title,code,closed,created_at,team_count,lesson_key,lesson_title,lesson_mode,current_activity,current_step,presentation_step,presentation_review,started_at,activity2_started_at,practice1_started_at,photo_started_at,activity3_started_at,quiz_started_at,answers_visible,correct_visible,activity1_answers_visible,practice1_answers_visible,photo_answers_visible,activity3_answers_visible,quiz_answers_visible" as const;

/** The teacher's rooms, newest first; null when they could not be read. */
export async function listRooms(client: Client): Promise<RoomLite[] | null> {
  const { data } = await client
    .from("classrooms")
    .select(ROOM_LITE)
    .order("created_at", { ascending: false });
  return data;
}

/** How a room stands now, and its teams. */
export async function lookAtRoom(client: Client, id: string) {
  const [{ data: room }, { data: teams }] = await Promise.all([
    client.from("classrooms").select(ROOM_LITE).eq("id", id).maybeSingle(),
    client.from("classroom_teams").select().eq("classroom_id", id).order("number"),
  ]);
  return { room: room satisfies RoomLite | null, teams };
}

/** One room with its lesson, to open it. */
export async function openRoom(client: Client, id: string): Promise<Room> {
  const { data } = await client.from("classrooms").select().eq("id", id).maybeSingle();
  if (!data) throw new Error("Không mở được lớp học, hãy thử lại");
  return data;
}

/** What was just read, with the lesson this screen already has. */
export const sameRoom = (had: Room | null, now: RoomLite): Room | null =>
  had && had.id === now.id ? { ...had, ...now } : had;
