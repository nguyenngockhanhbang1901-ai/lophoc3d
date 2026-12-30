import { describe, expect, it } from "vitest";
import { editDistance, findLines, letterScore, modelSchema, scoreOf } from "./model";

describe("reading scores", () => {
  it("counts letters, not spaces", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(letterScore("Ta  có x = 2", "Ta có x = 2")).toBe(1);
    expect(letterScore("Ta co", "Ta có")).toBeCloseTo(0.8);
    expect(letterScore("", "")).toBe(1);
    expect(
      scoreOf([
        { read: "ab", truth: "ab" },
        { read: "", truth: "cd" },
      ]),
    ).toBe(0.5);
  });
  it("takes a Hugging Face name and an https folder", () => {
    expect(modelSchema.safeParse({ repo: "tam/chu-viet-tay", host: "" }).success).toBe(true);
    expect(modelSchema.safeParse({ repo: "tam", host: "" }).success).toBe(false);
    expect(modelSchema.safeParse({ repo: "a/b", host: "http://x/" }).success).toBe(false);
  });
});

describe("findLines", () => {
  /** white paper, blocks of "writing", a notebook rule across the page */
  function page() {
    const w = 400;
    const h = 300;
    const g = new Uint8Array(w * h).fill(235);
    const write = (y0: number, y1: number, x0: number, x1: number) => {
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) if ((x + y) % 7 < 3 && x % 11 !== 0) g[y * w + x] = 40;
    };
    write(40, 60, 30, 300); // first line
    write(100, 122, 30, 150); // second line, two columns
    write(100, 122, 260, 370);
    for (let x = 0; x < w; x++) g[200 * w + x] = 60; // a rule, no writing
    return { g, w, h };
  }
  it("finds lines and columns and leaves out the rule", () => {
    const { g, w, h } = page();
    const boxes = findLines(g, w, h);
    expect(boxes).toHaveLength(3);
    const [a, b, c] = boxes;
    expect(a![0]).toBeLessThan(140);
    expect(a![2]).toBeGreaterThan(190);
    expect(b![0]).toBeGreaterThan(300);
    expect(b![3]).toBeLessThan(400);
    expect(c![1]).toBeGreaterThan(600);
  });
  it("finds nothing on an empty page", () => {
    expect(findLines(new Uint8Array(100 * 100).fill(240), 100, 100)).toEqual([]);
  });
});
