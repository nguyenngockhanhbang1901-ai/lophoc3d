import { describe, expect, it } from "vitest";
import {
  apply,
  homography,
  markScale,
  mergeReadings,
  pickMarks,
  readAnyCard,
  readCard,
  warpCard,
  type CardReading,
  type Gray,
  type Point,
} from "./omr";
import { cardLayoutV1, printedCardLayouts } from "./paper-layout-v1";
import { cardLayoutV2 } from "./paper-layout-v2";
import { answersFromMarks, cardLayout, CARD, type CardLayout } from "./paper";
import type { QuestionKind } from "./questions";

const kinds: QuestionKind[] = [
  ...Array<QuestionKind>(12).fill("mcq"),
  ...Array<QuestionKind>(4).fill("tf"),
  ...Array<QuestionKind>(2).fill("short"),
];
const layout = cardLayout(kinds);

type Paint = (dx: number, dy: number, r: number) => number | null;

/** A photo of the card: card mm → pixels by `toPx`, some bubbles filled, a little noise. */
function photo(
  toPx: number[],
  filled: Set<number>,
  width = 1400,
  height = 1000,
  faint = new Set<number>(),
  lay: CardLayout = layout,
  /** a hand-drawn mark for some bubbles: brightness at (dx, dy) mm from the centre, or null */
  paint = new Map<number, (dx: number, dy: number, r: number) => number | null>(),
): Gray {
  const fromPx = homography(
    [
      [0, 0],
      [lay.width, 0],
      [lay.width, lay.height],
      [0, lay.height],
    ].map((p) => apply(toPx, p as Point)),
    [
      [0, 0],
      [lay.width, 0],
      [lay.width, lay.height],
      [0, lay.height],
    ],
  )!;
  const data = new Uint8Array(width * height);
  let seed = 7;
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 21) - 10;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [mx, my] = apply(fromPx, [x, y]);
      let v = 235; // paper (a bit grey: a phone photo)
      // the desk, beyond the sheet of paper the card is printed on
      if (mx < -12 || my < -12 || mx > lay.width + 12 || my > lay.height + 40) v = 90;
      for (const [fx, fy] of lay.fiducials)
        if (Math.abs(mx - fx) <= CARD.fiducial / 2 && Math.abs(my - fy) <= CARD.fiducial / 2)
          v = 25;
      const q = lay.qr;
      if (mx >= q.x && mx <= q.x + q.size && my >= q.y && my <= q.y + q.size) {
        const m = q.size / 29;
        v = (Math.floor((mx - q.x) / m) * 7 + Math.floor((my - q.y) / m) * 3) % 5 < 2 ? 30 : 235;
      }
      data[y * width + x] = Math.max(0, Math.min(255, v + noise()));
    }
  // bubbles: only the pixels near each one
  lay.bubbles.forEach((b, i) => {
    const corners = [
      [b.x - b.r - 0.3, b.y - b.r - 0.3],
      [b.x + b.r + 0.3, b.y + b.r + 0.3],
      [b.x + b.r + 0.3, b.y - b.r - 0.3],
      [b.x - b.r - 0.3, b.y + b.r + 0.3],
    ].map((p) => apply(toPx, p as Point));
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
      for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const [mx, my] = apply(fromPx, [x, y]);
        const d = Math.hypot(mx - b.x, my - b.y);
        let v: number | null = null;
        const drawn = paint.get(i)?.(mx - b.x, my - b.y, b.r) ?? null;
        if (drawn !== null) v = drawn;
        else if (d <= b.r && filled.has(i)) v = 45;
        else if (d <= b.r && faint.has(i)) v = 160;
        else if (Math.abs(d - b.r) < 0.12)
          v = 90; // printed ring
        else if (d < b.r * 0.35) v = 175; // the grey letter inside
        if (v !== null) data[y * width + x] = Math.max(0, Math.min(255, v + noise()));
      }
  });
  return { width, height, data };
}

function qrCorners(toPx: number[], lay: CardLayout = layout): Point[] {
  const q = lay.qr;
  return (
    [
      [q.x, q.y],
      [q.x + q.size, q.y],
      [q.x + q.size, q.y + q.size],
      [q.x, q.y + q.size],
    ] as Point[]
  ).map((p) => apply(toPx, p));
}

/** card mm → pixels: tilted, a little in perspective, about 6 px per mm */
const tilted = homography(
  [
    [0, 0],
    [layout.width, 0],
    [layout.width, layout.height],
    [0, layout.height],
  ],
  [
    [140, 120],
    [1290, 160],
    [1260, 840],
    [110, 790],
  ],
)!;

describe("readCard", { timeout: 30_000 }, () => {
  it("reads the filled bubbles of a tilted photo, and their answers", () => {
    const want = new Set<number>();
    layout.bubbles.forEach((b, i) => {
      const v = b.value;
      if (v.kind === "mcq" && v.choice === b.item % 4) want.add(i);
      if (v.kind === "tf" && v.value === (v.statement !== b.item % 4)) want.add(i);
      if (v.kind === "short" && v.symbol === ["1", ",", "2", "5"][v.column]) want.add(i);
    });
    const reading = readCard(photo(tilted, want), layout, qrCorners(tilted));
    expect(reading).not.toBeNull();
    const got = new Set(reading!.filled.flatMap((f, i) => (f ? [i] : [])));
    expect([...got].sort((a, b) => a - b)).toEqual([...want].sort((a, b) => a - b));
    expect(reading!.unsure.some(Boolean)).toBe(false);
    const { answers, issues } = answersFromMarks(kinds, layout.bubbles, reading!.filled);
    expect(issues).toEqual([]);
    expect(answers[0]).toEqual({ kind: "mcq", choice: 0 });
    expect(answers[13]).toEqual({ kind: "tf", choices: [true, false, true, true] });
    expect(answers[16]).toEqual({ kind: "short", text: "1,25" });
  });

  it("finds the card upside down: the QR code says which corner is which", () => {
    // rotate 180°: the card's top-left is at the picture's bottom-right
    const upside = homography(
      [
        [0, 0],
        [layout.width, 0],
        [layout.width, layout.height],
        [0, layout.height],
      ],
      [
        [1260, 840],
        [110, 790],
        [140, 120],
        [1290, 160],
      ],
    )!;
    const want = new Set([0, 5, 10]);
    const reading = readCard(photo(upside, want), layout, qrCorners(upside));
    expect(reading).not.toBeNull();
    expect(reading!.filled.flatMap((f, i) => (f ? [i] : []))).toEqual([0, 5, 10]);
  });

  it("reads through a shadow over half the card (each bubble against the paper around it)", () => {
    const want = new Set<number>();
    layout.bubbles.forEach((b, i) => {
      if (b.value.kind === "mcq" && b.value.choice === b.item % 4) want.add(i);
      if (b.value.kind === "tf" && b.value.value === (b.value.statement !== b.item % 4))
        want.add(i);
    });
    const g = photo(tilted, want);
    // the phone's shadow: the right half of the card 45 % darker
    const fromPx = homography(
      (
        [
          [0, 0],
          [layout.width, 0],
          [layout.width, layout.height],
          [0, layout.height],
        ] as Point[]
      ).map((p) => apply(tilted, p)),
      [
        [0, 0],
        [layout.width, 0],
        [layout.width, layout.height],
        [0, layout.height],
      ],
    )!;
    for (let y = 0; y < g.height; y++)
      for (let x = 0; x < g.width; x++)
        if (apply(fromPx, [x, y])[0] > layout.width / 2)
          g.data[y * g.width + x] = Math.round(g.data[y * g.width + x]! * 0.55);
    const reading = readCard(g, layout, qrCorners(tilted));
    expect(reading).not.toBeNull();
    const wrong = reading!.filled.flatMap((f, i) => (f !== want.has(i) ? [i] : []));
    // at most a bubble cut by the shadow's edge is misread, and it is flagged for the teacher
    expect(wrong.length).toBeLessThanOrEqual(2);
    for (const i of wrong) expect(reading!.unsure[i]).toBe(true);
  });

  it("cuts the card out of the photo, straightened, for keeping with the paper", () => {
    const g = photo(tilted, new Set([0]));
    const rgba = new Uint8ClampedArray(g.width * g.height * 4);
    g.data.forEach((v, i) => rgba.set([v, v, v, 255], i * 4));
    const reading = readCard(g, layout, qrCorners(tilted))!;
    const img = warpCard(rgba, g.width, g.height, reading.toImage, layout, 4, 3);
    expect(img.width).toBe(Math.round((layout.width + 6) * 4));
    const at = ([x, y]: Point) =>
      img.data[(Math.round((y + 3) * 4) * img.width + Math.round((x + 3) * 4)) * 4]!;
    // the corner squares are dark where the card says they are, the paper between them light
    for (const f of layout.fiducials) expect(at(f)).toBeLessThan(80);
    expect(at([layout.width / 2, layout.height - 1])).toBeGreaterThan(180);
    const b = layout.bubbles[0]!;
    expect(at([b.x, b.y])).toBeLessThan(80);
  });

  it("still reads sheets printed with the earlier card layout, each with its own layout", () => {
    const old = cardLayoutV1(kinds);
    const v2 = cardLayoutV2(kinds);
    const both = printedCardLayouts(kinds);
    expect(both).toHaveLength(3);
    // the same sheet, in each layout: Phần I answers A B C D A…, Phần III "1,25"
    for (const [lay, which] of [
      [layout, 0],
      [v2, 1],
      [old, 2],
    ] as const) {
      const toPx = homography(
        [
          [0, 0],
          [lay.width, 0],
          [lay.width, lay.height],
          [0, lay.height],
        ],
        [
          [140, 120],
          [1290, 160],
          [1260, 840],
          [110, 790],
        ],
      )!;
      const want = new Set<number>();
      lay.bubbles.forEach((b, i) => {
        if (b.value.kind === "mcq" && b.value.choice === b.item % 4) want.add(i);
        if (b.value.kind === "short" && b.value.symbol === ["1", ",", "2", "5"][b.value.column])
          want.add(i);
      });
      const g = photo(toPx, want, 1400, 1000, new Set(), lay);
      // the reader that only knows the current layout gives up on the old sheet
      if (which === 1) expect(readCard(g, layout, qrCorners(toPx, lay))).toBeNull();
      const got = readAnyCard(g, both, qrCorners(toPx, lay));
      expect(got).not.toBeNull();
      expect(got!.layout).toBe(both[which]);
      const { answers } = answersFromMarks(kinds, got!.layout.bubbles, got!.reading.filled);
      expect(answers[1]).toEqual({ kind: "mcq", choice: 1 });
      expect(answers[16]).toEqual({ kind: "short", text: "1,25" });
    }
  });

  it("marks a faint, half-hearted mark as unsure", () => {
    const reading = readCard(
      photo(tilted, new Set([0]), 1400, 1000, new Set([5])),
      layout,
      qrCorners(tilted),
    );
    expect(reading!.filled[0]).toBe(true);
    expect(reading!.unsure[5]).toBe(true);
  });

  it("gives up when a corner square is covered", () => {
    const g = photo(tilted, new Set());
    // a thumb over the bottom-right square
    const [cx, cy] = apply(tilted, layout.fiducials[2]!);
    for (let y = Math.round(cy - 40); y < cy + 40; y++)
      for (let x = Math.round(cx - 40); x < cx + 40; x++) g.data[y * g.width + x] = 200;
    expect(readCard(g, layout, qrCorners(tilted))).toBeNull();
  });

  it("finds a corner square that a pencil stroke runs into (a stricter darkness cut)", () => {
    const g = photo(tilted, new Set([0]));
    // a student's pencil line from the bottom-left square across the card's foot
    const fromPx = homography(
      [
        [0, 0],
        [layout.width, 0],
        [layout.width, layout.height],
        [0, layout.height],
      ].map((p) => apply(tilted, p as Point)),
      [
        [0, 0],
        [layout.width, 0],
        [layout.width, layout.height],
        [0, layout.height],
      ],
    )!;
    const [fx, fy] = layout.fiducials[3]!;
    for (let y = 0; y < g.height; y++)
      for (let x = 0; x < g.width; x++) {
        const [mx, my] = apply(fromPx, [x, y]);
        if (Math.abs(my - fy) < 0.5 && mx > fx && mx < fx + 60) g.data[y * g.width + x] = 115;
      }
    const reading = readCard(g, layout, qrCorners(tilted));
    expect(reading).not.toBeNull();
    expect(reading!.filled[0]).toBe(true);
    expect(reading!.filled.filter(Boolean)).toHaveLength(1);
  });
});

describe("mergeReadings", () => {
  const r = (darkness: number[]): CardReading => ({
    darkness,
    filled: darkness.map((d) => d >= 0.5),
    unsure: darkness.map((d) => d >= 0.3 && d < 0.6),
    toImage: [],
    misfit: 0,
  });

  it("a mark flickering at the threshold does not stop two frames agreeing; it stays unsure", () => {
    const m = mergeReadings(r([1, 0, 0.48]), r([1, 0, 0.53]));
    expect(m.agree).toBe(true);
    expect(m.flickering).toBe(1);
    expect(m.reading.filled).toEqual([true, false, true]);
    expect(m.reading.unsure).toEqual([false, false, true]);
  });

  it("a clear mark that changes between frames is a disagreement (the card moved)", () => {
    const m = mergeReadings(r([1, 0, 0]), r([0, 1, 0]));
    expect(m.agree).toBe(false);
    expect(m.flickering).toBe(2);
    expect(m.reading.unsure).toEqual([true, true, false]);
  });
});

describe("markScale", () => {
  it("a phone photo's empty bubbles (ring and letter, 0.3–0.46 of a filled one) read as empty", () => {
    // contrast of a real 15-minute test card photographed on 08/12/2026: 8 filled, 32 empty
    const filled = [0.62, 0.65, 0.64, 0.67, 0.64, 0.65, 0.68, 0.7];
    const empty = [0.22, 0.27, 0.21, 0.28, 0.24, 0.19, 0.27, 0.3, 0.32, 0.25, 0.2, 0.35];
    const d = markScale([...filled, ...empty, ...empty, ...empty.slice(0, 8)]);
    expect(d.slice(0, 8).every((x) => x >= 0.65)).toBe(true);
    expect(d.slice(8).every((x) => x < 0.3)).toBe(true);
  });

  it("a card with no marks stays empty (its printed letters are faint)", () => {
    expect(markScale([0.1, 0.12, 0.15, 0.11, 0.2]).every((x) => x < 0.5)).toBe(true);
  });
});

describe("hand-filled marks that are not clean", { timeout: 30_000 }, () => {
  const at = (item: number, choice: number) =>
    layout.bubbles.findIndex(
      (b) => b.item === item && b.value.kind === "mcq" && b.value.choice === choice,
    );
  const tfAt = (item: number, statement: number, value: boolean) =>
    layout.bubbles.findIndex(
      (b) =>
        b.item === item &&
        b.value.kind === "tf" &&
        b.value.statement === statement &&
        b.value.value === value,
    );
  const firstTf = kinds.indexOf("tf");
  /** answers of the first questions as read from a photo */
  function read(filled: Set<number>, paint: Map<number, Paint>) {
    const reading = readCard(
      photo(tilted, filled, 1400, 1000, new Set(), layout, paint),
      layout,
      qrCorners(tilted),
    )!;
    expect(reading).not.toBeNull();
    return { reading, ...answersFromMarks(kinds, layout.bubbles, reading.filled) };
  }

  it("a mark rubbed out and filled again elsewhere: the darker one is the answer", () => {
    // Câu 1: B rubbed out (grey), C filled; ý a of the first đúng/sai: Đ rubbed out, S filled
    const { answers, issues } = read(
      new Set([at(0, 2), tfAt(firstTf, 0, false)]),
      new Map<number, Paint>([
        [at(0, 1), (dx, dy, r) => (Math.hypot(dx, dy) <= r ? 140 : null)],
        [tfAt(firstTf, 0, true), (dx, dy, r) => (Math.hypot(dx, dy) <= r ? 140 : null)],
      ]),
    );
    expect(answers[0]).toEqual({ kind: "mcq", choice: 2 });
    expect(answers[firstTf]).toMatchObject({ kind: "tf", choices: [false, null, null, null] });
    expect(issues.filter((i) => i.item === 0 || i.item === firstTf)).toEqual([]);
  });

  it("a bubble filled only in part (half the circle, a thick stroke) is still read", () => {
    const { reading, answers } = read(
      new Set(),
      new Map<number, Paint>([
        // Câu 1: the left half of A
        [at(0, 0), (dx, dy, r) => (Math.hypot(dx, dy) <= r && dx < 0.2 ? 50 : null)],
        // Câu 2: a thick stroke across D
        [at(1, 3), (dx, dy, r) => (Math.hypot(dx, dy) <= r && Math.abs(dy) < r * 0.45 ? 55 : null)],
      ]),
    );
    expect(answers[0]).toEqual({ kind: "mcq", choice: 0 });
    expect(answers[1]).toEqual({ kind: "mcq", choice: 3 });
    expect(reading.filled.filter(Boolean)).toHaveLength(2);
  });

  it("filling that spills over the circle, onto the next bubble's edge, keeps one answer", () => {
    // Câu 3: B filled past its circle towards C; C gets a dark rim on its near side
    const b = layout.bubbles[at(2, 1)]!;
    const c = layout.bubbles[at(2, 2)]!;
    const dir = Math.sign(c.x - b.x || c.y - b.y);
    const alongX = c.x !== b.x;
    const { answers, issues } = read(
      new Set([at(2, 1)]),
      new Map<number, Paint>([
        [
          at(2, 2),
          (dx, dy, r) =>
            Math.hypot(dx, dy) <= r && (alongX ? dx * dir : dy * dir) < -r * 0.35 ? 60 : null,
        ],
      ]),
    );
    expect(answers[2]).toEqual({ kind: "mcq", choice: 1 });
    expect(issues.filter((i) => i.item === 2)).toEqual([]);
  });

  it("two marks equally dark are still a double answer for the teacher", () => {
    const { answers, issues } = read(new Set([at(3, 0), at(3, 2)]), new Map<number, Paint>());
    expect(answers[3]).toBeNull();
    expect(issues).toContainEqual({ item: 3, text: "tô nhiều hơn một đáp án" });
  });
});

describe("pickMarks", () => {
  const bubbles = [0, 1, 2, 3].map((choice) => ({
    item: 0,
    value: { kind: "mcq" as const, choice },
    x: 0,
    y: 0,
    r: 2,
    label: "",
  }));
  it("keeps only a clearly darker mark, flags a close or pale one", () => {
    expect(pickMarks(bubbles, [0.05, 0.55, 1, 0.1])).toEqual({
      filled: [false, false, true, false],
      unsure: [false, false, false, false],
    });
    expect(pickMarks(bubbles, [0.05, 0.7, 1, 0.1]).unsure[2]).toBe(true);
    expect(pickMarks(bubbles, [0.05, 0.4, 0.05, 0]).filled).toEqual([false, true, false, false]);
    expect(pickMarks(bubbles, [0.05, 0.4, 0.05, 0]).unsure[1]).toBe(true);
    expect(pickMarks(bubbles, [0.9, 1, 0, 0]).filled).toEqual([true, true, false, false]);
  });
});
