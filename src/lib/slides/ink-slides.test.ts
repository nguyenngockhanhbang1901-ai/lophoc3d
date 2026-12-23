import { expect, it } from "vitest";
import { BOARD_KEY, inkElements, keepInk } from "./ink-slides";
import { newSlideContent, slideContentCheck } from "./model";
import { slideName } from "./show-link";
import type { Stroke } from "./ink";

const line = (color = "#dc2626", x = 100): Stroke => ({
  color,
  width: 5,
  points: [
    [x, 90],
    [800, 450],
    [900, 500],
  ],
});
it("joins strokes of one pen and scales them to the slide", () => {
  const e = inkElements([line(), line(), line("#1d4ed8"), { ...line(), points: [[1600, 900]] }]);
  expect(e).toHaveLength(3);
  expect(e[0]!.d!.startsWith("M62.5 100")).toBe(true);
  expect(e[0]!.d!.match(/M/g)).toHaveLength(2);
  expect(e[2]!.d).toBe("M1000 1000L1000.2 1000.0");
  expect(e[0]!.strokeW).toBe(4);
});
it("puts written copies after their slides and the board after the last one shown", () => {
  const c = newSlideContent();
  const a = c.activities[0]!.slides[0]!;
  const r = keepInk(c, { [a.id]: [line()], [BOARD_KEY]: [line()], other: [line()] }, a.id);
  expect(r.added).toBe(2);
  const s = r.content.activities[0]!.slides;
  expect(s).toHaveLength(3);
  expect(s[0]).toBe(a);
  expect(slideContentCheck(r.content)).toBe(true);
  expect(keepInk(c, { [a.id]: [] }, a.id)).toEqual({ content: c, added: 0 });
});
it("names a slide without cutting a formula", () => {
  const t = `${"a".repeat(80)} $x^2+${"y".repeat(40)}$`;
  const name = slideName({
    id: "s",
    layout: "blank",
    order: [],
    elements: [{ id: "e", type: "title", text: t, x: 0, y: 0, w: 1, h: 1, anim: "enter" }],
  });
  expect(name.split("$").length % 2).toBe(1);
});
