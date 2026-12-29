// Browser only: photos of papers made small enough to keep and to send, PDF pages as photos.
export interface Photo {
  blob: Blob;
  url: string;
  w: number;
  h: number;
}
/** Long side in pixels: small handwriting is still read, a photo stays near 400 KB. */
const LONG = 1900;

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  return { c, ctx };
}
async function photoOf(c: HTMLCanvasElement): Promise<Photo> {
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done, "image/jpeg", 0.82));
  if (!blob) throw new Error("Không lưu được ảnh");
  return { blob, url: URL.createObjectURL(blob), w: c.width, h: c.height };
}
export async function shrink(source: CanvasImageSource, w: number, h: number): Promise<Photo> {
  const k = Math.min(1, LONG / Math.max(w, h));
  const { c, ctx } = canvasOf(w * k, h * k);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return photoOf(c);
}
export async function photoFromFile(file: Blob, name = "này"): Promise<Photo> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error(`Không đọc được ảnh ${name}`);
  });
  try {
    return await shrink(img, img.width, img.height);
  } finally {
    img.close();
  }
}
/** So many quarter turns clockwise. */
export async function turned(blob: Blob, quarters = 1): Promise<Photo> {
  const img = await createImageBitmap(blob);
  const k = ((quarters % 4) + 4) % 4;
  const { c, ctx } = k % 2 ? canvasOf(img.height, img.width) : canvasOf(img.width, img.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((k * Math.PI) / 2);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  img.close();
  return photoOf(c);
}
/** Photos and PDFs, page by page in the order given. */
export async function photosFrom(
  files: File[],
  onProgress: (text: string) => void,
  most = 400,
): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const f of files) {
    if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") {
      const { pdfjs } = await import("@/lib/offline/pdf-pages");
      const lib = await pdfjs();
      const task = lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) });
      try {
        const doc = await task.promise;
        for (let n = 1; n <= doc.numPages && out.length < most; n++) {
          onProgress(`Đang đọc trang ${n}/${doc.numPages}…`);
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({
            scale: Math.min(4, LONG / Math.max(base.width, base.height)),
          });
          const { c, ctx } = canvasOf(viewport.width, viewport.height);
          await page.render({ canvas: c, canvasContext: ctx, viewport }).promise;
          out.push(await photoOf(c));
          page.cleanup();
        }
      } finally {
        await task.destroy();
      }
    } else if (f.type.startsWith("image/")) {
      onProgress(`Đang đọc ảnh ${out.length + 1}…`);
      out.push(await photoFromFile(f, f.name));
    } else throw new Error(`${f.name}: hãy chọn ảnh hoặc file PDF`);
  }
  return out;
}
export async function base64Of(blob: Blob): Promise<string> {
  const url = await new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result));
    r.onerror = () => fail(new Error("Không đọc được ảnh"));
    r.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

/** Exam, key and marking guide for the AI: Word as text (marked answers in ⟦ ⟧), the rest as pictures. */
export async function readSources(
  files: File[],
  onProgress: (text: string) => void,
): Promise<{ text: string; photos: Photo[] }> {
  let text = "";
  const pictures: File[] = [];
  const photos: Photo[] = [];
  for (const f of files) {
    if (/\.docx$/i.test(f.name)) {
      onProgress(`Đang đọc ${f.name}…`);
      const { readDocx, imageMime } = await import("@/lib/exam/docx-reader");
      const doc = readDocx(new Uint8Array(await f.arrayBuffer()));
      text += `\n--- ${f.name} ---\n`;
      for (const p of doc.paragraphs) {
        let line = "";
        for (const t of p) {
          if (t.kind === "text" || t.kind === "math") {
            const s = t.kind === "text" ? t.text : `$${t.tex}$`;
            line += t.marked && s.trim() ? `⟦${s}⟧` : s;
          } else if (t.kind === "image" && photos.length < 10) {
            const bytes = doc.media.get(t.path);
            const mime = imageMime(t.path);
            if (!bytes || !mime) continue;
            try {
              photos.push(await photoFromFile(new Blob([bytes as BlobPart], { type: mime })));
              line += ` (hình: ảnh Trang ${photos.length}) `;
            } catch {
              // a picture the browser cannot show is left out
            }
          }
        }
        if (line.trim()) text += `${line.replace(/⟧(\s*)⟦/g, "$1")}\n`;
      }
    } else if (/\.doc$/i.test(f.name))
      throw new Error(`${f.name}: file .doc cũ, hãy lưu lại thành .docx`);
    else pictures.push(f);
  }
  photos.push(...(await photosFrom(pictures, onProgress, 24)));
  if (photos.length > 24) throw new Error("Đề và đáp án dài quá 24 trang ảnh, hãy bớt lại");
  return { text: text.trim(), photos };
}
