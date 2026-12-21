import { describe, expect, it } from "vitest";
import {
  assignPapers,
  correlation,
  firstPagesFromMarks,
  groupPages,
  guessFirstPages,
  inParallel,
  marksIn,
  parseStudentQr,
  studentQrText,
  typedMark,
} from "./offline";

const A = "6a496733-3cca-479b-bb47-f91a4197d06a";
const B = "0b1f2a3c-4d5e-4f60-8a71-92b3c4d5e6f7";

describe("Chấm điểm & trả bài (pure)", () => {
  it("a student's QR text round-trips, and other codes are refused", () => {
    const t = studentQrText(A);
    expect(t).toBe("LHS1.6A4967333CCA479BBB47F91A4197D06A");
    expect(parseStudentQr(t)).toBe(A);
    expect(parseStudentQr(t.toLowerCase())).toBe(A);
    expect(parseStudentQr("LH1.6A4967333CCA479BBB47F91A4197D06A.60AF258409")).toBeNull();
    expect(parseStudentQr("hello")).toBeNull();
  });

  it("groups pages into papers of any length; pages before the first start belong to none", () => {
    expect(groupPages([true, false, true, true, false, false])).toEqual([
      { start: 0, count: 2 },
      { start: 2, count: 1 },
      { start: 3, count: 3 },
    ]);
    expect(groupPages([false, true])).toEqual([{ start: 1, count: 1 }]);
  });

  it("reads a typed mark the Vietnamese way, not other numbers", () => {
    expect(marksIn("8,5")).toEqual([8.5]);
    expect(marksIn("Điểm: 7.25đ")).toEqual([7.25]);
    expect(marksIn("10")).toEqual([10]);
    expect(marksIn("12")).toEqual([]);
    expect(marksIn("11C1")).toEqual([]);
    expect(marksIn("2026")).toEqual([]);
  });

  it("prefers a single mark typed onto the PDF, else a single one in the page text", () => {
    expect(typedMark(["8,5"], ["Câu 1", "Câu 2"])).toEqual({ score: 8.5, sure: true });
    expect(typedMark([], ["9"])).toEqual({ score: 9, sure: true });
    expect(typedMark(["8", "6,5"], [])).toEqual({ score: null, sure: false });
    expect(typedMark([], [])).toEqual({ score: null, sure: false });
    // a scanner's recognised question numbers are not marks
    expect(typedMark([], ["Câu 1", "Cho hình chóp", "2"])).toEqual({ score: 2, sure: true });
    expect(typedMark([], ["Câu 1", "Điểm: 7,5"])).toEqual({ score: 7.5, sure: true });
    expect(typedMark([], ["Ho ten: Binh", "Diem: 7"])).toEqual({ score: 7, sure: true });
    expect(typedMark([], ["8,5đ"])).toEqual({ score: 8.5, sure: true });
  });

  it("spots first pages by their printed top, continuation sheets follow", () => {
    const header = [255, 255, 40, 255, 40, 40, 255, 255, 40, 255, 255, 255];
    const blank = [250, 252, 251, 249, 250, 251, 252, 250, 249, 251, 250, 252];
    const lined = [255, 200, 255, 200, 255, 200, 255, 200, 255, 200, 255, 200];
    const noisy = header.map((v, i) => v + (i % 3) * 6);
    expect(correlation(header, noisy)).toBeGreaterThan(0.9);
    expect(guessFirstPages([header, blank, noisy, lined, header])).toEqual([
      true,
      false,
      true,
      false,
      true,
    ]);
  });

  it("gives papers to students by QR, or by the class list when there is no QR at all", () => {
    const groups = groupPages([true, true, false]);
    expect(assignPapers(groups, [null, null], [A, B])).toEqual([A, B]);
    expect(assignPapers(groups, [B, A], [A, B])).toEqual([B, A]);
    // a paper without a code, or a code found twice, is left for the teacher
    expect(assignPapers(groups, [B, null], [A, B])).toEqual([B, null]);
    expect(assignPapers(groups, [B, B], [A, B])).toEqual([null, null]);
  });
});

describe("firstPagesFromMarks", () => {
  it("starts a paper at every page with a typed mark", () => {
    expect(firstPagesFromMarks([true, true, true, false, true])).toEqual([
      true,
      true,
      true,
      false,
      true,
    ]);
    expect(firstPagesFromMarks([false, true, false, true])).toEqual([true, true, false, true]);
  });
  it("leaves the decision to the page tops when marks are too few", () => {
    expect(firstPagesFromMarks([true, false, false])).toBeNull();
    expect(firstPagesFromMarks([false, false])).toBeNull();
  });

  it("without QR codes the papers skip absent students and move up to the next one", () => {
    const roster = ["s1", "s2", "s3", "s4"];
    const groups = [0, 1, 2].map((start) => ({ start, count: 1 }));
    const none = [null, null, null];
    expect(assignPapers(groups, none, roster)).toEqual(["s1", "s2", "s3"]);
    expect(
      assignPapers(
        groups,
        none,
        roster.filter((id) => id !== "s2"),
      ),
    ).toEqual(["s1", "s3", "s4"]);
  });

  it("runs at most `width` jobs at a time and keeps the results in order", async () => {
    let running = 0;
    let peak = 0;
    const out = await inParallel([5, 1, 4, 2, 3, 6], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, n));
      running--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30, 60]);
    expect(peak).toBe(2);
    await expect(
      inParallel([1, 2, 3], 2, async (n) => {
        if (n === 2) throw new Error("x");
        return n;
      }),
    ).rejects.toThrow("x");
    expect(await inParallel([], 4, async () => 1)).toEqual([]);
  });
});
