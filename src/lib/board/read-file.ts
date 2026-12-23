// Browser only: an exam file as questions for the board. Word is read as text, formulas and
// pictures; a PDF is cut into pictures at "Câu n"; photos and scans are given back as pages for
// the teacher to cut by hand.
import type { BoardItem } from "./board";
import type { QuestionMedia } from "@/lib/exam/questions";
import { splitPdfWords, type PdfPageWords, type Region } from "./pdf-split";

export interface DraftItem extends Omit<BoardItem, "pictures" | "solution"> {
  /** object or data addresses, not stored yet */
  pictures: string[];
  solution: string[];
}
/** A page to cut from. */
export interface SheetPage {
  src: string;
  w: number;
  h: number;
}
export interface ReadResult {
  title: string;
  items: DraftItem[];
  pages: SheetPage[];
}

const newId = () => crypto.randomUUID().slice(0, 13);
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];
/** "Câu 3", or "II.3" once the numbering starts again. */
export function labelsOf(q: { number: number; part: number }[]): string[] {
  const parts = q.some((x) => x.part > 1);
  return q.map((x) => (parts ? `${ROMAN[x.part] ?? x.part}.${x.number}` : `Câu ${x.number}`));
}
export const drawn = (label: string, pictures: string[], solution: string[] = []): DraftItem => ({
  id: newId(),
  label,
  body: null,
  pictures,
  solution,
  wrong: null,
});

export async function readExamFiles(
  files: File[],
  onProgress: (text: string) => void,
): Promise<ReadResult> {
  const first = files[0];
  if (!first) throw new Error("Chưa chọn file");
  const title = first.name
    .replace(/\.[^.]+$/, "")
    .replace(/[_]+/g, " ")
    .slice(0, 150);
  if (files.every((f) => f.type.startsWith("image/"))) {
    const pages: SheetPage[] = [];
    for (const f of files) pages.push(await photoPage(f));
    return { title, items: [], pages };
  }
  if (files.length > 1) throw new Error("Mỗi lần chỉ đọc một file Word hoặc PDF (ảnh thì nhiều)");
  if (/\.docx$/i.test(first.name)) return { title, items: await fromWord(first), pages: [] };
  if (/\.pdf$/i.test(first.name)) return { title, ...(await fromPdf(first, onProgress)) };
  if (/\.doc$/i.test(first.name))
    throw new Error("File .doc cũ: hãy mở bằng Word, chọn Lưu thành dạng .docx rồi gửi lại.");
  throw new Error("Hãy chọn file Word .docx, PDF hoặc ảnh chụp đề");
}

async function fromWord(file: File): Promise<DraftItem[]> {
  const { readDocx, imageMime } = await import("@/lib/exam/docx-reader");
  const { splitQuestions } = await import("@/lib/exam/word-import");
  const { compactOptionMedia } = await import("@/lib/exam/questions");
  const { imageFileToDataUrl } = await import("@/components/slides/media-files");
  const doc = readDocx(new Uint8Array(await file.arrayBuffer()));
  const found = splitQuestions(doc.paragraphs);
  if (!found.length)
    throw new Error("Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng “Câu 1.”, “Câu 2:”…");
  const picture = async (path: string | null | undefined): Promise<QuestionMedia | null> => {
    const bytes = path ? doc.media.get(path) : undefined;
    const mime = path ? imageMime(path) : null;
    if (!bytes || !mime) return null;
    try {
      const src = await imageFileToDataUrl(new File([bytes as BlobPart], "hinh", { type: mime }));
      return { kind: "image", src };
    } catch {
      return null;
    }
  };
  let part = 1;
  let last = 0;
  const numbers = found.map((q, i) => {
    const number = q.number ?? i + 1;
    if (last && number <= last) part++;
    last = number;
    return { number, part };
  });
  const labels = labelsOf(numbers);
  const out: DraftItem[] = [];
  for (const [i, q] of found.entries()) {
    let body = q.body;
    if (q.mediaPath) body = { ...body, media: await picture(q.mediaPath) };
    if (q.optionMediaPaths) {
      const list = [];
      for (const path of q.optionMediaPaths) list.push(await picture(path));
      body = { ...body, optionMedia: compactOptionMedia(list) };
    }
    out.push({ ...drawn(labels[i]!, []), body });
  }
  return out;
}

const canvasOf = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  return { c, ctx };
};
const asUrl = (c: HTMLCanvasElement, type = "image/webp", quality = 0.9) =>
  new Promise<string>((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(URL.createObjectURL(b)) : reject(new Error("Không cắt được hình"))),
      type,
      quality,
    ),
  );

/** Empty rows at the top and bottom, empty columns at both sides taken off. */
function trimmed(c: HTMLCanvasElement): HTMLCanvasElement | null {
  const { width: w, height: h } = c;
  const d = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i]! + d[i + 1]! + d[i + 2]! < 600) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  if (y1 - y0 < 4) return null;
  const pad = 8;
  // the width stays whole, so all the questions of a page keep one letter size
  const top = Math.max(0, y0 - pad);
  const bottom = Math.min(h, y1 + pad);
  const left = Math.max(0, x0 - pad);
  const right = Math.min(w, Math.max(x1 + pad, left + w * 0.8));
  const { c: out, ctx } = canvasOf(right - left, bottom - top);
  ctx.drawImage(c, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

async function fromPdf(
  file: File,
  onProgress: (text: string) => void,
): Promise<Omit<ReadResult, "title">> {
  const { pdfjs } = await import("@/lib/offline/pdf-pages");
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    if (doc.numPages > 40) throw new Error("File dài quá 40 trang, hãy tách bớt rồi gửi lại");
    const canvases: HTMLCanvasElement[] = [];
    const words: PdfPageWords[] = [];
    const pages: SheetPage[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      onProgress(`Đang đọc trang ${n}/${doc.numPages}…`);
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(3, 1500 / base.width);
      const viewport = page.getViewport({ scale });
      const { c, ctx } = canvasOf(viewport.width, viewport.height);
      await page.render({ canvas: c, canvasContext: ctx, viewport }).promise;
      const text = await page.getTextContent();
      words.push({
        w: c.width,
        h: c.height,
        words: text.items.flatMap((t) => {
          if (!("str" in t) || !t.str.trim()) return [];
          const m = lib.Util.transform(viewport.transform, t.transform) as number[];
          const h = Math.hypot(m[2]!, m[3]!);
          return [{ text: t.str, x: m[4]!, y: m[5]! - h * 0.85, w: t.width * scale, h }];
        }),
      });
      canvases.push(c);
      pages.push({ src: await asUrl(c, "image/webp", 0.85), w: c.width, h: c.height });
      page.cleanup();
    }
    // a cut goes through the nearest empty row above, clear of tall formulas and accents
    const clear = (r: Region, y: number) => {
      const c = canvases[r.page]!;
      const reach = Math.round(c.height * 0.018);
      const from = Math.max(0, Math.round(y) - reach);
      const h = Math.min(c.height, Math.round(y) + 3) - from;
      const w = Math.round(r.x1 - r.x0);
      if (h < 2) return y;
      const d = c
        .getContext("2d", { willReadFrequently: true })!
        .getImageData(Math.round(r.x0), from, w, h).data;
      for (let row = h - 1; row >= 0; row--) {
        let dark = 0;
        for (let x = 0; x < w; x++) {
          const i = (row * w + x) * 4;
          if (d[i]! + d[i + 1]! + d[i + 2]! < 600) dark++;
        }
        if (!dark) return from + row;
      }
      return y;
    };
    const cut = async (regions: Region[]): Promise<string[]> => {
      const out: string[] = [];
      for (const whole of regions) {
        const r = { ...whole, y0: clear(whole, whole.y0), y1: clear(whole, whole.y1) };
        const { c, ctx } = canvasOf(r.x1 - r.x0, r.y1 - r.y0);
        ctx.drawImage(canvases[r.page]!, -r.x0, -r.y0);
        const t = trimmed(c);
        if (t) out.push(await asUrl(t));
      }
      return out.slice(0, 12);
    };
    const found = splitPdfWords(words);
    const labels = labelsOf(found);
    const items: DraftItem[] = [];
    for (const [i, q] of found.entries()) {
      onProgress(`Đang cắt câu ${i + 1}/${found.length}…`);
      const pictures = await cut(q.regions);
      if (pictures.length) items.push(drawn(labels[i]!, pictures, await cut(q.solution)));
    }
    return { items, pages };
  } finally {
    await task.destroy();
  }
}

async function photoPage(file: File): Promise<SheetPage> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error(`Không đọc được ảnh ${file.name}`);
  });
  const k = Math.min(1, 2000 / Math.max(img.width, img.height));
  const { c, ctx } = canvasOf(img.width * k, img.height * k);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return { src: await asUrl(c), w: c.width, h: c.height };
}

/** The rectangle the teacher drew on a page (shares of its width and height). */
export async function cutPage(
  page: SheetPage,
  box: { x: number; y: number; w: number; h: number },
): Promise<string> {
  const img = new Image();
  img.src = page.src;
  await img.decode();
  const { c, ctx } = canvasOf(box.w * page.w, box.h * page.h);
  ctx.drawImage(img, -box.x * page.w, -box.y * page.h, page.w, page.h);
  return asUrl(c);
}

/** Puts every picture into the lessons' picture store and gives the items their addresses. */
export async function storePictures(
  items: DraftItem[],
  onProgress: (text: string) => void,
): Promise<BoardItem[]> {
  const { uploadLessonImages } = await import("@/components/slides/media-files");
  const { lessonMediaUploads } = await import("@/lib/slides/media.functions");
  const seen = new Set<string>();
  const local = (s: string) => /^(blob:|data:image\/)/.test(s);
  const each = (fn: (src: string) => string) =>
    items.map((it): BoardItem => {
      const media = (m: QuestionMedia | null) =>
        m?.kind === "image" ? { ...m, src: fn(m.src) } : m;
      return {
        ...it,
        pictures: it.pictures.map(fn),
        solution: it.solution.map(fn),
        body: it.body && {
          ...it.body,
          media: media(it.body.media),
          ...(it.body.optionMedia ? { optionMedia: compact(it.body.optionMedia.map(media)) } : {}),
        },
      };
    });
  const compact = (m: (QuestionMedia | null)[]) => [m[0]!, m[1]!, m[2]!, m[3]!] as never;
  each((s) => {
    if (local(s)) seen.add(s);
    return s;
  });
  if (!seen.size) return each((s) => s);
  const sources = [...seen];
  const blobs = await Promise.all(sources.map((s) => fetch(s).then((r) => r.blob())));
  const urls = await uploadLessonImages(
    blobs,
    (files) => lessonMediaUploads({ data: { files } }),
    (done, total) => onProgress(`Đang lưu hình ${done}/${total}…`),
  );
  const to = new Map(sources.map((s, i) => [s, urls[i]!]));
  return each((s) => to.get(s) ?? s);
}
