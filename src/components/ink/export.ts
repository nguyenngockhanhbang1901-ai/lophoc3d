// Browser only: the photos of "Chấm bài tự luận" opened upright, and the training data put together
// as a .zip (one picture a checked line, labels.jsonl, README.txt) for the teacher to keep.
import {
  cropOf,
  labelsOf,
  onEnd,
  README,
  type InkItem,
  type InkPhoto,
  type InkSource,
} from "@/lib/ink/ink";
import { readInks } from "@/lib/ink/ink.functions";

/** A photo turned upright as the browser shows it, so the places Gemini gave fit on it. */
export async function photoBlob(url: string): Promise<ImageBitmap> {
  const r = await fetch(url);
  if (!r.ok) throw new Error("Không tải được ảnh");
  return createImageBitmap(await r.blob(), { imageOrientation: "from-image" });
}

const BATCH = 40;

/** Builds and downloads the .zip; the number of lines in it. */
export async function exportInk(
  items: InkItem[],
  linksOf: (ps: { src: InkSource; path: string }[]) => Promise<Record<string, string>>,
  onStatus: (s: string) => void,
): Promise<number> {
  if (!items.length) throw new Error("Chưa có dòng nào được duyệt.");
  const { zipSync, strToU8 } = await import("fflate");
  const files: Record<string, Uint8Array> = {};
  const rows: string[] = [];
  let skipped = 0;
  /** lines standing on their end (a photo taken sideways, not turned yet): they would teach wrong */
  let onTheirEnd = 0;
  for (let from = 0; from < items.length; from += BATCH) {
    const part = items.slice(from, from + BATCH);
    onStatus(`Đang cắt ảnh ${from + 1}–${from + part.length}/${items.length}…`);
    const [photos, urls] = await Promise.all([
      readInks({ data: { keys: part.map((i) => i.key) } }) as Promise<Record<string, InkPhoto>>,
      linksOf(part.map((i) => ({ src: i.src, path: i.path }))),
    ]);
    for (const i of part) {
      const p = photos[i.key];
      const url = urls[i.path];
      const labels = p ? labelsOf(i.key, p) : [];
      if (!p || !url || !labels.length) {
        if (labels.length) skipped++;
        continue;
      }
      let bmp: ImageBitmap;
      try {
        bmp = await photoBlob(url);
      } catch {
        skipped++;
        continue;
      }
      for (const l of p.lines) {
        const row = labels.find((r) => r.image.endsWith(`-${l.id}.png`));
        if (!row) continue;
        if (onEnd(l.box, bmp.width, bmp.height)) {
          onTheirEnd++;
          continue;
        }
        const r = cropOf(l.box, bmp.width, bmp.height);
        const c = new OffscreenCanvas(r.w, r.h);
        c.getContext("2d")!.drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        const blob = await c.convertToBlob({ type: "image/png" });
        files[row.image] = new Uint8Array(await blob.arrayBuffer());
        rows.push(JSON.stringify(row));
      }
      bmp.close();
    }
  }
  if (!rows.length) throw new Error("Chưa lấy được dòng nào, hãy thử lại.");
  onStatus("Đang nén tệp…");
  files["labels.jsonl"] = strToU8(`${rows.join("\n")}\n`);
  files["README.txt"] = strToU8(
    README +
      (skipped ? `\n${skipped} ảnh không tải được nên chưa có trong tệp này.\n` : "") +
      (onTheirEnd
        ? `\n${onTheirEnd} dòng nằm dọc (ảnh chụp ngang chưa xoay) chưa có trong tệp này. Xoay ảnh bài cho đứng rồi duyệt lại các dòng đó.\n`
        : ""),
  );
  const zip = zipSync(files, { level: 0 });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  a.download = `du-lieu-chu-viet-tay-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return rows.length;
}
