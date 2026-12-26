// Browser only: the pages of a PDF (or photos of pages) for "PDF sang Word": a sharp picture for
// the AI, the text the PDF carries, where its own pictures are, and figures cut out at print size.
import type { Drawn } from "@/lib/latex/docx";
import type { Marks } from "@/lib/pdfword/marks";
import { pictureBoxes, type Box, type Ink } from "@/lib/pdfword/pdfword";
import { pdfjs } from "@/lib/offline/pdf-pages";
import { marksOf, type PdfPageLike } from "./pdf-marks";

const LONG = 2200;
const INK = 1200;

export interface SourcePage {
  /** for the AI, base64 JPEG */
  picture: string;
  /** for the screen */
  url: string;
  /** points */
  w: number;
  h: number;
  text: string;
  pictures: Box[];
  ink: Ink;
  /** every letter and stroke, to read the page without an AI; null for photos */
  marks: Marks | null;
}
export interface Source {
  name: string;
  pages: number;
  read: (n: number) => Promise<SourcePage>;
  cut: (n: number, boxes: readonly Box[]) => Promise<Drawn[]>;
  close: () => void;
}

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  return { c, ctx };
}
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((done, fail) =>
    c.toBlob((b) => (b ? done(b) : fail(new Error("Không lưu được ảnh của trang"))), type, q),
  );
async function base64(b: Blob) {
  const url = await new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(r.result as string);
    r.onerror = () => fail(new Error("Không đọc được ảnh của trang"));
    r.readAsDataURL(b);
  });
  return url.slice(url.indexOf(",") + 1);
}
function inkOf(page: HTMLCanvasElement): Ink {
  const k = Math.min(1, INK / Math.max(page.width, page.height));
  const { c, ctx } = canvasOf(page.width * k, page.height * k);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(page, 0, 0, c.width, c.height);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const dark = new Uint8Array(c.width * c.height);
  for (let i = 0; i < dark.length; i++)
    dark[i] =
      data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114 < 205 ? 1 : 0;
  return { w: c.width, h: c.height, dark };
}
async function cutFrom(
  canvas: HTMLCanvasElement,
  points: { w: number; h: number },
  boxes: readonly Box[],
  photo: boolean,
): Promise<Drawn[]> {
  const out: Drawn[] = [];
  for (const b of boxes) {
    const { c, ctx } = canvasOf(b.w * canvas.width, b.h * canvas.height);
    ctx.drawImage(canvas, -b.x * canvas.width, -b.y * canvas.height);
    const type = photo ? "jpeg" : "png";
    const blob = await blobOf(c, `image/${type}`, 0.92);
    out.push({
      data: new Uint8Array(await blob.arrayBuffer()),
      type,
      w: b.w * points.w,
      h: b.h * points.h,
    });
  }
  return out;
}

type Matrix = [number, number, number, number, number, number];
const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

export async function openPdf(name: string, bytes: Uint8Array): Promise<Source> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: bytes.slice(), fontExtraProperties: true });
  const doc = await task.promise.catch((e: Error) => {
    throw new Error(
      e?.name === "PasswordException"
        ? "File PDF có mật khẩu, hãy bỏ mật khẩu rồi chọn lại."
        : "Không mở được file PDF này.",
    );
  });
  const scans = new Map<number, boolean>();
  async function draw(n: number, long: number) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: long / Math.max(base.width, base.height) });
    const { c, ctx } = canvasOf(viewport.width, viewport.height);
    await page.render({ canvas: c, canvasContext: ctx, viewport }).promise;
    return { page, base, c };
  }
  return {
    name,
    pages: doc.numPages,
    async read(n) {
      const { page, base, c } = await draw(n, LONG);
      const content = await page.getTextContent().catch(() => null);
      const text = (content?.items ?? [])
        .map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : "") : ""))
        .join("")
        .normalize("NFC")
        .trim();
      const found: Box[] = [];
      let whole = false;
      const list = await page.getOperatorList().catch(() => null);
      if (list) {
        const { OPS } = lib;
        const images = new Set<number>([
          OPS.paintImageXObject,
          OPS.paintInlineImageXObject,
          OPS.paintImageMaskXObject,
        ]);
        let now = base.transform as unknown as Matrix;
        const stack: Matrix[] = [];
        list.fnArray.forEach((fn: number, i: number) => {
          const args = list.argsArray[i] as unknown[] | null;
          if (fn === OPS.save) stack.push(now);
          else if (fn === OPS.restore) now = stack.pop() ?? now;
          else if (fn === OPS.transform) now = times(now, args as unknown as Matrix);
          else if (fn === OPS.paintFormXObjectBegin) {
            stack.push(now);
            if (args?.[0]) now = times(now, Array.from(args[0] as number[]) as Matrix);
          } else if (fn === OPS.paintFormXObjectEnd) now = stack.pop() ?? now;
          else if (images.has(fn)) {
            const xs = [now[4], now[4] + now[0], now[4] + now[2], now[4] + now[0] + now[2]];
            const ys = [now[5], now[5] + now[1], now[5] + now[3], now[5] + now[1] + now[3]];
            const x = Math.max(0, Math.min(...xs)) / base.width;
            const y = Math.max(0, Math.min(...ys)) / base.height;
            const b = {
              x,
              y,
              w: Math.min(base.width, Math.max(...xs)) / base.width - x,
              h: Math.min(base.height, Math.max(...ys)) / base.height - y,
            };
            if (b.w * b.h > 0.6) whole = true;
            found.push(b);
          }
        });
      }
      scans.set(n, whole && text.length < 200);
      const blob = await blobOf(c, "image/jpeg", 0.88);
      // the page has been drawn, so its fonts are there to be measured
      const marks = await marksOf(
        page as unknown as PdfPageLike,
        lib.OPS as unknown as Record<string, number>,
        { width: base.width, height: base.height, transform: base.transform as number[] },
      ).catch(() => null);
      page.cleanup();
      return {
        marks,
        picture: await base64(blob),
        url: URL.createObjectURL(blob),
        w: base.width,
        h: base.height,
        text,
        pictures: pictureBoxes(found),
        ink: inkOf(c),
      };
    },
    async cut(n, boxes) {
      if (!boxes.length) return [];
      // 300 dots an inch on A4
      const { page, base, c } = await draw(n, 3500);
      const out = await cutFrom(c, { w: base.width, h: base.height }, boxes, !!scans.get(n));
      page.cleanup();
      return out;
    },
    close: () => void task.destroy(),
  };
}

/** Photos of pages, one page each. */
export function openPhotos(name: string, files: File[]): Source {
  async function draw(n: number, long: number) {
    const img = await createImageBitmap(files[n - 1]!, { imageOrientation: "from-image" }).catch(
      () => {
        throw new Error(`Không đọc được ảnh ${files[n - 1]!.name}`);
      },
    );
    const k = Math.min(1, long / Math.max(img.width, img.height));
    const { c, ctx } = canvasOf(img.width * k, img.height * k);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const points = 595 / Math.min(c.width, c.height);
    return { c, w: c.width * points, h: c.height * points };
  }
  return {
    name,
    pages: files.length,
    async read(n) {
      const { c, w, h } = await draw(n, LONG);
      const blob = await blobOf(c, "image/jpeg", 0.88);
      return {
        marks: null,
        picture: await base64(blob),
        url: URL.createObjectURL(blob),
        w,
        h,
        text: "",
        pictures: [],
        ink: inkOf(c),
      };
    },
    async cut(n, boxes) {
      if (!boxes.length) return [];
      const { c, w, h } = await draw(n, 4000);
      return cutFrom(c, { w, h }, boxes, true);
    },
    close: () => undefined,
  };
}
