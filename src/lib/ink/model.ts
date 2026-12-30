// "Chấm bài tự luận" without an API: the teacher's own reading model runs in the browser
// (transformers.js), so nothing is sent anywhere and nothing is paid. Here, pure: where the model is
// kept, how close its reading comes to the checked text, and where the lines of a photo are.
import { z } from "zod";

/** Read handwriting before the teacher's own model exists: English only, a starting point. */
export const START_MODEL = "Xenova/trocr-small-handwritten";
export const HF = "https://huggingface.co/";

export const modelSchema = z.object({
  /** "tên-tài-khoản/tên-mô-hình" on Hugging Face, or a folder name under `host` */
  repo: z
    .string()
    .trim()
    .regex(/^[\w.-]+\/[\w.-]+$/, "Địa chỉ mô hình có dạng tên-tài-khoản/tên-mô-hình"),
  /** where the model's files are, ending with "/"; Hugging Face when empty */
  host: z
    .string()
    .trim()
    .max(300)
    .refine(
      (h) => !h || /^https:\/\/[^\s]+\/$/.test(h),
      "Địa chỉ máy chứa phải là https:// và kết thúc bằng /",
    ),
});
export type InkModel = z.infer<typeof modelSchema>;
export const START: InkModel = { repo: START_MODEL, host: "" };
export const isStart = (m: InkModel) => m.repo === START_MODEL && !m.host;

// ---------- how close a reading is ----------

/** Spaces and letters written the same way are the same: only what is read differently counts. */
export const plain = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();

/** Letters to change, add or take away to make `a` into `b`. */
export function editDistance(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[y.length]!;
}

/** Share of the letters read right (1 − character error rate), 0–1. */
export function letterScore(read: string, truth: string): number {
  const t = plain(truth);
  const r = plain(read);
  if (!t.length) return r.length ? 0 : 1;
  return Math.max(0, 1 - editDistance(r, t) / [...t].length);
}
/** Over many lines: every letter counts the same, a long line weighs more. */
export function scoreOf(pairs: readonly { read: string; truth: string }[]): number {
  let wrong = 0;
  let all = 0;
  for (const p of pairs) {
    const t = plain(p.truth);
    wrong += Math.min([...t].length, editDistance(plain(p.read), t));
    all += [...t].length;
  }
  return all ? 1 - wrong / all : 0;
}

// ---------- where the lines are ----------

export type Box = [number, number, number, number];

/**
 * Lines of handwriting on a photo in grey (0 black – 255 white), w × h, as boxes in thousandths
 * (ymin, xmin, ymax, xmax). Ink is what is clearly darker than the paper around it; the long
 * straight rules of a notebook are taken out first, then rows with ink make a line and gaps make
 * columns. A plain page reads well; a crowded one may need the teacher's eye.
 */
export function findLines(gray: Uint8Array | Uint8ClampedArray, w: number, h: number): Box[] {
  if (w < 20 || h < 20) return [];
  // the paper's brightness around each point (integral image, window ~ 1/25 of the width)
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let line = 0;
    for (let x = 0; x < w; x++) {
      line += gray[y * w + x]!;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + line;
    }
  }
  const r = Math.max(8, Math.round(w / 50));
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const area = (y1 - y0) * (x1 - x0);
      const mean =
        (sum[y1 * (w + 1) + x1]! -
          sum[y0 * (w + 1) + x1]! -
          sum[y1 * (w + 1) + x0]! +
          sum[y0 * (w + 1) + x0]!) /
        area;
      const g = gray[y * w + x]!;
      if (g < mean * 0.82 && g < 190) ink[y * w + x] = 1;
    }
  }
  // the rules of the notebook: long unbroken runs across or down
  const longX = Math.round(w * 0.3);
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && ink[y * w + x];
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= longX) ink.fill(0, y * w + start, y * w + x);
        start = -1;
      }
    }
  }
  const longY = Math.round(h * 0.3);
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const on = y < h && ink[y * w + x];
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= longY) for (let k = start; k < y; k++) ink[k * w + x] = 0;
        start = -1;
      }
    }
  }
  // rows with ink
  const rows = new Float64Array(h);
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) n += ink[y * w + x]!;
    rows[y] = n;
  }
  const smooth = rows.map((_, y) => ((rows[y - 1] ?? 0) + rows[y]! + (rows[y + 1] ?? 0)) / 3);
  const floor = Math.max(2, w * 0.004);
  let bands: [number, number][] = [];
  let top = -1;
  for (let y = 0; y <= h; y++) {
    const on = y < h && smooth[y]! > floor;
    if (on && top < 0) top = y;
    if (!on && top >= 0) {
      bands.push([top, y]);
      top = -1;
    }
  }
  // a gap much smaller than a line is inside one (the dots and marks of Vietnamese letters)
  const heights = bands.map(([a, b]) => b - a).sort((a, b) => a - b);
  const usual = heights[Math.floor(heights.length / 2)] ?? 0;
  const joined: [number, number][] = [];
  for (const b of bands) {
    const last = joined[joined.length - 1];
    if (last && b[0] - last[1] < Math.max(2, usual * 0.3)) last[1] = b[1];
    else joined.push([...b]);
  }
  bands = joined.filter(([a, b]) => b - a >= Math.max(6, usual * 0.35));
  const out: Box[] = [];
  const gapX = Math.round(w * 0.12);
  for (const [a, b] of bands) {
    const cols = new Uint16Array(w);
    for (let y = a; y < b; y++) for (let x = 0; x < w; x++) cols[x]! += ink[y * w + x]!;
    let left = -1;
    let lastInk = -1;
    const pieces: [number, number][] = [];
    for (let x = 0; x < w; x++) {
      if (cols[x]! < 1) continue;
      if (left < 0) left = x;
      else if (x - lastInk > gapX) {
        pieces.push([left, lastInk + 1]);
        left = x;
      }
      lastInk = x;
    }
    if (left >= 0) pieces.push([left, lastInk + 1]);
    for (const [l, rr] of pieces) {
      let n = 0;
      for (let x = l; x < rr; x++) n += cols[x]!;
      if (rr - l < Math.max(8, (b - a) * 0.6) || n < (b - a) * 2) continue; // a speck, not words
      out.push([
        Math.round((a / h) * 1000),
        Math.round((l / w) * 1000),
        Math.round((b / h) * 1000),
        Math.round((rr / w) * 1000),
      ]);
    }
  }
  return out.slice(0, 80);
}
