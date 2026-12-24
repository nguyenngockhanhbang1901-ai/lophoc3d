import { describe, expect, it } from "vitest";
import { blanks, openings } from "./openings";
import { attemptTimeline } from "./review";

const T0 = Date.parse("2026-12-24T03:20:00Z");
const at = (s: number) => new Date(T0 + s * 1000).toISOString();
// question 1 ended early at 30 s, question 2 ran out, then the four statements of question 3
const items = [
  { kind: "mcq" as const, stationSeconds: [30], stationSkipped: [true] },
  { kind: "mcq" as const, stationSeconds: [60] },
  { kind: "tf" as const, stationSeconds: [20, 20, 20, 20] },
];
const labels = ["Câu 1", "Câu 2", "Câu 3"];

describe("chạy trạm: when each question was open", () => {
  const answers = [
    { kind: "mcq" as const, choice: 1 },
    null,
    { kind: "tf" as const, choices: [true, null, null, null] },
  ];
  it("shows every step and the ones that ran out without an answer", () => {
    // handed in 50 s into question 3: statement c is open, d never was
    const endedAt = at(140);
    const opened = openings({ items, startedAt: at(0), endedAt, marks: [] });
    expect(opened.map((o) => [o.index, o.statement, o.at])).toEqual([
      [0, null, at(0)],
      [1, null, at(30)],
      [2, 0, at(90)],
      [2, 1, at(110)],
      [2, 2, at(130)],
    ]);
    const blank = blanks({ items, answers, opened, reached: 2, endedAt, running: false });
    expect(blank.map((b) => [b.index, b.statements, b.why, b.closedAt])).toEqual([
      [1, [], "time", at(90)],
      [2, [1], "time", at(130)],
      [2, [2], "end", at(140)],
    ]);
    const tl = attemptTimeline({
      startedAt: at(0),
      completedAllAt: null,
      finishedAt: endedAt,
      status: "submitted",
      labels,
      log: [],
      opened,
      blank,
      violations: [],
      drops: [],
    });
    expect(tl.map((e) => e.text)).toEqual([
      "Bắt đầu làm bài",
      "Mở Câu 1",
      "Mở Câu 2",
      "Câu 2: hết giờ của câu (1 phút 0 giây), không chọn đáp án",
      "Mở Câu 3, ý a",
      "Mở Câu 3, ý b",
      "Câu 3, ý b: hết giờ của ý (20 giây), không chọn đáp án",
      "Mở Câu 3, ý c",
      "Câu 3, ý c: bài kết thúc (đã mở 10 giây), không chọn đáp án",
      "Nộp bài",
    ]);
  });
  it("while the paper is being taken only the steps already over count", () => {
    const endedAt = at(60);
    const opened = openings({ items, startedAt: at(0), endedAt, marks: [] });
    expect(blanks({ items, answers, opened, reached: 1, endedAt, running: true })).toEqual([]);
  });
});

describe("one question after another", () => {
  const plain = items.map((i) => ({ kind: i.kind }));
  const none = [{ kind: "mcq" as const, choice: 0 }, null, null];
  it("uses the marks, and never guesses for papers taken before there were any", () => {
    const base = { items: plain, answers: none, reached: 1, endedAt: at(99), running: false };
    const marks = [
      { index: 1, at: at(24) },
      { index: 1, at: at(20) },
    ];
    const opened = openings({ items: plain, startedAt: at(0), endedAt: at(99), marks });
    expect(blanks({ ...base, opened }).map((b) => [b.index, b.openedAt, b.why])).toEqual([
      [1, at(20), "end"],
      [2, null, "unseen"],
    ]);
    expect(blanks({ ...base, opened: [] }).map((b) => b.why)).toEqual(["unknown", "unseen"]);
  });
});
