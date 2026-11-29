import { describe, expect, it } from "vitest";
import { SOLID_FIGURES, solidFigure } from "./catalog";
import {
  cross,
  dot,
  figureDataUrl,
  figurePoint,
  figureSvg,
  halfSpaces,
  len,
  mid,
  obliqueDirection,
  pointHidden,
  scale,
  sub,
  type SolidFigure,
  type V3,
} from "./figure";

const P = (f: SolidFigure, n: string) => figurePoint(f, n);
const dir = (f: SolidFigure, a: string, b: string) => sub(P(f, b), P(f, a));
const parallel = (u: V3, v: V3) => len(cross(u, v)) / (len(u) * len(v)) < 1e-9;
const perpendicular = (u: V3, v: V3) => Math.abs(dot(u, v)) / (len(u) * len(v)) < 1e-9;
/** Hidden as the SGK picture sees it (far eye along the oblique direction). */
const hiddenInPicture = (f: SolidFigure, a: string, b: string) => {
  const m = mid(P(f, a), P(f, b));
  return pointHidden(m, sub(m, scale(obliqueDirection(), 1e4)), halfSpaces(f));
};

describe("textbook solids", () => {
  it("every figure is complete and small enough to store in a slide", () => {
    const ids = new Set<string>();
    for (const f of SOLID_FIGURES) {
      expect(ids.has(f.id), f.id).toBe(false);
      ids.add(f.id);
      const names = [
        ...f.faces.flat(),
        ...f.segments.flatMap((s) => [s.from, s.to]),
        ...(f.planes ?? []).flatMap((p) => p.points),
        ...(f.marks ?? []).flatMap((m) => [m.at, m.a, m.b]),
        ...(f.dots ?? []),
      ];
      for (const n of names) expect(f.points[n], `${f.id}: ${n}`).toBeDefined();
      expect(figureDataUrl(f).length).toBeLessThan(60_000);
    }
    expect(SOLID_FIGURES.filter((f) => f.chapter === "IV").length).toBeGreaterThanOrEqual(15);
    expect(SOLID_FIGURES.filter((f) => f.chapter === "VII").length).toBeGreaterThanOrEqual(15);
  });

  it("dashes exactly the textbook's hidden edges", () => {
    const cube = solidFigure("lap-phuong")!;
    const hidden = cube.segments
      .filter((s) => hiddenInPicture(cube, s.from, s.to))
      .map((s) => `${s.from}${s.to}`);
    expect(hidden.sort()).toEqual(["CD", "DA", "DD'"].sort());
    const pyramid = solidFigure("chop-tu-giac")!;
    expect(
      pyramid.segments
        .filter((s) => hiddenInPicture(pyramid, s.from, s.to))
        .map((s) => `${s.from}${s.to}`)
        .sort(),
    ).toEqual(["CD", "DA", "SD"].sort());
    const tetra = solidFigure("tu-dien")!;
    expect(
      tetra.segments
        .filter((s) => hiddenInPicture(tetra, s.from, s.to))
        .map((s) => `${s.from}${s.to}`),
    ).toEqual(["BD"]);
    // a line through the inside (giao tuyến SO, OM) is hidden; the visible face's edges are not
    expect(hiddenInPicture(solidFigure("giao-tuyen-sac-sbd")!, "S", "O")).toBe(true);
    expect(hiddenInPicture(solidFigure("om-song-song-scd")!, "O", "M")).toBe(true);
    expect(hiddenInPicture(cube, "A", "B")).toBe(false);
  });

  it("turning the viewer around swaps solid and dashed edges", () => {
    const cube = solidFigure("lap-phuong")!;
    const solid = halfSpaces(cube);
    const m = mid(P(cube, "A"), P(cube, "B"));
    expect(pointHidden(m, [1.5, -20, 1.5], solid)).toBe(false);
    expect(pointHidden(m, [1.5, 20, 1.5], solid)).toBe(true);
  });

  it("shows true relations: parallels, perpendiculars and feet", () => {
    const mn = solidFigure("duong-trung-binh-tu-dien")!;
    expect(parallel(dir(mn, "M", "N"), dir(mn, "B", "C"))).toBe(true);
    const g = solidFigure("trong-tam-song-song")!;
    expect(parallel(dir(g, "G₁", "G₂"), dir(g, "B", "D"))).toBe(true);
    const om = solidFigure("om-song-song-scd")!;
    expect(parallel(dir(om, "O", "M"), dir(om, "S", "C"))).toBe(true);
    const mnpq = solidFigure("mat-phang-song-song-chop")!;
    expect(parallel(dir(mnpq, "M", "N"), dir(mnpq, "A", "B"))).toBe(true);
    expect(parallel(dir(mnpq, "N", "P"), dir(mnpq, "B", "C"))).toBe(true);
    const d = solidFigure("giao-tuyen-song-song")!;
    expect(parallel(dir(d, "d₁", "d"), dir(d, "A", "B"))).toBe(true);
    const box = solidFigure("hop-hai-mat-song-song")!;
    const n1 = cross(dir(box, "A'", "B"), dir(box, "A'", "D")),
      n2 = cross(dir(box, "C", "B'"), dir(box, "C", "D'"));
    expect(parallel(n1, n2)).toBe(true);

    const reg = solidFigure("tu-dien-deu")!;
    const edges = ["A-B", "A-C", "A-D", "B-C", "B-D", "C-D"].map((e) =>
      len(dir(reg, e[0]!, e[2]!)),
    );
    for (const e of edges) expect(e).toBeCloseTo(edges[0]!, 9);
    expect(perpendicular(dir(reg, "A", "B"), dir(reg, "C", "D"))).toBe(true);

    const eq = solidFigure("chop-tam-giac-deu")!;
    const sides = ["A-B", "B-C", "A-C", "S-A", "S-B", "S-C"].map((e) => len(dir(eq, e[0]!, e[2]!)));
    expect(sides[1]).toBeCloseTo(sides[0]!, 9);
    expect(sides[2]).toBeCloseTo(sides[0]!, 9);
    expect(sides[4]).toBeCloseTo(sides[3]!, 9);
    expect(sides[5]).toBeCloseTo(sides[3]!, 9);

    const tri = solidFigure("sa-vuong-goc-tam-giac-vuong")!;
    expect(perpendicular(dir(tri, "B", "A"), dir(tri, "B", "C"))).toBe(true);
    expect(perpendicular(dir(tri, "A", "S"), dir(tri, "A", "C"))).toBe(true);
    expect(perpendicular(dir(tri, "B", "S"), dir(tri, "B", "C"))).toBe(true);

    const h = solidFigure("khoang-cach-diem-mat")!;
    expect(perpendicular(dir(h, "A", "H"), dir(h, "S", "B"))).toBe(true);
    expect(perpendicular(dir(h, "A", "H"), dir(h, "B", "C"))).toBe(true);

    const skew = solidFigure("khoang-cach-cheo-nhau")!;
    expect(perpendicular(dir(skew, "A", "O"), dir(skew, "B", "D"))).toBe(true);
    expect(perpendicular(dir(skew, "A", "O"), dir(skew, "A", "A'"))).toBe(true);

    const reg4 = solidFigure("chop-tu-giac-deu")!;
    expect(perpendicular(dir(reg4, "O", "S"), dir(reg4, "A", "C"))).toBe(true);
    expect(perpendicular(dir(reg4, "O", "S"), dir(reg4, "B", "D"))).toBe(true);
    const v = solidFigure("the-tich-chop")!;
    expect(perpendicular(dir(v, "H", "S"), dir(v, "A", "B"))).toBe(true);
    expect(perpendicular(dir(v, "H", "S"), dir(v, "A", "D"))).toBe(true);

    const cut = solidFigure("giao-diem-mn-day")!;
    expect(P(cut, "I")[2]).toBeCloseTo(0, 9);
    expect(parallel(dir(cut, "M", "N"), dir(cut, "M", "I"))).toBe(true);
  });

  it("draws an SGK picture: dashed hidden lines, names with primes", () => {
    const svg = figureSvg(solidFigure("lap-phuong")!);
    expect(svg.match(/stroke-dasharray/g)).toHaveLength(3);
    expect(svg).toContain(">A′</text>");
    expect(svg.startsWith("<svg")).toBe(true);
  });
});
