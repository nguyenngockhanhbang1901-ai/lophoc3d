import { expect, it } from "vitest";
import { clockText, eraseAt, strokePath, type Stroke } from "./ink";

const line: Stroke = {
  points: [
    [0, 0],
    [100, 0],
  ],
  color: "#000000",
  width: 4,
};
it("draws strokes and dots", () => {
  expect(strokePath([])).toBe("");
  expect(strokePath([[5, 5]])).toBe("M5 5l0.1 0");
  expect(
    strokePath([
      [0, 0],
      [10, 0],
      [20, 10],
    ]),
  ).toBe("M0 0Q10 0 15 5L20 10");
});
it("erases a stroke touched anywhere along it, and only that", () => {
  const other = {
    ...line,
    points: [
      [0, 200],
      [100, 200],
    ] as [number, number][],
  };
  const all = [line, other];
  expect(eraseAt(all, [50, 5])).toEqual([other]);
  expect(eraseAt(all, [50, 100])).toBe(all);
});
it("shows a clock", () =>
  expect([65, 0.2, 600, -3].map(clockText)).toEqual(["1:05", "0:01", "10:00", "0:00"]));
