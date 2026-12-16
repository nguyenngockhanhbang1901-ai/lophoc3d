// The answer card as printed from 07/12/2026 to 08/12/2026: the QR code with the name lines
// beside it on top, then the parts packed side by side below. Sheets printed then are still
// being handed in, so the scanner tries this layout too (printedCardLayouts). Frozen: never
// change it — the part builders are copied here for that reason.
import {
  CARD,
  PART_TITLE,
  SHORT_COLUMNS,
  shortSymbols,
  type Bubble,
  type CardLayout,
  type CardText,
} from "./paper";
import type { QuestionKind } from "./questions";

/** One part of the card drawn at (0, 0): moved into place afterwards. */
interface PartBox {
  w: number;
  h: number;
  bubbles: Bubble[];
  texts: CardText[];
}

const PART_SIZE = 3.2;

/** Phần I: columns of A B C D rows, balanced (at least 5 rows a column, at most 10). */
function mcqPart(items: number[], inner: number): PartBox {
  const bubbles: Bubble[] = [];
  const texts: CardText[] = [{ x: 0, y: 3.6, text: PART_TITLE.mcq, size: PART_SIZE, bold: true }];
  const labelW = 7;
  const colW = labelW + 4 * CARD.pitch + 4;
  const perBand = Math.max(1, Math.floor((inner + 4) / colW));
  const target = Math.min(10, Math.max(5, Math.ceil(items.length / perBand)));
  const cols = Math.ceil(items.length / target);
  const rows = Math.ceil(items.length / cols);
  let y = CARD.titleHeight;
  let w = 0;
  for (let band = 0; band * perBand < cols; band++) {
    const bandCols = Math.min(perBand, cols - band * perBand);
    for (let c = 0; c < bandCols; c++)
      ["A", "B", "C", "D"].forEach((l, j) =>
        texts.push({
          x: c * colW + labelW + j * CARD.pitch + CARD.pitch / 2,
          y: y + 3,
          text: l,
          size: 2.8,
          bold: true,
          anchor: "middle",
        }),
      );
    y += 4.2;
    let bandRows = 0;
    for (let c = 0; c < bandCols; c++) {
      const col = band * perBand + c;
      for (let r = 0; r < rows; r++) {
        const item = items[col * rows + r];
        if (item === undefined) break;
        bandRows = Math.max(bandRows, r + 1);
        const x0 = c * colW;
        const cy = y + r * CARD.pitch + CARD.pitch / 2;
        texts.push({
          x: x0 + labelW - 1.5,
          y: cy + 1,
          text: `${item + 1}`,
          size: 2.8,
          bold: true,
          anchor: "end",
        });
        for (let j = 0; j < 4; j++)
          bubbles.push({
            item,
            value: { kind: "mcq", choice: j },
            x: x0 + labelW + j * CARD.pitch + CARD.pitch / 2,
            y: cy,
            r: CARD.bubble / 2,
            label: "ABCD"[j]!,
          });
      }
    }
    w = Math.max(w, bandCols * colW - 4);
    y += bandRows * CARD.pitch + (band * perBand + bandCols < cols ? CARD.gap : 0);
  }
  return { w: Math.max(w, 58), h: y, bubbles, texts };
}

/** Phần II: one block per question, rows a–d, columns Đ S. */
function tfPart(items: number[], inner: number): PartBox {
  const bubbles: Bubble[] = [];
  const texts: CardText[] = [{ x: 0, y: 3.6, text: PART_TITLE.tf, size: PART_SIZE, bold: true }];
  const labelW = 4;
  const blockW = labelW + 2 * CARD.pitch + 6;
  const perBand = Math.max(1, Math.floor((inner + 6) / blockW));
  const blockH = 7 + 4 * CARD.pitch;
  let y = CARD.titleHeight;
  let w = 0;
  for (let start = 0; start < items.length; start += perBand) {
    const band = items.slice(start, start + perBand);
    band.forEach((item, b) => {
      const x0 = b * blockW;
      texts.push({ x: x0, y: y + 3, text: `Câu ${item + 1}`, size: 2.8, bold: true });
      ["Đ", "S"].forEach((l, j) =>
        texts.push({
          x: x0 + labelW + j * CARD.pitch + CARD.pitch / 2,
          y: y + 6.4,
          text: l,
          size: 2.6,
          bold: true,
          anchor: "middle",
        }),
      );
      for (let s = 0; s < 4; s++) {
        const cy = y + 7 + s * CARD.pitch + CARD.pitch / 2;
        texts.push({ x: x0, y: cy + 1, text: "abcd"[s]!, size: 2.8 });
        for (let j = 0; j < 2; j++)
          bubbles.push({
            item,
            value: { kind: "tf", statement: s, value: j === 0 },
            x: x0 + labelW + j * CARD.pitch + CARD.pitch / 2,
            y: cy,
            r: CARD.bubble / 2,
            label: j === 0 ? "Đ" : "S",
          });
      }
    });
    w = Math.max(w, band.length * blockW - 6);
    y += blockH + (start + perBand < items.length ? CARD.gap : 0);
  }
  return { w: Math.max(w, 52), h: y, bubbles, texts };
}

/** Phần III: one block per question, 4 columns of "-"/"," and 0–9. */
function shortPart(items: number[], inner: number): PartBox {
  const bubbles: Bubble[] = [];
  const texts: CardText[] = [{ x: 0, y: 3.6, text: PART_TITLE.short, size: PART_SIZE, bold: true }];
  const blockW = SHORT_COLUMNS * CARD.shortPitch + 7;
  const perBand = Math.max(1, Math.floor((inner + 7) / blockW));
  const rows = shortSymbols(0).length;
  const blockH = 5 + rows * CARD.shortPitch;
  let y = CARD.titleHeight;
  let w = 0;
  for (let start = 0; start < items.length; start += perBand) {
    const band = items.slice(start, start + perBand);
    band.forEach((item, b) => {
      const x0 = b * blockW;
      texts.push({ x: x0, y: y + 3, text: `Câu ${item + 1}`, size: 2.8, bold: true });
      for (let c = 0; c < SHORT_COLUMNS; c++)
        shortSymbols(c).forEach((symbol, r) =>
          bubbles.push({
            item,
            value: { kind: "short", column: c, symbol },
            x: x0 + 1 + c * CARD.shortPitch + CARD.shortPitch / 2,
            y: y + 5 + r * CARD.shortPitch + CARD.shortPitch / 2,
            r: CARD.shortBubble / 2,
            label: symbol,
          }),
        );
    });
    w = Math.max(w, band.length * blockW - 7);
    y += blockH + (start + perBand < items.length ? CARD.gap : 0);
  }
  return { w: Math.max(w, 40), h: y, bubbles, texts };
}

/**
 * The card for an exam whose questions have these kinds, in printed order (Phần I, II, III).
 * Parts the exam does not have take no room at all, and parts that fit side by side share a
 * row, so a short exam's card stays small.
 */
export function cardLayoutV2(kinds: readonly QuestionKind[]): CardLayout {
  const W = CARD.width;
  const left = CARD.margin;
  const inner = W - 2 * CARD.margin;
  const top = CARD.fiducial + 1.5;
  const qr = { x: left, y: top, size: CARD.qr };
  const indices = (k: QuestionKind) => kinds.flatMap((kind, i) => (kind === k ? [i] : []));
  const parts: PartBox[] = [];
  const mcq = indices("mcq");
  const tf = indices("tf");
  const short = indices("short");
  if (mcq.length) parts.push(mcqPart(mcq, inner));
  if (tf.length) parts.push(tfPart(tf, inner));
  if (short.length) parts.push(shortPart(short, inner));

  const bubbles: Bubble[] = [];
  const texts: CardText[] = [];
  const sideGap = 8;
  let y = top + CARD.qr + CARD.gap;
  let x = 0;
  let rowH = 0;
  for (const part of parts) {
    if (x > 0 && x + sideGap + part.w > inner) {
      y += rowH + CARD.gap;
      x = 0;
      rowH = 0;
    }
    const px = left + (x > 0 ? x + sideGap : 0);
    for (const b of part.bubbles) bubbles.push({ ...b, x: b.x + px, y: b.y + y });
    for (const t of part.texts) texts.push({ ...t, x: t.x + px, y: t.y + y });
    x = px - left + part.w;
    rowH = Math.max(rowH, part.h);
  }
  y += rowH;

  const height = Math.max(y + CARD.gap, top + CARD.qr + CARD.gap) + CARD.fiducial + 1;
  const f = CARD.fiducial / 2;
  return {
    width: W,
    height,
    fiducials: [
      [f, f],
      [W - f, f],
      [W - f, height - f],
      [f, height - f],
    ],
    qr,
    header: { x: left + CARD.qr + 5, y: top + 4 },
    bubbles,
    texts,
  };
}
