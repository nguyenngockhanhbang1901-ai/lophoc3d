// "Chấm điểm & trả bài" (paper tests marked in class, scanned to one PDF): the pure parts —
// each student's QR code text, splitting the PDF's pages into papers, reading the mark the
// teacher typed on a paper, and guessing which pages start a paper when there is no QR code.

/** QR text on a student's label: a fixed prefix and the student's id (uppercase hex, no dashes). */
const QR_PREFIX = "LHS1.";

export function studentQrText(studentId: string): string {
  return QR_PREFIX + studentId.replace(/-/g, "").toUpperCase();
}

/** The student id in a label's QR text, or null for any other code. */
export function parseStudentQr(text: string): string | null {
  const m = /^LHS1\.([0-9A-F]{32})$/i.exec(text.trim());
  if (!m) return null;
  const h = m[1]!.toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** One student's paper: pages `start` … `start + count − 1` (0-based) of the PDF. */
export interface PageGroup {
  start: number;
  count: number;
}

/**
 * Pages → papers: a paper starts at every page marked as a first page and runs until the next
 * one. Pages before the first marked page (a cover, a blank) belong to no paper.
 */
export function groupPages(firsts: readonly boolean[]): PageGroup[] {
  const out: PageGroup[] = [];
  firsts.forEach((f, i) => {
    if (f) out.push({ start: i, count: 1 });
    else if (out.length) out[out.length - 1]!.count += 1;
  });
  return out;
}

/** A mark 0–10 written the Vietnamese way (8,5 / 8.5 / 10 / 7,25), as a number, or null. */
const MARK = /(?:^|[^\p{L}\d.,])(10(?:[.,]0{1,2})?|\d(?:[.,]\d{1,2})?)(?![\d])(?![.,]\d)/gu;

export function marksIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(MARK)) {
    const v = Number(m[1]!.replace(",", "."));
    if (Number.isFinite(v) && v >= 0 && v <= 10) out.push(v);
  }
  return out;
}

/**
 * The mark the teacher typed on a paper. `added` is what was typed onto the PDF (text boxes,
 * form fields: annotations); `printed` is the page's own text layer (a scanned page usually has
 * none, but a scanner app's recognised text might). A single mark among what was typed wins;
 * otherwise a single mark in the page text; several different marks, or none, are left for the
 * teacher (sure = false).
 */
const STANDALONE = /^(?:diem\s*[:=]?\s*)?(?:10(?:[.,]0{1,2})?|\d(?:[.,]\d{1,2})?)\s*(?:d|diem)?$/i;
const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").trim();

export function typedMark(
  added: readonly string[],
  printed: readonly string[],
): { score: number | null; sure: boolean } {
  // the page's own text counts only where a piece of it is just a mark ("8,5", "Điểm: 8,5"), so
  // a scanner app's recognised "Câu 1" is not taken for a mark
  const alone = printed.filter((t) => STANDALONE.test(plain(t)));
  for (const texts of [added, alone]) {
    const found = [...new Set(texts.flatMap(marksIn))];
    if (found.length === 1) return { score: found[0]!, sure: true };
    if (found.length > 1) return { score: null, sure: false };
  }
  return { score: null, sure: false };
}

/**
 * Pages that look like the first page of a paper when the papers carry no QR code: the top of
 * every page (a few rows of grey levels, `top`) is compared with the top of page 1, which is a
 * first page; pages whose top looks like it (the printed "Trường / Lớp / Họ tên" lines of the
 * test paper) start a paper, the rest (sheets written on to continue) follow the one before.
 */
export function guessFirstPages(tops: readonly (readonly number[])[], threshold = 0.6): boolean[] {
  if (!tops.length) return [];
  const ref = tops[0]!;
  return tops.map((t, i) => i === 0 || correlation(ref, t) >= threshold);
}

/**
 * First pages from the marks the teacher typed: the score goes on a paper's first page only, so
 * when at least two pages carry a typed mark, every page with one starts a paper and pages
 * without one (sheets written on to continue) follow the one before; page 1 always starts one.
 * Null when there are too few marks to go by (then guessFirstPages decides).
 */
export function firstPagesFromMarks(hasMark: readonly boolean[]): boolean[] | null {
  if (hasMark.filter(Boolean).length < 2) return null;
  return hasMark.map((m, i) => i === 0 || m);
}

/** Pearson correlation of two equally long series (0 when either is flat). */
export function correlation(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i]!;
    mb += b[i]!;
  }
  ma /= n;
  mb /= n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i]! - ma;
    const db = b[i]! - mb;
    sab += da * db;
    saa += da * da;
    sbb += db * db;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}

/**
 * Who each paper belongs to. With QR codes: the student whose code is on the paper (a paper
 * without one, or a student found twice, is left for the teacher). Without any QR code: the
 * class list in its order (ABC by given name), paper 1 → student 1 and so on.
 */
export function assignPapers(
  groups: readonly PageGroup[],
  qrOfGroup: readonly (string | null)[],
  roster: readonly string[],
): (string | null)[] {
  const anyQr = qrOfGroup.some((q) => q !== null);
  if (!anyQr) return groups.map((_, i) => roster[i] ?? null);
  const seen = new Map<string, number>();
  for (const q of qrOfGroup) if (q) seen.set(q, (seen.get(q) ?? 0) + 1);
  return qrOfGroup.map((q) => (q && roster.includes(q) && seen.get(q) === 1 ? q : null));
}

/** Storage path of one student's paper. */
export function paperPath(ownerId: string, testId: string, studentId: string): string {
  return `${ownerId}/${testId}/${studentId}.pdf`;
}

/** Where the paper as first sent is kept once it has been corrected on the web. */
export const firstCopy = (path: string) => path.replace(/\.pdf$/, "-goc.pdf");

/** Run `fn` over `items` with at most `width` calls at a time (results in order). */
export async function inParallel<T, R>(
  items: readonly T[],
  width: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, worker));
  return out;
}
