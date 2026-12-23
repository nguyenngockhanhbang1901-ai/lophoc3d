// Finds "Câu 1", "Câu 2"… in the words of a PDF and says which part of which page each question
// takes, so its picture can be cut out: formulas and figures come along as they are. Pure.

export interface PdfWord {
  text: string;
  x: number;
  /** top of the letters, from the top of the page */
  y: number;
  w: number;
  h: number;
}
export interface PdfPageWords {
  w: number;
  h: number;
  words: PdfWord[];
}
export interface Region {
  page: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface PdfQuestion {
  number: number;
  /** 1, 2, 3… : the numbering started again (Phần II, Phần III) */
  part: number;
  regions: Region[];
  solution: Region[];
}

interface Line {
  text: string;
  y: number;
  h: number;
}

const QUESTION = /^\s*(?:câu|bài)\s*(?:hỏi\s*)?(\d{1,3})\s*(?:[.:)–\-(]|\s|$)/i;
const PART = /^\s*(?:phần|phan)\s+(?:[ivx]+|\d)\b/i;
const SOLUTION = /^\s*(?:lời giải|hướng dẫn giải|giải|đáp án)\s*(?:chi tiết)?\s*[.:]?/i;
const KEY_PAGE = /^\s*(?:bảng\s+)?(?:đáp án|hướng dẫn (?:giải|chấm)|lời giải chi tiết)/i;
const FOOT = /^\s*(?:trang\s*\d+|mã đề|\d+\s*\/\s*\d+|-+\s*(?:hết|het)\s*-+|\d{1,2}\s*$)/i;

function linesOf(words: PdfWord[]): Line[] {
  const sorted = [...words].filter((w) => w.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: PdfWord[][] = [];
  for (const w of sorted) {
    const row = rows[rows.length - 1];
    const mid = w.y + w.h / 2;
    const r = row?.[0];
    if (r && mid < r.y + r.h && mid > r.y) row.push(w);
    else rows.push([w]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    let end = -1;
    for (const w of row) {
      text += end >= 0 && w.x - end > w.h * 0.15 ? ` ${w.text}` : w.text;
      end = w.x + w.w;
    }
    return {
      text: text.normalize("NFC").replace(/\s+/g, " ").trim(),
      y: Math.min(...row.map((w) => w.y)),
      h: Math.max(...row.map((w) => w.h)),
    };
  });
}

/** Two columns: questions start in the right half too and hardly anything crosses the middle. */
function columnsOf(p: PdfPageWords): { x0: number; x1: number; lines: Line[] }[] {
  const mid = p.w / 2;
  const right = p.words.filter((w) => w.x >= mid - 2);
  const left = p.words.filter((w) => w.x < mid - 2);
  const crossing = left.filter((w) => w.x + w.w > mid + p.w * 0.03).length;
  const rightLines = linesOf(right);
  const starts = rightLines.some((l) => QUESTION.test(l.text));
  const leftLines = linesOf(left);
  if (starts && crossing <= Math.max(2, leftLines.length * 0.15))
    return [
      { x0: 0, x1: mid, lines: leftLines },
      { x0: mid, x1: p.w, lines: rightLines },
    ];
  return [{ x0: 0, x1: p.w, lines: linesOf(p.words) }];
}

export function splitPdfWords(pages: PdfPageWords[]): PdfQuestion[] {
  const out: PdfQuestion[] = [];
  let current: PdfQuestion | null = null;
  let into: "regions" | "solution" = "regions";
  let part = 1;
  let over = false;
  pages.forEach((p, page) => {
    for (const col of columnsOf(p)) {
      if (over) return;
      const body = col.lines.filter(
        (l) => !((l.y < p.h * 0.05 || l.y > p.h * 0.92) && FOOT.test(l.text)),
      );
      if (!body.length) continue;
      // running heads and page numbers stay out of the pictures
      const foot = col.lines.find((l) => l.y > p.h * 0.92 && FOOT.test(l.text));
      const bottom = foot ? foot.y - 2 : p.h * 0.985;
      let from: number | null = current ? Math.max(0, body[0]!.y - body[0]!.h * 0.6) : null;
      const close = (y: number) => {
        if (current && from !== null && y - from > 6)
          current[into].push({ page, x0: col.x0, x1: col.x1, y0: from, y1: y });
        from = null;
      };
      for (const [i, l] of body.entries()) {
        const top = l.y - l.h * 0.05;
        const m = QUESTION.exec(l.text);
        const n = m ? Number(m[1]) : 0;
        if (PART.test(l.text) && l.text.length < 400) {
          close(top);
          current = null;
        } else if (
          out.length > 0 &&
          KEY_PAGE.test(l.text) &&
          isHeading(l.text, body[i + 1]?.text)
        ) {
          close(top);
          current = null;
          over = true;
          break;
        } else if (m && startsQuestion(n, current ?? out[out.length - 1] ?? null)) {
          close(top);
          const last = out[out.length - 1];
          if (last && n <= last.number) part++;
          current = { number: n, part, regions: [], solution: [] };
          out.push(current);
          into = "regions";
          from = top;
        } else if (current && into === "regions" && SOLUTION.test(l.text) && l.text.length < 90) {
          close(top);
          into = "solution";
          from = top;
        }
      }
      close(bottom);
    }
  });
  return out.filter((q) => q.regions.length > 0);
}

/** "Câu 3" inside a sentence at the start of a line is not question 3 when 7 is being read. */
function startsQuestion(n: number, last: PdfQuestion | null): boolean {
  if (n < 1) return false;
  if (!last) return n <= 60;
  return n === 1 || (n > last.number && n <= last.number + 3);
}
/** The key at the end of the file, not "Lời giải" under one question. */
function isHeading(text: string, next: string | undefined): boolean {
  if (/^\s*(bảng|hướng dẫn chấm|lời giải chi tiết)/i.test(text)) return true;
  if (/^\s*ĐÁP ÁN\s*:?\s*$/.test(text)) return true;
  // a heading, and the numbering starts again right after it
  const m = QUESTION.exec(next ?? "");
  return text.length < 90 && (PART.test(next ?? "") || (!!m && Number(m[1]) === 1));
}
