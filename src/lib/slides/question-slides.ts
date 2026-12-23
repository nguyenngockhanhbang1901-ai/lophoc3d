// Questions of the bank as slides: the question on screen at once, the answer (and, for đúng/sai,
// each statement's) on Enter, the worked solution on a slide of its own. Pure: the measuring of
// text comes from the editor, like in fit.ts.
import { OPTION_LETTERS, STATEMENT_LETTERS, optionMediaOf } from "@/lib/exam/questions";
import type { QuestionBody, QuestionMedia } from "@/lib/exam/questions";
import type { Measure } from "./fit";
import { BLANK_LAYOUT_ID } from "./layouts";
import { MAX_TEXT_LENGTH, randomId, type Slide, type SlideElement } from "./types";

const GREEN = "#047857";
const RED = "#b91c1c";
const SIZES = [30, 28, 26, 24, 22, 20, 18, 16, 14];
/** the last line a question may reach, % of the slide */
const BOTTOM = 86;
const GAP = 1.5;

type Part = Omit<SlideElement, "id" | "anim"> & { anim?: SlideElement["anim"] };
const text = (x: number, y: number, w: number, t: string, fontSize: number, more = {}): Part => ({
  type: "text",
  x,
  y,
  w,
  h: 6,
  text: t.slice(0, MAX_TEXT_LENGTH),
  fontSize,
  ...more,
});
function picture(m: QuestionMedia, x: number, y: number, w: number, h: number): Part {
  const box = { x, y, w, h, text: "" };
  return m.kind === "image"
    ? { ...box, type: "image", src: m.src, ...(m.alt ? { alt: m.alt } : {}) }
    : {
        ...box,
        type: "model3d",
        ...(m.src ? { src: m.src } : {}),
        ...(m.modelId ? { modelId: m.modelId } : {}),
      };
}

export function answerText(body: QuestionBody): string {
  const d = body.data;
  if (d.kind === "mcq") return d.correct === null ? "" : (OPTION_LETTERS[d.correct] ?? "");
  if (d.kind === "tf")
    return d.correct
      .map((c, i) => `${STATEMENT_LETTERS[i]}) ${c === null ? "?" : c ? "Đúng" : "Sai"}`)
      .join("   ");
  return d.answers.filter((a) => a.trim()).join(" hoặc ");
}

/** Lay the question out at one text size; `end` tells whether it fits. */
function layOut(body: QuestionBody, size: number, measure: Measure, label: string) {
  const parts: Part[] = [];
  const high = (p: Part) => Math.max(measure({ ...p, id: "do", anim: "immediate" }), size / 7.2);
  /** put a text at y, its box as tall as its words */
  const put = (p: Part) => {
    const h = Math.min(100, high(p) + 0.3);
    parts.push({ ...p, h });
    return p.y + h;
  };
  const side = body.media ? 36 : 0;
  const wide = 92 - (side ? side + 2 : 0);
  const media = optionMediaOf(body);
  const pictures = media.some(Boolean);
  let y = put(text(4, 4, wide, `${label} ${body.stem}`.trim(), size)) + GAP;
  if (body.media) parts.push(picture(body.media, 96 - side, 5, side, 44));
  const d = body.data;
  if (d.kind === "mcq") {
    const words = d.options.map((o, i) => `${OPTION_LETTERS[i]}. ${o}`);
    // four in a row with pictures; two by two when short; else one under another
    const oneLine = (size / 7.2) * 1.9;
    // options go under the picture only when they need the full width
    const cells = pictures
      ? [0, 1, 2, 3].map((i) => ({ x: 4 + i * 23.2, w: 22 }))
      : [0, 1, 2, 3].map((i) => ({ x: 4 + (i % 2) * (wide / 2), w: wide / 2 - 1 }));
    if (pictures && body.media) y = Math.max(y, 50.5);
    const heights = words.map((t, i) => high(text(cells[i]!.x, y, cells[i]!.w, t, size)));
    const two = pictures || heights.every((h) => h <= oneLine);
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    if (pictures) {
      const rowH = Math.max(...heights);
      const left = Math.min(34, BOTTOM - y - rowH);
      words.forEach((t, i) => {
        const c = cells[i]!;
        put(text(c.x, y, c.w, t, size));
        const m = media[i];
        if (m) parts.push(picture(m, c.x, y + rowH, c.w, Math.max(10, left)));
        boxes.push({ x: c.x, y, w: c.w, h: rowH + (m ? Math.max(10, left) : 0) });
      });
      y += rowH + Math.max(10, left);
    } else if (two)
      for (const row of [0, 2]) {
        const h = Math.max(heights[row]!, heights[row + 1]!) + 0.3;
        for (const i of [row, row + 1]) {
          const c = cells[i]!;
          put(text(c.x, y, c.w, words[i]!, size));
          boxes.push({ x: c.x, y, w: c.w, h });
        }
        y += h + GAP;
      }
    else
      words.forEach((t) => {
        const end = put(text(4, y, wide, t, size));
        boxes.push({ x: 4, y, w: wide, h: end - y });
        y = end + GAP / 2;
      });
    if (d.correct !== null)
      parts.push({
        ...boxes[d.correct]!,
        type: "shape",
        text: "",
        shape: "roundRect",
        radius: 12,
        stroke: GREEN,
        strokeW: 4,
        anim: "enter",
      });
  } else if (d.kind === "tf") {
    d.statements.forEach((s, i) => {
      const m = media[i];
      const w = wide - 13 - (m ? 18 : 0);
      const end = put(text(4, y, w, `${STATEMENT_LETTERS[i]}) ${s}`, size));
      const h = Math.max(end - y, m ? 13 : 0);
      if (m) parts.push(picture(m, 4 + w, y, 17, h));
      const c = d.correct[i];
      if (c !== null && c !== undefined)
        parts.push(
          text(4 + wide - 12, y, 12, c ? "Đúng" : "Sai", size, {
            bold: true,
            align: "right",
            color: c ? GREEN : RED,
            anim: "enter",
            h: size / 5.76 + 2.2,
          }),
        );
      y += h + GAP;
    });
  } else {
    parts.push(
      text(4, Math.max(y, body.media ? 0 : y), wide, `Đáp án: ${answerText(body)}`, size, {
        bold: true,
        color: GREEN,
        anim: "enter",
        h: size / 7.2 + 2,
      }),
    );
    y += size / 7.2 + 2;
  }
  return { parts, fits: y <= BOTTOM + 8 };
}

const toSlide = (parts: Part[], id: () => string): Slide => {
  const elements = parts.map((p): SlideElement => ({ anim: "immediate", ...p, id: id() }));
  return { id: id(), layout: BLANK_LAYOUT_ID, elements, order: elements.map((e) => e.id) };
};

export function questionSlides(
  body: QuestionBody,
  opts: { label: string; solution: boolean },
  measure: Measure,
  id: () => string = randomId,
): Slide[] {
  const label = opts.label ? `${opts.label}.` : "";
  let laid = layOut(body, SIZES[0]!, measure, label);
  for (const size of SIZES.slice(1)) {
    if (laid.fits) break;
    laid = layOut(body, size, measure, label);
  }
  const out = [toSlide(laid.parts, id)];
  if (opts.solution && body.explanation.trim()) {
    const head = text(4, 4, 92, `${opts.label ? `${opts.label} – ` : ""}Lời giải`, 30, {
      bold: true,
      color: GREEN,
      h: 8,
    });
    const at = (size: number) => text(4, 14, 92, body.explanation.trim(), size);
    const need = (p: Part) => measure({ ...p, id: "do", anim: "immediate" });
    const size = SIZES.find((s) => need(at(s)) <= 84) ?? SIZES[SIZES.length - 1]!;
    out.push(toSlide([head, { ...at(size), h: Math.min(84, need(at(size)) + 0.5) }], id));
  }
  return out;
}
