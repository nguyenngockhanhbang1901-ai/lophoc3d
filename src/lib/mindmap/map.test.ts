import { describe, expect, it } from "vitest";
import {
  change,
  copyOf,
  findNode,
  foldFrom,
  insertAfter,
  keepExtras,
  move,
  neighbour,
  newDoc,
  newNode,
  parseMapDoc,
  parseOutline,
  patch,
  redo,
  remove,
  shift,
  startPast,
  step,
  toOutline,
  undo,
  type MapNode,
} from "./map";
import { branchIds, showSteps, unseenAfter } from "./show";
import { fitTo, layoutMap, splitSides, zoomAt } from "./layout";

let n = 0;
const id = () => `x${++n}`;
const tree = (text: string): MapNode => {
  n = 0;
  return { id: "goc", text: "Gốc", children: parseOutline(text, id) };
};
const T = tree("- A\n  - A1\n  - A2\n- B\n  - B1\n    - B11\n- C");
const names = (r: MapNode) => toOutline(r).replace(/- /g, "");

describe("mind map", () => {
  it("reads outlines with tabs, bullets of Word and uneven spaces", () => {
    expect(names(tree("• Một\n\t– Hai\n\t\t+ Ba\n\t* Bốn\nNăm"))).toBe(
      "Một\n  Hai\n    Ba\n  Bốn\nNăm",
    );
    // a minus sign that starts a formula or a number is not a bullet
    expect(names(tree("-5 độ"))).toBe("-5 độ");
  });
  it("adds, moves, orders and removes branches", () => {
    expect(names(insertAfter(T, "x2", newNode("M")))).toContain("A1\n  M\n  A2");
    expect(names(move(T, "x1", "x5", "in"))).toBe("B\n  B1\n    B11\n    A\n      A1\n      A2\nC");
    expect(names(move(T, "x7", "x1", "before"))).toMatch(/^C\nA/);
    expect(names(move(T, "x2", "x3", "after"))).toMatch(/^A\n {2}A2\n {2}A1/);
    // never into itself, and the middle stays
    expect(move(T, "x4", "x6", "in")).toBe(T);
    expect(move(T, "goc", "x1", "in")).toBe(T);
    expect(remove(T, "goc")).toBe(T);
    expect(names(shift(T, "x4", -1))).toMatch(/^B/);
    expect(shift(T, "x1", -1)).toBe(T);
    expect(neighbour(T, "x2")).toBe("x3");
    expect(neighbour(T, "x5")).toBe("x4");
    // untouched branches stay the same objects
    expect(patch(T, "x2", { text: "?" }).children[1]).toBe(T.children[1]);
    expect(change(T, "nope", (x) => ({ ...x }))).toBe(T);
  });
  it("keeps notes and pictures when the outline is typed again", () => {
    const a = patch(patch(T, "x2", { note: "nhớ" }), "x4", { color: "#059669" });
    const kept = keepExtras(a.children, parseOutline("- B\n  - mới\n- A\n  - A2\n  - A1", id));
    expect(kept[0]).toMatchObject({ id: "x4", color: "#059669" });
    expect(kept[1]!.children[1]).toMatchObject({ id: "x2", note: "nhớ" });
  });
  it("undoes typing as one step", () => {
    let p = startPast(newDoc(T));
    for (const t of ["a", "ab", "abc"])
      p = step(p, newDoc(patch(p.now.root, "x1", { text: t })), "text:x1");
    p = step(p, newDoc(remove(p.now.root, "x7")));
    p = undo(p);
    expect(findNode(p.now.root, "x7")).not.toBeNull();
    p = undo(p);
    expect(findNode(p.now.root, "x1")!.text).toBe("A");
    expect(findNode(redo(p).now.root, "x1")!.text).toBe("abc");
  });
  it("refuses maps with dangerous links or broken parts", () => {
    const bad = (x: object) => parseMapDoc(newDoc({ ...T, ...x } as MapNode));
    expect(bad({})).not.toBeNull();
    expect(bad({ link: "javascript:alert(1)" })).toBeNull();
    expect(bad({ image: "data:image/svg+xml;base64,AAAA" })).toBeNull();
    expect(bad({ children: "x" })).toBeNull();
    expect(parseMapDoc(null)).toBeNull();
  });
  it("copies with new ids", () => {
    const c = copyOf(T, id);
    expect(names(c)).toBe(names(T));
    expect(c.children[0]!.id).not.toBe("x1");
  });
});

describe("layout", () => {
  const sizes = new Map(
    ["goc", "x1", "x2", "x3", "x4", "x5", "x6", "x7"].map((i, k) => [
      i,
      { w: 80 + k * 20, h: 30 + (k % 3) * 25 },
    ]),
  );
  it.each(["two", "right"] as const)("no boxes meet (%s)", (how) => {
    const { boxes, lines, bounds } = layoutMap(T, sizes, how);
    const all = [...boxes.values()];
    expect(all).toHaveLength(8);
    expect(lines).toHaveLength(7);
    for (const a of all)
      for (const b of all)
        if (a !== b)
          expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(
            true,
          );
    if (how === "right") expect(all.every((b) => b.depth === 0 || b.x > 0)).toBe(true);
    const e = fitTo(bounds, { w: 800, h: 500 });
    expect(bounds.x * e.k + e.x).toBeGreaterThanOrEqual(0);
    expect((bounds.x + bounds.w) * e.k + e.x).toBeLessThanOrEqual(800);
  });
  it("shares the main branches between the sides and leaves folded ones out", () => {
    expect(splitSides([100, 100, 100, 100])).toBe(2);
    expect(splitSides([300, 50, 50, 50])).toBe(1);
    expect(layoutMap(foldFrom(T, 1), sizes, "two").boxes.size).toBe(4);
  });
  it("zooms round the pointer", () => {
    const e = zoomAt({ x: 10, y: 20, k: 1 }, 110, 220, 2);
    expect(e).toEqual({ k: 2, x: -90, y: -180 });
  });
});

it("shows one idea at a time, branch after branch", () => {
  const s = showSteps(T, "idea");
  expect(s.map((x) => x.ids[0])).toEqual(["x2", "x3", "x5", "x6"]);
  expect(s[2]!.branch).toBe("x4");
  expect(showSteps(T, "branch")).toHaveLength(2);
  expect([...unseenAfter(s, 3)]).toEqual(["x6"]);
  expect(branchIds(T, "x4")).toEqual(["x4", "x5", "x6"]);
});
