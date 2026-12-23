// A lesson as a .pptx: what PowerPoint can hold goes over as itself (to-pptx.ts), the rest is
// photographed from the slide drawn out of sight at 1280 × 720.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import PptxGenJS from "pptxgenjs";
import { geogebraAddress, videoAddress } from "@/lib/slides/embeds";
import {
  boxInches,
  headsOf,
  hex,
  isNative,
  lineOf,
  plainRuns,
  pt,
  shapeName,
} from "@/lib/slides/to-pptx";
import type { Slide, SlideElement } from "@/lib/slides/types";
import { SlideCanvas } from "./SlideCanvas";
import { modelStills } from "./stills";

const VALIGN = { top: "top", middle: "middle", bottom: "bottom" } as const;

export async function buildPptx(
  title: string,
  slides: readonly Slide[],
  onProgress: (text: string) => void = () => undefined,
): Promise<PptxGenJS> {
  const { toPng, getFontEmbedCSS } = await import("html-to-image");
  const stills = await modelStills(slides, onProgress);
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.title = title;
  const host = document.createElement("div");
  Object.assign(host.style, { position: "fixed", left: "-5000px", top: "0", width: "1280px" });
  document.body.appendChild(host);
  const root = createRoot(host);
  let fonts: string | undefined;
  const picture = async (node: HTMLElement, background?: string) => {
    if (fonts === undefined) fonts = await getFontEmbedCSS(node).catch(() => "");
    // at the corner and upright: PowerPoint places and turns the picture itself
    Object.assign(node.style, { left: "0", top: "0", transform: "none" });
    return toPng(node, {
      pixelRatio: 2,
      fontEmbedCSS: fonts,
      // a picture from another site that may not be read leaves a gap, not a failed file
      imagePlaceholder:
        "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      ...(background ? { backgroundColor: background } : {}),
      width: node.offsetWidth,
      height: Math.max(node.offsetHeight, node.scrollHeight),
      style: { border: "0", borderRadius: "0", margin: "0" },
    });
  };
  try {
    for (const [i, s] of slides.entries()) {
      onProgress(`Đang tạo slide ${i + 1}/${slides.length}…`);
      const out = deck.addSlide();
      if (s.notes) out.addNotes(s.notes);
      flushSync(() => root.render(<SlideCanvas slide={s} step={999} lite stills={stills} />));
      await Promise.all(
        Array.from(host.querySelectorAll("img")).map((x) => x.decode().catch(() => undefined)),
      );
      await new Promise((r) => setTimeout(r, 30));
      if (s.bg?.image || s.bg?.gradient) {
        flushSync(() =>
          root.render(<SlideCanvas slide={{ ...s, elements: [], order: [] }} lite />),
        );
        out.background = { data: await picture(host.querySelector<HTMLElement>(".slide-canvas")!) };
        flushSync(() => root.render(<SlideCanvas slide={s} step={999} lite stills={stills} />));
      } else if (s.bg?.color) out.background = { color: hex(s.bg.color) };
      for (const el of s.elements) {
        if (isNative(el)) addNative(deck, out, el);
        else {
          const node = host.querySelector<HTMLElement>(`[data-el-id="${CSS.escape(el.id)}"]`);
          if (!node || (el.type === "image" && !el.src)) continue;
          const h = Math.max(node.offsetHeight, node.scrollHeight) / node.offsetHeight;
          const box = boxInches(el);
          const link = el.video
            ? videoAddress(el.video)
            : el.geogebra
              ? geogebraAddress(el.geogebra)
              : null;
          out.addImage({
            data: await picture(node),
            ...box,
            h: box.h * h,
            ...(el.alt ? { altText: el.alt } : {}),
            ...(link ? { hyperlink: { url: link } } : {}),
          });
        }
      }
    }
  } finally {
    root.unmount();
    host.remove();
  }
  return deck;
}

function addNative(deck: PptxGenJS, out: PptxGenJS.Slide, el: SlideElement) {
  const box = boxInches(el);
  const fill = el.fill ? { fill: { color: hex(el.fill) } } : {};
  const line = el.stroke && (el.strokeW ?? 1) > 0 ? { line: lineOf(el) } : {};
  if (el.type === "line") {
    out.addShape("line" as PptxGenJS.ShapeType, {
      ...box,
      flipH: !!el.flipH,
      flipV: !!el.flipV,
      line: { ...lineOf(el, 2), ...headsOf(el) },
    });
    return;
  }
  if (el.type === "table" && el.table) {
    const t = el.table;
    const total = t.cols.reduce((a, b) => a + b, 0);
    const high = t.rows.reduce((a, r) => a + r.h, 0);
    const border = {
      type: (t.borderW === 0 ? "none" : "solid") as "none" | "solid",
      pt: pt(t.borderW ?? 1),
      color: hex(t.border ?? "#94a3b8"),
    };
    out.addTable(
      t.rows.map((r) =>
        r.cells
          .filter((c) => !c.covered)
          .map((c) => ({
            text: plainRuns({ ...el, text: c.text, rich: c.rich }) as PptxGenJS.TableCell[],
            options: {
              ...(c.colSpan ? { colspan: c.colSpan } : {}),
              ...(c.rowSpan ? { rowspan: c.rowSpan } : {}),
              ...(c.fill ? { fill: { color: hex(c.fill) } } : {}),
              valign: VALIGN[c.valign ?? "top"],
              border,
            },
          })),
      ),
      {
        x: box.x,
        y: box.y,
        w: box.w,
        colW: t.cols.map((c) => (c / total) * box.w),
        rowH: t.rows.map((r) => (r.h / high) * box.h),
        margin: 0.05,
      },
    );
    return;
  }
  const words = plainRuns(el) as PptxGenJS.TextProps[];
  const shape = el.type === "shape" ? shapeName(el.shape) : null;
  if (!shape && !el.text.trim() && !el.fill && !el.stroke) return;
  out.addText(words, {
    ...box,
    ...fill,
    ...line,
    ...(shape ? { shape: shape as PptxGenJS.ShapeType } : {}),
    ...(shape === "roundRect"
      ? { rectRadius: ((el.radius ?? 16) / 100) * Math.min(box.w, box.h) }
      : {}),
    margin: 5,
    valign: VALIGN[el.valign ?? (shape ? "middle" : "top")],
    wrap: true,
    fit: "none",
  });
}

export async function exportPptx(
  name: string,
  slides: readonly Slide[],
  onProgress: (text: string) => void,
): Promise<void> {
  const deck = await buildPptx(name, slides, onProgress);
  await deck.writeFile({ fileName: `${name}.pptx` });
}
