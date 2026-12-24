// "Chấm điểm & trả bài": keeping a copy of the papers on the teacher's own computer. The papers
// are fetched / built in the browser and zipped there, so the server only serves the files
// once (or not at all, right after saving) and never builds the archive.
import { zipSync } from "fflate";

/** A file name without characters the computer's file system refuses; empty becomes "bai". */
export function safeFileName(name: string): string {
  const cleaned = [...name]
    .filter((c) => c.charCodeAt(0) >= 32)
    .join("")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
  return cleaned || "bai";
}

/** `01 Nguyễn Văn An.pdf`, `02 …`: numbered in the given order, names made unique. */
export function paperFileNames(names: readonly string[]): string[] {
  const width = Math.max(2, String(names.length).length);
  return names.map((n, i) => `${String(i + 1).padStart(width, "0")} ${safeFileName(n)}.pdf`);
}

/** A zip of PDFs, stored as they are (PDF pictures are already compressed). */
export function zipPapers(files: readonly { name: string; bytes: Uint8Array }[]): Uint8Array {
  return zipSync(Object.fromEntries(files.map((f) => [f.name, [f.bytes, { level: 0 }]])));
}

/** All papers one after another in a single PDF. */
export async function joinPapers(files: readonly Uint8Array[], title: string): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  out.setTitle(title);
  for (const f of files) {
    const doc = await PDFDocument.load(f, { ignoreEncryption: true });
    for (const p of await out.copyPages(doc, doc.getPageIndices())) out.addPage(p);
  }
  return out.save({ useObjectStreams: false });
}

/** Offer a file for download in the browser. */
export function saveBlob(data: BlobPart, fileName: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
