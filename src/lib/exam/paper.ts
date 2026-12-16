// Thi trên giấy: one printed exam per student with a small answer card at the top of page 1.
// The card's geometry (in millimetres) is worked out here once and used both to draw it for
// printing and to read it back from a phone camera, so the two can never disagree.
//
// Card: four solid black squares at its corners (the scanner finds the card by them), a QR code
// naming the sheet, the student's name and sheet code, then only the parts the exam has:
//   Phần I   (mcq)   one row per question: A B C D
//   Phần II  (tf)    one block per question: rows a–d, columns Đ S
//   Phần III (short) one block per question: 4 columns; "-" (first column only), "," (others),
//                    then 0–9, like the national exam's answer sheet
import type { StudentAnswer } from "./grading";
import type { QuestionKind } from "./questions";

/** Card size and spacing, mm. */
export const CARD = {
  width: 186,
  /** corner squares: side, and their distance from the card edge */
  fiducial: 5,
  /** QR code side */
  qr: 24,
  margin: 8,
  bubble: 3.4,
  pitch: 4.8,
  /** smaller bubbles, closer together, for the digit columns of Phần III */
  shortBubble: 3.1,
  shortPitch: 4.1,
  titleHeight: 4.8,
  gap: 2.4,
} as const;

export type BubbleValue =
  | { kind: "mcq"; choice: number }
  | { kind: "tf"; statement: number; value: boolean }
  | { kind: "short"; column: number; symbol: string };

export interface Bubble {
  /** index of the question in the exam (0-based, the order printed) */
  item: number;
  value: BubbleValue;
  /** centre, mm from the card's top-left corner */
  x: number;
  y: number;
  r: number;
  /** printed inside the bubble, light grey */
  label: string;
}

export interface CardText {
  x: number;
  y: number;
  text: string;
  size: number;
  bold?: boolean;
  anchor?: "start" | "middle" | "end";
}

export interface CardLayout {
  width: number;
  height: number;
  /** centres of the corner squares: top-left, top-right, bottom-right, bottom-left */
  fiducials: [number, number][];
  qr: { x: number; y: number; size: number };
  /**
   * where the name / class / code lines go (x, first baseline); `compact`: two lines across the
   * card above the QR code (name, class and code on the first, the instruction on the second)
   * instead of four lines beside it
   */
  header: { x: number; y: number; compact?: boolean };
  bubbles: Bubble[];
  texts: CardText[];
}

export const SHORT_COLUMNS = 4;
const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
/** symbols of one Phần III column, top to bottom */
export function shortSymbols(column: number): string[] {
  return [column === 0 ? "-" : ",", ...DIGITS];
}

export const PART_TITLE: Record<QuestionKind, string> = {
  mcq: "PHẦN I. Trắc nghiệm nhiều lựa chọn",
  tf: "PHẦN II. Trắc nghiệm đúng sai",
  short: "PHẦN III. Trả lời ngắn",
};

/** One part of the card drawn at (0, 0): moved into place afterwards. */
interface PartBox {
  w: number;
  h: number;
  bubbles: Bubble[];
  texts: CardText[];
}

const PART_SIZE = 3.2;

/** Phần I: columns of A B C D rows, balanced (at least 5 rows a column, at most 10). */
function mcqPart(items: number[], inner: number): PartBox {
  const bubbles: Bubble[] = [];
  const texts: CardText[] = [{ x: 0, y: 3.6, text: PART_TITLE.mcq, size: PART_SIZE, bold: true }];
  const labelW = 7;
  const colW = labelW + 4 * CARD.pitch + 4;
  const perBand = Math.max(1, Math.floor((inner + 4) / colW));
  const target = Math.min(10, Math.max(5, Math.ceil(items.length / perBand)));
  const cols = Math.ceil(items.length / target);
  const rows = Math.ceil(items.length / cols);
  let y = CARD.titleHeight;
  let w = 0;
  for (let band = 0; band * perBand < cols; band++) {
    const bandCols = Math.min(perBand, cols - band * perBand);
    for (let c = 0; c < bandCols; c++)
      ["A", "B", "C", "D"].forEach((l, j) =>
        texts.push({
          x: c * colW + labelW + j * CARD.pitch + CARD.pitch / 2,
          y: y + 3,
          text: l,
          size: 2.8,
          bold: true,
          anchor: "middle",
        }),
      );
    y += 4.2;
    let bandRows = 0;
    for (let c = 0; c < bandCols; c++) {
      const col = band * perBand + c;
      for (let r = 0; r < rows; r++) {
        const item = items[col * rows + r];
        if (item === undefined) break;
        bandRows = Math.max(bandRows, r + 1);
        const x0 = c * colW;
        const cy = y + r * CARD.pitch + CARD.pitch / 2;
        texts.push({
          x: x0 + labelW - 1.5,
          y: cy + 1,
          text: `${item + 1}`,
          size: 2.8,
          bold: true,
          anchor: "end",
        });
        for (let j = 0; j < 4; j++)
          bubbles.push({
            item,
            value: { kind: "mcq", choice: j },
            x: x0 + labelW + j * CARD.pitch + CARD.pitch / 2,
            y: cy,
            r: CARD.bubble / 2,
            label: "ABCD"[j]!,
          });
      }
    }
    w = Math.max(w, bandCols * colW - 4);
    y += bandRows * CARD.pitch + (band * perBand + bandCols < cols ? CARD.gap : 0);
  }
  return { w: Math.max(w, 58), h: y, bubbles, texts };
}

/** Phần II: one block per question, rows a–d, columns Đ S. */
function tfPart(items: number[], inner: number): PartBox {
  const bubbles: Bubble[] = [];
  const texts: CardText[] = [{ x: 0, y: 3.6, text: PART_TITLE.tf, size: PART_SIZE, bold: true }];
  const labelW = 4;
  const blockW = labelW + 2 * CARD.pitch + 6;
  const perBand = Math.max(1, Math.floor((inner + 6) / blockW));
  const blockH = 7 + 4 * CARD.pitch;
  let y = CARD.titleHeight;
  let w = 0;
  for (let start = 0; start < items.length; start += perBand) {
    const band = items.slice(start, start + perBand);
    band.forEach((item, b) => {
      const x0 = b * blockW;
      texts.push({ x: x0, y: y + 3, text: `Câu ${item + 1}`, size: 2.8, bold: true });
      ["Đ", "S"].forEach((l, j) =>
        texts.push({
          x: x0 + labelW + j * CARD.pitch + CARD.pitch / 2,
          y: y + 6.4,
          text: l,
          size: 2.6,
          bold: true,
          anchor: "middle",
        }),
      );
      for (let s = 0; s < 4; s++) {
        const cy = y + 7 + s * CARD.pitch + CARD.pitch / 2;
        texts.push({ x: x0, y: cy + 1, text: "abcd"[s]!, size: 2.8 });
        for (let j = 0; j < 2; j++)
          bubbles.push({
            item,
            value: { kind: "tf", statement: s, value: j === 0 },
            x: x0 + labelW + j * CARD.pitch + CARD.pitch / 2,
            y: cy,
            r: CARD.bubble / 2,
            label: j === 0 ? "Đ" : "S",
          });
      }
    });
    w = Math.max(w, band.length * blockW - 6);
    y += blockH + (start + perBand < items.length ? CARD.gap : 0);
  }
  return { w: Math.max(w, 52), h: y, bubbles, texts };
}

/** Phần III: one block per question, 4 columns of "-"/"," and 0–9. */
function shortPart(items: number[], inner: number): PartBox {
  const bubbles: Bubble[] = [];
  const texts: CardText[] = [{ x: 0, y: 3.6, text: PART_TITLE.short, size: PART_SIZE, bold: true }];
  const blockW = SHORT_COLUMNS * CARD.shortPitch + 7;
  const perBand = Math.max(1, Math.floor((inner + 7) / blockW));
  const rows = shortSymbols(0).length;
  const blockH = 5 + rows * CARD.shortPitch;
  let y = CARD.titleHeight;
  let w = 0;
  for (let start = 0; start < items.length; start += perBand) {
    const band = items.slice(start, start + perBand);
    band.forEach((item, b) => {
      const x0 = b * blockW;
      texts.push({ x: x0, y: y + 3, text: `Câu ${item + 1}`, size: 2.8, bold: true });
      for (let c = 0; c < SHORT_COLUMNS; c++)
        shortSymbols(c).forEach((symbol, r) =>
          bubbles.push({
            item,
            value: { kind: "short", column: c, symbol },
            x: x0 + 1 + c * CARD.shortPitch + CARD.shortPitch / 2,
            y: y + 5 + r * CARD.shortPitch + CARD.shortPitch / 2,
            r: CARD.shortBubble / 2,
            label: symbol,
          }),
        );
    });
    w = Math.max(w, band.length * blockW - 7);
    y += blockH + (start + perBand < items.length ? CARD.gap : 0);
  }
  return { w: Math.max(w, 40), h: y, bubbles, texts };
}

/**
 * The card for an exam whose questions have these kinds, in printed order (Phần I, II, III),
 * as small as it can be: two name lines across the top, then the QR code with the parts packed
 * beside it and below it, side by side wherever they fit (each part laid out for the width left
 * in its row). Parts the exam does not have take no room at all. Sheets printed with earlier
 * layouts are read with those (printedCardLayouts): a change here must freeze this one first.
 */
export function cardLayout(kinds: readonly QuestionKind[]): CardLayout {
  const W = CARD.width;
  const left = CARD.margin;
  const inner = W - 2 * CARD.margin;
  const top = CARD.fiducial + 1.5;
  const qrY = top + 9.5;
  const qr = { x: left, y: qrY, size: CARD.qr };
  const indices = (k: QuestionKind) => kinds.flatMap((kind, i) => (kind === k ? [i] : []));
  const builders: ((width: number) => PartBox)[] = [];
  const mcq = indices("mcq");
  const tf = indices("tf");
  const short = indices("short");
  if (mcq.length) builders.push((w) => mcqPart(mcq, w));
  if (tf.length) builders.push((w) => tfPart(tf, w));
  if (short.length) builders.push((w) => shortPart(short, w));

  const bubbles: Bubble[] = [];
  const texts: CardText[] = [];
  const sideGap = 8;
  /** a row level with the QR code starts to its right (8 mm away: its quiet zone and more) */
  const rowStart = (y: number) => (y < qrY + CARD.qr + CARD.gap ? CARD.qr + sideGap : 0);
  let y = qrY;
  let x = rowStart(y);
  let rowH = 0;
  for (const build of builders) {
    const room = inner - x - (x > rowStart(y) ? sideGap : 0);
    let part = build(room);
    if (x > rowStart(y) && part.w > room) {
      y += rowH + CARD.gap;
      x = rowStart(y);
      rowH = 0;
      part = build(inner - x);
    }
    const px = left + x + (x > rowStart(y) ? sideGap : 0);
    for (const b of part.bubbles) bubbles.push({ ...b, x: b.x + px, y: b.y + y });
    for (const t of part.texts) texts.push({ ...t, x: t.x + px, y: t.y + y });
    x = px - left + part.w;
    rowH = Math.max(rowH, part.h);
  }
  y += rowH;

  const height = Math.max(y, qrY + CARD.qr) + CARD.gap + CARD.fiducial + 1;
  const f = CARD.fiducial / 2;
  return {
    width: W,
    height,
    fiducials: [
      [f, f],
      [W - f, f],
      [W - f, height - f],
      [f, height - f],
    ],
    qr,
    header: { x: left, y: top + 3.2, compact: true },
    bubbles,
    texts,
  };
}

// ---------- printing the questions ----------

/**
 * About how many characters wide an option prints: a formula counts its visible symbols
 * (\\frac, \\perp… are one symbol each), text counts as written.
 */
export function printedLength(t: string): number {
  if (t.includes("$$") || t.includes("\n")) return 999;
  return t
    .replace(/\$([^$]*)\$/g, (_, tex: string) =>
      "x".repeat(tex.replace(/\\[a-zA-Z]+/g, "x").replace(/[{}^_ ]/g, "").length),
    )
    .trim().length;
}

/**
 * Options (or đúng/sai statements) per line, like a printed exam: 4 when all are short, else 2,
 * else one each. `share` is the part of the line's width they have (0.6 beside a figure), and
 * statements never go 4 a line.
 */
export function optionColumns(
  options: string[],
  pictures: boolean,
  share = 1,
  kind: "mcq" | "tf" = "mcq",
): 1 | 2 | 4 {
  const longest = Math.max(...options.map(printedLength));
  if (pictures) return 2;
  if (kind === "mcq" && longest <= 15 * share) return 4;
  if (longest <= 40 * share) return 2;
  return 1;
}

// ---------- reading a card back ----------

export type SheetIssue = { item: number; text: string };

/**
 * The answers marked on a card: `filled[i]` says whether bubble i of cardLayout(kinds).bubbles
 * is filled in. A question with two answers marked where one is allowed gets no answer and an
 * issue, so the teacher can look at it before saving.
 */
export function answersFromMarks(
  kinds: readonly QuestionKind[],
  bubbles: readonly Bubble[],
  filled: readonly boolean[],
): { answers: (StudentAnswer | null)[]; issues: SheetIssue[] } {
  const issues: SheetIssue[] = [];
  const marked = (item: number) => bubbles.filter((b, i) => b.item === item && filled[i]);
  const answers = kinds.map((kind, item): StudentAnswer | null => {
    const on = marked(item);
    if (kind === "mcq") {
      if (on.length > 1) {
        issues.push({ item, text: "tô nhiều hơn một đáp án" });
        return null;
      }
      const v = on[0]?.value;
      return v && v.kind === "mcq" ? { kind: "mcq", choice: v.choice } : null;
    }
    if (kind === "tf") {
      const choices = [0, 1, 2, 3].map((s): boolean | null => {
        const vals = on.flatMap((b) =>
          b.value.kind === "tf" && b.value.statement === s ? [b.value.value] : [],
        );
        if (vals.length > 1) {
          issues.push({ item, text: `ý ${"abcd"[s]} tô cả Đ và S` });
          return null;
        }
        return vals[0] ?? null;
      });
      return choices.some((c) => c !== null) ? { kind: "tf", choices } : null;
    }
    // short: the symbols of each column, left to right; empty columns are skipped
    // (a blank column between filled ones is read as skipped, but the teacher checks it)
    let text = "";
    let gap = false;
    let skipped = false;
    for (let c = 0; c < SHORT_COLUMNS; c++) {
      const syms = on.flatMap((b) =>
        b.value.kind === "short" && b.value.column === c ? [b.value.symbol] : [],
      );
      if (syms.length > 1) {
        issues.push({ item, text: `cột ${c + 1} tô nhiều ô` });
        return null;
      }
      if (syms[0] !== undefined && gap) skipped = true;
      if (syms[0] === undefined && text) gap = true;
      text += syms[0] ?? "";
    }
    if (skipped) issues.push({ item, text: `bỏ trống cột ở giữa, đọc là "${text}"` });
    return text ? { kind: "short", text } : null;
  });
  return { answers, issues };
}

/** Which bubbles an answer fills (the reverse of answersFromMarks, for showing a saved sheet). */
export function marksFromAnswers(
  bubbles: readonly Bubble[],
  answers: readonly (StudentAnswer | null)[],
): boolean[] {
  return bubbles.map((b) => {
    const a = answers[b.item];
    if (!a) return false;
    const v = b.value;
    if (v.kind === "mcq" && a.kind === "mcq") return a.choice === v.choice;
    if (v.kind === "tf" && a.kind === "tf") return a.choices[v.statement] === v.value;
    if (v.kind === "short" && a.kind === "short") {
      // symbols are written into columns from the left
      return a.text[v.column] === v.symbol;
    }
    return false;
  });
}

/** Whether a Phần III answer can be written on the card (one symbol a column, from the left). */
export function shortTextFits(text: string): boolean {
  return text.length <= SHORT_COLUMNS && [...text].every((ch, c) => shortSymbols(c).includes(ch));
}

/**
 * The marks with one question's bubbles set to the teacher's answer (null = left blank), the
 * other questions untouched: the scanner's "Sửa câu" writes through this, so what is saved is
 * still read from the marks like any scan.
 */
export function withItemAnswer(
  bubbles: readonly Bubble[],
  marks: readonly boolean[],
  item: number,
  answer: StudentAnswer | null,
): boolean[] {
  const answers: (StudentAnswer | null)[] = [];
  answers[item] = answer;
  const fresh = marksFromAnswers(bubbles, answers);
  return marks.map((m, i) => (bubbles[i]!.item === item ? fresh[i]! : m));
}

// ---------- sheet codes ----------

/**
 * What the QR code of a sheet says: "LH1." + sheet id (hex, no dashes) + "." + signature, all in
 * capitals so it fits a small QR code (version 2, alphanumeric) that a phone reads from afar.
 */
export const QR_PREFIX = "LH1.";

export function qrText(sheetId: string, signature: string): string {
  return `${QR_PREFIX}${sheetId.replace(/-/g, "")}.${signature}`.toUpperCase();
}

/** The sheet id and signature of a scanned QR text, or null when it is not one of ours. */
export function parseQrText(text: string): { sheetId: string; signature: string } | null {
  const m = /^lh1\.([0-9a-f]{32})\.([0-9a-f]{10})$/.exec(text.trim().toLowerCase());
  if (!m) return null;
  const h = m[1]!;
  return {
    sheetId: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`,
    signature: m[2]!,
  };
}

/** Pictures print 20–30 % bigger on sheets drawn from this moment (14/12/2026); sheets drawn
 * before keep the sizes they were first printed with, so a reprint looks the same. */
export const BIGGER_PICTURES_FROM = "2026-12-14T02:00:00Z";

/** The picture sizes a sheet prints with: "v1" = the original (smaller) ones. */
export function pictureSizes(createdAt: string | null | undefined): "v1" | "v2" {
  return createdAt && Date.parse(createdAt) < Date.parse(BIGGER_PICTURES_FROM) ? "v1" : "v2";
}
