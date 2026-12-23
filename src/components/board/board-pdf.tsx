// "Tải PDF": every question with its sheets of writing as one A4 file, made on this machine.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  PANE_W,
  SCRATCH,
  headOf,
  lowest,
  pathOf,
  sheetsOf,
  type BoardItem,
  type BoardState,
  type BoardStroke,
} from "@/lib/board/board";
import { BoardQuestion } from "./BoardQuestion";
import { Line } from "./InkPane";
import "./board.css";

const [PAGE_W, PAGE_H, MARGIN] = [595.28, 841.89, 30];
const ROOM = PAGE_H - 2 * MARGIN;
const PX = 1.7;

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  return { c, ctx };
}

/** A sheet of writing, dark on white whatever the board looked like. */
export function drawSheet(strokes: readonly BoardStroke[]): HTMLCanvasElement {
  let top = Infinity;
  for (const s of strokes) for (let i = 1; i < s.p.length; i += 2) top = Math.min(top, s.p[i]!);
  top = Math.max(0, top - 24);
  const { c, ctx } = canvasOf(PANE_W.b * PX, (lowest(strokes) + 24 - top) * PX);
  ctx.scale(PX, PX);
  ctx.translate(0, -top);
  ctx.lineCap = ctx.lineJoin = "round";
  for (const s of strokes) {
    ctx.strokeStyle = ctx.fillStyle = s.c;
    if (s.t !== undefined) {
      ctx.font = /^[A-Za-zα-ωΔ][\d'′₀-₉]*$/.test(s.t)
        ? `italic ${s.w}px "Times New Roman", serif`
        : `${s.w}px "Be Vietnam Pro", Arial, sans-serif`;
      ctx.fillText(s.t, s.p[0]!, s.p[1]! + s.w);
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
  return c;
}

/** The last empty row at or above `y`, so a page never ends in the middle of a line of writing. */
export function cutRow(c: HTMLCanvasElement, y: number, least: number): number {
  const from = Math.max(0, Math.floor(least));
  const h = Math.floor(y) - from;
  if (h <= 0) return y;
  const d = c
    .getContext("2d", { willReadFrequently: true })!
    .getImageData(0, from, c.width, h).data;
  for (let row = h - 1; row >= 0; row--) {
    let clear = true;
    for (let x = 0; x < c.width; x += 2) {
      const i = (row * c.width + x) * 4;
      if (d[i]! + d[i + 1]! + d[i + 2]! < 690) {
        clear = false;
        break;
      }
    }
    if (clear) return from + row;
  }
  return y;
}

export async function saveBoardPdf(
  title: string,
  items: BoardItem[],
  state: BoardState,
  onProgress: (text: string) => void,
): Promise<void> {
  const [{ PDFDocument }, { toCanvas, getFontEmbedCSS }] = await Promise.all([
    import("pdf-lib"),
    import("html-to-image"),
  ]);
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = 0;
  const next = () => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = 0;
  };
  /** puts a picture down at this width, over as many pages as it takes */
  const put = async (c: HTMLCanvasElement, wide: number) => {
    const k = wide / c.width;
    // a short one is not worth cutting
    if (y > 0 && c.height * k > ROOM - y && c.height * k < ROOM * 0.55) next();
    let done = 0;
    while (done < c.height) {
      if (ROOM - y < 40) next();
      const fits = Math.floor((ROOM - y) / k);
      const end = done + fits >= c.height ? c.height : cutRow(c, done + fits, done + fits * 0.55);
      const { c: part, ctx } = canvasOf(c.width, end - done);
      ctx.drawImage(c, 0, -done);
      const image = await doc.embedPng(await bytesOf(part));
      const h = part.height * k;
      page.drawImage(image, { x: MARGIN, y: PAGE_H - MARGIN - y - h, width: wide, height: h });
      y += h;
      done = end;
      if (done < c.height) next();
    }
  };
  const full = PAGE_W - 2 * MARGIN;

  await document.fonts?.ready;
  const head = canvasOf(full * 3, 34 * 3);
  head.ctx.fillStyle = "#0f172a";
  head.ctx.font = `700 ${16 * 3}px "Be Vietnam Pro", Arial, sans-serif`;
  head.ctx.fillText(title, 0, 20 * 3, full * 3);
  await put(head.c, full);

  const written = items.filter((i) => state.ink[i.id]?.q?.length || sheetsOf(state, i.id).length);
  const list = written.length ? written : items;
  const host = document.createElement("div");
  Object.assign(host.style, {
    position: "fixed",
    left: "-5000px",
    top: "0",
    width: `${PANE_W.q}px`,
    background: "#fff",
  });
  document.body.appendChild(host);
  const root = createRoot(host);
  let fonts: string | undefined;
  try {
    for (const [n, i] of list.entries()) {
      onProgress(`Đang tạo PDF: câu ${n + 1}/${list.length}…`);
      flushSync(() =>
        root.render(
          // no observers here: they sleep in a tab that is not in front
          <div key={i.id} className="board-paper">
            <BoardQuestion item={{ ...i, wrong: null }} shown={state.shown.includes(i.id)} />
            <svg>
              {(state.ink[i.id]?.q ?? []).map((x) => (
                <Line key={x.id} s={x} paper="trang" />
              ))}
            </svg>
          </div>,
        ),
      );
      await Promise.all(
        Array.from(host.querySelectorAll("img")).map((x) => x.decode().catch(() => undefined)),
      );
      const low = lowest(state.ink[i.id]?.q ?? []);
      const node = host.firstElementChild as HTMLElement;
      if (low) node.style.minHeight = `${low + 20}px`;
      fonts ??= await getFontEmbedCSS(node).catch(() => "");
      const c = await toCanvas(node, {
        pixelRatio: 2,
        fontEmbedCSS: fonts,
        backgroundColor: "#ffffff",
      });
      await put(c, full * 0.8);
      for (const sheet of sheetsOf(state, i.id)) await put(drawSheet(sheet), full);
      y += 10;
    }
    for (const sheet of sheetsOf(state, SCRATCH)) await put(drawSheet(sheet), full);
  } finally {
    root.unmount();
    host.remove();
  }
  const url = URL.createObjectURL(
    new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${
    title
      .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim() || "Sua bai"
  }.pdf`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
const bytesOf = (c: HTMLCanvasElement) =>
  new Promise<ArrayBuffer>((resolve, reject) =>
    c.toBlob(
      (b) => (b ? b.arrayBuffer().then(resolve, reject) : reject(new Error("Không vẽ được trang"))),
      "image/png",
    ),
  );
