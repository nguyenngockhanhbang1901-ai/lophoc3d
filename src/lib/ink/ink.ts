// "Chấm bài tự luận", step 1: teaching a model of the teacher's own to read handwriting. Photos of
// students' work already on the site are read line by line by Gemini (each line with its place on
// the photo), the teacher checks and corrects every line, and the lines that are checked become the
// training data: one small picture a line and the text written on it. Pure.
import { z } from "zod";
import { texJson } from "@/lib/exam/similar";
import { textHash } from "@/lib/slides/game-teams";

export const SOURCES = ["hw", "mark"] as const;
export type InkSource = (typeof SOURCES)[number];
export const SOURCE_NAME: Record<InkSource, string> = {
  hw: "Bài tập về nhà",
  mark: "Chấm bài viết tay",
};
/** Checked lines the first training needs (the plan agreed with the teacher). */
export const GOAL = 2000;

const place = z.number().int().min(0).max(1000);
export const LINE_STATES = ["new", "ok", "skip"] as const;
export type LineState = (typeof LINE_STATES)[number];
export const lineSchema = z.object({
  id: z.string().max(20),
  /** ymin, xmin, ymax, xmax as thousandths of the photo's height and width */
  box: z.tuple([place, place, place, place]),
  /** what is written, as it is written: words with formulas in $…$ */
  text: z.string().max(800),
  /** the line has a formula */
  math: z.boolean(),
  /** new: as Gemini read it; ok: the teacher agrees (perhaps after correcting); skip: not to learn from */
  state: z.enum(LINE_STATES),
  /** the teacher changed Gemini's text */
  fixed: z.boolean().optional(),
});
export type InkLine = z.infer<typeof lineSchema>;

export const inkSchema = z.object({
  src: z.enum(SOURCES),
  path: z.string().max(300),
  title: z.string().max(200),
  /** when Gemini read it */
  at: z.number(),
  /** the Gemini that read it */
  by: z.string().max(40),
  lines: z.array(lineSchema).max(80),
  /** what Gemini said about the photo as a whole: not a student's work, too dark… */
  note: z.string().max(400),
  /** read: asked only to read; grading: read in the same request that marked the work, so the
   * teacher's approval of the marks approves the lines still waiting; match: an older reading of
   * the whole answer laid over the lines found on the photo, each line taken only when the teacher
   * said it fits */
  via: z.enum(["read", "grading", "match"]).optional(),
});
export type InkPhoto = z.infer<typeof inkSchema>;

/** What the list shows about a photo without opening its file. */
export const sumSchema = z.object({
  n: z.number().int(),
  ok: z.number().int(),
  skip: z.number().int(),
  at: z.number(),
});
export type InkSum = z.infer<typeof sumSchema>;
export const indexSchema = z.record(z.string(), sumSchema);
export type InkIndex = z.infer<typeof indexSchema>;

/** A photo on the site that can be read. */
export interface InkItem {
  key: string;
  src: InkSource;
  path: string;
  /** the homework or marking it belongs to */
  title: string;
  /** "Câu 2" · "Trang 1" */
  sub: string;
  at: number;
}

/** The name of a photo's file: the same photo always gets the same one. */
export const keyOf = (src: InkSource, path: string): string =>
  `${src}-${textHash(path).toString(36)}${textHash(`${path}#`).toString(36)}`;
export const keySchema = z.string().regex(/^(hw|mark)-[0-9a-z]{2,16}$/);

export function sumOf(p: InkPhoto): InkSum {
  return {
    n: p.lines.length,
    ok: p.lines.filter((l) => l.state === "ok").length,
    skip: p.lines.filter((l) => l.state === "skip").length,
    at: p.at,
  };
}
export type Stage = "unread" | "waiting" | "done";
export const STAGE_NAME: Record<Stage, string> = {
  unread: "Chưa đọc",
  waiting: "Chờ duyệt",
  done: "Đã duyệt xong",
};
/** A photo that was read and has no line left to look at is done, even one with no lines at all. */
export const stageOf = (s: InkSum | undefined): Stage =>
  !s ? "unread" : s.ok + s.skip >= s.n ? "done" : "waiting";

export interface Totals {
  photos: number;
  read: number;
  done: number;
  lines: number;
  ok: number;
}
export function totals(items: readonly InkItem[], index: InkIndex): Totals {
  let read = 0;
  let done = 0;
  let lines = 0;
  let ok = 0;
  for (const i of items) {
    const s = index[i.key];
    if (!s) continue;
    read++;
    if (stageOf(s) === "done") done++;
    lines += s.n;
    ok += s.ok;
  }
  return { photos: items.length, read, done, lines, ok };
}

// ---------- what Gemini is asked ----------

export const READ_SYSTEM = `Bạn chép lại chữ viết tay của học sinh Việt Nam trên ảnh bài làm môn Toán, từng dòng một, để làm dữ liệu dạy máy đọc chữ viết tay.
Quy tắc:
- Mỗi dòng chữ viết tay là một mục, theo thứ tự từ trên xuống dưới, từ trái sang phải. Một dòng có hai cột thì tách thành hai mục.
- Chép ĐÚNG như học sinh viết, kể cả chỗ viết sai, sai chính tả, thiếu dấu. Không sửa, không thêm, không giải thích.
- Giữ đủ dấu tiếng Việt như trên ảnh.
- Công thức, biểu thức, kí hiệu toán viết bằng LaTeX đặt trong $...$, ví dụ: "Ta có $x^2-4=0 \\Rightarrow x=\\pm 2$".
- Phân số dạng \\frac{a}{b}, căn \\sqrt{}, giới hạn \\lim_{x \\to +\\infty}, vectơ \\overrightarrow{AB}, góc \\widehat{ABC}, song song \\parallel, vuông góc \\perp, thuộc \\in.
- Bỏ qua chữ in sẵn (đề bài in, tiêu đề in), chữ đã bị gạch bỏ, hình vẽ. Chữ viết tay ghi chú trên hình thì vẫn chép.
- Chỗ không đọc được thì ghi [?] ngay tại chỗ đó.
- box_2d là khung bao sát dòng chữ: [ymin, xmin, ymax, xmax], mỗi số từ 0 đến 1000 theo chiều cao và chiều rộng của ảnh.
- math là true khi dòng có công thức.
- Ảnh không phải bài làm viết tay, quá mờ hoặc trống thì trả lines rỗng và ghi lý do vào note.
Trả về đúng JSON: {"lines":[{"box_2d":[0,0,0,0],"text":"","math":false}],"note":""}`;

export const READ_PROMPT = "Chép lại từng dòng chữ viết tay trên ảnh này.";

const clampPlace = (v: unknown) => Math.max(0, Math.min(1000, Math.round(Number(v) || 0)));

type Raw = Omit<InkLine, "id">;
/** Rows as a model writes them ({box_2d|box, text|chu}) → lines; what cannot be used is left out. */
function rowsToLines(raw: readonly unknown[]): Raw[] {
  const lines: Raw[] = [];
  for (const x of raw) {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const b = (r["box_2d"] ?? r["box"]) as unknown;
    const said = r["text"] ?? r["chu"];
    const t = typeof said === "string" ? said.trim() : "";
    if (!Array.isArray(b) || b.length !== 4 || !t) continue;
    let [y0 = 0, x0 = 0, y1 = 0, x1 = 0] = b.map(clampPlace);
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y1 - y0 < 4 || x1 - x0 < 4) continue;
    lines.push({
      box: [y0, x0, y1, x1],
      text: t.slice(0, 800),
      math: r["math"] === true || /\$/.test(t),
      state: "new",
    });
  }
  return lines;
}
/** Reading order (the same row, middles within half a line, goes left to right), numbered. */
function ordered(lines: Raw[]): InkLine[] {
  const mid = (l: Raw) => (l.box[0] + l.box[2]) / 2;
  return [...lines]
    .sort((a, b) =>
      Math.abs(mid(a) - mid(b)) < (a.box[2] - a.box[0]) / 2 ? a.box[1] - b.box[1] : mid(a) - mid(b),
    )
    .slice(0, 80)
    .map((l, i) => ({ ...l, id: `l${i + 1}` }));
}
/** JSON as models write it, LaTeX backslashes and all; undefined when it cannot be read. */
const jsonOf = (text: string): unknown => texJson(text) ?? undefined;

/** Gemini's answer as lines in reading order; whatever cannot be used is left out. */
export function parseRead(text: string): { lines: InkLine[]; note: string } {
  const v = jsonOf(text);
  if (v === undefined) throw new Error("Gemini trả lời không đúng dạng, hãy đọc lại ảnh này.");
  const o = (Array.isArray(v) ? { lines: v } : v) as { lines?: unknown; note?: unknown } | null;
  return {
    lines: ordered(rowsToLines(Array.isArray(o?.lines) ? o.lines : [])),
    note: typeof o?.note === "string" ? o.note.slice(0, 400) : "",
  };
}

// ---------- lines read while marking ----------

/** Asked of the marking requests: the same request reads every line, so no request is added. */
export const linesAsk = (where: "trang" | "hinh", whose: string) =>
  `Ngoài ra trả về "dong" ${whose} để làm dữ liệu dạy máy đọc chữ (không ảnh hưởng tới điểm): chép NGUYÊN VĂN từng dòng chữ viết tay của học sinh, theo thứ tự từ trên xuống, kể cả chỗ viết sai; bỏ qua chữ in sẵn và chữ đã gạch bỏ; chỗ không đọc được ghi [?]. ` +
  `Mỗi dòng {"${where}":số ${where === "trang" ? "trang" : "hình"},"box":[ymin,xmin,ymax,xmax] thang 0-1000 theo ảnh, ôm sát dòng đó,"chu":"..."}. Riêng trong "chu", công thức viết bằng LaTeX đặt giữa hai dấu $, mỗi dấu \\ trong JSON viết thành \\\\. `;

/**
 * The lines of a reply's "dong", by photo: `trang` counted from 1 within what was sent, `from`
 * photos before this paper's first, `count` its photos. Lines on another paper's photo are left out.
 */
export function linesOf(dong: unknown, count: number, from = 0): Map<number, InkLine[]> {
  const by = new Map<number, Raw[]>();
  for (const x of Array.isArray(dong) ? dong : []) {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const n = Math.round(Number(r["trang"] ?? r["hinh"])) - 1 - from;
    if (!Number.isInteger(n) || n < 0 || n >= count) continue;
    const [line] = rowsToLines([r]);
    if (line) by.set(n, [...(by.get(n) ?? []), line]);
  }
  return new Map([...by].map(([n, l]) => [n, ordered(l)]));
}
/** The "dong" of a reply to one paper. */
export const dongOf = (text: string): unknown => ((jsonOf(text) ?? {}) as { dong?: unknown }).dong;

/**
 * What a marking request read on a photo, as it is kept: a photo whose lines the teacher has already
 * looked at keeps them (null: nothing to write).
 */
export function fromGrading(
  had: InkPhoto | null,
  base: Pick<InkPhoto, "src" | "path" | "title" | "by">,
  lines: InkLine[],
  at: number,
): InkPhoto | null {
  if (!lines.length) return null;
  if (had?.lines.some((l) => l.state !== "new")) return null;
  return { ...base, at, lines, note: "", via: "grading" };
}
/** The teacher approved the marks: the lines read while marking that still wait are taken. */
export function approveGraded(p: InkPhoto): InkPhoto | null {
  if (p.via !== "grading" || !p.lines.some((l) => l.state === "new")) return null;
  return approveRest(p);
}

/** The teacher edits a line: a changed text is marked as corrected. */
export function editLine(p: InkPhoto, id: string, patch: Partial<InkLine>): InkPhoto {
  return {
    ...p,
    lines: p.lines.map((l) => {
      if (l.id !== id) return l;
      const next = { ...l, ...patch };
      if (patch.text !== undefined && patch.text !== l.text) {
        next.math = /\$/.test(next.text);
        next.fixed = true;
      }
      return next;
    }),
  };
}
/** Every line still waiting is taken as it stands. */
export const approveRest = (p: InkPhoto): InkPhoto => ({
  ...p,
  lines: p.lines.map((l) => (l.state === "new" ? { ...l, state: "ok" as const } : l)),
});

// ---------- older readings, from before lines were kept ----------

/** The 150 words the marking asked for at most: a reading this long may have been cut short. */
const CUT_AT = 140;
/**
 * What the AI copied of a whole answer while marking it (one text, no places), laid over the lines
 * found on the photo: only when there is one written line for each line found, in the same order.
 * A guess all the same (printed words on the photo, a line the AI left out, a line split in two):
 * every line comes back waiting, for the teacher to say whether it fits. null: nothing to lay.
 */
export function matchRead(read: string, found: readonly InkLine["box"][]): InkLine[] | null {
  const said = read
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (said.length < 2 || said.length > 40) return null;
  if (read.split(/\s+/).filter(Boolean).length >= CUT_AT) return null;
  // the pieces of one row of writing are one line here
  const rows: InkLine["box"][] = [];
  for (const b of found) {
    const last = rows[rows.length - 1];
    if (last && last[0] === b[0] && last[2] === b[2]) {
      last[1] = Math.min(last[1], b[1]);
      last[3] = Math.max(last[3], b[3]);
    } else rows.push([...b]);
  }
  if (rows.length !== said.length) return null;
  return rows.map((box, i) => ({
    id: `l${i + 1}`,
    box,
    text: said[i]!.slice(0, 800),
    math: /\$/.test(said[i]!),
    state: "new" as const,
  }));
}
/** How much of the older marking could become lines: answers read, copied line by line, on one photo. */
export interface OldReads {
  answers: number;
  byLine: number;
  onePhoto: number;
  lines: number;
}
export function oldReads(items: readonly { read: string; photos: number }[]): OldReads {
  const out: OldReads = { answers: 0, byLine: 0, onePhoto: 0, lines: 0 };
  for (const i of items) {
    if (!i.read.trim()) continue;
    out.answers++;
    const n = i.read.split(/\n+/).filter((t) => t.trim()).length;
    if (n < 2 || i.read.split(/\s+/).filter(Boolean).length >= CUT_AT) continue;
    out.byLine++;
    if (i.photos !== 1) continue;
    out.onePhoto++;
    out.lines += n;
  }
  return out;
}
/** The lines the teacher said fit, as a photo to keep; null when none did. */
export function fromMatch(
  base: Pick<InkPhoto, "src" | "path" | "title" | "by">,
  lines: readonly InkLine[],
  fits: ReadonlySet<string>,
  at: number,
): InkPhoto | null {
  const kept = lines
    .filter((l) => fits.has(l.id))
    .map((l) => ({ ...l, state: "ok" as const, math: /\$/.test(l.text) }));
  return kept.length ? { ...base, at, lines: kept, note: "", via: "match" } : null;
}

// ---------- the training data ----------

/** A line's box on the photo in pixels, with a little room around it (the room stays on the photo). */
export function cropOf(box: InkLine["box"], w: number, h: number) {
  const [y0, x0, y1, x1] = box;
  const pad = Math.max(4, ((y1 - y0) * h) / 1000 / 8);
  const left = Math.max(0, Math.floor((x0 * w) / 1000 - pad));
  const top = Math.max(0, Math.floor((y0 * h) / 1000 - pad));
  const right = Math.min(w, Math.ceil((x1 * w) / 1000 + pad));
  const bottom = Math.min(h, Math.ceil((y1 * h) / 1000 + pad));
  return { x: left, y: top, w: Math.max(1, right - left), h: Math.max(1, bottom - top) };
}

/** One row of labels.jsonl. */
export interface LabelRow {
  image: string;
  text: string;
  math: boolean;
  src: InkSource;
  fixed: boolean;
}
export const labelFile = (key: string, line: InkLine) => `lines/${key}-${line.id}.png`;
export function labelsOf(key: string, p: InkPhoto): LabelRow[] {
  return p.lines
    .filter((l) => l.state === "ok" && l.text.trim())
    .map((l) => ({
      image: labelFile(key, l),
      text: l.text.trim(),
      math: l.math,
      src: p.src,
      fixed: !!l.fixed,
    }));
}

export const README = `Dữ liệu dạy máy đọc chữ viết tay – Lớp Học Số

lines/      mỗi tệp là ảnh một dòng chữ viết tay, cắt từ ảnh bài làm của học sinh
labels.jsonl  mỗi dòng: {"image": tệp ảnh, "text": chữ trên dòng đó (công thức trong $...$),
              "math": dòng có công thức, "src": hw = bài tập về nhà, mark = chấm bài viết tay,
              "fixed": giáo viên đã sửa chữ Gemini đọc}

Chỉ có những dòng giáo viên đã duyệt. Đây là ảnh bài làm của học sinh: giữ riêng tư,
khi đưa lên Kaggle, Colab hay Hugging Face thì để ở chế độ riêng tư (private).
`;

// ---------- photos turned upright after they were read ----------

/** A line's box on the photo after the photo is turned `quarters` times clockwise. */
export function turnBox(box: InkLine["box"], quarters: number): InkLine["box"] {
  let b = box;
  for (let n = ((quarters % 4) + 4) % 4; n > 0; n--) {
    const [y0, x0, y1, x1] = b;
    b = [x0, 1000 - y1, x1, 1000 - y0];
  }
  return b;
}
/**
 * The lines of a photo, kept for its turned copy: every box turned with it. A line that stood on its
 * end on the old photo (w × h) could not be read in its little picture, so an approval it got
 * without the teacher changing its text is taken back: it waits to be looked at again.
 */
export function turnInk(
  p: InkPhoto,
  quarters: number,
  path: string,
  size?: { w: number; h: number },
): InkPhoto {
  return {
    ...p,
    path,
    lines: p.lines.map((l) => ({
      ...l,
      box: turnBox(l.box, quarters),
      ...(size && l.state === "ok" && !l.fixed && onEnd(l.box, size.w, size.h)
        ? { state: "new" as const }
        : {}),
    })),
  };
}
/** A line standing on its end (the photo was taken sideways): not to learn from as it is. */
export function onEnd(box: InkLine["box"], w: number, h: number): boolean {
  const bw = ((box[3] - box[1]) * w) / 1000;
  const bh = ((box[2] - box[0]) * h) / 1000;
  return bh > bw * 1.5;
}

/** How alike two small grey pictures are (the same size): 1 the same, 0 unrelated. */
export function likeness(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i]!;
    mb += b[i]!;
  }
  ma /= n;
  mb /= n;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i]! - ma;
    const y = b[i]! - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}
/**
 * Which turn of an older photo gives the photo now (index = quarters clockwise), only when one
 * turn is plainly the one: alike enough, and well ahead of the next best. null: not sure.
 */
export function pickTurn(scores: readonly number[]): number | null {
  const order = scores.map((s, k) => [s, k] as const).sort((x, y) => y[0] - x[0]);
  const [best, next] = order;
  if (!best || best[0] < 0.8) return null;
  if (next && best[0] - next[0] < 0.15) return null;
  return best[1];
}
