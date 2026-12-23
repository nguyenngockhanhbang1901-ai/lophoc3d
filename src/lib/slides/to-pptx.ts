// What of a slide PowerPoint can hold as itself, and how: words, shapes, lines, tables. Pure.
// Everything else goes over as a picture (components/slides/export-pptx.tsx).
import { plainRuns } from "./to-pptx-text";
import type { ArrowHead, ShapeKind, SlideElement } from "./types";

/** The slide is 1280 × 720 px = 13.333 × 7.5 inches, so a px is 0.75 pt. */
export const SLIDE_W = 40 / 3;
export const SLIDE_H = 7.5;
export const pt = (px: number) => Math.round(px * 75) / 100;
export const hex = (c: string) => c.replace("#", "").toUpperCase();

const math = (t: string | undefined) => !!t && t.includes("$");
/** PowerPoint's own name of a shape; those missing here are drawn as pictures. */
const NAMES: Partial<Record<ShapeKind, string>> = {
  callout: "wedgeRectCallout",
  roundCallout: "wedgeRoundRectCallout",
  ovalCallout: "wedgeEllipseCallout",
};
export const shapeName = (k: ShapeKind | undefined) =>
  k === "path" ? null : (NAMES[k ?? "rect"] ?? k ?? "rect");

export function isNative(el: SlideElement): boolean {
  if (el.gradient || el.opacity !== undefined) return false;
  switch (el.type) {
    case "title":
    case "text":
      return !el.aligned && !math(el.text);
    case "shape":
      return !!shapeName(el.shape) && !math(el.text) && !el.flipH && !el.flipV;
    case "line":
      return true;
    case "table":
      return !!el.table && !el.table.rows.some((r) => r.cells.some((c) => math(c.text)));
    default:
      return false;
  }
}

export const boxInches = (el: SlideElement) => ({
  x: (el.x / 100) * SLIDE_W,
  y: (el.y / 100) * SLIDE_H,
  w: (el.w / 100) * SLIDE_W,
  h: (el.h / 100) * SLIDE_H,
  ...(el.rot ? { rotate: ((el.rot % 360) + 360) % 360 } : {}),
});

const DASH = { solid: "solid", dash: "dash", dot: "sysDot", dashDot: "dashDot" } as const;
const HEAD: Record<ArrowHead, "none" | "arrow" | "triangle" | "stealth" | "oval" | "diamond"> = {
  none: "none",
  arrow: "arrow",
  triangle: "triangle",
  stealth: "stealth",
  oval: "oval",
  diamond: "diamond",
};
export function lineOf(el: SlideElement, width = 1) {
  return {
    color: hex(el.stroke ?? "#111827"),
    width: pt(el.strokeW ?? width),
    dashType: DASH[el.dash ?? "solid"],
  };
}
export const headsOf = (el: SlideElement) => ({
  beginArrowType: HEAD[el.headStart ?? "none"],
  endArrowType: HEAD[el.headEnd ?? "none"],
});

export { plainRuns };
