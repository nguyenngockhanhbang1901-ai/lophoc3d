// Reading a filled-in answer card from a camera picture (pure, no DOM): find the card's four
// corner squares, map card millimetres to picture pixels with a homography, and measure how dark
// each bubble is. The QR code (found by jsQR in the browser) tells where to expect the corners
// and which corner is which, so a rotated or tilted card still reads right.
import type { Bubble, CardLayout } from "./paper";
import { CARD } from "./paper";

export interface Gray {
  width: number;
  height: number;
  /** one byte per pixel, 0 = black */
  data: Uint8Array;
}

export type Point = [number, number];

/** Luma of an RGBA picture. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Gray {
  const data = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < data.length; i++, j += 4)
    data[i] = (rgba[j]! * 77 + rgba[j + 1]! * 150 + rgba[j + 2]! * 29) >> 8;
  return { width, height, data };
}

/** Halve (or more) a picture by averaging blocks, for the faster corner search. */
export function shrink(g: Gray, factor: number): Gray {
  const f = Math.max(1, Math.floor(factor));
  const w = Math.floor(g.width / f);
  const h = Math.floor(g.height / f);
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let dy = 0; dy < f; dy++)
        for (let dx = 0; dx < f; dx++) s += g.data[(y * f + dy) * g.width + x * f + dx]!;
      data[y * w + x] = s / (f * f);
    }
  return { width: w, height: h, data };
}

// ---------- homography ----------

/** 3×3 matrix (row-major, h[8] = 1) taking the four `from` points to the four `to` points. */
export function homography(from: Point[], to: Point[]): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]!;
    const [u, v] = to[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(A, b);
  return h ? [...h, 1] : null;
}

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (Math.abs(M[p]![c]!) < 1e-12) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

export function apply(h: number[], [x, y]: Point): Point {
  const w = h[6]! * x + h[7]! * y + h[8]!;
  return [(h[0]! * x + h[1]! * y + h[2]!) / w, (h[3]! * x + h[4]! * y + h[5]!) / w];
}

// ---------- corner squares ----------

export interface Blob {
  cx: number;
  cy: number;
  area: number;
  w: number;
  h: number;
}

/**
 * Solid dark squares of about `side` pixels: connected dark regions whose bounding box is
 * square-ish and mostly filled (a QR finder ring or a round bubble is not).
 */
export function findSquares(g: Gray, side: number, darkRatio = 0.55): Blob[] {
  const { width: W, height: H, data } = g;
  // dark = clearly below the local brightness (a coarse 32-px grid of means)
  const cell = 32;
  const gw = Math.ceil(W / cell);
  const gh = Math.ceil(H / cell);
  const mean = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      let s = 0;
      let n = 0;
      for (let y = gy * cell; y < Math.min(H, (gy + 1) * cell); y += 2)
        for (let x = gx * cell; x < Math.min(W, (gx + 1) * cell); x += 2) {
          s += data[y * W + x]!;
          n++;
        }
      mean[gy * gw + gx] = n ? s / n : 255;
    }
  // brightness of the paper around: the brightest of the neighbouring cell means
  const local = (x: number, y: number) => {
    const gx = Math.min(gw - 1, Math.floor(x / cell));
    const gy = Math.min(gh - 1, Math.floor(y / cell));
    let m = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const v =
          mean[
            Math.min(gh - 1, Math.max(0, gy + dy)) * gw + Math.min(gw - 1, Math.max(0, gx + dx))
          ]!;
        if (v > m) m = v;
      }
    return m;
  };
  const dark = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (data[y * W + x]! < local(x, y) * darkRatio) dark[y * W + x] = 1;

  const seen = new Uint8Array(W * H);
  const out: Blob[] = [];
  const stack: number[] = [];
  // the card may be seen at an angle: far corners look smaller, near ones larger
  const minA = side * side * 0.25;
  const maxA = side * side * 3;
  for (let start = 0; start < W * H; start++) {
    if (!dark[start] || seen[start]) continue;
    let area = 0;
    let sx = 0;
    let sy = 0;
    let x0 = W;
    let x1 = 0;
    let y0 = H;
    let y1 = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % W;
      const y = (p - x) / W;
      area++;
      sx += x;
      sy += y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (area > maxA * 4) continue; // a big dark area (shadow, table): keep marking, never kept
      for (const q of [p - 1, p + 1, p - W, p + W]) {
        if (q < 0 || q >= W * H || seen[q] || !dark[q]) continue;
        if ((q === p - 1 && x === 0) || (q === p + 1 && x === W - 1)) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (area < minA || area > maxA) continue;
    if (w / h > 2 || h / w > 2) continue;
    // a solid mark fills most of its box (a turned square still ~60 %); a ring far less
    if (area / (w * h) < 0.55) continue;
    out.push({ cx: sx / area, cy: sy / area, area, w, h });
  }
  return out;
}

// ---------- reading a card ----------

export interface CardReading {
  /** per bubble of the layout: filled in? */
  filled: boolean[];
  /** bubbles neither clearly filled nor clearly empty */
  unsure: boolean[];
  /** darkness of each bubble, 0 (paper) … 1 (black), for showing */
  darkness: number[];
  /** card millimetres → picture pixels */
  toImage: number[];
  /** how far (mm) the corner squares found put the QR code from where it was seen: small = fits */
  misfit: number;
}

/**
 * Read a card from a picture, given where the QR code's four corners are in it (top-left,
 * top-right, bottom-right, bottom-left of the code as printed). Returns null when the four
 * corner squares cannot all be found.
 */
export function readCard(g: Gray, layout: CardLayout, qrCorners: Point[]): CardReading | null {
  const q = layout.qr;
  const qrMm: Point[] = [
    [q.x, q.y],
    [q.x + q.size, q.y],
    [q.x + q.size, q.y + q.size],
    [q.x, q.y + q.size],
  ];
  const rough = homography(qrMm, qrCorners);
  if (!rough) return null;
  // pixels per millimetre near the QR code, to size the corner squares
  const ppm =
    Math.hypot(qrCorners[1]![0] - qrCorners[0]![0], qrCorners[1]![1] - qrCorners[0]![1]) / q.size;
  if (!(ppm > 1.5)) return null; // too far away to read the bubbles

  // look for the corner squares on a smaller picture (faster), then refine on the full one
  const factor = Math.max(1, Math.floor(ppm / 3));
  const small = factor > 1 ? shrink(g, factor) : g;
  // A corner square that touches a pencil line, a shadow edge or a dark table beside the paper
  // can merge into one big blob at the usual darkness cut, and a pale print or glare can break it
  // up: a second, stricter cut separates the first case, a looser one joins the second.
  for (const darkRatio of [0.55, 0.42, 0.7]) {
    const squares = findSquares(small, (CARD.fiducial * ppm) / factor, darkRatio).map((s) => ({
      ...s,
      cx: (s.cx + 0.5) * factor - 0.5,
      cy: (s.cy + 0.5) * factor - 0.5,
    }));
    const fit = fitCorners(squares, layout, qrCorners, qrMm, ppm);
    if (fit) return readBubbles(g, layout, fit.H, fit.off / ppm);
  }
  return null;
}

/** The four corner squares among the dark square marks found: their homography, or null. */
function fitCorners(
  squares: Blob[],
  layout: CardLayout,
  qrCorners: Point[],
  qrMm: Point[],
  ppm: number,
): { H: number[]; off: number } | null {
  // The QR code alone places the far corners only roughly (a small code, extrapolated across
  // the card), but well enough to say where each mark lies on the card: the corner squares are
  // the marks furthest towards each corner, beyond every bubble and letter.
  const back = homography(qrCorners, qrMm);
  if (!back) return null;
  const W = layout.width;
  const Hh = layout.height;
  const marks = squares
    .map((s) => ({ s, mm: apply(back, [s.cx, s.cy]) }))
    .filter(({ mm: [x, y] }) => x > -0.4 * W && x < 1.4 * W && y > -0.4 * Hh && y < 1.4 * Hh);
  const score: ((p: Point) => number)[] = [
    ([x, y]) => -x / W - y / Hh, // top-left
    ([x, y]) => x / W - y / Hh, // top-right
    ([x, y]) => x / W + y / Hh, // bottom-right
    ([x, y]) => -x / W + y / Hh, // bottom-left
  ];
  // The few marks furthest towards each corner are the candidates; the four that put the QR
  // code exactly where it was seen win (a smudge or the paper's edge beyond the card loses).
  const K = 5;
  const candidates = score.map((sc) => [...marks].sort((a, b) => sc(b.mm) - sc(a.mm)).slice(0, K));
  if (candidates.some((c) => !c.length)) return null;
  const offOf = (H: number[]) =>
    Math.max(
      ...qrMm.map((p, i) => {
        const [x, y] = apply(H, p);
        return Math.hypot(x - qrCorners[i]![0], y - qrCorners[i]![1]);
      }),
    );
  let H: number[] | null = null;
  let bestOff = Infinity;
  for (const a of candidates[0]!)
    for (const b of candidates[1]!)
      for (const c of candidates[2]!)
        for (const d of candidates[3]!) {
          const found: Point[] = [a, b, c, d].map((m) => [m.s.cx, m.s.cy]);
          const h = homography(layout.fiducials as Point[], found);
          if (!h) continue;
          const off = offOf(h);
          if (off < bestOff) {
            bestOff = off;
            H = h;
          }
        }
  // the corners found must put the QR code where it was seen (else a corner is hidden and
  // something else was taken for it)
  if (!H || bestOff > ppm * 3) return null;
  return { H, off: bestOff };
}

/**
 * Each bubble's contrast against the paper → 0 (like the card's empty bubbles) … 1 (like its
 * filled ones). An empty bubble is not white: its printed ring and letter, blurred in a phone
 * picture, give it some contrast (0.3–0.45 of a filled one on real photos), so the scale is set
 * by the card itself: the bubbles split into a light and a dark group where the split separates
 * them best (Otsu), the light group's mean is 0 and the dark group's 1. A card with no real marks
 * (dark group under 0.3 contrast, or the groups too close) reads as empty.
 */
export function markScale(contrast: number[]): number[] {
  const sorted = [...contrast].sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return [];
  const prefix = [0];
  for (const v of sorted) prefix.push(prefix[prefix.length - 1]! + v);
  let best = -1;
  let lo = sorted[0]!;
  let hi = sorted[n - 1]!;
  for (let k = 1; k < n; k++) {
    const m0 = prefix[k]! / k;
    const m1 = (prefix[n]! - prefix[k]!) / (n - k);
    const between = k * (n - k) * (m1 - m0) ** 2;
    if (between > best) {
      best = between;
      lo = m0;
      hi = m1;
    }
  }
  // no clear marks: measure against a full 60 % contrast, as an empty card's letters are faint
  if (hi < 0.3 || hi - lo < 0.15) {
    const ink = Math.max(0.6, sorted[n - 1]!);
    return contrast.map((c) => Math.max(0, Math.min(1, c / ink)));
  }
  return contrast.map((c) => Math.max(0, Math.min(1, (c - lo) / (hi - lo))));
}

/** Darkness of every bubble once the card is placed (H: card mm → picture pixels). */
function readBubbles(g: Gray, layout: CardLayout, H: number[], misfit: number): CardReading {
  const means = layout.bubbles.map((b) => sampleDisc(g, H, b));
  // Each bubble is compared with the paper right around it (a ring just outside its printed
  // circle), so a shadow or uneven light over part of the card darkens both alike and cancels
  // out. Where that ring cannot be seen, the brightest bubbles (most are empty) stand in.
  const sorted = [...means].sort((a, b) => a - b);
  const global = sorted[Math.floor(sorted.length * 0.85)] ?? 255;
  const contrast = layout.bubbles.map((b, i) => {
    const paper = sampleRing(g, H, b) ?? global;
    return Math.max(0, 1 - means[i]! / Math.max(1, paper));
  });
  const darkness = markScale(contrast);
  const { filled, unsure } = pickMarks(layout.bubbles, darkness);
  return { filled, unsure, darkness, toImage: H, misfit };
}

/**
 * Brightness of the paper just around a bubble: samples on a ring 0.35–0.65 mm outside its
 * printed circle (inside the gap to the neighbouring bubbles: 0.35 mm left even in Phần III's
 * close digit columns), taking a high percentile so the printed circle blurred into the ring, a
 * filled neighbour on one side or a stray mark does not count.
 * Null when too little of the ring is in the picture.
 */
function sampleRing(g: Gray, H: number[], b: Bubble): number | null {
  const vals: number[] = [];
  for (const d of [0.35, 0.5, 0.65])
    for (let k = 0; k < 16; k++) {
      const t = (k / 16) * 2 * Math.PI;
      const [x, y] = apply(H, [b.x + (b.r + d) * Math.cos(t), b.y + (b.r + d) * Math.sin(t)]);
      const xi = Math.round(x);
      const yi = Math.round(y);
      if (xi < 0 || yi < 0 || xi >= g.width || yi >= g.height) continue;
      vals.push(g.data[yi * g.width + xi]!);
    }
  if (vals.length < 24) return null;
  vals.sort((a, c) => a - c);
  return vals[Math.floor(vals.length * 0.75)]!;
}

/**
 * Brightness inside 70 % of a bubble's radius (the printed ring stays outside): the mean of the
 * darkest 60 % of the samples, so a bubble filled only in part (a stroke, a half-filled circle)
 * still reads dark, while an empty bubble's small grey letter hardly counts.
 */
function sampleDisc(g: Gray, H: number[], b: Bubble): number {
  const r = b.r * 0.7;
  const vals: number[] = [];
  const steps = 6;
  for (let i = -steps; i <= steps; i++)
    for (let j = -steps; j <= steps; j++) {
      const dx = (i / steps) * r;
      const dy = (j / steps) * r;
      if (dx * dx + dy * dy > r * r) continue;
      const [x, y] = apply(H, [b.x + dx, b.y + dy]);
      const xi = Math.round(x);
      const yi = Math.round(y);
      if (xi < 0 || yi < 0 || xi >= g.width || yi >= g.height) continue;
      vals.push(g.data[yi * g.width + xi]!);
    }
  if (!vals.length) return 255;
  vals.sort((a, c) => a - c);
  const k = Math.max(1, Math.round(vals.length * 0.6));
  let s = 0;
  for (let i = 0; i < k; i++) s += vals[i]!;
  return s / k;
}

/** The bubbles that answer one choice together: a question's A–D, one ý's Đ/S, one column. */
function groupKey(b: Bubble): string {
  const v = b.value;
  if (v.kind === "mcq") return `${b.item}`;
  if (v.kind === "tf") return `${b.item}.${v.statement}`;
  return `${b.item}:${v.column}`;
}

/**
 * Which bubbles count as filled, decided within each group (a question's A–D, one ý's Đ/S, one
 * column of Phần III) rather than bubble by bubble, so the darkest mark wins:
 * - two or more look filled but one is clearly darker (≥ 0.25 more: a mark rubbed out and filled
 *   again elsewhere, a smudge or spill from the filled bubble, a shadow) → only the darkest
 *   counts; unsure when the lead is under 0.4, so the teacher sees it;
 * - nothing reaches 0.5 but one bubble stands out (≥ 0.3 and ≥ 0.2 above the rest: filled only in
 *   part, or very lightly) → it counts, marked unsure;
 * - marks about equally dark (a real double answer) stay as they are, for answersFromMarks to
 *   raise; a lone filled bubble is unsure when it is pale (under 0.65) or another one in the group
 *   comes close (within 0.4).
 */
export function pickMarks(
  bubbles: readonly Bubble[],
  darkness: readonly number[],
): { filled: boolean[]; unsure: boolean[] } {
  const filled = darkness.map((d) => d >= 0.5);
  const unsure = darkness.map(() => false);
  const groups = new Map<string, number[]>();
  bubbles.forEach((b, i) => {
    const k = groupKey(b);
    const list = groups.get(k);
    if (list) list.push(i);
    else groups.set(k, [i]);
  });
  for (const idx of groups.values()) {
    const order = [...idx].sort((a, b) => darkness[b]! - darkness[a]!);
    const top = order[0]!;
    const d1 = darkness[top]!;
    const d2 = order.length > 1 ? darkness[order[1]!]! : 0;
    const lead = d1 - d2;
    if (d1 < 0.3) continue;
    if (d1 < 0.5) {
      if (lead >= 0.2) {
        filled[top] = true;
        unsure[top] = true;
      } else for (const i of idx) if (darkness[i]! >= 0.3) unsure[i] = true;
      continue;
    }
    if (d2 >= 0.5) {
      if (lead >= 0.25) {
        for (const i of order.slice(1)) filled[i] = false;
        if (lead < 0.4) unsure[top] = true;
      } else for (const i of idx) if (darkness[i]! >= 0.5) unsure[i] = true;
      continue;
    }
    if (d1 < 0.65 || (d2 >= 0.3 && lead < 0.4)) unsure[top] = true;
  }
  return { filled, unsure };
}

/**
 * Read a card that may have been printed with any of these layouts (the current one first, then
 * older ones still in students' hands): the layout whose corner squares fit the QR code best wins.
 */
export function readAnyCard<L extends CardLayout>(
  g: Gray,
  layouts: readonly L[],
  qrCorners: Point[],
): { layout: L; reading: CardReading } | null {
  let best: { layout: L; reading: CardReading } | null = null;
  for (const layout of layouts) {
    const reading = readCard(g, layout, qrCorners);
    if (reading && (!best || reading.misfit < best.reading.misfit)) best = { layout, reading };
  }
  return best;
}

/**
 * The card cut out of a colour picture and straightened (RGBA, `pxPerMm` pixels a millimetre,
 * `margin` mm of paper around it), for keeping a photo of the student's card with the paper.
 */
export function warpCard(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  toImage: number[],
  card: { width: number; height: number },
  pxPerMm = 6,
  margin = 3,
): { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> } {
  const w = Math.round((card.width + 2 * margin) * pxPerMm);
  const h = Math.round((card.height + 2 * margin) * pxPerMm);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [sx, sy] = apply(toImage, [x / pxPerMm - margin, y / pxPerMm - margin]);
      const o = (y * w + x) * 4;
      const ix = Math.round(sx);
      const iy = Math.round(sy);
      if (ix < 0 || iy < 0 || ix >= width || iy >= height) {
        out[o] = out[o + 1] = out[o + 2] = 255;
      } else {
        const i = (iy * width + ix) * 4;
        out[o] = rgba[i]!;
        out[o + 1] = rgba[i + 1]!;
        out[o + 2] = rgba[i + 2]!;
      }
      out[o + 3] = 255;
    }
  return { width: w, height: h, data: out };
}

/**
 * Two readings of the same card from consecutive frames. They agree when every bubble that is
 * clearly filled or clearly empty in both is the same; an unsure bubble (a light or rubbed-out
 * mark right at the threshold, which flickers from frame to frame) never blocks agreement. The
 * merged reading decides each bubble on the mean darkness of the frames and keeps it unsure when
 * the frames disagreed, so the teacher looks at it before saving.
 */
export function mergeReadings(
  a: CardReading,
  b: CardReading,
): { agree: boolean; flickering: number; reading: CardReading } {
  let agree = a.filled.length === b.filled.length;
  const darkness = b.darkness.map((d, i) => (d + (a.darkness[i] ?? d)) / 2);
  const flicker = b.filled.map((f, i) => f !== a.filled[i]);
  for (let i = 0; i < flicker.length; i++)
    if (flicker[i] && !a.unsure[i] && !b.unsure[i]) agree = false;
  return {
    agree,
    flickering: flicker.filter(Boolean).length,
    reading: {
      ...b,
      darkness,
      filled: darkness.map((d) => d >= 0.5),
      unsure: darkness.map((d, i) => flicker[i] || (d >= 0.3 && d < 0.6)),
    },
  };
}
