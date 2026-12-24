// Browser only: read the class's PDF page by page (pdf.js) — a small picture of each page, the
// student QR code on it, the text the teacher typed on it and a fingerprint of its top — and cut
// the PDF into one file per student (pdf-lib, the pages copied as they are). Pure decisions are
// in offline.ts.
import jsQR from "jsqr";
import { parseStudentQr, type PageGroup } from "./offline";

export interface PageInfo {
  index: number;
  /** small picture for the screen (JPEG data URL) */
  thumb: string;
  width: number;
  height: number;
  /** student id from a label's QR code on this page */
  studentId: string | null;
  /** text typed onto the PDF (annotations, form fields) */
  added: string[];
  /** the page's own text layer */
  printed: string[];
  /** grey levels of the top 18 % of the page, 24 × 6 cells, for spotting first pages */
  top: number[];
  /** the top of the page (the whole page when it was scanned sideways) as base64 JPEG, for reading a handwritten mark */
  mark: string;
}

// The legacy build carries polyfills (Uint8Array.prototype.toHex…) that the modern build expects
// from the browser; phones with an older Chrome failed with "a.toHex is not a function".
type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjsPromise: Promise<PdfJs> | null = null;

export async function pdfjs(): Promise<PdfJs> {
  pdfjsPromise ??= (async () => {
    const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const worker = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
    lib.GlobalWorkerOptions.workerSrc = worker;
    return lib;
  })();
  return pdfjsPromise;
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Strings found in a page's annotations: free-text boxes, notes, filled form fields. */
function annotationTexts(list: unknown[]): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && v.trim()) out.push(v.trim());
  };
  for (const a of list as Record<string, unknown>[]) {
    push((a["contentsObj"] as { str?: unknown } | undefined)?.str);
    push(a["contents"]);
    push((a["richText"] as { str?: unknown } | undefined)?.str);
    push(a["fieldValue"]);
    const tc = a["textContent"];
    if (Array.isArray(tc)) push(tc.join(" "));
  }
  return out;
}

function topFingerprint(ctx: CanvasRenderingContext2D, w: number, h: number): number[] {
  const cols = 24;
  const rows = 6;
  const band = Math.max(1, Math.round(h * 0.18));
  const img = ctx.getImageData(0, 0, w, band).data;
  const out: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * w) / cols);
      const x1 = Math.floor(((c + 1) * w) / cols);
      const y0 = Math.floor((r * band) / rows);
      const y1 = Math.floor(((r + 1) * band) / rows);
      let s = 0;
      let n = 0;
      for (let y = y0; y < y1; y += 2)
        for (let x = x0; x < x1; x += 2) {
          const i = (y * w + x) * 4;
          s += img[i]! * 0.299 + img[i + 1]! * 0.587 + img[i + 2]! * 0.114;
          n++;
        }
      out.push(n ? s / n : 255);
    }
  return out;
}

/** Top 24 % of a page (all of it when scanned sideways), at most ~1000 px across, as base64 JPEG. */
function markPicture(canvas: HTMLCanvasElement): string {
  const sideways = canvas.width > canvas.height;
  const srcH = sideways ? canvas.height : Math.max(1, Math.round(canvas.height * 0.24));
  const w = Math.min(canvas.width, sideways ? 1100 : 1000);
  const out = canvasOf(w, (srcH * w) / canvas.width);
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0, canvas.width, srcH, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "";
}

function findQr(ctx: CanvasRenderingContext2D, w: number, h: number): string | null {
  const tryArea = (x: number, y: number, aw: number, ah: number) => {
    const img = ctx.getImageData(x, y, aw, ah);
    const r = jsQR(img.data, aw, ah, { inversionAttempts: "attemptBoth" });
    return r ? parseStudentQr(r.data) : null;
  };
  // the label is usually near the top: look there first, then the whole page
  return tryArea(0, 0, w, Math.round(h * 0.4)) ?? tryArea(0, 0, w, h) ?? null;
}

/**
 * Read every page. `onPage` reports progress (pages done, total). The PDF bytes are copied, so
 * the caller keeps its own for splitting.
 */
export async function readPdfPages(
  bytes: Uint8Array,
  onPage?: (done: number, total: number) => void,
): Promise<PageInfo[]> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  const out: PageInfo[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      // about 1400 px across: a 2 cm label QR gets ~5 px a module
      const viewport = page.getViewport({ scale: Math.min(3, 1400 / base.width) });
      const canvas = canvasOf(viewport.width, viewport.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const [annots, text] = await Promise.all([
        page.getAnnotations().catch(() => []),
        page.getTextContent().catch(() => ({ items: [] as unknown[] })),
      ]);
      const thumbW = 240;
      const thumb = canvasOf(thumbW, (thumbW * canvas.height) / canvas.width);
      thumb.getContext("2d")!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
      out.push({
        index: i - 1,
        thumb: thumb.toDataURL("image/jpeg", 0.7),
        width: canvas.width,
        height: canvas.height,
        studentId: findQr(ctx, canvas.width, canvas.height),
        added: annotationTexts(annots as unknown[]),
        printed: (text.items as { str?: string }[]).flatMap((t) =>
          t.str && t.str.trim() ? [t.str.trim()] : [],
        ),
        top: topFingerprint(ctx, canvas.width, canvas.height),
        mark: markPicture(canvas),
      });
      page.cleanup();
      onPage?.(i, doc.numPages);
    }
  } finally {
    await task.destroy();
  }
  return out;
}

/** Every page as a picture, one after another as they are ready. */
export async function pagePictures(
  bytes: Uint8Array,
  onPage: (p: { src: string; w: number; h: number }, index: number, total: number) => boolean,
  width = 1200,
): Promise<void> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  try {
    for (let i = 0; i < doc.numPages; i++) {
      const page = await doc.getPage(i + 1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / base.width });
      const canvas = canvasOf(viewport.width, viewport.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const src = canvas.toDataURL("image/jpeg", 0.85);
      if (!onPage({ src, w: canvas.width, h: canvas.height }, i, doc.numPages)) return;
      canvas.width = canvas.height = 0;
    }
  } finally {
    await task.destroy();
  }
}

/** A bigger picture of one page, for looking closely (JPEG data URL). */
export async function pagePicture(bytes: Uint8Array, index: number, width = 1000): Promise<string> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(index + 1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / base.width });
    const canvas = canvasOf(viewport.width, viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    await task.destroy();
  }
}

/**
 * Opens the class PDF once and returns a function that cuts one paper out of it (its pages
 * copied as they are). Cutting papers one at a time lets the caller upload a paper while the
 * next one is being cut, and keeps only a few of them in memory.
 */
export async function openSplitter(
  bytes: Uint8Array,
): Promise<(g: PageGroup) => Promise<Uint8Array>> {
  const { PDFDocument } = await import("pdf-lib");
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return async (g) => {
    const doc = await PDFDocument.create();
    const pages = await doc.copyPages(
      src,
      Array.from({ length: g.count }, (_, k) => g.start + k),
    );
    for (const p of pages) doc.addPage(p);
    // no object streams: saving is noticeably faster and the pictures are already compressed
    return doc.save({ useObjectStreams: false });
  };
}

/** One PDF per paper: the paper's pages copied from the original (typed marks included). */
export async function splitPdf(bytes: Uint8Array, groups: PageGroup[]): Promise<Uint8Array[]> {
  const cut = await openSplitter(bytes);
  const out: Uint8Array[] = [];
  for (const g of groups) out.push(await cut(g));
  return out;
}
