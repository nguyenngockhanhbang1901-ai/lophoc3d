import { describe, expect, it } from "vitest";
import { solidFigure } from "./catalog";
import {
  applyExtras,
  describePoint,
  parseRatio,
  solidExtraSchema,
  type SolidExtra,
} from "./extras";
import { cross, dot, figureSvgFromView, len, sub, type V3 } from "./figure";

const cube = solidFigure("lap-phuong")!;
const extra = (e: Partial<SolidExtra>): SolidExtra => solidExtraSchema.parse(e);
const close = (a: V3, b: V3) => expect(len(sub(a, b))).toBeLessThan(1e-9);

describe("drawing on a solid", () => {
  it("builds exact points, in order, from earlier ones", () => {
    const { figure, errors } = applyExtras(
      cube,
      extra({
        points: [
          { kind: "mid", name: "M", a: "A", b: "B" },
          { kind: "ratio", name: "N", a: "A", b: "D", t: 1 / 3 },
          { kind: "centroid", name: "G", of: ["A", "B", "D'"] },
          { kind: "footLine", name: "H", p: "C", a: "B", b: "D" },
          { kind: "footPlane", name: "K", p: "C'", a: "A", b: "B", c: "C" },
          { kind: "meet", name: "O", a: "A", b: "C", c: "B", d: "D" },
          { kind: "mid", name: "I", a: "M", b: "O" },
        ],
        segments: [{ from: "M", to: "O", tone: "second" }],
        marks: [{ kind: "right", at: "H", a: "C", b: "B" }],
      }),
    );
    expect(errors).toEqual([]);
    const P = figure.points;
    close(P["M"]!, [1.5, 0, 0]);
    close(P["N"]!, [0, 1, 0]);
    close(P["G"]!, [1, 1, 1]);
    close(P["H"]!, [1.5, 1.5, 0]);
    close(P["K"]!, [3, 3, 0]);
    close(P["O"]!, [1.5, 1.5, 0]);
    close(P["I"]!, [1.5, 0.75, 0]);
    expect(Math.abs(dot(sub(P["C"]!, P["H"]!), sub(P["D"]!, P["B"]!)))).toBeLessThan(1e-9);
    expect(figure.dots).toEqual(expect.arrayContaining(["M", "N", "G", "H", "K", "O", "I"]));
    expect(figure.segments.at(-1)).toEqual({ from: "M", to: "O", tone: "second" });
    // the library figure itself is untouched
    expect(cube.points["M"]).toBeUndefined();
  });

  it("refuses what cannot be built and says why", () => {
    const { figure, errors } = applyExtras(
      cube,
      extra({
        points: [
          { kind: "meet", name: "X", a: "A", b: "B", c: "C'", d: "D'" },
          { kind: "meet", name: "Y", a: "A", b: "B", c: "C", d: "C'" },
          { kind: "mid", name: "A", a: "B", b: "C" },
          { kind: "mid", name: "Z", a: "Q", b: "C" },
        ],
        segments: [{ from: "Z", to: "A", tone: "edge" }],
      }),
    );
    expect(errors).toEqual([
      "X: hai đường thẳng song song hoặc trùng nhau",
      "Y: hai đường thẳng chéo nhau, không cắt nhau",
      "Tên A đã có trong hình",
      "Z: chưa có điểm Q",
      "Đoạn ZA: chưa có điểm",
    ]);
    expect(Object.keys(figure.points)).toEqual(Object.keys(cube.points));
  });

  it("reads ratios and describes points in words", () => {
    expect(parseRatio("1/3")).toBeCloseTo(1 / 3);
    expect(parseRatio("0,5")).toBe(0.5);
    expect(parseRatio("-1")).toBe(-1);
    expect(parseRatio("abc")).toBeNull();
    expect(describePoint({ kind: "mid", name: "M", a: "S", b: "A" })).toBe(
      "M là trung điểm của SA",
    );
    expect(describePoint({ kind: "footPlane", name: "H", p: "S", a: "A", b: "B", c: "C" })).toBe(
      "H là hình chiếu vuông góc của S lên (ABC)",
    );
    expect(
      solidExtraSchema.safeParse({ points: [{ kind: "mid", name: "M N", a: "A", b: "B" }] })
        .success,
    ).toBe(false);
  });

  it("captures the current view in black, hidden lines dashed from that eye", () => {
    const front = figureSvgFromView(cube, {
      eye: [9, -12, 10],
      target: [1.5, 1.5, 1.5],
      up: [0, 0, 1],
    });
    expect(front.match(/stroke-dasharray/g)).toHaveLength(3);
    expect(front).not.toMatch(/#1d4ed8|#dc2626|#15803d/);
    // from behind-left-below, the other three edges at the opposite corner are hidden
    const back = figureSvgFromView(cube, {
      eye: [-9, 14, -8],
      target: [1.5, 1.5, 1.5],
      up: [0, 0, 1],
    });
    expect(back.match(/stroke-dasharray/g)).toHaveLength(3);
    expect(back).not.toBe(front);
    // colours kept when asked
    const withExtra = applyExtras(
      cube,
      extra({ segments: [{ from: "A", to: "C'", tone: "second" }] }),
    ).figure;
    expect(
      figureSvgFromView(
        withExtra,
        { eye: [9, -12, 10], target: [1.5, 1.5, 1.5], up: [0, 0, 1] },
        false,
      ),
    ).toContain("#dc2626");
    expect(len(cross([0, 0, 1], [0, 0, 1]))).toBe(0);
    // pen ink on the screen travels into the picture
    const inked = figureSvgFromView(cube, {
      eye: [9, -12, 10],
      target: [1.5, 1.5, 1.5],
      up: [0, 0, 1],
      overlay: [
        { kind: "circle", center: [0.05, -0.02], r: 0.03 },
        {
          kind: "path",
          points: [
            [-0.1, 0.1],
            [0.1, 0.12],
          ],
        },
      ],
    });
    expect(inked).toMatch(
      /<circle cx="[\d.]+" cy="[\d.]+" r="[\d.]+" fill="none" stroke="#111827"/,
    );
    expect(inked).toContain('<path d="M');
  });
});
