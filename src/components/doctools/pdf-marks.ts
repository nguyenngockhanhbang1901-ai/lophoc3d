// Browser only: the letters and strokes of a PDF page, out of pdf.js's list of drawing steps. The
// inked frame of each letter is measured with the PDF's own font, which pdf.js has given the page.
import type { Glyph, Marks, Rule, Shape } from "@/lib/pdfword/marks";

type M = [number, number, number, number, number, number];
const times = (a: M, b: M): M => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const at = (m: M, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

interface PdfGlyph {
  originalCharCode: number;
  fontChar: string;
  unicode: string;
  width: number;
  isSpace: boolean;
}
interface PdfFont {
  loadedName: string;
  name: string;
  bold?: boolean;
  black?: boolean;
  italic?: boolean;
  fontMatrix?: number[];
  vertical?: boolean;
  isType3Font?: boolean;
}
export interface PdfPageLike {
  getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  commonObjs: { has: (id: string) => boolean; get: (id: string) => unknown };
}
interface State {
  m: M;
  font: PdfFont | null;
  size: number;
  dir: number;
  charSpace: number;
  wordSpace: number;
  scale: number;
  rise: number;
  leading: number;
  fill: string;
  stroke: string;
  line: number;
}

export async function marksOf(
  page: PdfPageLike,
  OPS: Record<string, number>,
  base: { width: number; height: number; transform: number[] },
): Promise<Marks> {
  const list = await page.getOperatorList();
  const out: Marks = {
    w: base.width,
    h: base.height,
    glyphs: [],
    rules: [],
    shapes: [],
    images: [],
  };
  const ctx = document.createElement("canvas").getContext("2d")!;
  const ink = new Map<string, [number, number, number, number]>();
  const inkOf = (f: PdfFont, char: string, width: number) => {
    const key = `${f.loadedName}\u0000${char}`;
    let v = ink.get(key);
    if (!v) {
      ctx.font = `200px "${f.loadedName}"`;
      const t = ctx.measureText(char);
      v = [
        -t.actualBoundingBoxLeft / 200,
        t.actualBoundingBoxRight / 200,
        t.actualBoundingBoxAscent / 200,
        -t.actualBoundingBoxDescent / 200,
      ];
      if (f.isType3Font || !v.every(Number.isFinite)) v = [0, width, 0.7, -0.2];
      ink.set(key, v);
    }
    return v;
  };

  let s: State = {
    m: base.transform as M,
    font: null,
    size: 1,
    dir: 1,
    charSpace: 0,
    wordSpace: 0,
    scale: 1,
    rise: 0,
    leading: 0,
    fill: "",
    stroke: "",
    line: 1,
  };
  const stack: State[] = [];
  let tm: M = [1, 0, 0, 1, 0, 0];
  let lm: M = tm;
  let pen = 0;
  const move = (x: number, y: number) => {
    lm = times(lm, [1, 0, 0, 1, x, y]);
    tm = lm;
    pen = 0;
  };
  const colour = (a: unknown): string => {
    const v = (Array.isArray(a) || ArrayBuffer.isView(a) ? (a as ArrayLike<unknown>)[0] : a) as
      string | undefined;
    if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) return "";
    const c = v.slice(1).toUpperCase();
    return c === "000000" ? "" : c;
  };

  function show(items: (PdfGlyph | number | null)[]) {
    const f = s.font;
    if (!f) return;
    const unit = f.fontMatrix?.[0] || 0.001;
    for (const g of items) {
      if (typeof g === "number") {
        pen += (-g * s.size) / 1000;
        continue;
      }
      if (!g) continue;
      const adv = g.width * unit * s.size * s.dir;
      const space = (g.isSpace ? s.wordSpace : 0) + s.charSpace;
      const m = times(times(s.m, tm), [s.scale, 0, 0, 1, 0, s.rise]);
      const [x, y] = at(m, pen, 0);
      const [x2, y2] = at(m, pen + adv, 0);
      pen += adv + space;
      const level = Math.abs(m[1]) < 0.02 * Math.abs(m[0]);
      const up = Math.hypot(m[2], m[3]) * Math.abs(s.size);
      const wide = Math.hypot(m[0], m[1]) * Math.abs(s.size);
      if (up < 0.5) continue;
      const [l, r, t, b] = inkOf(f, g.fontChar, g.width * unit);
      // letters turned on their side belong to a drawing
      if (!level || m[3] > 0 === m[0] > 0) {
        if (r > l)
          out.shapes.push({
            l: Math.min(x, x2) - (level ? 0 : up),
            r: Math.max(x, x2) + (level ? 0 : up),
            t: Math.min(y, y2) - (level ? up : 0),
            b: Math.max(y, y2),
          });
        continue;
      }
      out.glyphs.push({
        ch: g.unicode,
        code: g.originalCharCode,
        font: f.name ?? "",
        size: up,
        x,
        y,
        w: x2 - x,
        l: x + l * wide,
        r: x + r * wide,
        t: y - t * up,
        b: y - b * up,
        bold: !!(f.bold || f.black) || /bold|black|-bd|cmbx/i.test(f.name ?? ""),
        italic: !!f.italic || /italic|oblique|cmmi|lmmi/i.test(f.name ?? ""),
        color: s.fill,
      });
    }
  }

  function path(op: number, data: ArrayLike<number> | null, box: ArrayLike<number> | null) {
    const strokes = [
      OPS["stroke"],
      OPS["closeStroke"],
      OPS["fillStroke"],
      OPS["eoFillStroke"],
    ].concat([OPS["closeFillStroke"], OPS["closeEOFillStroke"]]);
    const fills = [OPS["fill"], OPS["eoFill"], OPS["fillStroke"], OPS["eoFillStroke"]].concat([
      OPS["closeFillStroke"],
      OPS["closeEOFillStroke"],
    ]);
    const stroked = strokes.includes(op);
    const filled = fills.includes(op);
    if (!stroked && !filled) return;
    // white paint is a background
    if (filled && !stroked && s.fill === "FFFFFF") return;
    if (stroked && !filled && s.stroke === "FFFFFF") return;
    if (!data || !data.length) {
      if (box) frame(box);
      return;
    }
    const subs: { p: [number, number][]; curved: boolean; closed: boolean }[] = [];
    let now: (typeof subs)[number] | null = null;
    for (let i = 0; i < data.length;) {
      const k = data[i++]!;
      if (k === 0) {
        now = { p: [at(s.m, data[i]!, data[i + 1]!)], curved: false, closed: false };
        subs.push(now);
        i += 2;
      } else if (k === 1) {
        now?.p.push(at(s.m, data[i]!, data[i + 1]!));
        i += 2;
      } else if (k === 2) {
        for (let j = 0; j < 3; j++) now?.p.push(at(s.m, data[i + 2 * j]!, data[i + 2 * j + 1]!));
        if (now) now.curved = true;
        i += 6;
      } else if (k === 3) {
        for (let j = 0; j < 2; j++) now?.p.push(at(s.m, data[i + 2 * j]!, data[i + 2 * j + 1]!));
        if (now) now.curved = true;
        i += 4;
      } else if (k === 4) {
        if (now) now.closed = true;
      } else {
        if (box) frame(box);
        return;
      }
    }
    for (const u of subs) add(u.p, u.curved, u.closed, stroked, filled);
  }
  function frame(box: ArrayLike<number>) {
    const p = [
      at(s.m, box[0]!, box[1]!),
      at(s.m, box[2]!, box[3]!),
      at(s.m, box[0]!, box[3]!),
      at(s.m, box[2]!, box[1]!),
    ];
    add(p, true, true, false, true);
  }
  function add(
    p: [number, number][],
    curved: boolean,
    closed: boolean,
    stroked: boolean,
    filled: boolean,
  ) {
    if (p.length < 2) return;
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (r < 0 || b < 0 || l > base.width || t > base.height) return;
    const [w, h] = [r - l, b - t];
    const flat = h <= 1.6 && w > 1.5 && w > h * 2.5;
    const tall = w <= 1.6 && h > 1.5 && h > w * 2.5;
    if (!curved && (flat || tall)) {
      const line: Rule = flat
        ? { x1: l, x2: r, y1: (t + b) / 2, y2: (t + b) / 2 }
        : { x1: (l + r) / 2, x2: (l + r) / 2, y1: t, y2: b };
      out.rules.push(line);
      return;
    }
    // a stroked box is four strokes: a table drawn as frames
    const corners = !curved && p.every((q) => near(q[0], l, r) && near(q[1], t, b));
    if (corners && (closed || p.length >= 5) && w > 4 && h > 4) {
      if (stroked)
        out.rules.push(
          { x1: l, x2: r, y1: t, y2: t },
          { x1: l, x2: r, y1: b, y2: b },
          { x1: l, x2: l, y1: t, y2: b },
          { x1: r, x2: r, y1: t, y2: b },
        );
      return;
    }
    const shape: Shape = { l, t, r, b };
    if (!curved && p.length <= 12) shape.points = p;
    void filled;
    out.shapes.push(shape);
  }
  const near = (v: number, a: number, b: number) => Math.abs(v - a) < 0.3 || Math.abs(v - b) < 0.3;

  list.fnArray.forEach((fn, i) => {
    const a = list.argsArray[i] as unknown[] | null;
    const n = (k: number) => Number((a as ArrayLike<unknown>)[k]);
    switch (fn) {
      case OPS["save"]:
        stack.push({ ...s });
        break;
      case OPS["restore"]:
        s = stack.pop() ?? s;
        break;
      case OPS["transform"]:
        s.m = times(s.m, Array.from(a as number[]) as M);
        break;
      case OPS["paintFormXObjectBegin"]:
        stack.push({ ...s });
        if (a?.[0]) s.m = times(s.m, Array.from(a[0] as number[]) as M);
        break;
      case OPS["paintFormXObjectEnd"]:
        s = stack.pop() ?? s;
        break;
      case OPS["beginText"]:
        tm = lm = [1, 0, 0, 1, 0, 0];
        pen = 0;
        break;
      case OPS["setFont"]: {
        const id = a![0] as string;
        s.font = page.commonObjs.has(id) ? (page.commonObjs.get(id) as PdfFont) : null;
        s.size = Math.abs(n(1));
        s.dir = n(1) < 0 ? -1 : 1;
        break;
      }
      case OPS["setCharSpacing"]:
        s.charSpace = n(0);
        break;
      case OPS["setWordSpacing"]:
        s.wordSpace = n(0);
        break;
      case OPS["setHScale"]:
        s.scale = n(0) / 100;
        break;
      case OPS["setTextRise"]:
        s.rise = n(0);
        break;
      case OPS["setLeading"]:
        s.leading = -n(0);
        break;
      case OPS["setTextMatrix"]: {
        const v = (a!.length === 1 ? a![0] : a) as ArrayLike<number>;
        tm = lm = Array.from(v) as M;
        pen = 0;
        break;
      }
      case OPS["moveText"]:
        move(n(0), n(1));
        break;
      case OPS["setLeadingMoveText"]:
        s.leading = n(1);
        move(n(0), n(1));
        break;
      case OPS["nextLine"]:
        move(0, s.leading);
        break;
      case OPS["showText"]:
        show(a![0] as (PdfGlyph | number)[]);
        break;
      case OPS["setFillRGBColor"]:
        s.fill = colour(a);
        break;
      case OPS["setStrokeRGBColor"]:
        s.stroke = colour(a);
        break;
      case OPS["setFillColorN"]:
        s.fill = "";
        break;
      case OPS["setLineWidth"]:
        s.line = n(0);
        break;
      case OPS["constructPath"]:
        path(
          n(0),
          (a![1] as (ArrayLike<number> | null)[])?.[0] ?? null,
          a![2] as ArrayLike<number> | null,
        );
        break;
      case OPS["paintImageXObject"]:
      case OPS["paintInlineImageXObject"]:
      case OPS["paintImageMaskXObject"]: {
        const q = [at(s.m, 0, 0), at(s.m, 1, 1), at(s.m, 0, 1), at(s.m, 1, 0)];
        out.images.push({
          l: Math.min(...q.map((v) => v[0])),
          r: Math.max(...q.map((v) => v[0])),
          t: Math.min(...q.map((v) => v[1])),
          b: Math.max(...q.map((v) => v[1])),
        });
        break;
      }
    }
  });
  return out;
}
export type { Glyph };
