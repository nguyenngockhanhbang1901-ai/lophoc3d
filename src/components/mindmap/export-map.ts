// A mind map as a picture or a one-page PDF, made on this machine.
import type { CanvasHandle } from "./MapCanvas";

const EDGE = 28;
export async function mapPicture(canvas: CanvasHandle, sharp = 2.2): Promise<HTMLCanvasElement> {
  const world = canvas.world();
  if (!world) throw new Error("Sơ đồ chưa sẵn sàng");
  const b = canvas.laid().bounds;
  const [w, h] = [Math.ceil(b.w + 2 * EDGE), Math.ceil(b.h + 2 * EDGE)];
  const { toCanvas, getFontEmbedCSS } = await import("html-to-image");
  await document.fonts?.ready;
  const fontEmbedCSS = await getFontEmbedCSS(world).catch(() => "");
  // phones refuse canvases much over 16 million pixels
  const pixelRatio = Math.min(sharp, 8000 / w, 8000 / h, Math.sqrt(16_000_000 / (w * h)));
  return toCanvas(world, {
    width: w,
    height: h,
    pixelRatio,
    fontEmbedCSS,
    backgroundColor: "#ffffff",
    style: {
      transform: `translate(${EDGE - b.x}px, ${EDGE - b.y}px)`,
      transition: "none",
      width: `${w}px`,
      height: `${h}px`,
    },
    filter: (n) => !(n instanceof Element && n.classList.contains("mm-knob")),
  });
}
export const blobOf = (c: HTMLCanvasElement, type = "image/png", q?: number): Promise<Blob> =>
  new Promise((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(new Error("Không tạo được ảnh sơ đồ"))), type, q),
  );

export async function mapPdf(c: HTMLCanvasElement, title: string): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const lying = c.width >= c.height;
  const [short, long] = [595.28, 841.89];
  const page = doc.addPage(lying ? [long, short] : [short, long]);
  const image = await doc.embedJpg(await (await blobOf(c, "image/jpeg", 0.93)).arrayBuffer());
  const [W, H] = [page.getWidth() - 36, page.getHeight() - 36];
  const k = Math.min(W / c.width, H / c.height);
  const [w, h] = [c.width * k, c.height * k];
  page.drawImage(image, {
    x: (page.getWidth() - w) / 2,
    y: (page.getHeight() - h) / 2,
    width: w,
    height: h,
  });
  return new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
/** "Bài 5. Giá trị …" → a file name every system takes */
export const fileName = (title: string) =>
  `So do tu duy - ${title
    .replace(/\$[^$]*\$/g, " ")
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90)}`;
