// Pictures of the 3D models of a lesson, for paper and PowerPoint. The textbook solids are drawn
// as line figures; the other scenes are opened out of sight for a moment and photographed.
import { createRoot } from "react-dom/client";
import { LAB_MODEL, SOLID_PREFIX } from "@/lib/slides/model-library";
import { drawFigure, homeOf, toSvg, LIGHT } from "@/lib/lab3d/draw";
import { lookToView } from "@/lib/lab3d/slide";
import type { Slide, SlideElement } from "@/lib/slides/types";
import { solidFigure } from "@/lib/solids/catalog";
import { applyExtras } from "@/lib/solids/extras";
import {
  add,
  figureCenter,
  figureDataUrl,
  figureSvgFromView,
  svgDataUrl,
} from "@/lib/solids/figure";
import { ModelView } from "./ModelView";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** WebGL drawings can only be read back when their buffer is kept. */
async function keepingBuffers<T>(fn: () => Promise<T>): Promise<T> {
  const proto = HTMLCanvasElement.prototype;
  const get = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement, type: string, opts?: object) {
    return get.call(
      this,
      type as "webgl2",
      /webgl/.test(type) ? { ...opts, preserveDrawingBuffer: true } : opts,
    );
  } as typeof get;
  try {
    return await fn();
  } finally {
    proto.getContext = get;
  }
}

async function photograph(el: SlideElement): Promise<string | null> {
  const host = document.createElement("div");
  const box = document.createElement("div");
  Object.assign(host.style, { position: "fixed", left: "-5000px", top: "0" });
  Object.assign(box.style, {
    position: "relative",
    width: `${(el.w / 100) * 1280}px`,
    height: `${(el.h / 100) * 720}px`,
    background: "#fff",
  });
  host.appendChild(box);
  document.body.appendChild(host);
  const root = createRoot(box);
  try {
    root.render(<ModelView id={el.modelId} src={el.src} solid={el.solid} view={el.view} />);
    for (let i = 0; i < 60 && !host.querySelector("canvas"); i++) await wait(100);
    if (!host.querySelector("canvas")) return null;
    await wait(1200);
    const { toPng } = await import("html-to-image");
    return await toPng(box, {
      pixelRatio: 2,
      skipFonts: true,
      // buttons to turn and play the model mean nothing on paper
      filter: (n) =>
        !(n instanceof HTMLElement) ||
        (!n.matches("button,select") &&
          (!n.querySelector("button,select") || !!n.querySelector("canvas"))),
    });
  } catch {
    return null;
  } finally {
    root.unmount();
    host.remove();
  }
}

export async function modelStills(
  slides: readonly Slide[],
  onProgress: (text: string) => void = () => undefined,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const scenes: SlideElement[] = [];
  for (const el of slides.flatMap((s) => s.elements)) {
    if (el.type !== "model3d" || (!el.modelId && !el.src)) continue;
    if (el.modelId === LAB_MODEL && el.lab) {
      const [w, h] = [Math.round(el.w * 12.8), Math.round(el.h * 7.2)];
      const view = el.view ? lookToView(el.view) : homeOf(el.lab);
      const letter = Math.min(30, Math.max(13, Math.min(w, h) / 25));
      out.set(
        el.id,
        svgDataUrl(
          toSvg(drawFigure(el.lab, view, { width: w, height: h, letter }), w, h, LIGHT, false),
        ),
      );
      continue;
    }
    const base = el.modelId?.startsWith(SOLID_PREFIX)
      ? solidFigure(el.modelId.slice(SOLID_PREFIX.length))
      : undefined;
    if (base) {
      const figure = applyExtras(base, el.solid).figure;
      const target = figureCenter(base);
      const v = el.view;
      out.set(
        el.id,
        v
          ? svgDataUrl(
              figureSvgFromView(
                figure,
                // three.js (y up) → mathematical (z up)
                { eye: add(target, [v[0], -v[2], v[1]]), target, up: [0, 0, 1] },
                false,
              ),
            )
          : figureDataUrl(figure),
      );
    } else scenes.push(el);
  }
  if (scenes.length)
    await keepingBuffers(async () => {
      for (const [i, el] of scenes.entries()) {
        onProgress(`Đang chụp mô hình 3D ${i + 1}/${scenes.length}…`);
        const picture = await photograph(el);
        if (picture) out.set(el.id, picture);
      }
    });
  return out;
}
