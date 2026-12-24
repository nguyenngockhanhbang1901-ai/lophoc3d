import { describe, expect, it } from "vitest";
import {
  SOLIDS,
  applyOp,
  boardStateSchema,
  cloneStrokes,
  emptyState,
  runsOf,
  strokeSchema,
  thinPen,
  type BoardStroke,
} from "./board";
import { cutStroke, insideLoop, isDiagonal } from "./erase";
import { mend, plainOf, readLines } from "./formula";
import { geoTap, settle, withMarks, type GeoTool } from "./geo";
import { newVarTable } from "@/lib/slides/var-table";
import { emptied, tableStrokes } from "./table-ink";
import { boxOf, cornerName, figure, named as withNames, usualNames, reshape } from "./shapes";
import { cornersIn, pull } from "./corners";
import { oneSolid, solidPieces, spin } from "./solids";

let n = 0;
const newId = () => `i${++n}`;
const line = (id: string, p: number[], more: Partial<BoardStroke> = {}): BoardStroke => ({
  id,
  p,
  c: "#0f172a",
  w: 4,
  ...more,
});
const ok = (l: readonly BoardStroke[]) =>
  boardStateSchema.safeParse({ ...emptyState("1"), ink: { "1": { b: l } } }).success;

describe("rubbing out part of a line", () => {
  it("cuts a hole, keeps both sides and their look", () => {
    const s = line("a", [0, 0, 200, 0], { s: 1, d: 1, a: 1, g: "g" });
    const r = cutStroke(s, [100, -40, 100, 40], 10, newId)!;
    expect(r).toHaveLength(2);
    expect(r[0]!.p[0]).toBe(0);
    expect(r[0]!.p[2]).toBeGreaterThan(80);
    expect(r[0]!.p[2]).toBeLessThan(92);
    expect(r[1]!.p[2]).toBe(200);
    expect([r[0]!.a, r[1]!.a, r[0]!.d, r[0]!.g]).toEqual([undefined, 1, 1, "g"]);
    expect(ok(r)).toBe(true);
  });
  it("leaves what it did not touch, takes words and dots whole", () => {
    expect(cutStroke(line("a", [0, 0, 200, 0]), [100, 40], 10, newId)).toBeNull();
    expect(cutStroke(line("a", [5, 5]), [6, 6], 10, newId)).toEqual([]);
    expect(cutStroke(line("a", [0, 0], { t: "Vậy", w: 30 }), [20, 20], 10, newId)).toEqual([]);
    // from one end: one piece is left
    expect(cutStroke(line("a", [0, 0, 200, 0]), [0, 0], 20, newId)).toHaveLength(1);
  });
  it("keeps the pressure of the pieces", () => {
    const r = cutStroke(
      line("a", [0, 0, 100, 0, 200, 0], { f: [50, 100, 150] }),
      [100, 0],
      8,
      newId,
    )!;
    expect(r.map((s) => s.f!.length === s.p.length / 2)).toEqual([true, true]);
    expect(r[1]!.f!.at(-1)).toBe(150);
  });
});

it("a pen's pressure becomes runs of one width, thinned with the line", () => {
  const p = Array.from({ length: 101 }, (_, i) => [i * 3, 0]).flat();
  const f = Array.from({ length: 101 }, (_, i) => 50 + i);
  const t = thinPen(p, f);
  expect(t.p.length).toBeLessThan(20);
  const flat = thinPen(p, [...f.slice(0, 50).map(() => 60), ...f.slice(50).map(() => 140)]);
  expect(flat.f).toContain(60);
  const runs = runsOf(line("a", flat.p, { f: flat.f! }));
  expect(runs.length).toBeGreaterThan(1);
  expect(runs[0]!.w).toBeCloseTo(2.4);
  expect(runs.at(-1)!.w).toBeCloseTo(5.6);
});

it("a loop takes what is mostly inside, a diagonal is a frame", () => {
  const loop = Array.from({ length: 40 }, (_, i) => {
    const t = (i * Math.PI) / 20;
    return [100 + 80 * Math.cos(t), 100 + 80 * Math.sin(t)];
  }).flat();
  const l = [
    line("in", [80, 100, 120, 100]),
    line("out", [300, 100, 400, 100]),
    line("through", [100, 100, 500, 100]),
    line("word", [90, 90], { t: "A", w: 20 }),
  ];
  expect(insideLoop(l, loop)).toEqual(["in", "word"]);
  expect(isDiagonal(loop)).toBe(false);
  expect(isDiagonal([0, 0, 50, 48, 100, 100])).toBe(true);
});

describe("solids that turn", () => {
  const count = {
    cube: [9, 3],
    box: [9, 3],
    prism: [8, 1],
    tetra: [5, 1],
    pyra: [5, 3],
    pyrq: [5, 3],
    pyrt: [5, 3],
  } as const;
  it("breaks exactly the edges behind", () => {
    for (const [k, [seen, hidden]] of Object.entries(count)) {
      const l = figure(k as "cube", 100, 100, 400, 400, false);
      expect([l.filter((p) => !p.d).length, l.filter((p) => p.d).length], k).toEqual([
        seen,
        hidden,
      ]);
    }
  });
  it("fills the box it was dragged in, and can be saved", () => {
    for (const k of SOLIDS) {
      const l = figure(k, 100, 120, 400, 420, true, true).map((p) => ({
        ...line(newId(), []),
        ...p,
        o: { ...p.o!, n: "s" },
      }));
      expect(ok(l), k).toBe(true);
      expect(oneSolid(l)).toBe(true);
      const b = boxOf(l.filter((s) => s.t === undefined))!;
      expect(b.x, k).toBeCloseTo(100, -0.5);
      expect(b.w, k).toBeGreaterThan(280);
      expect(b.w, k).toBeLessThan(320);
    }
  });
  it("turned all round: as many pieces, back where it was, moves and grows with its model", () => {
    const l = figure("prism", 100, 100, 400, 400).map((p) => ({
      ...line(newId(), []),
      ...p,
      o: { ...p.o!, n: "s" },
    }));
    const dashed = (s: BoardStroke[]) => s.filter((x) => x.d).length;
    for (let i = 1; i < 12; i++) {
      const t = l.map((s) => spin(s, i * 0.5, 0));
      expect(t.every((s) => s.p.every(Number.isFinite))).toBe(true);
      expect(dashed(t)).toBeGreaterThan(0);
    }
    expect(l.map((s) => spin(s, 2 * Math.PI, 0).p)).toEqual(l.map((s) => s.p));
    const box = boxOf(l)!;
    const big = l.map((s) => reshape(s, { box, sx: 2, sy: 2, dx: 10 }));
    const [a, b] = [l[0]!, big[0]!];
    const long = (s: BoardStroke) => Math.hypot(s.p[2]! - s.p[0]!, s.p[3]! - s.p[1]!);
    expect(long(b) / long(a)).toBeCloseTo(2, 1);
    expect(solidPieces(b.o!)[0]!.p).toEqual(b.p);
  });
});

describe("Dựng hình", () => {
  const ink = { c: "#1d4ed8", w: 4, names: true, newId };
  const draw = (taps: [Exclude<GeoTool, "move">, number, number][]) => {
    let all: BoardStroke[] = [];
    let pending: string[] = [];
    let was = "";
    for (const [tool, x, y] of taps) {
      const r = geoTap(all, tool, tool === was ? pending : [], x, y, ink);
      all = [...all.filter((s) => !r.drop?.includes(s.id)), ...r.add];
      pending = r.pending;
      was = tool;
    }
    return all;
  };
  const named = (l: readonly BoardStroke[], t: string) => {
    const id = l.find((s) => s.t === t)!.e!.of[0]!;
    return l.find((s) => s.id === id)!;
  };
  const drag = (l: BoardStroke[], t: string, x: number, y: number) => {
    const next = settle(l, [{ ...named(l, t), p: [x, y] }]);
    return applyOp({ q: { b: l } }, { k: "set", q: "q", pane: "b", s: next })["q"]!.b!;
  };
  // A(100,300) B(300,300) C(200,100), M middle of BC, height from A
  const triangle = draw([
    ["seg", 100, 300],
    ["seg", 300, 300],
    ["seg", 300, 300],
    ["seg", 200, 100],
    ["seg", 200, 100],
    ["seg", 100, 300],
    ["mid", 250, 200],
    ["perp", 280, 260],
    ["perp", 101, 299],
  ]);
  it("names points and can be saved", () => {
    expect(triangle.flatMap((s) => s.t ?? []).sort()).toEqual(["A", "B", "C", "M"]);
    expect(named(triangle, "M").p).toEqual([250, 200]);
    expect(triangle.filter((s) => s.e?.k === "right")).toHaveLength(1);
    expect(ok(triangle)).toBe(true);
    expect(triangle.every((s) => strokeSchema.safeParse(s).success)).toBe(true);
  });
  it("what hangs on a dragged corner follows", () => {
    const l = drag(triangle, "C", 260, 40);
    expect(named(l, "M").p).toEqual([280, 170]);
    const perp = l.find((s) => s.e?.k === "perp")!;
    const [ux, uy] = [perp.p[2]! - perp.p[0]!, perp.p[3]! - perp.p[1]!];
    const [B, C] = [named(l, "B").p, named(l, "C").p];
    const cos =
      (ux * (C[0]! - B[0]!) + uy * (C[1]! - B[1]!)) /
      (Math.hypot(ux, uy) * Math.hypot(C[0]! - B[0]!, C[1]! - B[1]!));
    expect(Math.abs(cos)).toBeLessThan(0.02);
    // the name went along
    const name = l.find((s) => s.t === "C")!.p;
    expect(Math.hypot(name[0]! + 7.5 - 260, name[1]! + 17 - 40)).toBeCloseTo(21, 0);
    // a middle cannot be pulled away
    expect(named(drag(triangle, "M", 0, 0), "M").p).toEqual([250, 200]);
  });
  it("meets lines and circles, slides points along them", () => {
    let l = draw([
      ["circ", 200, 200],
      ["circ", 300, 200],
      ["line", 40, 150],
      ["line", 460, 150],
      ["meet", 230, 150],
      ["meet", 200, 100],
    ]);
    const both = l.filter((s) => s.e?.k === "meet");
    expect(both.map((s) => s.p[1])).toEqual([150, 150]);
    expect(both.map((s) => Math.round(s.p[0]!))).toEqual([114, 287]);
    l = [...l, ...geoTap(l, "pt", [], 200, 298, ink).add];
    const on = l.find((s) => s.e?.k === "on")!;
    expect(on.p).toEqual([200, 300]);
    const moved = settle(l, [{ ...on, p: [120, 200] }]).find((s) => s.id === on.id)!;
    expect(moved.p).toEqual([100, 200]);
  });
  it("copies stand on their own, names go with their points", () => {
    const again = cloneStrokes(triangle, newId, 400, 0);
    const all = [...triangle, ...again];
    const l = settle(all, [{ ...again[0]!, p: [500, 200] }]);
    expect(l.length).toBeGreaterThan(3);
    expect(l.every((s) => again.some((x) => x.id === s.id))).toBe(true);
    // only a line copied: it hangs on nothing
    expect(cloneStrokes([triangle.find((s) => s.e?.k === "seg")!], newId)[0]!.e).toBeUndefined();
    expect(withMarks(triangle, [named(triangle, "A").id])).toHaveLength(2);
  });
});

describe("ready figures on the board", () => {
  const ink = { c: "#1d4ed8", w: 4, names: true, newId };
  const put = (k: "pyrq" | "pyra" | "box" | "triangle" | "tetra", extra = false) =>
    figure(k, 100, 100, 400, 400, true, extra).map((p): BoardStroke => ({
      ...line(newId(), []),
      g: "g",
      ...p,
      ...(p.o && { o: { ...p.o, n: "s" } }),
    }));
  const swap = (l: BoardStroke[], next: BoardStroke[]) =>
    l.map((s) => next.find((n) => n.id === s.id) ?? s);
  const ends = (s: BoardStroke) => [s.p.slice(0, 2), s.p.slice(2, 4)] as [number[], number[]];

  it("takes a parallel, a middle, a crossing from the edges of a solid", () => {
    const l = put("pyrq");
    const edge = l.find((s) => s.s && !s.d)!;
    const [[x0, y0], [x1, y1]] = ends(edge) as [[number, number], [number, number]];
    const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const mid = geoTap(l, "mid", [], mx, my, ink).add;
    expect(mid[0]!.p[0]).toBeCloseTo(mx, 0);
    expect(mid[1]!.t).toBe("M");
    const first = geoTap(l, "par", [], x0 + (x1 - x0) * 0.35, y0 + (y1 - y0) * 0.35, ink);
    expect(first.pending).toEqual([edge.id]);
    const par = geoTap(l, "par", first.pending, 600, 90, ink).add.find((s) => s.e?.k === "par")!;
    const [u, v] = [par.p[2]! - par.p[0]!, par.p[3]! - par.p[1]!];
    expect(Math.abs(u * (y1 - y0) - v * (x1 - x0))).toBeLessThan(
      0.01 * Math.hypot(u, v) * Math.hypot(x1 - x0, y1 - y0),
    );
    // a corner keeps its one letter
    expect(geoTap(l, "seg", [], x0, y0, ink).add.map((s) => s.t)).toEqual([undefined]);
    // turned: the middle goes with its edge
    const all = [...l, ...mid];
    const turned = swap(
      all,
      settle(
        all,
        l.map((s) => spin(s, 0.5, 0)),
      ),
    );
    const e = turned.find((s) => s.id === edge.id)!;
    const m = turned.find((s) => s.id === mid[0]!.id)!;
    expect(m.p[0]).toBeCloseTo((e.p[0]! + e.p[2]!) / 2, 0);
    // copied with it, not left hanging on the first one
    const again = cloneStrokes(turned, newId, 50, 0);
    expect(again.some((s) => s.e?.of.includes(edge.id))).toBe(false);
    expect(again.some((s) => s.e?.k === "on")).toBe(true);
  });
  it("draws from the sides of a triangle, which is one stroke", () => {
    const l = put("triangle");
    const c = cornersIn(l);
    expect(c).toHaveLength(3);
    const r = geoTap(l, "mid", [], (c[1]!.x + c[2]!.x) / 2, (c[1]!.y + c[2]!.y) / 2, ink).add;
    expect(r[0]!.e!.of[0]).toBe(`${l[0]!.id}#1`);
    const all = [...l, ...r];
    const next = swap(all, settle(all, pull(all, c[2]!, 500, 460)));
    expect(ok(next)).toBe(true);
    expect(next.find((s) => s.id === r[0]!.id)!.p[0]).toBeCloseTo((c[1]!.x + 500) / 2, 0);
    // its letter came along, the other corners stayed
    expect(cornersIn(next).filter((p) => c.some((q) => q.x === p.x && q.y === p.y))).toHaveLength(
      2,
    );
  });
  it("pulls corners of solids, and the ready figure stays as it was", () => {
    for (const k of ["pyrq", "pyra", "box", "tetra"] as const) {
      const before = JSON.stringify(figure(k, 100, 100, 400, 400));
      const l = put(k, k === "tetra");
      const c = cornersIn(l);
      c.forEach((v, i) => {
        const next = swap(l, pull(l, v, v.x + 23, v.y - 31));
        expect(ok(next), k).toBe(true);
        expect(next, k).toHaveLength(l.length);
        const to = cornersIn(next)[i]!;
        expect(Math.hypot(to.x - v.x, to.y - v.y), `${k} ${i}`).toBeGreaterThan(8);
        // still a solid that turns
        expect(next.map((s) => spin(s, 0.4, 0)).every((s) => s.p.every(Number.isFinite))).toBe(
          true,
        );
      });
      expect(JSON.stringify(figure(k, 100, 100, 400, 400))).toBe(before);
    }
  });
  it("lengthens one edge when pulled along it, and only the top of a pyramid moves", () => {
    const l = put("pyrq");
    const c = cornersIn(l);
    const [B, S] = [c[1]!, c[4]!];
    const next = cornersIn(
      swap(l, pull(l, S, S.x + (S.x - B.x) * 0.2 + 3, S.y + (S.y - B.y) * 0.2)),
    );
    expect(next.slice(0, 4).map((p) => [Math.round(p.x), Math.round(p.y)])).toEqual(
      c.slice(0, 4).map((p) => [Math.round(p.x), Math.round(p.y)]),
    );
    const T = next[4]!;
    const off =
      Math.abs((T.x - B.x) * (S.y - B.y) - (T.y - B.y) * (S.x - B.x)) /
      Math.hypot(S.x - B.x, S.y - B.y);
    expect(off).toBeLessThan(1);
    expect(Math.hypot(T.x - B.x, T.y - B.y)).toBeGreaterThan(Math.hypot(S.x - B.x, S.y - B.y));
  });
});

it("puts a table on the board, filled in or only its frame", async () => {
  const size = async (): Promise<[number, number]> => [30, 30];
  const full = await tableStrokes(newVarTable("variation"), 20, 30, 600, size, newId);
  expect(ok(full)).toBe(true);
  expect(full.filter((s) => s.x).map((s) => s.t)).toContain("+∞");
  expect(full.filter((s) => s.a)).toHaveLength(2);
  const blank = await tableStrokes(emptied(newVarTable("variation")), 20, 30, 600, size, newId);
  expect(blank.some((s) => s.a)).toBe(false);
  expect(blank.filter((s) => s.x)).toHaveLength(6);
});

it("ready figures take other letters, also after they were turned", () => {
  expect(usualNames("triangle")).toEqual(["A", "B", "C"]);
  expect(usualNames("pyramid", true)).toEqual(["A", "B", "C", "D", "S", "O"]);
  expect(["a1", " B' ", "M’2"].map(cornerName)).toEqual(["a₁", "B'", "M'₂"]);
  const l = withNames(figure("pyra", 0, 0, 300, 300), ["M", "N", "P", "", "S₁"]).map((p) => ({
    ...line(newId(), []),
    ...p,
    o: { ...p.o!, n: "s" },
  }));
  expect(l.flatMap((s) => s.t ?? [])).toEqual(["M", "N", "P", "S₁"]);
  expect(ok(l)).toBe(true);
  const turned = l.map((s) => spin(s, 0.7, 0));
  expect(turned.flatMap((s) => s.t ?? [])).toEqual(["M", "N", "P", "S₁"]);
  // turned back: the long name stands where it was first put
  expect(turned.map((s) => spin(s, -0.7, 0).p)).toEqual(l.map((s) => s.p));
});

it("reads the AI's lines", () => {
  expect(
    readLines('```json\n{"dong":["Ta có $x^2=4$","$\\\\Leftrightarrow x=\\\\pm 2$","  "]}\n```'),
  ).toEqual(["Ta có $x^2=4$", "$\\Leftrightarrow x=\\pm 2$"]);
  expect(readLines("không đọc được")).toEqual([]);
  expect(mend("$x")).toBe("$x$");
  expect(plainOf("$\\dfrac{1}{2}+x$")).toBe("(1)/(2)+x");
});
