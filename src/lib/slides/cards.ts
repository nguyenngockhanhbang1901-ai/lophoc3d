// "Hỏi nhanh cả lớp": paper cards, one per student, held up with the chosen letter on top. The
// card's square pattern says whose it is and which side is up; a phone reads the whole class out
// of one camera picture. Pure: a grey picture in, cards out.

/** 5 × 5 patterns, any two (in any of the four turns) at least 8 squares apart. */
const CODES = [
  14444313, 7984853, 30673364, 11130892, 438422, 23787525, 10218819, 4805391, 31167985, 12738424,
  27741291, 9632236, 27495863, 20353827, 17701296, 28713621, 32360890, 21760539, 15049035, 12078751,
  19996610, 14607595, 15912933, 8011857, 6077536, 25667599, 15418573, 13519347, 9360195, 13995251,
  14123050, 25773884, 4143406, 27395065, 25865160, 18476773, 33199852, 29553246, 7854458, 13008547,
  29411427, 19485690, 21902285, 2356314, 24776584, 25421032, 22161948, 30787162, 4887603, 17363817,
  7644647, 7675764, 33528376, 13153994, 17120614, 19540246, 16597397, 24408707, 19255835, 24016025,
];
export const MAX_CARDS = CODES.length;
const N = 5;
/** squares along a side with the black frame */
const FULL = N + 2;
export const LETTERS = ["A", "B", "C", "D"] as const;
export type Letter = (typeof LETTERS)[number];

/** Card `no` (from 1) as rows of black (true) squares, frame included. */
export function cardPattern(no: number): boolean[][] {
  const code = CODES[no - 1];
  if (code === undefined) throw new Error("Không có thẻ này");
  return Array.from({ length: FULL }, (_, y) =>
    Array.from({ length: FULL }, (_, x) =>
      y === 0 || x === 0 || y === FULL - 1 || x === FULL - 1
        ? true
        : ((code >>> ((y - 1) * N + (x - 1))) & 1) === 1,
    ),
  );
}

/** The pattern after the card is turned a quarter anticlockwise (its right side comes on top). */
function turned(code: number): number {
  let out = 0;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if ((code >>> (y * N + x)) & 1) out |= 1 << ((N - 1 - x) * N + y);
  return out;
}
const ones = (v: number) => {
  let n = 0;
  for (let x = v; x; x &= x - 1) n++;
  return n;
};
const TURNS: { no: number; letter: Letter; code: number }[] = CODES.flatMap((c, i) => {
  const list = [];
  let code = c;
  for (const letter of LETTERS) {
    list.push({ no: i + 1, letter, code });
    code = turned(code);
  }
  return list;
});
function match(code: number): { no: number; letter: Letter } | null {
  for (const t of TURNS) if (ones(t.code ^ code) <= 2) return { no: t.no, letter: t.letter };
  return null;
}

export interface Grey {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}
export interface SeenCard {
  no: number;
  letter: Letter;
  /** corners in the picture, from the top left, clockwise */
  corners: [number, number][];
}
type Pt = [number, number];

/** Dark against its surroundings, so shadows and a bright window do not matter. */
function darkMap({ data, width: w, height: h }: Grey): Uint8Array {
  const r = Math.max(12, Math.round(w / 45));
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let line = 0;
    for (let x = 0; x < w; x++) {
      line += data[y * w + x]!;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + line;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const s =
        sum[y1 * (w + 1) + x1]! -
        sum[y0 * (w + 1) + x1]! -
        sum[y1 * (w + 1) + x0]! +
        sum[y0 * (w + 1) + x0]!;
      if (data[y * w + x]! * (y1 - y0) * (x1 - x0) < s * 0.86 - 4) out[y * w + x] = 1;
    }
  }
  return out;
}

const cross = (a: Pt, b: Pt, p: Pt) =>
  (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

/** The four corners of a dark patch, or null when it is not a four-sided shape seen fairly flat. */
function cornersOf(edge: Pt[]): Pt[] | null {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of edge) {
    cx += x;
    cy += y;
  }
  const mid: Pt = [cx / edge.length, cy / edge.length];
  const farthest = (from: Pt) => {
    let best = edge[0]!;
    let d = -1;
    for (const p of edge) {
      const k = (p[0] - from[0]) ** 2 + (p[1] - from[1]) ** 2;
      if (k > d) {
        d = k;
        best = p;
      }
    }
    return best;
  };
  const a = farthest(mid);
  const c = farthest(a);
  let b: Pt | null = null;
  let d: Pt | null = null;
  let hi = 0;
  let lo = 0;
  for (const p of edge) {
    const k = cross(a, c, p);
    if (k > hi) {
      hi = k;
      b = p;
    } else if (k < lo) {
      lo = k;
      d = p;
    }
  }
  if (!b || !d) return null;
  // clockwise on the screen, starting at the top left
  const quad = [a, b, c, d];
  const sides = quad.map((p, i) => {
    const q = quad[(i + 1) % 4]!;
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  });
  const long = Math.max(...sides);
  if (long < 14 || Math.min(...sides) < long * 0.4) return null;
  const angle = (p: Pt) => Math.atan2(p[1] - mid[1], p[0] - mid[0]);
  quad.sort((p, q) => angle(p) - angle(q));
  let first = 0;
  let best = Infinity;
  quad.forEach((p, i) => {
    const k = p[0] + p[1];
    if (k < best) {
      best = k;
      first = i;
    }
  });
  return [0, 1, 2, 3].map((i) => quad[(first + i) % 4]!);
}

/** Maps the unit square onto the four corners. */
function squareToQuad(q: Pt[]): (u: number, v: number) => Pt {
  const [p0, p1, p2, p3] = q as [Pt, Pt, Pt, Pt];
  const dx1 = p1[0] - p2[0];
  const dx2 = p3[0] - p2[0];
  const sx = p0[0] - p1[0] + p2[0] - p3[0];
  const dy1 = p1[1] - p2[1];
  const dy2 = p3[1] - p2[1];
  const sy = p0[1] - p1[1] + p2[1] - p3[1];
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  const a = p1[0] - p0[0] + g * p1[0];
  const b = p3[0] - p0[0] + h * p3[0];
  const d = p1[1] - p0[1] + g * p1[1];
  const e = p3[1] - p0[1] + h * p3[1];
  return (u, v) => {
    const k = g * u + h * v + 1;
    return [(a * u + b * v + p0[0]) / k, (d * u + e * v + p0[1]) / k];
  };
}

/** Every card in the picture, each number once. */
export function readCards(img: Grey): SeenCard[] {
  const { data, width: w, height: h } = img;
  const dark = darkMap(img);
  const seen = new Map<number, SeenCard>();
  const stack: number[] = [];
  for (let start = 0; start < dark.length; start++) {
    if (dark[start] !== 1) continue;
    // one connected dark patch: its edge points only
    dark[start] = 2;
    stack.push(start);
    const edge: Pt[] = [];
    let size = 0;
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      const y = (i - x) / w;
      let rim = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (dark[j] === 1) {
            dark[j] = 2;
            stack.push(j);
          } else if (dark[j] === 0) rim = true;
        }
      if (rim) edge.push([x + 0.5, y + 0.5]);
    }
    if (size < 80 || edge.length < 40) continue;
    const corners = cornersOf(edge);
    if (!corners) continue;
    const card = decode(img, corners);
    if (card && !seen.has(card.no)) seen.set(card.no, { ...card, corners });
  }
  return [...seen.values()];

  function decode(g: Grey, corners: Pt[]) {
    const at = squareToQuad(corners);
    const cells: number[] = [];
    for (let cy = 0; cy < FULL; cy++)
      for (let cx = 0; cx < FULL; cx++) {
        let s = 0;
        for (const oy of [0.3, 0.5, 0.7])
          for (const ox of [0.3, 0.5, 0.7]) {
            const [x, y] = at((cx + ox) / FULL, (cy + oy) / FULL);
            const px = Math.min(g.width - 1, Math.max(0, Math.floor(x)));
            const py = Math.min(g.height - 1, Math.max(0, Math.floor(y)));
            s += data[py * g.width + px]!;
          }
        cells.push(s / 9);
      }
    const inner = cells.filter((_, i) => {
      const x = i % FULL;
      const y = (i - x) / FULL;
      return x > 0 && y > 0 && x < FULL - 1 && y < FULL - 1;
    });
    const frame = cells.filter((c) => !inner.includes(c));
    const black = frame.reduce((n, c) => n + c, 0) / (frame.length || 1);
    const white = Math.max(...inner);
    if (white - black < 28) return null;
    const cut = black + (white - black) * 0.5;
    // the frame must be black all round (one doubtful square is let pass)
    if (frame.filter((c) => c > cut).length > 1) return null;
    let code = 0;
    inner.forEach((c, i) => {
      if (c < cut) code |= 1 << i;
    });
    return match(code);
  }
}

/** Counts of each letter and who has not been seen, for a class of `size` students. */
export function tally(answers: Record<number, Letter>, size: number) {
  const counts: Record<Letter, number> = { A: 0, B: 0, C: 0, D: 0 };
  const missing: number[] = [];
  for (let no = 1; no <= size; no++) {
    const a = answers[no];
    if (a) counts[a]++;
    else missing.push(no);
  }
  return { counts, missing, seen: size - missing.length };
}
