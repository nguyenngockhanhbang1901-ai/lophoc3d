import { describe, expect, it } from "vitest";
import {
  averageIf,
  averageNow,
  comingExams,
  DEFAULT_ALERT,
  isLow,
  needed,
  needText,
} from "./forecast";
import { termAverage, type BookColumn } from "./scores";

const mark = (kind: string, value: number | null) => ({ label: kind.toUpperCase(), kind, value });

describe("Dự báo điểm trung bình môn", () => {
  const marks = [mark("tx", 6), mark("tx", 5), mark("tx", null), mark("gk", 4), mark("ck", null)];
  it("matches the average of the gradebook", () => {
    const columns = marks.map((m, i) => ({ key: `c${i}`, kind: m.kind, label: m.label }));
    const values = Object.fromEntries(marks.map((m, i) => [`c${i}`, m.value]));
    const t = termAverage(columns as BookColumn[], values);
    expect(averageNow(marks)).toBe(t.provisional);
    const full = termAverage(columns as BookColumn[], { ...values, c4: 7 });
    expect(averageIf(marks, 7)).toBe(full.average);
  });
  it("finds the lowest mark the final exam needs", () => {
    const five = needed(marks, 5);
    expect(five.kind).toBe("mark");
    const m = (five as { mark: number }).mark;
    expect(averageIf(marks, m)).toBeGreaterThanOrEqual(5);
    expect(averageIf(marks, m - 0.1)).toBeLessThan(5);
    expect(needText(five, comingExams(marks))).toMatch(/^CK cần từ \d/);
    expect(needed(marks, 8)).toEqual({ kind: "beyond" });
    expect(needed([mark("tx", 10), mark("gk", 10), mark("ck", null)], 5)).toEqual({ kind: "sure" });
    expect(needed([mark("tx", 6), mark("gk", 6), mark("ck", 6)], 8)).toEqual({ kind: "none" });
  });
  it("warns only under the teacher's limit and with two marks or more", () => {
    expect(isLow(marks, DEFAULT_ALERT)).toBe(true);
    expect(isLow(marks, { on: true, below: 4 })).toBe(false);
    expect(isLow(marks, { on: false, below: 5 })).toBe(false);
    expect(isLow([mark("tx", 2)], DEFAULT_ALERT)).toBe(false);
  });
});
