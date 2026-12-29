// "Chơi ngay": which class a game's room was opened for, so the students of that class see it on
// their own page without typing a code. A short list per teacher in the private bucket; the room
// itself is an ordinary classroom.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { stillPlaying, gameRoomsSchema, type GameRoom } from "./game-rooms";

const file = (owner: string) => `${owner}/game-rooms.json`;

/** Asked by every phone of a class: one reading serves them all for some seconds. */
const recent = new Map<string, { until: number; list: Promise<GameRoom[]> }>();
function openSoon(owner: string): Promise<GameRoom[]> {
  const known = recent.get(owner);
  if (known && known.until > Date.now()) return known.list;
  const list = kept(owner).then((l) => open(owner, l));
  recent.set(owner, { until: Date.now() + 8_000, list });
  list.catch(() => recent.delete(owner));
  return list;
}

async function kept(owner: string): Promise<GameRoom[]> {
  const { readKept } = await import("@/lib/kept/kept.server");
  const r = gameRoomsSchema.safeParse(await readKept(file(owner)));
  return r.success ? r.data.filter((x) => stillPlaying(x, Date.now())) : [];
}
/** Those whose room is still there and open. */
async function open(owner: string, list: GameRoom[]): Promise<GameRoom[]> {
  if (!list.length) return [];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("classrooms")
    .select("id")
    .eq("owner_id", owner)
    .eq("closed", false)
    .in(
      "id",
      list.map((r) => r.roomId),
    );
  const ids = new Set((data ?? []).map((r) => r.id));
  return list.filter((r) => ids.has(r.roomId));
}

export const listGameRooms = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => open(context.userId, await kept(context.userId)));

/** Gives an open room of the teacher to a class (null: only by its code). */
export const giveGameRoom = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ roomId: z.string().uuid(), classId: z.string().uuid().nullable() }))
  .handler(async ({ data, context }): Promise<GameRoom> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("classrooms")
      .select("id,code,lesson_key,lesson_title")
      .eq("id", data.roomId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!room) throw new Error("Không tìm thấy phòng chơi");
    let className = "";
    if (data.classId) {
      const { ownedClass } = await import("@/lib/exam/db.server");
      className = (await ownedClass(context.userId, data.classId)).name;
    }
    const made: GameRoom = {
      roomId: room.id,
      code: room.code,
      lessonKey: room.lesson_key,
      title: (room.lesson_title ?? "Trò chơi").slice(0, 200),
      classId: data.classId,
      className,
      at: new Date().toISOString(),
    };
    const { writeKept } = await import("@/lib/kept/kept.server");
    const others = (await kept(context.userId)).filter((r) => r.roomId !== room.id);
    await writeKept(file(context.userId), [made, ...others].slice(0, 20));
    return made;
  });

export const endGameRoom = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ roomId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("classrooms")
      .update({ closed: true })
      .eq("id", data.roomId)
      .eq("owner_id", context.userId);
    if (error) throw new Error("Không kết thúc được trò chơi");
    return { ok: true };
  });

/** The games open for the signed-in student's class right now. */
export const myGameRooms = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }))
  .handler(async ({ data }) => {
    const { sessionStudent } = await import("@/lib/exam/db.server");
    const { student } = await sessionStudent(data.token);
    const mine = (await openSoon(student.owner_id)).filter((r) => r.classId === student.class_id);
    return mine.map((r) => ({ code: r.code, title: r.title }));
  });
