// Downloads questions as a Word exam. The writer is loaded when it is first needed.
import type { QuestionBody } from "@/lib/exam/questions";
import type { Drawn } from "@/lib/latex/docx";
import type { Figure } from "@/lib/latex/parse";

export async function examDocx(title: string, bodies: QuestionBody[], key: boolean) {
  const [{ examBlocks }, { writeDocx }, { readPicture }] = await Promise.all([
    import("@/lib/latex/exam-doc"),
    import("@/lib/latex/docx"),
    import("@/components/doctools/draw-figures"),
  ]);
  const doc = examBlocks(title, bodies, key);
  const pictures = new Map<Figure, Drawn>();
  for (const { figure, src } of doc.pictures) {
    try {
      const blob = await (await fetch(src)).blob();
      const type = /png/.test(blob.type) ? "png" : /jpe?g/.test(blob.type) ? "jpg" : "svg";
      const name = /svg|png|jpe?g/.test(blob.type) ? `x.${type}` : "x.webp";
      pictures.set(figure, await readPicture(new Uint8Array(await blob.arrayBuffer()), name));
    } catch {
      /* the file says where the picture is missing */
    }
  }
  return writeDocx(doc.blocks, { pictures, marks: key, title });
}

export async function downloadExamDocx(title: string, bodies: QuestionBody[], key: boolean) {
  const r = await examDocx(title, bodies, key);
  const url = URL.createObjectURL(
    new Blob([r.file as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "De"}${key ? " (đáp án)" : ""}.docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
