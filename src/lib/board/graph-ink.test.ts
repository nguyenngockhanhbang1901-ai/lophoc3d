import { expect, it } from "vitest";
import { graphPieces } from "./graph-ink";

it("keeps the curve inside its window and says what is wrong", () => {
  const g = { expr: "(2x+1)/(x-1)", xMin: -5, xMax: 5, yMin: -4, yMax: 6 };
  const r = graphPieces(g, 100, 100, 400);
  if (typeof r === "string") throw new Error(r);
  expect(r.curve).toHaveLength(2);
  const ys = r.curve.flatMap((c) => c.p.filter((_, i) => i % 2));
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(99);
  expect(Math.max(...ys)).toBeLessThanOrEqual(501);
  expect(typeof graphPieces({ ...g, expr: "x+m" }, 0, 0, 400)).toBe("string");
  expect(typeof graphPieces({ ...g, expr: "x^^" }, 0, 0, 400)).toBe("string");
  expect(typeof graphPieces({ ...g, xMax: -9 }, 0, 0, 400)).toBe("string");
});
