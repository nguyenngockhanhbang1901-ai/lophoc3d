import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { ROOM_LITE, sameRoom, type Room, type RoomLite } from "./classroom-rooms";

it("asks for every column of a room except the lesson", () => {
  const types = readFileSync("src/integrations/supabase/types.ts", "utf8");
  const row = types.slice(types.indexOf("      classrooms: {")).split("Row: {")[1]!.split("}")[0]!;
  const columns = [...row.matchAll(/^ +(\w+):/gm)].map((m) => m[1]!);
  expect(columns).toContain("lesson_content");
  expect(ROOM_LITE.split(",").sort()).toEqual(columns.filter((c) => c !== "lesson_content").sort());
});

it("keeps the lesson, and never mixes in another room", () => {
  const had = { id: "a", closed: false, lesson_content: { kind: "slides" } } as unknown as Room;
  expect(sameRoom(had, { id: "a", closed: true } as RoomLite)).toMatchObject({
    closed: true,
    lesson_content: { kind: "slides" },
  });
  expect(sameRoom(had, { id: "b" } as RoomLite)).toBe(had);
  expect(sameRoom(null, { id: "a" } as RoomLite)).toBeNull();
});
