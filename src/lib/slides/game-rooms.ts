import { z } from "zod";

export const gameRoomsSchema = z.array(
  z.object({
    roomId: z.string(),
    code: z.string(),
    lessonKey: z.string(),
    title: z.string(),
    classId: z.string().nullable(),
    className: z.string(),
    at: z.string(),
  }),
);
export type GameRoom = z.infer<typeof gameRoomsSchema>[number];

/** A game is for one lesson: one nobody ended is forgotten after this long. */
export const GAME_ROOM_MS = 4 * 3600_000;
export const stillPlaying = (r: Pick<GameRoom, "at">, now: number) =>
  now - Date.parse(r.at) < GAME_ROOM_MS;
