import { expect, it } from "vitest";
import {
  applyOp,
  forStudent,
  hasKey,
  ruled,
  strokeSchema,
  thin,
  touched,
  type BoardItem,
  type BoardStroke,
} from "./board";

const s = (id: string, p: number[]): BoardStroke => ({ id, p, c: "#dc2626", w: 4 });

it("adds a stroke once and takes strokes away", () => {
  let ink = applyOp({}, { k: "add", q: "1", pane: "b", s: [s("a", [0, 0, 10, 0])] });
  const same = applyOp(ink, { k: "add", q: "1", pane: "b", s: [s("a", [0, 0, 10, 0])] });
  expect(same).toBe(ink);
  ink = applyOp(ink, { k: "del", q: "1", pane: "b", ids: ["a"] });
  expect(ink["1"]!.b).toEqual([]);
});
it("thins a line without moving it and rubs out what is touched", () => {
  const straight = Array.from({ length: 200 }, (_, i) => [i, i * 2]).flat();
  expect(thin(straight)).toEqual([0, 0, 199, 398]);
  const wave = Array.from({ length: 100 }, (_, i) => [i * 3, Math.sin(i / 8) * 60]).flat();
  const t = thin(wave);
  expect(t.length).toBeLessThan(wave.length / 2);
  expect(strokeSchema.safeParse(s("x", t)).success).toBe(true);
  expect(touched([s("a", [0, 0, 100, 0]), s("b", [0, 50, 100, 50])], 50, 8)).toEqual(["a"]);
  expect(ruled(0, 0, 100, 2)).toEqual([0, 0, 100, 0]);
  expect(ruled(0, 0, 100, 60)).toEqual([0, 0, 100, 60]);
});
it("keeps the key from students until it is shown", () => {
  const item: BoardItem = {
    id: "1",
    label: "Câu 1",
    pictures: [],
    solution: ["https://x/y.jpg"],
    wrong: 70,
    body: {
      stem: "Đề",
      media: null,
      explanation: "vì thế",
      data: { kind: "mcq", options: ["1", "2", "3", "4"], correct: 2 },
    },
  };
  expect(hasKey(item)).toBe(true);
  const hidden = forStudent(item, false);
  expect(hasKey(hidden)).toBe(false);
  expect(hidden.wrong).toBeNull();
  expect(hidden.body!.stem).toBe("Đề");
  expect(hasKey(forStudent(item, true))).toBe(true);
});
