// "Giữ nét viết": what was written during the lesson becomes slides of the lesson. Pure.
import { freshSlide } from "./group";
import { INK_H, INK_W, strokePath, type Stroke } from "./ink";
import { BLANK_LAYOUT_ID } from "./layouts";
import { insertSlidesAfter } from "./model";
import {
  randomId,
  type IdFactory,
  type Slide,
  type SlideContent,
  type SlideElement,
} from "./types";

/** The whiteboard's writing is kept under this name beside the slides' own ids. */
export const BOARD_KEY = "bang-trang";
const MAX_PATH = 19_000;

/** Strokes as shapes over the whole slide, those of one pen joined into as few as possible. */
export function inkElements(strokes: Stroke[], id: IdFactory = randomId): SlideElement[] {
  const out: SlideElement[] = [];
  let pen = "";
  for (const s of strokes) {
    const d = strokePath(
      s.points.map(([x, y]) => [(x / INK_W) * 1000, (y / INK_H) * 1000] as [number, number]),
    ).replace(/l0\.1 0$/, (m) => m && lineTo(s));
    if (d.length > MAX_PATH) continue;
    const look = `${s.color}|${s.width}|${s.wide ? 1 : 0}`;
    const last = out[out.length - 1];
    if (last && look === pen && last.d!.length + d.length < MAX_PATH) last.d += d;
    else
      out.push({
        id: id(),
        type: "shape",
        shape: "path",
        text: "",
        anim: "immediate",
        x: 0,
        y: 0,
        w: 100,
        h: 100,
        d,
        stroke: s.color,
        // pen widths are of a 1600-wide sheet, shapes of a 1280-wide slide
        strokeW: Math.round(s.width * 0.8 * 10) / 10,
        ...(s.wide ? { opacity: 0.45 } : {}),
      });
    pen = look;
  }
  return out;
}
/** A dot: shapes know only absolute commands. */
function lineTo(s: Stroke): string {
  const [x, y] = s.points[0]!;
  return `L${((x / INK_W) * 1000 + 0.2).toFixed(1)} ${((y / INK_H) * 1000).toFixed(1)}`;
}

/**
 * Each slide written on is followed by a copy of it, whole, with the writing on top; the
 * whiteboard becomes a slide after the last one shown.
 */
export function keepInk(
  content: SlideContent,
  ink: Record<string, Stroke[]>,
  lastSlide: string,
  id: IdFactory = randomId,
): { content: SlideContent; added: number } {
  let out = content;
  let added = 0;
  for (const slide of content.activities.flatMap((a) => a.slides)) {
    const strokes = ink[slide.id];
    if (!strokes?.length) continue;
    const { game: _game, notes: _notes, ...plain } = freshSlide(slide, id);
    void _game;
    void _notes;
    const writing = inkElements(strokes, id);
    const copy: Slide = {
      ...plain,
      elements: [...plain.elements.map((e) => ({ ...e, anim: "immediate" as const })), ...writing],
      order: [...plain.order, ...writing.map((e) => e.id)],
    };
    out = insertSlidesAfter(out, slide.id, [copy]);
    added++;
  }
  const board = inkElements(ink[BOARD_KEY] ?? [], id);
  if (board.length) {
    out = insertSlidesAfter(out, lastSlide, [
      { id: id(), layout: BLANK_LAYOUT_ID, elements: board, order: board.map((e) => e.id) },
    ]);
    added++;
  }
  return { content: out, added };
}
