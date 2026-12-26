// "@hinh": a plane figure of a sample lesson written in short words, turned into ordinary lines,
// shapes and labels of the slide, so the teacher can move, recolour or delete each of them.
//   @hinh xMin xMax yMin yMax [truc] ; item ; item …
//   A 1 2 tr         a point with its name (t b l r tl tr bl br; "." a dot only, "-" nothing drawn)
//   doan A B [do] [dut]   thang A B (runs to the edges)   vt A B (an arrow)   da A B C [xanh]
//   tron A 3   elip a b   hypebol a b   parabol p   ham x^2-1 [-1 3]   (curves: colour as well)
//   nua a b c [xanh]  the half plane ax + by <= c     chu 1 2 words     vuong A B C (right angle at A)
import { parseFormula } from "../graph";
import type { SlideElement } from "../types";

type Part = Omit<SlideElement, "id">;
type P = [number, number];
export interface PlaneFigure {
  range: [number, number, number, number];
  axes: boolean;
  items: string[][];
}
const COLORS: Record<string, string> = {
  den: "#0f172a",
  xanh: "#1d4ed8",
  do: "#dc2626",
  la: "#15803d",
  cam: "#c2410c",
  tim: "#7e22ce",
  xam: "#64748b",
};
const PALE: Record<string, string> = {
  xanh: "#bfdbfe",
  do: "#fecaca",
  la: "#bbf7d0",
  cam: "#fed7aa",
  tim: "#e9d5ff",
  xam: "#e2e8f0",
  den: "#e2e8f0",
};
const SHIFT: Record<string, P> = {
  t: [0, 1],
  b: [0, -1],
  l: [-1, 0],
  r: [1, 0],
  tl: [-0.8, 0.8],
  tr: [0.8, 0.8],
  bl: [-0.8, -0.8],
  br: [0.8, -0.8],
};
const INK = "#0f172a";
const GREY = "#64748b";
const SIZE = 26;
const isNumber = (s: string | undefined) => s !== undefined && /^-?\d+(\.\d+)?$/.test(s);

export function readFigure(text: string): PlaneFigure {
  const [head = "", ...rest] = text.split(" ; ");
  const words = head.trim().split(/\s+/);
  const range = words.slice(0, 4).map(Number) as PlaneFigure["range"];
  if (
    range.length !== 4 ||
    range.some(Number.isNaN) ||
    range[0] >= range[1] ||
    range[2] >= range[3]
  )
    throw new Error(`Hình vẽ viết sai khung: ${head}`);
  return { range, axes: words[4] === "truc", items: rest.map((r) => r.trim().split(/\s+/)) };
}

/** The figure inside the box (percent of a 16:9 slide), one unit as long across as upwards. */
export function drawFigure(
  f: PlaneFigure,
  box: { x: number; y: number; w: number; h: number },
): Part[] {
  const [x0, x1, y0, y1] = f.range;
  const W = box.w * 12.8;
  const H = box.h * 7.2;
  const margin = 14;
  const unit = Math.min((W - 2 * margin) / (x1 - x0), (H - 2 * margin) / (y1 - y0));
  // px inside the box
  const at = ([x, y]: P): P => [
    W / 2 + (x - (x0 + x1) / 2) * unit,
    H / 2 - (y - (y0 + y1) / 2) * unit,
  ];
  // what is really seen, a little more than asked on one side
  const seen = {
    l: (x0 + x1) / 2 - W / 2 / unit,
    r: (x0 + x1) / 2 + W / 2 / unit,
    b: (y0 + y1) / 2 - H / 2 / unit,
    t: (y0 + y1) / 2 + H / 2 / unit,
  };
  const out: Part[] = [];
  const labels: Part[] = [];
  const base = { text: "", anim: "immediate" as const };
  const pct = (px: number, all: number) => (px / all) * 100;
  const put = (x: number, y: number, w: number, h: number) => ({
    x: box.x + pct(x, 1280),
    y: box.y + pct(y, 720),
    w: Math.max(0.5, pct(w, 1280)),
    h: Math.max(0.5, pct(h, 720)),
  });
  const line = (a: P, b: P, color: string, more: Partial<Part> = {}) => {
    const [p, q] = [at(a), at(b)];
    const thinW = Math.abs(p[0] - q[0]) < 6.4;
    const thinH = Math.abs(p[1] - q[1]) < 3.6;
    out.push({
      ...base,
      type: "line",
      ...put(
        Math.min(p[0], q[0]) - (thinW ? 3.2 : 0),
        Math.min(p[1], q[1]) - (thinH ? 1.8 : 0),
        Math.abs(p[0] - q[0]),
        Math.abs(p[1] - q[1]),
      ),
      ...(q[0] < p[0] ? { flipH: true } : {}),
      ...(q[1] < p[1] ? { flipV: true } : {}),
      stroke: color,
      strokeW: 3,
      ...more,
    });
  };
  /** a closed or open row of points as one shape in its own tight box */
  const path = (list: P[], more: Partial<Part>, closed: boolean) => {
    const px = list.map(at);
    const l = Math.min(...px.map((p) => p[0]));
    const t = Math.min(...px.map((p) => p[1]));
    const w = Math.max(6.4, Math.max(...px.map((p) => p[0])) - l);
    const h = Math.max(3.6, Math.max(...px.map((p) => p[1])) - t);
    const n = (v: number, all: number) => Math.round((v / all) * 10000) / 10;
    out.push({
      ...base,
      type: "shape",
      shape: "path",
      ...put(l, t, w, h),
      d: `M${px.map((p) => `${n(p[0] - l, w)} ${n(p[1] - t, h)}`).join("L")}${closed ? "Z" : ""}`,
      ...more,
    });
  };
  const words = (text: string, x: number, y: number, size: number, color: string) => {
    const long = text
      .replace(/\\(?:text|bf|vec|overrightarrow|dfrac|widehat|overline)\b/g, "")
      .replace(/\\[a-z]+/gi, "MM")
      .replace(/[${}^_\\]/g, "").length;
    const w = Math.max(size * 1.9, long * size * 0.62 + size);
    const h = size * 2;
    labels.push({
      ...base,
      type: "text",
      ...put(x - w / 2, y - h / 2, w, h),
      text,
      fontSize: size,
      align: "center",
      color,
    });
  };
  /** the part of a curve that is on the picture, cut where it leaves */
  const curve = (points: P[], color: string) => {
    let run: P[] = [];
    const end = () => {
      if (run.length > 1) path(run, { stroke: color, strokeW: 3 }, false);
      run = [];
    };
    for (const p of points)
      if (p[1] >= seen.b && p[1] <= seen.t && p[0] >= seen.l && p[0] <= seen.r) run.push(p);
      else end();
    end();
  };
  const spread = (from: number, to: number, fn: (t: number) => P, n = 160) =>
    Array.from({ length: n + 1 }, (_, i) => fn(from + ((to - from) * i) / n));

  out.push({ ...base, type: "shape", shape: "rect", ...box, fill: "#ffffff" });
  const points = new Map<string, P>();
  const point = (name: string | undefined): P => {
    const p = points.get(name ?? "");
    if (!p) throw new Error(`Hình vẽ: chưa có điểm ${name}`);
    return p;
  };
  const areas: string[][] = [];
  const lines: string[][] = [];
  for (const it of f.items) {
    if (isNumber(it[1]) && isNumber(it[2]) && /^[A-Z]/.test(it[0]!))
      points.set(it[0]!, [Number(it[1]), Number(it[2])]);
    (it[0] === "da" || it[0] === "nua" ? areas : lines).push(it);
  }
  const style = (it: string[], usual: string) => ({
    color: COLORS[it.find((w) => w in COLORS) ?? usual]!,
    more: it.includes("dut") ? { dash: "dash" as const } : {},
  });
  const names = (it: string[]) => it.slice(1).filter((w) => !(w in COLORS) && w !== "dut");
  const numbers = (it: string[]) => it.slice(1).filter(isNumber).map(Number);
  for (const it of areas) {
    const pale = PALE[it.find((w) => w in PALE) ?? "xanh"]!;
    if (it[0] === "da") path(names(it).map(point), { fill: pale, opacity: 0.7 }, true);
    else {
      const [a = 0, b = 0, c = 0] = numbers(it);
      const value = ([x, y]: P) => a * x + b * y - c;
      const box4: P[] = [
        [seen.l, seen.b],
        [seen.r, seen.b],
        [seen.r, seen.t],
        [seen.l, seen.t],
      ];
      const kept: P[] = [];
      box4.forEach((p, i) => {
        const q = box4[(i + 1) % 4]!;
        const [vp, vq] = [value(p), value(q)];
        if (vp <= 0) kept.push(p);
        if (vp < 0 !== vq < 0 && vp !== vq) {
          const t = vp / (vp - vq);
          kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        }
      });
      if (kept.length > 2) path(kept, { fill: pale, opacity: 0.55 }, true);
    }
  }
  if (f.axes) {
    const axis = { headEnd: "triangle" as const, strokeW: 2 };
    line([seen.l, 0], [seen.r, 0], INK, axis);
    line([0, seen.b], [0, seen.t], INK, axis);
    const span = Math.max(seen.r - seen.l, seen.t - seen.b);
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => span / s <= 11) ?? 1000;
    const tick = (6 / unit) * 0.7;
    for (let k = Math.ceil(seen.l / step) * step; k < seen.r - step * 0.6; k += step) {
      if (!k) continue;
      line([k, -tick], [k, tick], INK, { strokeW: 1.5 });
      const [x, y] = at([k, 0]);
      words(`$${k}$`, x, y + 17, 17, GREY);
    }
    for (let k = Math.ceil(seen.b / step) * step; k < seen.t - step * 0.6; k += step) {
      if (!k) continue;
      line([-tick, k], [tick, k], INK, { strokeW: 1.5 });
      const [x, y] = at([0, k]);
      words(`$${k}$`, x - 18, y, 17, GREY);
    }
    words("$x$", W - 14, at([0, 0])[1] - 18, 22, INK);
    words("$y$", at([0, 0])[0] + 18, 14, 22, INK);
    words("$O$", at([0, 0])[0] - 15, at([0, 0])[1] + 17, 20, INK);
  }
  for (const it of lines) {
    const [what = ""] = it;
    const n = names(it);
    if (points.has(what)) {
      const p = points.get(what)!;
      const side = it[3] ?? "t";
      const [x, y] = at(p);
      if (side !== "-")
        labels.unshift({
          ...base,
          type: "shape",
          shape: "ellipse",
          ...put(x - 4.5, y - 4.5, 9, 9),
          fill: INK,
        });
      const by = SHIFT[side];
      if (by)
        words(
          `$${what.replace(/(\d+)/, "_{$1}")}$`,
          x + by[0] * 21,
          y - by[1] * (by[1] < 0 ? 28 : 22),
          SIZE,
          INK,
        );
    } else if (what === "doan") {
      const s = style(it, "den");
      line(point(n[0]), point(n[1]), s.color, s.more);
    } else if (what === "vt") {
      const s = style(it, "xanh");
      line(point(n[0]), point(n[1]), s.color, { ...s.more, headEnd: "triangle", strokeW: 4 });
    } else if (what === "thang") {
      const s = style(it, "xanh");
      const [a, b] = [point(n[0]), point(n[1])];
      const d: P = [b[0] - a[0], b[1] - a[1]];
      let [from, to] = [-1e9, 1e9];
      for (const [p, v, lo, hi] of [
        [a[0], d[0], seen.l, seen.r],
        [a[1], d[1], seen.b, seen.t],
      ] as const) {
        if (!v) continue;
        from = Math.max(from, Math.min((lo - p) / v, (hi - p) / v));
        to = Math.min(to, Math.max((lo - p) / v, (hi - p) / v));
      }
      line(
        [a[0] + d[0] * from, a[1] + d[1] * from],
        [a[0] + d[0] * to, a[1] + d[1] * to],
        s.color,
        s.more,
      );
    } else if (what === "tron") {
      const s = style(it, "den");
      const [cx, cy] = point(n[0]);
      const r = Number(n[1]);
      const [x, y] = at([cx - r, cy + r]);
      out.push({
        ...base,
        type: "shape",
        shape: "ellipse",
        ...put(x, y, 2 * r * unit, 2 * r * unit),
        stroke: s.color,
        strokeW: 3,
        ...s.more,
      });
    } else if (what === "elip") {
      const [a = 1, b = 1] = numbers(it);
      const [x, y] = at([-a, b]);
      out.push({
        ...base,
        type: "shape",
        shape: "ellipse",
        ...put(x, y, 2 * a * unit, 2 * b * unit),
        stroke: style(it, "xanh").color,
        strokeW: 3,
      });
    } else if (what === "hypebol") {
      const [a = 1, b = 1] = numbers(it);
      for (const s of [1, -1])
        curve(
          spread(-3, 3, (t) => [s * a * Math.cosh(t), b * Math.sinh(t)]),
          style(it, "xanh").color,
        );
    } else if (what === "parabol") {
      const [p = 1] = numbers(it);
      curve(
        spread(seen.b, seen.t, (y) => [(y * y) / (2 * p), y]),
        style(it, "xanh").color,
      );
    } else if (what === "ham") {
      const fn = parseFormula(it[1] ?? "");
      if (!fn.ok) throw new Error(`Hình vẽ: không đọc được ${it[1]}`);
      const [from = seen.l, to = seen.r] = it.slice(2).filter(isNumber).map(Number);
      curve(
        spread(from, to, (x) => [x, fn.at({ x })]),
        style(it, "xanh").color,
      );
    } else if (what === "vuong") {
      const [o, a, b] = [point(n[0]), point(n[1]), point(n[2])];
      const k = 16 / unit;
      const to = (p: P): P => {
        const l = Math.hypot(p[0] - o[0], p[1] - o[1]);
        return [((p[0] - o[0]) / l) * k, ((p[1] - o[1]) / l) * k];
      };
      const [u, v] = [to(a), to(b)];
      path(
        [
          [o[0] + u[0], o[1] + u[1]],
          [o[0] + u[0] + v[0], o[1] + u[1] + v[1]],
          [o[0] + v[0], o[1] + v[1]],
        ],
        { stroke: INK, strokeW: 2 },
        false,
      );
    } else if (what === "chu") {
      const [x, y] = at([Number(it[1]), Number(it[2])]);
      const last = it.at(-1)!;
      const coloured = last in COLORS;
      words(
        it.slice(3, coloured ? -1 : undefined).join(" "),
        x,
        y,
        22,
        COLORS[coloured ? last : "den"]!,
      );
    } else if (what !== "da" && what !== "nua")
      throw new Error(`Hình vẽ: không hiểu ${it.join(" ")}`);
  }
  const all = [...out, ...labels];
  return all.map((e) => ({
    ...e,
    ...Object.fromEntries(
      (["x", "y", "w", "h"] as const).map((k) => [k, Math.round(e[k] * 100) / 100]),
    ),
  }));
}
