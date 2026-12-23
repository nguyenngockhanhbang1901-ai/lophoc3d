import { expect, it } from "vitest";
import { boxInches, isNative, plainRuns } from "./to-pptx";
import type { SlideElement } from "./types";

const el = (o: Partial<SlideElement>): SlideElement => ({
  id: "a",
  type: "text",
  x: 0,
  y: 0,
  w: 50,
  h: 50,
  text: "",
  anim: "enter",
  ...o,
});
it("sends words over as words, formulas as pictures", () => {
  expect(isNative(el({ text: "Cho hàm số" }))).toBe(true);
  expect(isNative(el({ text: "Cho $x$" }))).toBe(false);
  expect(isNative(el({ type: "shape", shape: "path", d: "M0 0" }))).toBe(false);
  expect(isNative(el({ type: "graph" }))).toBe(false);
  expect(boxInches(el({ rot: -90 }))).toMatchObject({ h: 3.75, rotate: 270 });
});
it("keeps paragraphs, sizes and colours", () => {
  const r = plainRuns(el({ text: "một\nhai", color: "#ff0000", fit: 0.5 }));
  expect(r.map((x) => [x.text, x.options.breakLine])).toEqual([
    ["một", true],
    ["hai", undefined],
  ]);
  expect(r[0]!.options).toMatchObject({ fontSize: 9, color: "FF0000", bold: false });
});
