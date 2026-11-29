import { describe, expect, it } from "vitest";
import {
  isHeld,
  niceRatio,
  recognizeStroke,
  shapeGeometry,
  snapAt,
  type P2,
  type ScreenFigure,
} from "./ink";

/** A hand-drawn path through the given corners, with a small wobble. */
function hand(corners: P2[], steps = 20, wobble = 2): P2[] {
  const out: P2[] = [];
  for (let i = 0; i + 1 < corners.length; i++) {
    const [a, b] = [corners[i]!, corners[i + 1]!];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push([
        a[0] + (b[0] - a[0]) * t + Math.sin(k * 1.7 + i) * wobble,
        a[1] + (b[1] - a[1]) * t + Math.cos(k * 1.3 + i) * wobble,
      ]);
    }
  }
  out.push(corners[corners.length - 1]!);
  return out;
}
const circle = (cx: number, cy: number, r: number, wobble = 2): P2[] =>
  Array.from({ length: 64 }, (_, i) => {
    const a = (i / 60) * Math.PI * 2;
    return [
      cx + (r + Math.sin(i * 2.3) * wobble) * Math.cos(a),
      cy + (r + Math.sin(i * 2.3) * wobble) * Math.sin(a),
    ] as P2;
  });

// A square base ABCD seen on screen plus an apex S (like a pyramid).
const fig: ScreenFigure = {
  points: { A: [100, 400], B: [400, 400], C: [500, 300], D: [200, 300], S: [300, 80] },
  segments: [
    { from: "A", to: "B" },
    { from: "B", to: "C" },
    { from: "C", to: "D" },
    { from: "D", to: "A" },
    { from: "S", to: "A" },
    { from: "S", to: "B" },
    { from: "S", to: "C" },
    { from: "S", to: "D" },
  ],
};
const screenT = (a: string, b: string, p: P2) => {
  const A = fig.points[a]!,
    B = fig.points[b]!;
  const vx = B[0] - A[0],
    vy = B[1] - A[1];
  return ((p[0] - A[0]) * vx + (p[1] - A[1]) * vy) / (vx * vx + vy * vy);
};

describe("pen strokes", () => {
  it("recognises segments, polygons and circles from wobbly hands", () => {
    expect(
      recognizeStroke(
        hand([
          [10, 10],
          [300, 120],
        ]),
      ).kind,
    ).toBe("segment");
    const tri = recognizeStroke(
      hand([
        [100, 300],
        [300, 60],
        [500, 300],
        [102, 302],
      ]),
    );
    expect(tri.kind).toBe("polygon");
    if (tri.kind === "polygon") expect(tri.vertices).toHaveLength(3);
    const quad = recognizeStroke(
      hand([
        [100, 100],
        [400, 100],
        [400, 300],
        [100, 300],
        [101, 103],
      ]),
    );
    expect(quad.kind === "polygon" && quad.vertices.length).toBe(4);
    const c = recognizeStroke(circle(200, 200, 80));
    expect(c.kind).toBe("circle");
    if (c.kind === "circle") {
      expect(c.r).toBeGreaterThan(74);
      expect(c.r).toBeLessThan(86);
    }
    // a scribble stays free-hand
    expect(
      recognizeStroke(
        hand(
          [
            [0, 0],
            [80, 120],
            [160, 0],
            [240, 120],
          ],
          12,
          1,
        ),
      ).kind,
    ).toBe("free");
  });

  it("snaps to vertices first, then midpoints, then a point on an edge", () => {
    expect(snapAt([104, 396], fig, 18)).toEqual({ kind: "point", name: "A" });
    expect(snapAt([252, 405], fig, 18)).toEqual({ kind: "mid", a: "A", b: "B" });
    expect(snapAt([200, 398], fig, 18)).toMatchObject({ kind: "edge", a: "A", b: "B" });
    expect(snapAt([300, 250], fig, 18)).toBeNull();
    expect(niceRatio(0.34)).toBeCloseTo(1 / 3);
    expect(niceRatio(0.47)).toBe(0.47);
  });

  it("turns a snapped segment into exact points and a segment", () => {
    // from S to the midpoint of AB
    const b = shapeGeometry({ kind: "segment", a: [302, 84], b: [249, 402] }, fig, 18, screenT);
    expect(b).toEqual({
      points: [{ kind: "mid", name: "M", a: "A", b: "B" }],
      segments: [{ from: "S", to: "M", tone: "second" }],
      planes: [],
      unlabeled: [],
    });
    // from a third of SA to C
    const c = shapeGeometry({ kind: "segment", a: [234, 186], b: [498, 302] }, fig, 18, screenT);
    expect(c?.points[0]).toMatchObject({ kind: "ratio", a: "S", b: "A", t: 1 / 3 });
  });

  it("draws the line through two points when the stroke goes past them", () => {
    // along DB, overshooting both ends
    const b = shapeGeometry({ kind: "segment", a: [140, 280], b: [460, 420] }, fig, 18, screenT);
    expect(b?.unlabeled).toHaveLength(2);
    expect(
      b?.points.map((p) => (p.kind === "ratio" ? [p.a, p.b, p.t < 0, p.t > 1] : null)),
    ).toEqual([
      ["D", "B", true, false],
      ["D", "B", false, true],
    ]);
  });

  it("makes a polygon of snapped corners into sides and a shaded face; circles stay ink", () => {
    const b = shapeGeometry(
      {
        kind: "polygon",
        vertices: [
          [300, 82],
          [101, 399],
          [499, 301],
        ],
      },
      fig,
      18,
      screenT,
    );
    expect(b?.segments.map((s) => s.from + s.to)).toEqual(["SA", "AC", "CS"]);
    expect(b?.planes).toEqual([{ points: ["S", "A", "C"], tone: "second" }]);
    expect(
      shapeGeometry(
        {
          kind: "polygon",
          vertices: [
            [300, 82],
            [101, 399],
            [300, 250],
          ],
        },
        fig,
        18,
        screenT,
      ),
    ).toBeNull();
    expect(
      shapeGeometry({ kind: "circle", center: [300, 300], r: 40 }, fig, 18, screenT),
    ).toBeNull();
  });

  it("detects a pen held still for a second", () => {
    const moving = Array.from({ length: 20 }, (_, i) => ({ p: [i * 10, 0] as P2, at: i * 50 }));
    expect(isHeld(moving, 1000)).toBe(false);
    const held = [
      ...moving,
      { p: [190, 1] as P2, at: 1100 },
      { p: [191, 0] as P2, at: 1800 },
      { p: [190, 2] as P2, at: 2000 },
    ];
    expect(isHeld(held, 2000)).toBe(true);
    expect(isHeld(held, 1600)).toBe(false);
  });
});
