import { describe, expect, it } from "vitest";
import { strokeSchema, type BoardStroke } from "./board";
import { FIGURES, boxOf, figure, recognise, reshape, snapPoint } from "./shapes";

// a shaky hand, the same every run
const shake = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 7;
};
const hand = (points: [number, number][], seed = 7): number[] => {
  const r = shake(seed);
  const out: number[] = [];
  let drift = [0, 0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
    for (let k = 0; k < n; k++) {
      drift = [drift[0]! * 0.8 + r() * 0.5, drift[1]! * 0.8 + r() * 0.5];
      out.push(
        a[0] + ((b[0] - a[0]) * k) / n + drift[0]!,
        a[1] + ((b[1] - a[1]) * k) / n + drift[1]!,
      );
    }
  }
  return out;
};
const ring = (rx: number, ry: number, to = 2 * Math.PI, turn = 0): [number, number][] =>
  Array.from({ length: 41 }, (_, i) => {
    const a = (to * i) / 40;
    const [x, y] = [rx * Math.cos(a), ry * Math.sin(a)];
    return [
      300 + x * Math.cos(turn) - y * Math.sin(turn),
      300 + x * Math.sin(turn) + y * Math.cos(turn),
    ];
  });

describe("recognise", () => {
  const cases: [string, [number, number][]][] = [
    [
      "line",
      [
        [100, 100],
        [400, 108],
      ],
    ],
    [
      "line",
      [
        [100, 100],
        [300, 330],
      ],
    ],
    ["circle", ring(90, 90)],
    ["circle", ring(40, 42)],
    ["ellipse", ring(150, 60)],
    ["ellipse", ring(150, 60, 2 * Math.PI, 0.6)],
    [
      "triangle",
      [
        [200, 100],
        [330, 300],
        [80, 290],
        [203, 104],
      ],
    ],
    [
      "quad",
      [
        [100, 100],
        [350, 106],
        [345, 260],
        [98, 255],
        [102, 104],
      ],
    ],
    [
      "quad",
      [
        [160, 100],
        [360, 100],
        [300, 240],
        [90, 236],
        [160, 102],
      ],
    ],
    [
      "quad",
      [
        [200, 80],
        [300, 180],
        [200, 280],
        [100, 180],
        [202, 82],
      ],
    ],
    ["arc", ring(120, 120, 2.2)],
    [
      "path",
      [
        [100, 100],
        [250, 260],
        [420, 130],
      ],
    ],
  ];
  for (const seed of [7, 99, 12345])
    it(`reads hand-drawn figures (${seed})`, () => {
      expect(cases.map(([, p]) => recognise(hand(p, seed))?.kind)).toEqual(cases.map(([k]) => k));
    });
  it("levels what is nearly level and leaves writing alone", () => {
    const l = recognise(
      hand([
        [100, 100],
        [400, 108],
      ]),
    )!;
    expect(l.p[1]).toBe(l.p[3]);
    // the letter "a", a wave
    expect(recognise(hand([...ring(14, 14), [316, 290], [318, 316], [326, 312]]))?.kind).not.toBe(
      "circle",
    );
    const wave = Array.from({ length: 60 }, (_, i): [number, number] => [
      i * 6,
      Math.sin(i / 5) * 40 + 200,
    ]);
    expect(recognise(hand(wave))).toBeNull();
  });
});

it("sides that bow, corners taken round and ends that miss each other still make the figure", () => {
  // as drawn at a board: a side bent by a tenth of its length, no corner of its own
  const bowed = (c: [number, number][], by: number[]): [number, number][] =>
    c.flatMap((a, i) => {
      const b = c[(i + 1) % c.length]!;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      return Array.from({ length: 20 }, (_, k): [number, number] => {
        const t = k / 20;
        const q = 4 * t * (1 - t) * by[i % by.length]!;
        return [a[0] + dx * t - dy * q, a[1] + dy * t + dx * q];
      });
    });
  const three: [number, number][] = [
    [260, 80],
    [420, 360],
    [90, 350],
  ];
  for (const seed of [3, 7, 99])
    for (const by of [
      [0.1, -0.08, 0.1],
      [-0.1, -0.1, -0.1],
      [0.12, 0.02, -0.06],
    ]) {
      const p = hand(bowed(three, by), seed);
      const r = recognise(p.slice(0, -8))!;
      expect(r.kind).toBe("triangle");
      expect(r.p).toHaveLength(8);
      for (const [x, y] of three)
        expect(
          Math.min(...[0, 2, 4].map((i) => Math.hypot(r.p[i]! - x, r.p[i + 1]! - y))),
        ).toBeLessThan(55);
    }
  const four: [number, number][] = [
    [100, 100],
    [400, 100],
    [400, 280],
    [100, 280],
  ];
  const r = recognise(hand(bowed(four, [0.08, -0.08]), 5))!;
  expect(r.kind).toBe("quad");
  // a true rectangle, level
  expect(new Set(r.p.filter((_, i) => i % 2)).size).toBe(2);
});

it("gives every ready figure as strokes that can be saved", () => {
  for (const [kind] of FIGURES)
    for (const piece of figure(kind, 300, 300, 80, 40)) {
      const s = { id: "x", c: "#0f172a", w: 4, g: "g", ...piece };
      expect(strokeSchema.safeParse(s).success, kind).toBe(true);
      expect(Math.min(...piece.p), kind).toBeGreaterThan(0);
    }
  expect(
    figure("pyramid", 0, 0, 200, 200)
      .filter((p) => p.t)
      .map((p) => p.t),
  ).toEqual(["A", "B", "C", "D", "S"]);
  expect(figure("pyramid", 0, 0, 200, 200, false).some((p) => p.t)).toBe(false);
});
it("snaps to corners and middles, moves and turns", () => {
  const s: BoardStroke = { id: "a", c: "#0f172a", w: 4, s: 1, p: [0, 0, 100, 0] };
  expect(snapPoint([s], 96, 5)).toEqual([100, 0]);
  expect(snapPoint([s], 52, 4)).toEqual([50, 0]);
  expect(snapPoint([s], 70, 40)).toEqual([70, 40]);
  const box = boxOf([s])!;
  expect(reshape(s, { box, dx: 5, dy: 6 }).p).toEqual([5, 6, 105, 6]);
  expect(reshape(s, { box, sx: 2 }).p).toEqual([0, 0, 200, 0]);
  expect(reshape(s, { box, turn: Math.PI / 2 }).p).toEqual([50, -50, 50, 50]);
});
