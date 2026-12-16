// The answer card as printed until 07/12/2026 (before "Đề giấy tiết kiệm giấy"): Phần I, II and
// III one under another. Sheets printed then are still being handed in, so the scanner tries
// this layout too (see cardLayouts in paper.ts). Frozen: never change it.
import {
  CARD,
  cardLayout,
  PART_TITLE,
  SHORT_COLUMNS,
  shortSymbols,
  type Bubble,
  type CardLayout,
  type CardText,
} from "./paper";
import { cardLayoutV2 } from "./paper-layout-v2";
import type { QuestionKind } from "./questions";

/**
 * The card for an exam whose questions have these kinds, in printed order (Phần I, II, III).
 * Parts the exam does not have take no room at all.
 */
export function cardLayoutV1(kinds: readonly QuestionKind[]): CardLayout {
  const W = CARD.width;
  const left = CARD.margin;
  const inner = W - 2 * CARD.margin;
  const bubbles: Bubble[] = [];
  const texts: CardText[] = [];
  const top = CARD.fiducial + 1.5;
  const qr = { x: left, y: top, size: CARD.qr };
  let y = top + CARD.qr + CARD.gap;

  const indices = (k: QuestionKind) => kinds.flatMap((kind, i) => (kind === k ? [i] : []));

  // Phần I: columns of up to 10 questions, each row "n  A B C D"
  const mcq = indices("mcq");
  if (mcq.length) {
    texts.push({ x: left, y: y + 3.6, text: PART_TITLE.mcq, size: 3.2, bold: true });
    y += CARD.titleHeight;
    const labelW = 7;
    const colW = labelW + 4 * CARD.pitch + 4;
    const perBand = Math.max(1, Math.floor(inner / colW));
    // as many columns as fit, then as few rows as possible (at most 10 a column)
    const rows = Math.min(10, Math.ceil(mcq.length / Math.min(perBand, mcq.length)));
    const cols = Math.ceil(mcq.length / rows);
    for (let band = 0; band * perBand < cols; band++) {
      const bandCols = Math.min(perBand, cols - band * perBand);
      // letters above each column
      for (let c = 0; c < bandCols; c++) {
        const x0 = left + c * colW + labelW;
        ["A", "B", "C", "D"].forEach((l, j) =>
          texts.push({
            x: x0 + j * CARD.pitch + CARD.pitch / 2,
            y: y + 3,
            text: l,
            size: 2.8,
            bold: true,
            anchor: "middle",
          }),
        );
      }
      y += 4.2;
      let bandRows = 0;
      for (let c = 0; c < bandCols; c++) {
        const col = band * perBand + c;
        for (let r = 0; r < rows; r++) {
          const k = col * rows + r;
          const item = mcq[k];
          if (item === undefined) break;
          bandRows = Math.max(bandRows, r + 1);
          const x0 = left + c * colW;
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
      y += bandRows * CARD.pitch + CARD.gap;
    }
  }

  // Phần II: one block per question, rows a–d, columns Đ S
  const tf = indices("tf");
  if (tf.length) {
    texts.push({ x: left, y: y + 3.6, text: PART_TITLE.tf, size: 3.2, bold: true });
    y += CARD.titleHeight;
    const labelW = 4;
    const blockW = labelW + 2 * CARD.pitch + 6;
    const perBand = Math.max(1, Math.floor(inner / blockW));
    for (let start = 0; start < tf.length; start += perBand) {
      const band = tf.slice(start, start + perBand);
      band.forEach((item, b) => {
        const x0 = left + b * blockW;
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
      y += 7 + 4 * CARD.pitch + CARD.gap;
    }
  }

  // Phần III: one block per question, 4 columns of "-"/"," and 0–9
  const short = indices("short");
  if (short.length) {
    texts.push({ x: left, y: y + 3.6, text: PART_TITLE.short, size: 3.2, bold: true });
    y += CARD.titleHeight;
    const blockW = SHORT_COLUMNS * CARD.shortPitch + 7;
    const perBand = Math.max(1, Math.floor(inner / blockW));
    const rows = shortSymbols(0).length;
    for (let start = 0; start < short.length; start += perBand) {
      const band = short.slice(start, start + perBand);
      band.forEach((item, b) => {
        const x0 = left + b * blockW;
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
      y += 5 + rows * CARD.shortPitch + CARD.gap;
    }
  }

  const height = Math.max(y, top + CARD.qr + CARD.gap) + CARD.fiducial + 1;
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

/**
 * Every layout a sheet of this exam may have been printed with, the current one first: the
 * scanner reads with the one that fits (sheets printed before a layout change still scan).
 */
export function printedCardLayouts(kinds: readonly QuestionKind[]): CardLayout[] {
  const out: CardLayout[] = [];
  for (const lay of [cardLayout(kinds), cardLayoutV2(kinds), cardLayoutV1(kinds)]) {
    const same = out.some(
      (o) =>
        JSON.stringify(o.fiducials) === JSON.stringify(lay.fiducials) &&
        JSON.stringify(o.bubbles) === JSON.stringify(lay.bubbles),
    );
    if (!same) out.push(lay);
  }
  return out;
}
