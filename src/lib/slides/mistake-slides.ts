// "Lỗi của lớp" as a lesson: the list of mistakes, then one slide each (what went wrong at once, how
// it should be on Enter), then the right solution of the questions they were made in. Pure; no
// student's name ever reaches a slide.
import type { Measure } from "./fit";
import { BLANK_LAYOUT_ID } from "./layouts";
import {
  MAX_TEXT_LENGTH,
  SLIDE_CONTENT_VERSION,
  randomId,
  type Slide,
  type SlideContent,
  type SlideElement,
} from "./types";

const NAVY = "#1e3a8a";
const GREEN = "#047857";
const RED = "#b91c1c";
const GREY = "#475569";

export interface MistakeSlide {
  title: string;
  why: string;
  right: string;
  /** "12/38 em · Câu 2" */
  count: string;
  /** a piece of a paper, without a name */
  picture: { src: string; ratio: number } | null;
}
export interface SolutionSlide {
  title: string;
  lines: string[];
}

type Part = Partial<SlideElement> & Pick<SlideElement, "type" | "x" | "y" | "w" | "h">;
const text = (x: number, y: number, w: number, h: number, t: string, more: object = {}): Part => ({
  type: "text",
  x,
  y,
  w,
  h,
  text: t.slice(0, MAX_TEXT_LENGTH),
  ...more,
});

export function mistakeLesson(
  title: string,
  mistakes: readonly MistakeSlide[],
  solutions: readonly SolutionSlide[],
  measure: Measure,
  id: () => string = randomId,
): SlideContent {
  const slide = (parts: Part[]): Slide => {
    const elements = parts.map(
      (p): SlideElement => ({ text: "", anim: "immediate", ...p, id: id() }) as SlideElement,
    );
    return { id: id(), layout: BLANK_LAYOUT_ID, elements, order: elements.map((e) => e.id) };
  };
  /** the largest size at which the words stay in their box */
  const fitted = (p: Part, sizes: number[]): Part => {
    const at = (fontSize: number) => ({ ...p, fontSize });
    const high = (fontSize: number) =>
      measure({ anim: "immediate", text: "", ...at(fontSize), id: "do" } as SlideElement);
    return at(sizes.find((s) => high(s) <= p.h) ?? sizes[sizes.length - 1]!);
  };
  const BODY = [30, 28, 26, 24, 22, 20, 18, 16];
  const head = (t: string, color: string) =>
    fitted(text(4, 4, 92, 11, t, { bold: true, color }), [36, 32, 28, 24, 20]);

  const list = slide([
    head("Các lỗi hay gặp", NAVY),
    ...mistakes.slice(0, 8).flatMap((m, i) => {
      const h = Math.min(11, 78 / Math.min(8, mistakes.length));
      const y = 18 + i * h;
      return [
        fitted(text(4, y, 68, h - 1, `${i + 1}. ${m.title}`), [28, 26, 24, 22, 20, 18]),
        text(73, y, 23, h - 1, m.count.split(" · ")[0]!, {
          fontSize: 24,
          bold: true,
          color: RED,
          align: "right",
        }),
      ];
    }),
  ]);

  const each = mistakes.map((m, i) => {
    const parts: Part[] = [
      head(`Lỗi ${i + 1}: ${m.title}`, RED),
      text(4, 15, 92, 6, m.count, { fontSize: 20, color: GREY }),
    ];
    let y = 23;
    if (m.picture) {
      // as wide as the slide allows; heights are % of a 16:9 slide
      let w = 92;
      let h = (w * 16 * m.picture.ratio) / 9;
      if (h > 30) {
        w = (w * 30) / h;
        h = 30;
      }
      parts.push({
        type: "image",
        x: 50 - w / 2,
        y,
        w,
        h,
        src: m.picture.src,
        alt: "Bài làm của học sinh",
      });
      y += h + 2;
    }
    const room = 96 - y;
    const top = Math.min(room * 0.45, 30);
    parts.push(
      text(4, y, 15, 7, "Sai ở đâu", { fontSize: 22, bold: true, color: RED }),
      fitted(text(19, y, 77, top - 1, m.why || " "), BODY),
      text(4, y + top, 15, 7, "Làm đúng", {
        fontSize: 22,
        bold: true,
        color: GREEN,
        anim: "enter",
      }),
      {
        ...fitted(text(19, y + top, 77, room - top, m.right || " ", { color: GREEN }), BODY),
        anim: "with",
      },
    );
    return slide(parts);
  });

  const solved = solutions.map((s) => {
    const all = s.lines.map((l) => l.trim()).filter(Boolean);
    const size = Number(
      fitted(text(4, 17, 92, 74, all.join("\n")), [28, 26, 24, 22, 20, 18, 16, 14]).fontSize,
    );
    let y = 17;
    return slide([
      head(`Lời giải ${s.title}`, GREEN),
      ...all.map((l): Part => {
        const p = text(4, y, 92, 6, l, { fontSize: size, anim: "enter" });
        const h = measure({ ...p, id: "do" } as SlideElement) + 0.6;
        y += h;
        return { ...p, h };
      }),
    ]);
  });

  const cover = slide([
    fitted(
      text(8, 34, 84, 20, title, { bold: true, color: NAVY, align: "center" }),
      [54, 48, 42, 36, 30],
    ),
    text(8, 56, 84, 8, "Chữa bài kiểm tra", { fontSize: 28, color: GREY, align: "center" }),
  ]);
  return {
    kind: "slides",
    version: SLIDE_CONTENT_VERSION,
    activities: [
      { id: id(), title: "Các lỗi hay gặp", slides: [cover, list, ...each] },
      ...(solved.length ? [{ id: id(), title: "Lời giải", slides: solved }] : []),
    ],
  };
}
