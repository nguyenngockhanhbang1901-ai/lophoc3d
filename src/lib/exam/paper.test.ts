import { describe, expect, it } from "vitest";
import {
  CARD,
  answersFromMarks,
  cardLayout,
  marksFromAnswers,
  parseQrText,
  qrText,
  shortTextFits,
  withItemAnswer,
  pictureSizes,
} from "./paper";
import type { QuestionKind } from "./questions";

const kinds = (mcq: number, tf: number, short: number): QuestionKind[] => [
  ...Array<QuestionKind>(mcq).fill("mcq"),
  ...Array<QuestionKind>(tf).fill("tf"),
  ...Array<QuestionKind>(short).fill("short"),
];

describe("cardLayout", () => {
  it("has only the parts the exam has", () => {
    const only = cardLayout(kinds(12, 0, 0));
    expect(only.bubbles).toHaveLength(48);
    expect(only.texts.some((t) => t.text.startsWith("PHẦN III"))).toBe(false);
    expect(only.texts.some((t) => t.text.startsWith("PHẦN II."))).toBe(false);
    const all = cardLayout(kinds(12, 4, 6));
    expect(all.bubbles).toHaveLength(48 + 4 * 8 + 6 * 4 * 11);
    expect(all.height).toBeGreaterThan(only.height);
  });

  it("keeps every bubble inside the card, clear of the corner squares, never overlapping", () => {
    for (const k of [kinds(1, 0, 0), kinds(12, 4, 6), kinds(40, 8, 6), kinds(0, 0, 1)]) {
      const c = cardLayout(k);
      for (const b of c.bubbles) {
        expect(b.x - b.r).toBeGreaterThan(CARD.fiducial);
        expect(b.x + b.r).toBeLessThan(c.width - CARD.fiducial);
        expect(b.y - b.r).toBeGreaterThan(CARD.fiducial);
        expect(b.y + b.r).toBeLessThan(c.height - CARD.fiducial);
      }
      for (let i = 0; i < c.bubbles.length; i++)
        for (let j = i + 1; j < c.bubbles.length; j++) {
          const a = c.bubbles[i]!;
          const b = c.bubbles[j]!;
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r + 0.5);
        }
    }
  });

  it("stays small: a 12 + 4 question exam takes less than a third of an A4 page", () => {
    expect(cardLayout(kinds(12, 4, 0)).height).toBeLessThan(297 / 3);
  });
});

describe("answersFromMarks", () => {
  const k = kinds(2, 1, 1);
  const { bubbles } = cardLayout(k);
  const fill = (pick: (b: (typeof bubbles)[number]) => boolean) => bubbles.map(pick);

  it("reads a choice, Đ/S per statement and a short answer column by column", () => {
    const filled = fill(
      (b) =>
        (b.item === 0 && b.value.kind === "mcq" && b.value.choice === 2) ||
        (b.item === 2 &&
          b.value.kind === "tf" &&
          b.value.value === (b.value.statement % 2 === 0) &&
          b.value.statement < 3) ||
        (b.item === 3 &&
          b.value.kind === "short" &&
          ((b.value.column === 0 && b.value.symbol === "-") ||
            (b.value.column === 1 && b.value.symbol === "1") ||
            (b.value.column === 2 && b.value.symbol === ",") ||
            (b.value.column === 3 && b.value.symbol === "5"))),
    );
    const { answers, issues } = answersFromMarks(k, bubbles, filled);
    expect(issues).toEqual([]);
    expect(answers).toEqual([
      { kind: "mcq", choice: 2 },
      null,
      { kind: "tf", choices: [true, false, true, null] },
      { kind: "short", text: "-1,5" },
    ]);
    // and back again
    expect(marksFromAnswers(bubbles, answers)).toEqual(filled);
  });

  it("flags two answers where one is allowed and gives that question no answer", () => {
    const filled = fill(
      (b) =>
        (b.item === 1 && b.value.kind === "mcq" && b.value.choice < 2) ||
        (b.item === 2 && b.value.kind === "tf" && b.value.statement === 1),
    );
    const { answers, issues } = answersFromMarks(k, bubbles, filled);
    expect(answers[1]).toBeNull();
    expect(answers[2]).toBeNull(); // nothing usable left
    expect(issues.map((i) => i.item)).toEqual([1, 2]);
  });

  it("flags a short answer with a blank column between filled ones, a blank right end is fine", () => {
    const short = (cols: Record<number, string>) =>
      fill(
        (b) => b.item === 3 && b.value.kind === "short" && cols[b.value.column] === b.value.symbol,
      );
    const gap = answersFromMarks(k, bubbles, short({ 0: "1", 2: "5" }));
    expect(gap.answers[3]).toEqual({ kind: "short", text: "15" });
    expect(gap.issues).toEqual([{ item: 3, text: 'bỏ trống cột ở giữa, đọc là "15"' }]);
    // written from the left, or pushed to the right: nothing to check
    expect(answersFromMarks(k, bubbles, short({ 0: "1", 1: "5" })).issues).toEqual([]);
    expect(answersFromMarks(k, bubbles, short({ 2: "1", 3: "5" })).issues).toEqual([]);
  });
});

describe("teacher's corrections in the scanner", () => {
  const k = kinds(2, 1, 1);
  const { bubbles } = cardLayout(k);

  it("sets one question's answer and leaves the others as read", () => {
    // read: question 1 = B and C (erased badly), question 2 = A
    const read = bubbles.map(
      (b) =>
        (b.item === 0 &&
          b.value.kind === "mcq" &&
          (b.value.choice === 1 || b.value.choice === 2)) ||
        (b.item === 1 && b.value.kind === "mcq" && b.value.choice === 0),
    );
    expect(answersFromMarks(k, bubbles, read).issues.map((x) => x.item)).toEqual([0]);
    const fixed = withItemAnswer(bubbles, read, 0, { kind: "mcq", choice: 2 });
    const { answers, issues } = answersFromMarks(k, bubbles, fixed);
    expect(issues).toEqual([]);
    expect(answers.slice(0, 2)).toEqual([
      { kind: "mcq", choice: 2 },
      { kind: "mcq", choice: 0 },
    ]);
    // Đ/S, a short answer, and a question left blank
    const more = withItemAnswer(
      bubbles,
      withItemAnswer(bubbles, fixed, 2, { kind: "tf", choices: [true, null, false, true] }),
      3,
      { kind: "short", text: "-2,5" },
    );
    expect(answersFromMarks(k, bubbles, more).answers.slice(2)).toEqual([
      { kind: "tf", choices: [true, null, false, true] },
      { kind: "short", text: "-2,5" },
    ]);
    expect(
      answersFromMarks(k, bubbles, withItemAnswer(bubbles, more, 1, null)).answers[1],
    ).toBeNull();
  });

  it("accepts only short answers the card can hold", () => {
    for (const t of ["", "1", "-1,5", "0,25", "1234"]) expect(shortTextFits(t)).toBe(true);
    for (const t of ["12345", "1-2", ",5", "1.5", "a"]) expect(shortTextFits(t)).toBe(false);
  });
});

describe("QR text", () => {
  it("round-trips a sheet id and refuses anything else", () => {
    const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const t = qrText(id, "0123456789");
    expect(parseQrText(t)).toEqual({ sheetId: id, signature: "0123456789" });
    expect(parseQrText("https://example.com")).toBeNull();
    expect(parseQrText(t.replace("LH1", "LH2"))).toBeNull();
  });
});

describe("picture sizes of a printed sheet", () => {
  it("keeps the first sizes for sheets drawn before the bigger pictures", () => {
    expect(pictureSizes("2026-12-10T03:00:00Z")).toBe("v1");
    expect(pictureSizes("2026-12-14T01:59:59Z")).toBe("v1");
  });
  it("prints bigger pictures on sheets drawn from 14/12/2026", () => {
    expect(pictureSizes("2026-12-14T02:00:00Z")).toBe("v2");
    expect(pictureSizes(null)).toBe("v2");
  });
});
