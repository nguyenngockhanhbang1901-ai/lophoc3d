// Browser only: the shapes of layout.ts on a canvas, and marked papers as PDF files.
import type { Item, Paper } from "@/lib/marking/marking";
import {
  HAND,
  PHOTO,
  PRINT,
  SOFT,
  WIDTH,
  layoutPaper,
  type Heading,
  type Measure,
  type Sheet1,
} from "@/lib/marking/layout";
import "./marking.css";

export const fontOf = (size: number, hand: boolean, bold = false) =>
  `${bold ? "700 " : ""}${size}px ${hand ? `${HAND}, ${PRINT}` : PRINT}`;

let ctx: CanvasRenderingContext2D | null = null;
export const measure: Measure = (s, size, hand, bold) => {
  ctx ??= document.createElement("canvas").getContext("2d")!;
  ctx.font = fontOf(size, hand, bold);
  return ctx.measureText(s).width;
};
/** The handwriting letters must be there before anything is measured or painted. */
export const fontsReady = () =>
  Promise.all([
    document.fonts.load(`30px ${HAND}`, "Bài làm tốt, đề ưu ổn 0,5"),
    document.fonts.load('700 20px "Be Vietnam Pro"', "Nguyễn"),
    document.fonts.load('20px "Be Vietnam Pro"', "Nguyễn"),
  ]).catch(() => undefined);

const SCALE = 1.3;
export async function paint(sheet: Sheet1, photo: Blob): Promise<HTMLCanvasElement> {
  const c = document.createElement("canvas");
  c.width = Math.round(WIDTH * SCALE);
  c.height = Math.round(sheet.h * SCALE);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.scale(SCALE, SCALE);
  const img = await createImageBitmap(photo);
  g.drawImage(img, 0, sheet.head, PHOTO, sheet.photoH);
  img.close();
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const s of sheet.shapes) {
    if (s.t === "path") {
      g.strokeStyle = s.color;
      g.lineWidth = s.w;
      g.globalAlpha = s.soft ? SOFT : 1;
      g.stroke(new Path2D(s.d));
      g.globalAlpha = 1;
    } else {
      g.fillStyle = s.color;
      g.font = fontOf(s.size, s.hand, s.bold);
      g.textAlign = s.mid ? "center" : "left";
      g.fillText(s.s, s.x, s.y);
    }
  }
  return c;
}

export async function paperPdf(
  paper: Paper,
  items: readonly Item[],
  head: Heading,
  photo: (path: string) => Promise<Blob>,
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  await fontsReady();
  const doc = await PDFDocument.create();
  doc.setTitle(`${head.name || "Bài làm"} - ${head.title}`);
  const sheets = layoutPaper(paper, items, head, measure);
  for (const [n, sheet] of sheets.entries()) {
    const c = await paint(sheet, await photo(paper.pages[n]!.path));
    const blob = await new Promise<Blob | null>((done) => c.toBlob(done, "image/jpeg", 0.84));
    c.width = 1;
    if (!blob) throw new Error("Không vẽ được bài đã chấm");
    const jpg = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    // as wide as an A4 sheet lying on its side is tall: comfortable to print and to read
    const w = 595;
    const h = (w * sheet.h) / WIDTH;
    doc.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
  }
  return doc.save();
}
