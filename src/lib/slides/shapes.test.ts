import { describe, expect, it } from "vitest";
import {
  arrowHead,
  boxPx,
  dashArray,
  isSimplePath,
  lineEnds,
  scalePath,
  shapePath,
} from "./shapes";
import { SHAPE_KINDS } from "./types";

describe("shape geometry", () => {
  it("works out the box in px of the 1280 × 720 slide", () => {
    expect(boxPx({ w: 50, h: 50 })).toEqual({ W: 640, H: 360 });
  });
  it("draws every preset as a closed path inside its box", () => {
    for (const kind of SHAPE_KINDS) {
      const d = shapePath(kind, 200, 100, { d: "M0 0 L1000 0 L1000 1000 Z" });
      expect(d.startsWith("M")).toBe(true);
      expect(d.trim().endsWith("Z")).toBe(true);
      // no point of a straight-sided preset leaves the box
      if (
        ![
          "roundRect",
          "ellipse",
          "heart",
          "callout",
          "roundCallout",
          "ovalCallout",
          "cloud",
        ].includes(kind)
      ) {
        const nums = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
        nums.forEach((n, i) => {
          expect(n).toBeGreaterThanOrEqual(-0.01);
          expect(n).toBeLessThanOrEqual((i % 2 === 0 ? 200 : 100) + 0.01);
        });
      }
    }
  });
  it("scales a free path from its 1000 box and refuses anything but M L C Q Z", () => {
    expect(scalePath("M0 0 L1000 500 C 100 200 300 400 500 1000 Z", 200, 100)).toBe(
      "M 0 0 L 200 50 C 20 20 60 40 100 100 Z",
    );
    expect(isSimplePath("M0 0 L10 10 Z")).toBe(true);
    expect(isSimplePath("M0 0 A5 5 0 0 1 10 10")).toBe(false);
    expect(shapePath("path", 10, 10, { d: "<script>" })).toBe(shapePath("rect", 10, 10));
  });
  it("runs a line corner to corner, or across the middle when it is flat", () => {
    expect(lineEnds({ w: 50, h: 50 })).toEqual({ x1: 0, y1: 0, x2: 640, y2: 360 });
    expect(lineEnds({ w: 50, h: 50, flipV: true })).toEqual({ x1: 0, y1: 360, x2: 640, y2: 0 });
    expect(lineEnds({ w: 50, h: 0.5 })).toEqual({ x1: 0, y1: 1.8, x2: 640, y2: 1.8 });
    expect(lineEnds({ w: 0.5, h: 50, flipV: true })).toEqual({ x1: 3.2, y1: 360, x2: 3.2, y2: 0 });
  });
  it("puts arrow heads on the tip and stops a filled one's line short", () => {
    const h = arrowHead("triangle", 0, 0, 100, 0, 2);
    expect(h.shape?.kind).toBe("polygon");
    expect(h.back).toBeGreaterThan(0);
    expect(h.shape && h.shape.kind === "polygon" && h.shape.points.startsWith("100,0")).toBe(true);
    expect(arrowHead("none", 0, 0, 1, 1, 2).shape).toBeNull();
    expect(arrowHead("oval", 0, 0, 10, 0, 3).shape?.kind).toBe("circle");
  });
  it("spaces dashes by the line width", () => {
    expect(dashArray("solid", 2)).toBeUndefined();
    expect(dashArray("dash", 2)).toBe("8 6");
    expect(dashArray("dot", 2)).toBe("2 4");
  });
});
