import type { ArrowHead, ShapeKind, SlideElement } from "./types";
import { REFERENCE_WIDTH } from "./types";

/**
 * Geometry of drawn shapes and lines, pure. Everything is worked out in px of the reference
 * 1280 × 720 slide at the element's real size (W × H), so an outline keeps its width however the
 * box is stretched, and the svg that draws it simply scales with the slide.
 */
export const REFERENCE_HEIGHT = (REFERENCE_WIDTH * 9) / 16;

/** The element's box in reference px. */
export function boxPx(el: Pick<SlideElement, "w" | "h">): { W: number; H: number } {
  return { W: (el.w / 100) * REFERENCE_WIDTH, H: (el.h / 100) * REFERENCE_HEIGHT };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
type Pt = [number, number];
const poly = (pts: Pt[]) => `M${pts.map(([x, y]) => `${r2(x)} ${r2(y)}`).join(" L")} Z`;

/** Points of a star (inner > 0) or regular polygon (inner = 0), stretched to fill W × H. */
function starPoints(points: number, inner: number, W: number, H: number): Pt[] {
  const raw: Pt[] = [];
  const n = inner > 0 ? points * 2 : points;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    const r = inner > 0 && i % 2 === 1 ? inner : 1;
    raw.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return fitPoints(raw, W, H);
}
function fitPoints(raw: Pt[], W: number, H: number): Pt[] {
  const xs = raw.map((p) => p[0]);
  const ys = raw.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const sx = W / (Math.max(...xs) - x0 || 1);
  const sy = H / (Math.max(...ys) - y0 || 1);
  return raw.map(([x, y]) => [(x - x0) * sx, (y - y0) * sy]);
}

/**
 * Scales a path written with absolute M, L, C, Q, Z commands only (every number pair is a point)
 * from a `from × from` box to W × H.
 */
export function scalePath(d: string, W: number, H: number, from = 1000): string {
  const tokens = d.match(/[MLCQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  let axis = 0;
  return tokens
    .map((t) => {
      if (/^[MLCQZ]$/i.test(t)) {
        axis = 0;
        return t.toUpperCase();
      }
      const v = Number(t) * (axis++ % 2 === 0 ? W : H);
      return String(r2(v / from));
    })
    .join(" ");
}
/** A path made of absolute M, L, C, Q, Z only (what "path" shapes may hold). */
export function isSimplePath(d: string): boolean {
  return /^[\sMLCQZ0-9.,eE+-]*$/i.test(d) && /^\s*M/i.test(d);
}

// a cloud outline (any size; stretched to the box)
const CLOUD =
  "M250 700 C100 700 80 520 200 480 C150 330 330 260 420 340 C470 200 700 210 720 350 C860 300 960 430 880 540 C980 620 900 760 760 730 C700 830 520 840 470 760 C400 820 250 800 250 700 Z";

/** svg path of a preset shape at W × H (reference px). */
export function shapePath(
  kind: ShapeKind,
  W: number,
  H: number,
  opts: { radius?: number | undefined; d?: string | undefined } = {},
): string {
  const m = Math.min(W, H);
  switch (kind) {
    case "rect":
      return poly([
        [0, 0],
        [W, 0],
        [W, H],
        [0, H],
      ]);
    case "roundRect": {
      const r = Math.min(m / 2, (m * (opts.radius ?? 16.67)) / 100);
      return `M${r2(r)} 0 H${r2(W - r)} A${r2(r)} ${r2(r)} 0 0 1 ${r2(W)} ${r2(r)} V${r2(H - r)} A${r2(r)} ${r2(r)} 0 0 1 ${r2(W - r)} ${r2(H)} H${r2(r)} A${r2(r)} ${r2(r)} 0 0 1 0 ${r2(H - r)} V${r2(r)} A${r2(r)} ${r2(r)} 0 0 1 ${r2(r)} 0 Z`;
    }
    case "ellipse":
      return `M0 ${r2(H / 2)} A${r2(W / 2)} ${r2(H / 2)} 0 1 1 ${r2(W)} ${r2(H / 2)} A${r2(W / 2)} ${r2(H / 2)} 0 1 1 0 ${r2(H / 2)} Z`;
    case "triangle":
      return poly([
        [W / 2, 0],
        [W, H],
        [0, H],
      ]);
    case "rtTriangle":
      return poly([
        [0, 0],
        [W, H],
        [0, H],
      ]);
    case "diamond":
      return poly([
        [W / 2, 0],
        [W, H / 2],
        [W / 2, H],
        [0, H / 2],
      ]);
    case "parallelogram": {
      const o = m * 0.25;
      return poly([
        [o, 0],
        [W, 0],
        [W - o, H],
        [0, H],
      ]);
    }
    case "trapezoid": {
      const o = m * 0.25;
      return poly([
        [o, 0],
        [W - o, 0],
        [W, H],
        [0, H],
      ]);
    }
    case "pentagon":
      return poly(starPoints(5, 0, W, H));
    case "hexagon": {
      const o = m * 0.25;
      return poly([
        [o, 0],
        [W - o, 0],
        [W, H / 2],
        [W - o, H],
        [o, H],
        [0, H / 2],
      ]);
    }
    case "octagon": {
      const o = m * 0.29;
      return poly([
        [o, 0],
        [W - o, 0],
        [W, o],
        [W, H - o],
        [W - o, H],
        [o, H],
        [0, H - o],
        [0, o],
      ]);
    }
    case "star5":
      return poly(starPoints(5, 0.382, W, H));
    case "star4":
      return poly(starPoints(4, 0.3, W, H));
    case "plus": {
      const o = m * 0.25;
      return poly([
        [o, 0],
        [W - o, 0],
        [W - o, o],
        [W, o],
        [W, H - o],
        [W - o, H - o],
        [W - o, H],
        [o, H],
        [o, H - o],
        [0, H - o],
        [0, o],
        [o, o],
      ]);
    }
    case "rightArrow":
    case "leftArrow": {
      const hl = Math.min(W, m * 0.5);
      const pts: Pt[] = [
        [0, H / 4],
        [W - hl, H / 4],
        [W - hl, 0],
        [W, H / 2],
        [W - hl, H],
        [W - hl, (3 * H) / 4],
        [0, (3 * H) / 4],
      ];
      return poly(kind === "rightArrow" ? pts : pts.map(([x, y]) => [W - x, y]));
    }
    case "downArrow":
    case "upArrow": {
      const hl = Math.min(H, m * 0.5);
      const pts: Pt[] = [
        [W / 4, 0],
        [(3 * W) / 4, 0],
        [(3 * W) / 4, H - hl],
        [W, H - hl],
        [W / 2, H],
        [0, H - hl],
        [W / 4, H - hl],
      ];
      return poly(kind === "downArrow" ? pts : pts.map(([x, y]) => [x, H - y]));
    }
    case "leftRightArrow": {
      const hl = Math.min(W / 2, m * 0.5);
      return poly([
        [0, H / 2],
        [hl, 0],
        [hl, H / 4],
        [W - hl, H / 4],
        [W - hl, 0],
        [W, H / 2],
        [W - hl, H],
        [W - hl, (3 * H) / 4],
        [hl, (3 * H) / 4],
        [hl, H],
      ]);
    }
    case "chevron": {
      const o = Math.min(W / 2, m * 0.5);
      return poly([
        [0, 0],
        [W - o, 0],
        [W, H / 2],
        [W - o, H],
        [0, H],
        [o, H / 2],
      ]);
    }
    case "homePlate": {
      const o = Math.min(W, m * 0.5);
      return poly([
        [0, 0],
        [W - o, 0],
        [W, H / 2],
        [W - o, H],
        [0, H],
      ]);
    }
    case "heart":
      return `M${r2(W / 2)} ${r2(H * 0.25)} C${r2(W * 0.5)} ${r2(H * 0.02)} ${r2(W * 0.02)} ${r2(-H * 0.02)} 0 ${r2(H * 0.3)} C0 ${r2(H * 0.6)} ${r2(W * 0.45)} ${r2(H * 0.8)} ${r2(W / 2)} ${r2(H)} C${r2(W * 0.55)} ${r2(H * 0.8)} ${r2(W)} ${r2(H * 0.6)} ${r2(W)} ${r2(H * 0.3)} C${r2(W * 0.98)} ${r2(-H * 0.02)} ${r2(W * 0.5)} ${r2(H * 0.02)} ${r2(W / 2)} ${r2(H * 0.25)} Z`;
    case "callout":
    case "roundCallout":
    case "ovalCallout": {
      // the box takes the top 80 %, the tail points down-left out of it
      const h = H * 0.8;
      const tip: Pt = [W * 0.2, H];
      const a = W * 0.25;
      const b = W * 0.4;
      if (kind === "ovalCallout")
        return `M${r2(a)} ${r2(h * 0.93)} A${r2(W / 2)} ${r2(h / 2)} 0 1 1 ${r2(b)} ${r2(h * 0.99)} L${r2(tip[0])} ${r2(tip[1])} Z`;
      const r = kind === "roundCallout" ? Math.min(W, h) * 0.15 : 0;
      return `M${r2(r)} 0 H${r2(W - r)} Q${r2(W)} 0 ${r2(W)} ${r2(r)} V${r2(h - r)} Q${r2(W)} ${r2(h)} ${r2(W - r)} ${r2(h)} H${r2(b)} L${r2(tip[0])} ${r2(tip[1])} L${r2(a)} ${r2(h)} H${r2(r)} Q0 ${r2(h)} 0 ${r2(h - r)} V${r2(r)} Q0 0 ${r2(r)} 0 Z`;
    }
    case "cloud":
      return fitPath(CLOUD, W, H);
    case "path":
      return opts.d && isSimplePath(opts.d) ? scalePath(opts.d, W, H) : shapePath("rect", W, H);
  }
}
/** Stretches a simple path so its points fill W × H. */
function fitPath(d: string, W: number, H: number): string {
  const nums = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  const xs = nums.filter((_, i) => i % 2 === 0);
  const ys = nums.filter((_, i) => i % 2 === 1);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0 || 1;
  const h = Math.max(...ys) - y0 || 1;
  let axis = 0;
  return d.replace(/[A-Z]|-?\d*\.?\d+/g, (t) => {
    if (/[A-Z]/.test(t)) {
      axis = 0;
      return t;
    }
    const v = axis++ % 2 === 0 ? ((Number(t) - x0) / w) * W : ((Number(t) - y0) / h) * H;
    return String(r2(v));
  });
}

/** Where a "line" starts and ends (reference px): corner to corner, or across the middle when flat. */
export function lineEnds(el: Pick<SlideElement, "w" | "h" | "flipH" | "flipV">): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
} {
  const { W, H } = boxPx(el);
  let x1 = el.flipH ? W : 0;
  let x2 = el.flipH ? 0 : W;
  let y1 = el.flipV ? H : 0;
  let y2 = el.flipV ? 0 : H;
  if (el.h <= 1) y1 = y2 = H / 2;
  if (el.w <= 1) x1 = x2 = W / 2;
  return { x1, y1, x2, y2 };
}

export type HeadShape =
  | { kind: "polygon"; points: string; filled: boolean }
  | { kind: "circle"; cx: number; cy: number; r: number };
/**
 * An arrow head at (tx, ty) for a line coming from (fx, fy), sized from the line width; `back` is
 * how far the line itself should stop short of the tip so its end does not poke through.
 */
export function arrowHead(
  head: ArrowHead,
  fx: number,
  fy: number,
  tx: number,
  ty: number,
  width: number,
): { shape: HeadShape | null; back: number } {
  if (head === "none") return { shape: null, back: 0 };
  const len = Math.hypot(tx - fx, ty - fy) || 1;
  const ux = (tx - fx) / len;
  const uy = (ty - fy) / len;
  const nx = -uy;
  const ny = ux;
  const L = Math.max(10, width * 3.5);
  const half = L * 0.45;
  const at = (along: number, side: number): string =>
    `${r2(tx - ux * along + nx * side)},${r2(ty - uy * along + ny * side)}`;
  switch (head) {
    case "triangle":
      return {
        shape: {
          kind: "polygon",
          points: [at(0, 0), at(L, half), at(L, -half)].join(" "),
          filled: true,
        },
        back: L * 0.9,
      };
    case "stealth":
      return {
        shape: {
          kind: "polygon",
          points: [at(0, 0), at(L, half), at(L * 0.65, 0), at(L, -half)].join(" "),
          filled: true,
        },
        back: L * 0.6,
      };
    case "arrow":
      return {
        shape: {
          kind: "polygon",
          points: [at(L, half), at(0, 0), at(L, -half)].join(" "),
          filled: false,
        },
        back: 0,
      };
    case "diamond":
      return {
        shape: {
          kind: "polygon",
          points: [at(-L / 2, 0), at(0, half), at(L / 2, 0), at(0, -half)].join(" "),
          filled: true,
        },
        back: 0,
      };
    case "oval":
      return { shape: { kind: "circle", cx: r2(tx), cy: r2(ty), r: r2(L / 3) }, back: 0 };
  }
}

/** stroke-dasharray for a dash style at a line width. */
export function dashArray(dash: SlideElement["dash"], width: number): string | undefined {
  const w = Math.max(width, 1);
  if (!dash || dash === "solid") return undefined;
  if (dash === "dash") return `${r2(w * 4)} ${r2(w * 3)}`;
  if (dash === "dot") return `${r2(w)} ${r2(w * 2)}`;
  return `${r2(w * 4)} ${r2(w * 3)} ${r2(w)} ${r2(w * 3)}`;
}
