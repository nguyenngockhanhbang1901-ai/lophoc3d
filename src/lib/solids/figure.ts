// One description of a textbook solid (points, faces, segments, highlighted planes, angle marks)
// gives both the rotatable 3D model and the static SGK-style picture. Coordinates are mathematical:
// x to the right, y into the page, z up. Which parts are hidden is decided here, by the same rule
// for both: a point is hidden when the line of sight from the viewer to it passes through the
// solid's interior first. So the picture and the model never disagree about dashed lines.

export type V3 = readonly [number, number, number];
export type Tone = "edge" | "accent" | "second" | "third";
export type Segment = { from: string; to: string; tone?: Tone };
export type PlanePatch = { points: readonly string[]; tone: Exclude<Tone, "edge"> };
export type Mark =
  | { kind: "right"; at: string; a: string; b: string }
  | { kind: "angle"; at: string; a: string; b: string; tone?: Exclude<Tone, "edge"> };
export type SolidFigure = {
  id: string;
  name: string;
  chapter: "IV" | "VII";
  lesson: string;
  /** the textbook-style statement printed under the picture */
  caption: string;
  points: Record<string, V3>;
  /** faces of the (convex) solid; they hide what is behind them */
  faces: readonly (readonly string[])[];
  segments: readonly Segment[];
  planes?: readonly PlanePatch[];
  marks?: readonly Mark[];
  /** points drawn as dots (vertices are not) */
  dots?: readonly string[];
  /** points without a printed name */
  unlabeled?: readonly string[];
  /** picture-space label direction for crowded points, e.g. { O: [1, 1] } (right, down) */
  labelDir?: Readonly<Record<string, readonly [number, number]>>;
};

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / (len(a) || 1));
export const lerp = (a: V3, b: V3, t: number): V3 => add(a, scale(sub(b, a), t));
export const mid = (a: V3, b: V3): V3 => lerp(a, b, 0.5);
export const centroid = (...ps: V3[]): V3 =>
  scale(
    ps.reduce((s, p) => add(s, p), [0, 0, 0] as V3),
    1 / ps.length,
  );
/** Foot of the perpendicular from p to the line ab. */
export function foot(p: V3, a: V3, b: V3): V3 {
  const d = sub(b, a);
  return add(a, scale(d, dot(sub(p, a), d) / dot(d, d)));
}
/** Foot of the perpendicular from p to the plane through a, b, c. */
export function footOnPlane(p: V3, a: V3, b: V3, c: V3): V3 {
  const n = unit(cross(sub(b, a), sub(c, a)));
  return sub(p, scale(n, dot(sub(p, a), n)));
}
/** Intersection of lines ab and cd (assumed coplanar): closest point on ab. */
export function meet(a: V3, b: V3, c: V3, d: V3): V3 {
  const u = sub(b, a),
    v = sub(d, c),
    w = sub(a, c);
  const uu = dot(u, u),
    uv = dot(u, v),
    vv = dot(v, v),
    uw = dot(u, w),
    vw = dot(v, w);
  const den = uu * vv - uv * uv;
  return add(a, scale(u, (uv * vw - vv * uw) / den));
}

export function figurePoint(f: SolidFigure, name: string): V3 {
  const p = f.points[name];
  if (!p) throw new Error(`${f.id}: thiếu điểm ${name}`);
  return p;
}

export type HalfSpace = { n: V3; d: number };
/** Outward half-spaces of the solid's faces (n·x ≤ d inside). */
export function halfSpaces(f: SolidFigure): HalfSpace[] {
  if (!f.faces.length) return [];
  const all = [...new Set(f.faces.flat())].map((n) => figurePoint(f, n));
  const center = centroid(...all);
  return f.faces.map((face) => {
    const [p0, p1, p2] = face.slice(0, 3).map((n) => figurePoint(f, n)) as [V3, V3, V3];
    let n = unit(cross(sub(p1, p0), sub(p2, p0)));
    if (dot(n, sub(center, p0)) > 0) n = scale(n, -1);
    return { n, d: dot(n, p0) };
  });
}

const EPS = 1e-6;
/**
 * Whether p is hidden from an eye at `eye`: the segment eye→p meets the solid's interior before p.
 * A far eye along a fixed direction gives the parallel projection used by the textbook pictures.
 */
export function pointHidden(p: V3, eye: V3, solid: readonly HalfSpace[]): boolean {
  if (!solid.length) return false;
  const dir = sub(p, eye);
  let lo = 0,
    hi = 1;
  for (const { n, d } of solid) {
    const a = dot(n, dir),
      b = d - dot(n, eye);
    if (Math.abs(a) < 1e-12) {
      if (b < -EPS) return false;
      continue;
    }
    const t = b / a;
    if (a > 0) hi = Math.min(hi, t);
    else lo = Math.max(lo, t);
  }
  const scaleTol = 1e-5;
  return hi - lo > scaleTol && lo < 1 - scaleTol;
}

/** A segment cut where its visibility changes (sampled), so a line may be half solid, half dashed. */
export function segmentPieces(a: V3, b: V3, eye: V3, solid: readonly HalfSpace[], samples = 24) {
  const pieces: { a: V3; b: V3; hidden: boolean }[] = [];
  let start = 0;
  let state = pointHidden(lerp(a, b, 0.5 / samples), eye, solid);
  for (let i = 1; i < samples; i++) {
    const h = pointHidden(lerp(a, b, (i + 0.5) / samples), eye, solid);
    if (h !== state) {
      pieces.push({ a: lerp(a, b, start / samples), b: lerp(a, b, i / samples), hidden: state });
      start = i;
      state = h;
    }
  }
  pieces.push({ a: lerp(a, b, start / samples), b, hidden: state });
  return pieces;
}

/** Corner polyline of a right-angle mark at `at` between directions to a and b. */
export function rightMark(at: V3, a: V3, b: V3, size: number): V3[] {
  const u = scale(unit(sub(a, at)), size),
    v = scale(unit(sub(b, at)), size);
  return [add(at, u), add(add(at, u), v), add(at, v)];
}
/** Arc polyline of an angle mark at `at` from the direction of a to the direction of b. */
export function angleArc(at: V3, a: V3, b: V3, size: number, steps = 12): V3[] {
  const u = unit(sub(a, at)),
    v = unit(sub(b, at));
  return Array.from({ length: steps + 1 }, (_, i) =>
    add(at, scale(unit(lerp(u, v, i / steps)), size)),
  );
}

/** An edge or diagonal lying in one face is wholly visible or wholly hidden: test it once. */
export function inOneFace(f: SolidFigure, a: string, b: string): boolean {
  return f.faces.some((face) => face.includes(a) && face.includes(b));
}
/** Pieces of a figure's segment as drawn from `eye`. */
export function figureSegmentPieces(
  f: SolidFigure,
  seg: Segment,
  eye: V3,
  solid: readonly HalfSpace[],
) {
  const a = figurePoint(f, seg.from),
    b = figurePoint(f, seg.to);
  if (inOneFace(f, seg.from, seg.to)) return [{ a, b, hidden: pointHidden(mid(a, b), eye, solid) }];
  return segmentPieces(a, b, eye, solid);
}

export function figureCenter(f: SolidFigure): V3 {
  return centroid(...Object.values(f.points));
}
export function figureRadius(f: SolidFigure): number {
  const c = figureCenter(f);
  return Math.max(...Object.values(f.points).map((p) => len(sub(p, c))), 1);
}

// ───────────────────────── Textbook picture (SVG) ─────────────────────────

/**
 * Cavalier-style oblique projection like the textbooks: the front plane (x, z) keeps its true
 * shape, depth y is drawn up and to the right at 45°, shortened by half. The viewer therefore looks
 * from front-right-above, which is also where the 3D model's camera starts.
 */
export const OBLIQUE = { k: 0.5, angle: Math.PI / 4 } as const;
export function obliqueDirection(): V3 {
  const a = OBLIQUE.k * Math.cos(OBLIQUE.angle),
    b = OBLIQUE.k * Math.sin(OBLIQUE.angle);
  return [-a, 1, -b];
}
function project(p: V3): [number, number] {
  const a = OBLIQUE.k * Math.cos(OBLIQUE.angle),
    b = OBLIQUE.k * Math.sin(OBLIQUE.angle);
  return [p[0] + a * p[1], -(p[2] + b * p[1])];
}

const SVG_TONE: Record<Tone, string> = {
  edge: "#111827",
  accent: "#1d4ed8",
  second: "#dc2626",
  third: "#15803d",
};
const SVG_FILL: Record<Exclude<Tone, "edge">, string> = {
  accent: "#3b82f6",
  second: "#ef4444",
  third: "#22c55e",
};
export const PICTURE = { width: 480, height: 380, pad: 34 } as const;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A' → A′ and digits as subscripts are left to the caller's naming; primes become proper primes. */
export const labelText = (name: string) => name.replace(/'/g, "′");

export function figureSvg(f: SolidFigure): string {
  const D = obliqueDirection();
  return drawSvg(f, project, (p) => sub(p, scale(D, 1e4)), false);
}

/** A camera looking at the figure (math coordinates), as the 3D model's orbit leaves it. */
export type CameraView = { eye: V3; target: V3; up: V3; overlay?: readonly Overlay[] };
/**
 * Pen ink drawn over the model, in the camera's image plane (x right, y down, in units of
 * distance/depth, the same as the perspective projection below), so a capture can include it.
 */
export type Overlay =
  | { kind: "path"; points: readonly (readonly [number, number])[]; closed?: boolean }
  | { kind: "circle"; center: readonly [number, number]; r: number };

/**
 * The picture seen from the 3D model's current camera ("chụp ảnh"): perspective projection,
 * hidden parts from that very eye, black lines on white when `mono`.
 */
export function figureSvgFromView(f: SolidFigure, view: CameraView, mono = true): string {
  const fwd = unit(sub(view.target, view.eye));
  const right = unit(cross(fwd, view.up));
  const upv = cross(right, fwd);
  const proj = (p: V3): [number, number] => {
    const d = sub(p, view.eye);
    const depth = dot(d, fwd) || 1e-9;
    return [dot(d, right) / depth, -dot(d, upv) / depth];
  };
  return drawSvg(f, proj, () => view.eye, mono, view.overlay ?? []);
}

function drawSvg(
  f: SolidFigure,
  proj: (p: V3) => [number, number],
  eyeFor: (p: V3) => V3,
  mono: boolean,
  overlay: readonly Overlay[] = [],
): string {
  const solid = halfSpaces(f);
  const center = figureCenter(f);
  const pts = Object.entries(f.points);
  const raw: (readonly [number, number])[] = pts.map(([, p]) => proj(p));
  for (const o of overlay)
    if (o.kind === "path") raw.push(...o.points);
    else raw.push([o.center[0] - o.r, o.center[1] - o.r], [o.center[0] + o.r, o.center[1] + o.r]);
  const xs = raw.map((p) => p[0]),
    ys = raw.map((p) => p[1]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const s = Math.min(
    (PICTURE.width - 2 * PICTURE.pad) / (maxX - minX || 1),
    (PICTURE.height - 2 * PICTURE.pad) / (maxY - minY || 1),
  );
  const ox = (PICTURE.width - s * (maxX - minX)) / 2 - s * minX;
  const oy = (PICTURE.height - s * (maxY - minY)) / 2 - s * minY;
  const xy = (p: V3): [number, number] => {
    const [x, y] = proj(p);
    return [+(ox + s * x).toFixed(1), +(oy + s * y).toFixed(1)];
  };
  const ink = (t: Tone) => (mono ? SVG_TONE.edge : SVG_TONE[t]);
  const out: string[] = [];
  for (const plane of f.planes ?? []) {
    const poly = plane.points.map((n) => xy(figurePoint(f, n)).join(",")).join(" ");
    out.push(
      `<polygon points="${poly}" fill="${mono ? "#9ca3af" : SVG_FILL[plane.tone]}" fill-opacity="${mono ? 0.22 : 0.18}" stroke="none"/>`,
    );
  }
  for (const seg of f.segments) {
    const a = figurePoint(f, seg.from),
      b = figurePoint(f, seg.to);
    const color = ink(seg.tone ?? "edge");
    // the eye for a parallel projection is moved with the point, so the view stays parallel
    for (const piece of figureSegmentPieces(f, seg, eyeFor(mid(a, b)), solid)) {
      const [x1, y1] = xy(piece.a),
        [x2, y2] = xy(piece.b);
      out.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${seg.tone && seg.tone !== "edge" ? 2 : 1.6}"${piece.hidden ? ' stroke-dasharray="6 4"' : ""} stroke-linecap="round"/>`,
      );
    }
  }
  const markSize = figureRadius(f) * 0.09;
  for (const m of f.marks ?? []) {
    const at = figurePoint(f, m.at),
      a = figurePoint(f, m.a),
      b = figurePoint(f, m.b);
    const line =
      m.kind === "right" ? rightMark(at, a, b, markSize) : angleArc(at, a, b, markSize * 1.6);
    const color = m.kind === "angle" ? ink(m.tone ?? "second") : SVG_TONE.edge;
    out.push(
      `<polyline points="${line.map((p) => xy(p).join(",")).join(" ")}" fill="none" stroke="${color}" stroke-width="1.3"/>`,
    );
  }
  const penInk = mono ? SVG_TONE.edge : "#7c3aed";
  for (const o of overlay) {
    if (o.kind === "circle") {
      out.push(
        `<circle cx="${(ox + s * o.center[0]).toFixed(1)}" cy="${(oy + s * o.center[1]).toFixed(1)}" r="${(s * o.r).toFixed(1)}" fill="none" stroke="${penInk}" stroke-width="1.6"/>`,
      );
    } else {
      const d = o.points
        .map(
          (q, i) => `${i ? "L" : "M"}${(ox + s * q[0]).toFixed(1)} ${(oy + s * q[1]).toFixed(1)}`,
        )
        .join(" ");
      out.push(
        `<path d="${d}${o.closed ? " Z" : ""}" fill="none" stroke="${penInk}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`,
      );
    }
  }
  for (const n of f.dots ?? []) {
    const [x, y] = xy(figurePoint(f, n));
    out.push(`<circle cx="${x}" cy="${y}" r="2.6" fill="#111827"/>`);
  }
  const c2 = xy(center);
  for (const [name, p] of pts) {
    if (f.unlabeled?.includes(name)) continue;
    const [x, y] = xy(p);
    const custom = f.labelDir?.[name];
    let dx = custom ? custom[0] : x - c2[0],
      dy = custom ? custom[1] : y - c2[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    if (!custom && Math.hypot(x - c2[0], y - c2[1]) < 8) [dx, dy] = [0.7, 0.7];
    out.push(
      `<text x="${(x + dx * 15).toFixed(1)}" y="${(y + dy * 15 + 5).toFixed(1)}" text-anchor="middle" font-family="'Times New Roman', Times, serif" font-style="italic" font-size="18" fill="#111827">${esc(labelText(name))}</text>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PICTURE.width} ${PICTURE.height}" width="${PICTURE.width}" height="${PICTURE.height}"><rect width="100%" height="100%" fill="#ffffff"/>${out.join("")}</svg>`;
}

/** The picture as an image source a slide can store (well under the image size limit). */
export function figureDataUrl(f: SolidFigure): string {
  return svgDataUrl(figureSvg(f));
}
export function svgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/svg+xml;base64,${btoa(bin)}`;
}
