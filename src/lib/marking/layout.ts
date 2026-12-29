// How a marked paper looks: the photo, red ticks and crosses on it, points and remarks in the
// margin beside it, and the box with the mark on top of the first page. Pure: a list of strokes
// and words that the screen (SVG) and the PDF (canvas) both draw. Units: the photo is 1000 wide.
import { pathOf } from "@/lib/board/board";
import {
  byHand,
  paperTotal,
  partOf,
  pointsBeside,
  totalOf,
  underlined,
  vn,
  type Item,
  type Mark,
  type Paper,
} from "./marking";

export const PHOTO = 1000;
export const MARGIN = 390;
export const WIDTH = PHOTO + MARGIN;
/** how much of a marker's colour shows */
export const SOFT = 0.35;
export const RED = "#c81e2b";
export const GREEN = "#15803d";
export const INK = "#1f2937";
export const HAND = '"Patrick Hand"';
export const PRINT = '"Be Vietnam Pro", Arial, sans-serif';

export type Shape =
  | { t: "path"; d: string; color: string; w: number; mark?: string; soft?: boolean }
  | {
      t: "text";
      x: number;
      y: number;
      s: string;
      size: number;
      color: string;
      hand: boolean;
      bold?: boolean;
      mid?: boolean;
      /** the remark this is a line of */
      about?: About;
    };
/** a question's remark, one of its steps', or the one for the whole paper */
export type About = { item: string; step?: number } | { mark: string } | "comment";
export interface Sheet1 {
  /** height above the photo (first page only) */
  head: number;
  photoH: number;
  /** width: without the margin when nothing is written there */
  w: number;
  h: number;
  shapes: Shape[];
}
/** Width of words in units of this drawing. */
export type Measure = (s: string, size: number, hand: boolean, bold: boolean) => number;

export function wrap(s: string, width: number, m: (s: string) => number): string[] {
  const out: string[] = [];
  for (const line of s.split("\n")) {
    let now = "";
    for (const word of line.split(/\s+/).filter(Boolean)) {
      const next = now ? `${now} ${word}` : word;
      if (now && m(next) > width) {
        out.push(now);
        now = word;
      } else now = next;
    }
    if (now) out.push(now);
  }
  return out;
}

/** A tick by hand: short stroke down, long one up. */
const tick = (x: number, y: number, k: number) =>
  `M${x} ${y + 12 * k}Q${x + 5 * k} ${y + 15 * k} ${x + 9 * k} ${y + 25 * k}Q${x + 17 * k} ${y + 6 * k} ${x + 34 * k} ${y - 6 * k}`;
const cross = (x: number, y: number, k: number) =>
  `M${x} ${y}Q${x + 9 * k} ${y + 9 * k} ${x + 19 * k} ${y + 20 * k}M${x + 19 * k} ${y - 1 * k}Q${x + 9 * k} ${y + 9 * k} ${x + 1 * k} ${y + 20 * k}`;
const ask = (x: number, y: number, k: number) =>
  `M${x} ${y + 3 * k}C${x} ${y - 9 * k} ${x + 17 * k} ${y - 9 * k} ${x + 15 * k} ${y + 3 * k}C${x + 14 * k} ${y + 9 * k} ${x + 7 * k} ${y + 9 * k} ${x + 7 * k} ${y + 16 * k}M${x + 7 * k} ${y + 22 * k}L${x + 7.5 * k} ${y + 23 * k}`;
function wave(x0: number, x1: number, y: number): string {
  let d = `M${x0} ${y}`;
  for (let x = x0, up = true; x < x1; x += 8, up = !up)
    d += `Q${x + 4} ${y + (up ? -4 : 4)} ${Math.min(x1, x + 8)} ${y}`;
  return d;
}
/** Where a mark's sign stands: just right of what it is about. */
export function signAt(m: Mark, photoH: number): { x: number; y: number } {
  return {
    x: Math.min(PHOTO - 38, m.x1 * PHOTO + 7),
    y: Math.max(6, ((m.y0 + m.y1) / 2) * photoH - 10),
  };
}

interface Note {
  at: number;
  from: { x: number; y: number } | null;
  label: string;
  score: string;
  good: boolean;
  text: string;
  about?: About;
}

export interface Heading {
  title: string;
  name: string;
  date: string;
}
export function layoutPaper(
  paper: Paper,
  items: readonly Item[],
  head: Heading,
  measure: Measure,
): Sheet1[] {
  const byId = new Map(paper.results.map((r) => [r.id, r]));
  const parts = [...new Set(items.map((i) => partOf(i.id)))];
  /** the parts told as one line ("Phần I 2,5/3"), with only the lost points one by one */
  const short = new Set(
    parts.filter((p) => {
      const l = items.filter((i) => partOf(i.id) === p);
      return p && l.length > 1 && l.every((i) => i.kind === "mcq" || i.kind === "short");
    }),
  );
  const notes: Note[][] = paper.pages.map(() => []);
  /** where the line to a remark begins: past the sign and the points beside it */
  const beside = (m: Mark, h: number) => {
    const { x, y } = signAt(m, h);
    const worth = pointsBeside(paper, m);
    const text = worth === null ? "" : `${m.points ? "+" : ""}${vn(Math.abs(worth))}`;
    return { x: x + 40 + (text ? measure(text, 28, true, false) + 4 : 0), y };
  };
  let lastPage = 0;
  let lastY = 0;
  const told = new Set<string>();
  // a paper marked by hand says nothing about single questions
  for (const i of paper.results.length ? items : []) {
    const r = byId.get(i.id);
    const own = paper.marks.filter((m) => m.item === i.id);
    const photoH = (p: number) => (paper.pages[p]!.h / paper.pages[p]!.w) * PHOTO;
    // the remark goes with the mistake when there is one
    const m = own.find((x) => x.kind !== "check") ?? own[own.length - 1];
    if (m && paper.pages[m.page]) {
      lastPage = m.page;
      lastY = m.y0 * photoH(m.page);
    }
    const from = m && paper.pages[m.page] ? beside(m, photoH(m.page)) : null;
    const part = partOf(i.id);
    if (short.has(part) && !told.has(part)) {
      told.add(part);
      const t = totalOf(
        paper.results,
        items.filter((x) => partOf(x.id) === part),
      );
      notes[lastPage]!.push({
        at: lastY - 1,
        from: null,
        label: `Phần ${part}`,
        score: `${vn(t.got)}/${vn(t.max)}`,
        good: t.got >= t.max,
        text: "",
      });
    }
    const got = r?.score ?? 0;
    const good = got >= i.max - 0.001;
    if (r?.steps && i.steps?.length) {
      // a written solution: its points where it begins, then each lost step beside its own place
      const begin = own[0];
      if (begin && paper.pages[begin.page]) {
        lastPage = begin.page;
        lastY = begin.y0 * photoH(begin.page);
      }
      notes[lastPage]!.push({
        at: lastY - 2,
        from: null,
        label: /^\d/.test(i.id) ? `Câu ${i.id}` : i.id,
        score: `${vn(got)}/${vn(i.max)}`,
        good,
        text: r.note,
        about: { item: i.id },
      });
      r.steps.forEach((s, n) => {
        const sign = own.find((x) => x.step === n);
        if (sign && paper.pages[sign.page]) {
          lastPage = sign.page;
          lastY = sign.y0 * photoH(sign.page);
        }
        if (!s.note) return;
        const lost = (i.steps![n]?.points ?? 0) - s.score;
        notes[lastPage]!.push({
          at: lastY,
          from: sign && paper.pages[sign.page] ? beside(sign, photoH(sign.page)) : null,
          label: "",
          score: "",
          good: lost <= 0.001,
          text: `${s.note}${lost > 0.001 ? ` (−${vn(lost)})` : ""}`,
          about: { item: i.id, step: n },
        });
      });
      continue;
    }
    if (short.has(part) && good && !r?.note) continue;
    notes[lastPage]!.push({
      at: lastY,
      from: r?.note ? from : null,
      label: i.id,
      score: `${vn(got)}/${vn(i.max)}`,
      good,
      text: r?.note ?? "",
      about: { item: i.id },
    });
  }

  for (const m of paper.marks) {
    if (!m.note?.trim() || !paper.pages[m.page]) continue;
    const h = (paper.pages[m.page]!.h / paper.pages[m.page]!.w) * PHOTO;
    notes[m.page]!.push({
      at: m.y0 * h,
      from: beside(m, h),
      label: "",
      score: "",
      good: m.kind === "check",
      text: m.note.trim(),
      about: { mark: m.id },
    });
  }

  const total = paperTotal(paper, items);
  /** nothing given yet: the box stays empty for the teacher */
  const W = paper.scan && !paper.results.length && !notes.flat().length ? PHOTO : WIDTH;
  const open =
    paper.base === undefined && paper.status !== "done" && !byHand(paper) && !paper.results.length;
  return paper.pages.map((page, n) => {
    const shapes: Shape[] = [];
    const photoH = (page.h / page.w) * PHOTO;
    let top = 0;
    if (n === 0) {
      const lines = wrap(paper.comment, W - 640, (s) => measure(s, 30, true, false));
      top = Math.max(168, 62 + lines.length * 33 + 16);
      const line = (d: string) => shapes.push({ t: "path", d, color: "#374151", w: 1.6 });
      line(`M8 8H${W - 8}V${top - 8}H8Z M230 8V${top - 8} M610 8V${top - 8}`);
      const small = (x: number, s: string) =>
        shapes.push({ t: "text", x, y: 36, s, size: 19, color: INK, hand: false });
      small(22, "Điểm");
      small(626, "Lời phê");
      const big = open ? "" : vn(total.got);
      shapes.push({
        t: "text",
        x: 112,
        y: 106,
        s: big,
        size: 66,
        color: RED,
        hand: true,
        mid: true,
      });
      if (!open) {
        const rx = Math.max(56, measure(big, 66, true, false) / 2 + 20);
        shapes.push({
          t: "path",
          d: `M${112 + rx * 0.7} ${62}C${112 + rx * 0.2} 38 ${112 - rx} 44 ${112 - rx} 84C${112 - rx} 126 ${112 + rx} 128 ${112 + rx} 84C${112 + rx} 56 ${112 + rx * 0.3} 46 ${112 - rx * 0.5} 52`,
          color: RED,
          w: 3.4,
        });
      }
      shapes.push({
        t: "text",
        x: 178,
        y: 146,
        s: `/${vn(total.max)}`,
        size: 26,
        color: RED,
        hand: true,
      });
      const name = wrap(head.name || "Chưa rõ tên", 350, (s) => measure(s, 25, false, true)).slice(
        0,
        2,
      );
      name.forEach((s, k) =>
        shapes.push({
          t: "text",
          x: 246,
          y: 42 + k * 30,
          s,
          size: 25,
          color: INK,
          hand: false,
          bold: true,
        }),
      );
      const under = [
        ...wrap(head.title, 350, (s) => measure(s, 19, false, false)).slice(0, 2),
        [paper.code && `Mã đề ${paper.code}`, head.date].filter(Boolean).join(" · "),
      ];
      under.forEach((s, k) =>
        shapes.push({
          t: "text",
          x: 246,
          y: 42 + name.length * 30 + k * 25,
          s,
          size: 19,
          color: INK,
          hand: false,
        }),
      );
      lines.forEach((s, k) =>
        shapes.push({
          t: "text",
          x: 626,
          y: 68 + k * 33,
          s,
          size: 30,
          color: RED,
          hand: true,
          about: "comment",
        }),
      );
    }
    for (const s of paper.ink ?? [])
      if (s.page === n)
        shapes.push({
          t: "path",
          d: pathOf(s.p.map((v, i) => (i % 2 ? Math.round((v + top) * 10) / 10 : v))),
          color: s.color,
          w: s.w,
          ...(s.soft ? { soft: true } : {}),
        });
    for (const m of paper.marks) {
      if (m.page !== n) continue;
      const { x, y } = signAt(m, photoH);
      const draw = (d: string, w = 4.2) => shapes.push({ t: "path", d, color: RED, w, mark: m.id });
      if (m.kind === "check") draw(tick(x, top + y, 1));
      else if (m.kind === "cross") {
        draw(cross(x, top + y, 1));
      } else draw(ask(x, top + y, 1.1));
      if (underlined(m)) {
        const [x0, x1, under] = [m.x0 * PHOTO, m.x1 * PHOTO, top + m.y1 * photoH + 3];
        draw(m.kind === "check" ? `M${x0} ${under}H${x1}` : wave(x0, x1, under), 2.6);
      }
      // the points earned at this step, beside the sign as a teacher writes them
      const worth = pointsBeside(paper, m);
      if (worth !== null)
        shapes.push({
          t: "text",
          x: Math.min(PHOTO - 48, x + (m.kind === "check" ? 38 : 28)),
          y: top + y + 20,
          s: m.points ? `${worth > 0 ? "+" : "−"}${vn(Math.abs(worth))}` : vn(worth),
          size: 28,
          color: RED,
          hand: true,
        });
    }
    // remarks one under another beside what they are about, pushed down where they would touch
    let y = top + 14;
    for (const k of [...notes[n]!].sort((a, b) => a.at - b.at)) {
      y = Math.max(y, top + k.at - 6);
      const x = PHOTO + 26;
      if (k.label) {
        shapes.push({
          t: "text",
          x,
          y: y + 20,
          s: k.label,
          size: 20,
          color: INK,
          hand: false,
          bold: true,
        });
        shapes.push({
          t: "text",
          x: x + measure(k.label, 20, false, true) + 9,
          y: y + 20,
          s: k.score,
          size: 22,
          color: k.good ? GREEN : RED,
          hand: false,
        });
        y += 30;
      }
      if (k.text) {
        const lines = wrap(k.text, MARGIN - 56, (s) => measure(s, 25, true, false));
        const tall = lines.length * 27;
        const ink = k.good ? GREEN : RED;
        shapes.push({ t: "path", d: `M${x + 2} ${y + 2}V${y + tall + 4}`, color: ink, w: 2.6 });
        lines.forEach((s, i) =>
          shapes.push({
            t: "text",
            x: x + 13,
            y: y + 22 + i * 27,
            s,
            size: 25,
            color: ink,
            hand: true,
            ...(k.about ? { about: k.about } : {}),
          }),
        );
        if (k.from) {
          const [fx, fy] = [Math.min(PHOTO, k.from.x), top + k.from.y + 10];
          shapes.push({
            t: "path",
            d: `M${fx} ${fy}H${PHOTO + 6}L${x + 2} ${y + 14}`,
            color: "#e8919a",
            w: 1.5,
          });
        }
        y += tall + 8;
      }
      y += 8;
    }
    return { head: top, photoH, w: W, h: Math.max(top + photoH, y + 8), shapes };
  });
}
