import { describe, expect, it } from "vitest";
import type { Glyph, Marks, Rule, Shape } from "./marks";
import { rebuildPage } from "./rebuild";
import { signOf } from "./signs";

const ROMAN = "ABCDEE+TimesNewRomanPSMT";
const SLANT = "ABCDEE+TimesNewRomanPS-ItalicMT";
const BOLD = "ABCDEE+TimesNewRomanPS-BoldMT";
const SYM = "ABCDEE+Symbol";
const EXTRA = "ABCDEE+MT-Extra";

/** A page set letter by letter, as MathType leaves it in a PDF made by Word. */
function sheet() {
  const m: Marks = { w: 595, h: 842, glyphs: [], rules: [], shapes: [], images: [] };
  const wide = (c: string) =>
    /[ijlt.,;:'()|\s]/.test(c) ? 0.3 : /[mwMWA-Z=+]/.test(c) ? 0.7 : 0.5;
  const put = (
    s: string,
    x: number,
    y: number,
    font = ROMAN,
    size = 12,
    more: Partial<Glyph> = {},
  ) => {
    for (const ch of s) {
      const w = wide(ch) * size;
      const high = /[a-zươăâêôđ]/.test(ch) && !/[bdfhklt]/.test(ch) ? 0.46 : 0.68;
      if (ch !== " ")
        m.glyphs.push({
          ch,
          code: ch.charCodeAt(0),
          font,
          size,
          x,
          y,
          w,
          l: x + 0.3,
          r: x + w - 0.3,
          t: y - high * size,
          b: y + (/[gpqy]/.test(ch) ? 0.2 * size : 0),
          bold: /Bold/.test(font),
          italic: /Italic/.test(font),
          color: "",
          ...more,
        });
      else
        m.glyphs.push({
          ch,
          code: 32,
          font,
          size,
          x,
          y,
          w,
          l: x,
          r: x + w,
          t: y,
          b: y,
          bold: false,
          italic: false,
          color: "",
        });
      x += w;
    }
    return x;
  };
  const rule = (x1: number, x2: number, y: number): Rule => {
    const r = { x1, x2, y1: y, y2: y };
    m.rules.push(r);
    return r;
  };
  const shape = (points: [number, number][]) => {
    const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
    const s: Shape = {
      l: Math.min(...xs),
      r: Math.max(...xs),
      t: Math.min(...ys),
      b: Math.max(...ys),
      points,
    };
    m.shapes.push(s);
  };
  return { m, put, rule, shape };
}

describe("a page of MathType formulas", () => {
  it("fraction with a drawn stroke, Symbol signs", () => {
    const { m, put, rule } = sheet();
    let x = put("Cho ", 57, 100);
    x = put("y", x, 100, SLANT);
    x = put("\uf03d", x + 3, 100, SYM) + 3;
    put("x", x + 3, 92, SLANT);
    put("\uf02d", x + 12, 92, SYM);
    put("1", x + 22, 92);
    rule(x, x + 32, 96.5);
    put("\uf061", x + 12, 109, SYM);
    put(" khi đó", x + 34, 100);
    expect(rebuildPage(m, 1).tex).toBe("Cho $y=\\dfrac{x-1}{\\alpha}$ khi đó");
  });
  it("a root drawn in one line, and its index", () => {
    const { m, put, shape } = sheet();
    let x = put("Tính ", 57, 100);
    put("3", x + 1, 95, ROMAN, 6);
    shape([
      [x, 97],
      [x + 2, 95.5],
      [x + 5, 102],
      [x + 9, 88],
      [x + 34, 88],
    ]);
    x = put("x", x + 10, 100, SLANT);
    x = put("\uf02b", x + 1, 100, SYM);
    put("2", x + 1, 100);
    expect(rebuildPage(m, 1).tex).toBe("Tính $\\sqrt[3]{x+2}$");
  });
  it("arrows and hats of MT Extra", () => {
    const { m, put } = sheet();
    put("AB", 60, 100, SLANT);
    // "uuur" over the letters
    [0, 4, 8].forEach((d) =>
      put("u", 59 + d, 100, EXTRA, 12, { t: 88.5, b: 89.5, l: 59 + d, r: 64 + d }),
    );
    put("r", 71, 100, EXTRA, 12, { t: 87, b: 91, l: 71, r: 78 });
    put("\uf0b7", 120, 100, EXTRA, 12, { t: 86, b: 89, l: 120, r: 146 });
    put("ABC", 121, 100, SLANT);
    expect(rebuildPage(m, 1).tex).toBe("$\\overrightarrow{AB}$ $\\widehat{ABC}$");
  });
  it("a brace in pieces holds two lines", () => {
    const { m, put } = sheet();
    const tall = (c: string, t: number, b: number) =>
      put(c, 100, b, SYM, 12, { t, b, l: 100, r: 105 });
    put("Giải hệ ", 57, 104);
    tall("\uf0ec", 84, 95);
    tall("\uf0ed", 95, 106);
    tall("\uf0ee", 106, 117);
    put("x", 108, 95, SLANT);
    put("\uf03d", 116, 95, SYM);
    put("1", 126, 95);
    put("y", 108, 113, SLANT);
    put("\uf03d", 116, 113, SYM);
    put("2", 126, 113);
    put("ta được", 140, 104);
    expect(rebuildPage(m, 1).tex).toBe("Giải hệ $\\begin{cases}x=1 \\\\ y=2\\end{cases}$ ta được");
  });
  it("powers, indices and decimal commas", () => {
    const { m, put } = sheet();
    let x = put("x", 57, 100, SLANT);
    put("2", x, 95, ROMAN, 7);
    x = put("\uf02b", x + 5, 100, SYM);
    x = put("u", x + 2, 100, SLANT);
    put("n", x, 103, SLANT, 7);
    x = put("\uf0a3", x + 6, 100, SYM);
    put("2,5.", x + 2, 100);
    expect(rebuildPage(m, 1).tex).toBe("$x^{2}+u_{n}\\le2{,}5$.");
  });
});

describe("the sheet round the formulas", () => {
  it("options, the right one underlined", () => {
    const { m, put, rule } = sheet();
    put("Câu 1.", 57, 100, BOLD);
    put(" Chọn số chẵn trong các số sau", 95, 100);
    ["A", "B", "C", "D"].forEach((c, i) => {
      put(`${c}.`, 60 + i * 120, 116, BOLD);
      put(` ${i + 1}`, 74 + i * 120, 116);
    });
    rule(180, 188.4, 117.5);
    expect(rebuildPage(m, 1).tex).toContain("\\choice{1}\n{\\True 2}\n{3}\n{4}");
  });
  it("strokes that cross are a table", () => {
    const { m, put, rule } = sheet();
    [100, 120, 140].forEach((y) => rule(60, 260, y));
    [60, 160, 260].forEach((x) => m.rules.push({ x1: x, x2: x, y1: 100, y2: 140 }));
    put("Điểm", 80, 114);
    put("8", 200, 114);
    put("Số", 80, 134);
    put("12", 200, 134);
    expect(rebuildPage(m, 1).tex).toContain("\\hline Điểm & 8\\\\\n\\hline Số & 12\\\\\\hline");
  });
  it("a drawing keeps the names of its points", () => {
    const { m, put, shape } = sheet();
    put("Hình bên là tam giác đều", 57, 100);
    shape([
      [200, 200],
      [260, 130],
      [320, 200],
    ]);
    put("A", 256, 126, SLANT);
    put("B", 190, 205, SLANT);
    put("Tính diện tích của nó theo a", 57, 240);
    const r = rebuildPage(m, 1);
    expect(r.boxes.size).toBe(1);
    expect(r.tex.split("\n\n")).toEqual([
      "Hình bên là tam giác đều",
      "\\begin{center}\\includegraphics{p1-1}\\end{center}",
      "Tính diện tích của nó theo a",
    ]);
    const b = [...r.boxes.values()][0]!;
    expect(b.y * 842).toBeLessThan(119);
    expect(b.x * 595).toBeLessThan(191);
  });
  it("two columns are read one after the other", () => {
    const { m, put } = sheet();
    for (let i = 0; i < 8; i++) {
      put(`Câu ${i + 1}. Nội dung của cột trái`, 50, 100 + i * 20);
      put(`Câu ${i + 9}. Nội dung của cột phải`, 310, 100 + i * 20);
    }
    const numbers = [...rebuildPage(m, 1).tex.matchAll(/Câu (\d+)/g)].map((q) => Number(q[1]));
    expect(numbers).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });
  it("tells when the PDF does not name a letter", () => {
    const { m, put } = sheet();
    put("Cho hình ab", 57, 100);
    m.glyphs.at(-1)!.ch = "";
    expect(rebuildPage(m, 1).unknown).toBe(1);
  });
});

it("old fonts", () => {
  expect(signOf("\uf0ce", 0, "AAAAAA+Symbol")).toBe("∈");
  expect(signOf("p", 0x70, "AAAAAA+SymbolMT")).toBe("π");
  expect(signOf("¸", 0xb8, ".VnTime")).toBe("á");
  expect(signOf("®", 0xae, ".VnTimeH")).toBe("Đ");
  expect(signOf("\uf8f1", 0, "x")).toBe("⎧");
});
