// Several elements of a slide at once: moving, lining up, copying between slides and lessons.
// Pure, like model.ts.
import { round } from "./boxes";
import { resolveOrder as resolveSlideOrder } from "./animation";
import { mapSlide, patchFor, type ElementPatch } from "./model";
import {
  MAX_ELEMENTS_PER_SLIDE,
  randomId,
  type Box,
  type IdFactory,
  type Slide,
  type SlideContent,
  type SlideElement,
} from "./types";

/** The frame around several boxes. */
export function boundsOf(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  };
}

/** How far a group can go: it stops as one at the slide's edges. */
export function groupShift(boxes: Box[], dx: number, dy: number): { dx: number; dy: number } {
  const b = boundsOf(boxes);
  const keep = (d: number, at: number, size: number) =>
    size >= 100 ? 0 : Math.min(100 - size - at, Math.max(-at, d));
  return { dx: keep(dx, b.x, b.w), dy: keep(dy, b.y, b.h) };
}

/** A box taken out of its layout slot by a group action was moved on purpose. */
const placed = (e: SlideElement, box: Partial<Box>): SlideElement => ({
  ...e,
  ...Object.fromEntries(Object.entries(box).map(([k, v]) => [k, round(v)])),
  ...(e.slot ? { custom: true } : {}),
});

function mapMany(
  content: SlideContent,
  slideId: string,
  ids: string[],
  fn: (e: SlideElement) => SlideElement,
): SlideContent {
  const wanted = new Set(ids);
  return mapSlide(content, slideId, (s) => {
    let changed = false;
    const elements = s.elements.map((e) => {
      const next = wanted.has(e.id) ? fn(e) : e;
      if (next !== e) changed = true;
      return next;
    });
    return changed ? { ...s, elements } : s;
  });
}
const pick = (content: SlideContent, slideId: string, ids: string[]): SlideElement[] => {
  const slide = content.activities.flatMap((a) => a.slides).find((s) => s.id === slideId);
  return slide?.elements.filter((e) => ids.includes(e.id)) ?? [];
};

export function moveMany(
  content: SlideContent,
  slideId: string,
  ids: string[],
  dx: number,
  dy: number,
): SlideContent {
  const chosen = pick(content, slideId, ids);
  if (!chosen.length) return content;
  const by = groupShift(chosen, dx, dy);
  if (Math.abs(by.dx) + Math.abs(by.dy) < 0.02) return content;
  return mapMany(content, slideId, ids, (e) => placed(e, { x: e.x + by.dx, y: e.y + by.dy }));
}

export type AlignTo = "left" | "center" | "right" | "top" | "middle" | "bottom";
export function alignMany(
  content: SlideContent,
  slideId: string,
  ids: string[],
  to: AlignTo,
): SlideContent {
  const chosen = pick(content, slideId, ids);
  if (chosen.length < 2) return content;
  const b = boundsOf(chosen);
  return mapMany(content, slideId, ids, (e) =>
    placed(
      e,
      to === "left"
        ? { x: b.x }
        : to === "right"
          ? { x: b.x + b.w - e.w }
          : to === "center"
            ? { x: b.x + (b.w - e.w) / 2 }
            : to === "top"
              ? { y: b.y }
              : to === "bottom"
                ? { y: b.y + b.h - e.h }
                : { y: b.y + (b.h - e.h) / 2 },
    ),
  );
}

/** Equal gaps between three elements or more; the outer two stay. */
export function spreadMany(
  content: SlideContent,
  slideId: string,
  ids: string[],
  along: "x" | "y",
): SlideContent {
  const size = along === "x" ? "w" : "h";
  const chosen = [...pick(content, slideId, ids)].sort((a, b) => a[along] - b[along]);
  if (chosen.length < 3) return content;
  const first = chosen[0]!;
  const last = chosen[chosen.length - 1]!;
  const inner = chosen.slice(1, -1).reduce((n, e) => n + e[size], 0);
  const gap = (last[along] - first[along] - first[size] - inner) / (chosen.length - 1);
  const at = new Map<string, number>();
  let pos = first[along] + first[size] + gap;
  for (const e of chosen.slice(1, -1)) {
    at.set(e.id, pos);
    pos += e[size] + gap;
  }
  return mapMany(content, slideId, ids, (e) =>
    at.has(e.id) ? placed(e, { [along]: at.get(e.id)! }) : e,
  );
}

export function patchMany(
  content: SlideContent,
  slideId: string,
  ids: string[],
  patch: (e: SlideElement) => ElementPatch | null,
): SlideContent {
  return mapMany(content, slideId, ids, (e) => {
    const p = patch(e);
    return p ? { ...e, ...patchFor(e, p) } : e;
  });
}

export function deleteMany(content: SlideContent, slideId: string, ids: string[]): SlideContent {
  const gone = new Set(ids);
  return mapSlide(content, slideId, (s) =>
    s.elements.some((e) => gone.has(e.id))
      ? {
          ...s,
          elements: s.elements.filter((e) => !gone.has(e.id)),
          order: s.order.filter((id) => !gone.has(id)),
        }
      : s,
  );
}

// ---------- copy and paste ----------

export type Clip =
  { kind: "elements"; elements: SlideElement[] } | { kind: "slides"; slides: Slide[] };

/** New ids for a slide and everything on it. */
export function freshSlide(slide: Slide, id: IdFactory = randomId): Slide {
  const renamed = new Map(slide.elements.map((e) => [e.id, id()]));
  return {
    ...slide,
    id: id(),
    elements: slide.elements.map((e) => ({ ...e, id: renamed.get(e.id)! })),
    order: slide.order.map((o) => renamed.get(o)).filter((o): o is string => !!o),
  };
}

/**
 * Elements put on a slide in the order they appear there. They belong to no layout slot any more;
 * on a slide that already has something at the very same place they go a little to the side.
 */
export function pasteElements(
  content: SlideContent,
  slideId: string,
  elements: SlideElement[],
  id: IdFactory = randomId,
): { content: SlideContent; ids: string[] } {
  const ids: string[] = [];
  const next = mapSlide(content, slideId, (s) => {
    const room = elements.slice(0, MAX_ELEMENTS_PER_SLIDE - s.elements.length);
    if (!room.length) return s;
    let shift = 0;
    const taken = (e: SlideElement) =>
      s.elements.some(
        (o) => Math.abs(o.x - e.x - shift) < 0.5 && Math.abs(o.y - e.y - shift) < 0.5,
      );
    while (shift < 30 && room.some(taken)) shift += 3;
    const by = groupShift(room, shift, shift);
    const added = room.map((e): SlideElement => {
      const { slot: _slot, custom: _custom, ...rest } = e;
      void _slot;
      void _custom;
      const el = { ...rest, id: id(), x: round(e.x + by.dx), y: round(e.y + by.dy) };
      ids.push(el.id);
      return el;
    });
    return {
      ...s,
      elements: [...s.elements, ...added],
      order: [...resolveSlideOrder(s), ...ids],
    };
  });
  return { content: next, ids };
}

const KEY = "slides.clipboard";
/** Written on the system clipboard with the copy, so a paste knows it is one of ours. */
export const CLIP_MARK = "Lớp Học Số · đã chép ";
let held: { mark: string; clip: Clip } | null = null;

export function holdClip(clip: Clip): string {
  const n = clip.kind === "slides" ? clip.slides.length : clip.elements.length;
  const mark = `${CLIP_MARK}${n} ${clip.kind === "slides" ? "slide" : "phần tử"} (${randomId().slice(0, 8)})`;
  held = { mark, clip };
  try {
    // another tab with another lesson can paste it too
    window.localStorage.setItem(KEY, JSON.stringify(held));
  } catch {
    // too large for the browser's store: it still works inside this tab
  }
  return mark;
}
export function readClip(mark: string): Clip | null {
  if (held?.mark === mark) return held.clip;
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as typeof held;
    return s?.mark === mark ? s.clip : null;
  } catch {
    return null;
  }
}
