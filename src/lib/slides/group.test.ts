import { expect, it } from "vitest";
import {
  alignMany,
  deleteMany,
  freshSlide,
  groupShift,
  holdClip,
  moveMany,
  pasteElements,
  readClip,
  spreadMany,
} from "./group";
import { addElement, findSlide, newSlideContent, setElementBox } from "./model";

function three() {
  let c = newSlideContent();
  const slide = c.activities[0]!.slides[0]!.id;
  const boxes = [
    { x: 10, y: 10, w: 10, h: 10 },
    { x: 30, y: 25, w: 20, h: 10 },
    { x: 80, y: 60, w: 10, h: 20 },
  ];
  boxes.forEach((b, i) => {
    c = addElement(c, slide, "shape", () => `e${i}`);
    c = setElementBox(c, slide, `e${i}`, b);
  });
  const box = (x: typeof c, i: number) =>
    findSlide(x, slide)!.slide.elements.find((e) => e.id === `e${i}`)!;
  return { c, slide, box, ids: ["e0", "e1", "e2"] };
}
it("moves a group as one and stops it at the edge", () => {
  const { c, slide, box, ids } = three();
  const m = moveMany(c, slide, ids, 50, 5);
  expect([0, 1, 2].map((i) => [box(m, i).x, box(m, i).y])).toEqual([
    [20, 15],
    [40, 30],
    [90, 65],
  ]);
  expect(groupShift([{ x: 0, y: 0, w: 100, h: 10 }], 5, 5)).toEqual({ dx: 0, dy: 5 });
  expect(moveMany(m, slide, ids, 9, 0)).toBe(m);
});
it("lines up and spreads evenly", () => {
  const { c, slide, box, ids } = three();
  expect([0, 1, 2].map((i) => box(alignMany(c, slide, ids, "right"), i).x)).toEqual([80, 70, 80]);
  expect([0, 1, 2].map((i) => box(alignMany(c, slide, ids, "middle"), i).y)).toEqual([40, 40, 35]);
  const s = spreadMany(c, slide, ids, "x");
  expect(box(s, 1).x - 20).toBeCloseTo(box(s, 2).x - (box(s, 1).x + 20));
});
it("copies between slides with new ids, beside what is already there", () => {
  const { c, slide, ids } = three();
  const els = findSlide(c, slide)!.slide.elements.filter((e) => ids.includes(e.id));
  const mark = holdClip({ kind: "elements", elements: els });
  const clip = readClip(mark)!;
  expect(readClip("khác")).toBeNull();
  const p = pasteElements(c, slide, (clip as { elements: typeof els }).elements);
  expect(p.ids).toHaveLength(3);
  const all = findSlide(p.content, slide)!.slide;
  expect(new Set(all.elements.map((e) => e.id)).size).toBe(all.elements.length);
  expect(all.elements.find((e) => e.id === p.ids[0])).toMatchObject({ x: 13, y: 13 });
  expect(all.order.slice(-3)).toEqual(p.ids);
  const f = freshSlide(all);
  expect(f.order).toHaveLength(all.order.length);
  expect(f.elements.some((e) => all.elements.some((o) => o.id === e.id))).toBe(false);
  expect(findSlide(deleteMany(p.content, slide, p.ids), slide)!.slide.elements).toHaveLength(
    all.elements.length - 3,
  );
});
