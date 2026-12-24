// Browser only: strokes on a canvas, for the PDF and for the AI that reads handwriting.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  PANE_W,
  headOf,
  isWords,
  lowest,
  pathOf,
  runsOf,
  type BoardStroke,
} from "@/lib/board/board";
import { boxOf } from "@/lib/board/shapes";
import { Formulas } from "./Formulas";
import "./board.css";

export const PX = 1.7;
export function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  return { c, ctx };
}
function drawInk(ctx: CanvasRenderingContext2D, strokes: readonly BoardStroke[]) {
  ctx.lineCap = ctx.lineJoin = "round";
  for (const s of strokes) {
    if (s.x !== undefined) continue;
    ctx.strokeStyle = ctx.fillStyle = s.c;
    if (s.t !== undefined) {
      ctx.font = /^[A-Za-zα-ωΔ][\d'′₀-₉]*$/.test(s.t)
        ? `italic ${s.w}px "Times New Roman", serif`
        : `${s.w}px "Be Vietnam Pro", Arial, sans-serif`;
      ctx.fillText(s.t, s.p[0]!, s.p[1]! + s.w);
      continue;
    }
    if (s.f) {
      for (const r of runsOf(s)) {
        ctx.lineWidth = r.w;
        ctx.stroke(new Path2D(r.d));
      }
      continue;
    }
    ctx.globalAlpha = s.m ? 0.4 : 1;
    ctx.lineWidth = s.w;
    ctx.setLineDash(s.d ? [s.w * 2.5 + 4, s.w * 2 + 5] : []);
    ctx.stroke(new Path2D(pathOf(s.p, !!s.s)));
    ctx.setLineDash([]);
    if (s.a && s.p.length > 3) ctx.stroke(new Path2D(headOf(s.p, s.w)));
    if (s.a === 2 && s.p.length > 3) ctx.stroke(new Path2D(headOf(s.p, s.w, true)));
    ctx.globalAlpha = 1;
  }
}

/** A sheet of writing, dark on white whatever the board looked like. */
export async function drawSheet(
  strokes: readonly BoardStroke[],
  width: number = PANE_W.b,
): Promise<HTMLCanvasElement> {
  let top = Infinity;
  for (const s of strokes) for (let i = 1; i < s.p.length; i += 2) top = Math.min(top, s.p[i]!);
  top = Math.max(0, top - 24);
  const high = lowest(strokes) + 24;
  const { c, ctx } = canvasOf(width * PX, (high - top) * PX);
  ctx.scale(PX, PX);
  ctx.translate(0, -top);
  drawInk(ctx, strokes);
  if (strokes.some((s) => s.x !== undefined)) {
    const { toCanvas, getFontEmbedCSS } = await import("html-to-image");
    const host = document.createElement("div");
    Object.assign(host.style, { position: "fixed", left: "-9000px", top: "0" });
    const inner = document.createElement("div");
    Object.assign(inner.style, { position: "relative", width: `${width}px`, height: `${high}px` });
    host.appendChild(inner);
    document.body.appendChild(host);
    const root = createRoot(inner);
    try {
      flushSync(() => root.render(createElement(Formulas, { strokes, paper: "trang" })));
      await document.fonts?.ready;
      const fontEmbedCSS = await getFontEmbedCSS(inner).catch(() => "");
      ctx.drawImage(await toCanvas(inner, { pixelRatio: 2, fontEmbedCSS }), 0, 0, width, high);
    } finally {
      root.unmount();
      host.remove();
    }
  }
  return c;
}

/** Handwriting cut out as a picture the AI can read: base64 JPEG. */
export function inkPicture(strokes: readonly BoardStroke[]): string {
  const b = boxOf(strokes)!;
  const room = 24;
  const k = Math.min(2.2, 1800 / (Math.max(b.w, b.h) + 2 * room));
  const { c, ctx } = canvasOf((b.w + 2 * room) * k, (b.h + 2 * room) * k);
  ctx.scale(k, k);
  ctx.translate(room - b.x, room - b.y);
  // black on white, whatever the colours
  drawInk(
    ctx,
    strokes
      .filter((s) => !s.m && !(isWords(s) && s.x !== undefined))
      .map((s) => ({ ...s, c: "#000000" })),
  );
  return c.toDataURL("image/jpeg", 0.9).split(",")[1]!;
}
