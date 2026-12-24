// Pictures of formulas for MathType objects: typeset by KaTeX out of sight, many on one sheet,
// photographed once and cut apart. Word shows these until MathType opens the formula.
import katex from "katex";
import "katex/dist/katex.min.css";
import type { Asked, Picture } from "@/lib/docconv/convert";
import "./doctools.css";

const SHARP = 4;
const PER_SHEET = 24;
const PX = 96 / 72;
const FAMILIES = ["Main", "Math", "AMS", "Caligraphic", "Script", "Fraktur"]
  .concat(["Size1", "Size2", "Size3", "Size4"])
  .map((f) => `KaTeX_${f}`)
  .concat(['"Formula Times"', '"Formula Symbol"']);
/** One sign each, where KaTeX lays a stroke over another sign and the two would not meet. */
const SIGNS = {
  "\\ne": '\\mathrel{\\char"2260}',
  "\\neq": "\\ne",
  "\\notin": '\\mathrel{\\char"2209}',
};

export async function drawFormulas(
  list: Asked[],
  onProgress: (text: string) => void,
): Promise<(Picture | null)[]> {
  const { toCanvas, getFontEmbedCSS } = await import("html-to-image");
  const out: (Picture | null)[] = [];
  const known = new Map<string, Picture | null>();
  const keyOf = (a: Asked) => `${a.pt}|${a.color}|${a.display}|${a.tex}`;
  const todo = [...new Map(list.map((a) => [keyOf(a), a])).values()];
  const host = document.createElement("div");
  host.className = "formula-sheet";
  document.body.appendChild(host);
  // the library packs only the fonts it sees in use, so every family is shown to it once: a
  // sheet must not borrow letters from this computer because the first one had no ℝ or √
  const every = document.createElement("div");
  for (const f of FAMILIES) {
    const span = document.createElement("span");
    span.style.fontFamily = f;
    span.textContent = "x";
    every.appendChild(span);
  }
  host.appendChild(every);
  try {
    // the letters must be there before anything is measured
    await Promise.all(
      FAMILIES.flatMap((f) =>
        ["", "italic "].map((look) =>
          document.fonts?.load(`${look}16px ${f}`, "xếα≤").catch(() => undefined),
        ),
      ),
    );
    const fonts = await getFontEmbedCSS(every);
    for (let i = 0; i < todo.length; i += PER_SHEET) {
      onProgress(`Đang vẽ công thức ${Math.min(i + PER_SHEET, todo.length)}/${todo.length}…`);
      const part = todo.slice(i, i + PER_SHEET);
      const sheet = document.createElement("div");
      sheet.className = "sheet";
      const cells = part.map((a) => {
        const row = document.createElement("div");
        const cell = document.createElement("span");
        cell.className = "cell";
        cell.style.fontSize = `${a.pt * PX}px`;
        cell.style.color = a.color ?? "#000";
        try {
          katex.render(a.display ? `\\displaystyle ${a.tex}` : a.tex, cell, {
            strict: false,
            throwOnError: true,
            output: "html",
            macros: { ...SIGNS, "\\ss": "\\mathrel{/\\mkern-1mu/}", "\\parallel": "\\ss" },
          });
        } catch {
          cell.textContent = "";
        }
        // a mark on the line of writing, to measure how deep the formula hangs
        const mark = document.createElement("i");
        cell.appendChild(mark);
        row.appendChild(cell);
        sheet.appendChild(row);
        return { a, cell, mark };
      });
      host.replaceChildren(sheet);
      const canvas = await toCanvas(sheet, {
        pixelRatio: SHARP,
        fontEmbedCSS: fonts,
        backgroundColor: "#ffffff",
      });
      const origin = sheet.getBoundingClientRect();
      const k = canvas.width / origin.width;
      for (const { a, cell, mark } of cells) {
        const r = cell.getBoundingClientRect();
        const base = mark.getBoundingClientRect().bottom;
        if (r.width < 2) {
          known.set(keyOf(a), null);
          continue;
        }
        const box = trim(canvas, {
          x: Math.floor((r.left - origin.left - 3) * k),
          y: Math.floor((r.top - origin.top - 5) * k),
          w: Math.ceil((r.width + 6) * k),
          h: Math.ceil((r.height + 10) * k),
        });
        if (!box) {
          known.set(keyOf(a), null);
          continue;
        }
        const c = document.createElement("canvas");
        c.width = box.w;
        c.height = box.h;
        c.getContext("2d")!.drawImage(canvas, -box.x, -box.y);
        const blob = await new Promise<Blob | null>((done) => c.toBlob(done, "image/png"));
        const pt = 1 / k / PX;
        known.set(
          keyOf(a),
          blob && {
            png: new Uint8Array(await blob.arrayBuffer()),
            w: box.w * pt,
            h: box.h * pt,
            down: Math.max(0, (box.y + box.h - (base - origin.top) * k) * pt),
          },
        );
      }
    }
  } finally {
    host.remove();
  }
  for (const a of list) out.push(known.get(keyOf(a)) ?? null);
  return out;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The inked part, with a hair of white around. */
function trim(c: HTMLCanvasElement, b: Box): Box | null {
  const x0 = Math.max(0, b.x);
  const y0 = Math.max(0, b.y);
  const w = Math.min(c.width - x0, b.w);
  const h = Math.min(c.height - y0, b.h);
  if (w < 1 || h < 1) return null;
  const d = c.getContext("2d", { willReadFrequently: true })!.getImageData(x0, y0, w, h).data;
  let [l, t, r, m] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i]! + d[i + 1]! + d[i + 2]! > 740) continue;
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      m = Math.max(m, y);
    }
  if (r < 0) return null;
  const pad = 3;
  const left = Math.max(0, l - pad);
  const top = Math.max(0, t - pad);
  return {
    x: x0 + left,
    y: y0 + top,
    w: Math.min(w, r + pad + 1) - left,
    h: Math.min(h, m + pad + 1) - top,
  };
}
