import { expect, it } from "vitest";
import { choosePractice, type PracticeCandidate } from "./practice-exam";

let n = 0;
const q = (lesson: string, rate: number | null, more: Partial<PracticeCandidate> = {}) => ({
  key: `k${++n}`,
  id: `${lesson}${rate ?? "mới"}`,
  kind: "mcq" as const,
  level: "nb" as const,
  lesson,
  seen: rate === null ? 0 : 5,
  rate,
  ...more,
});
const pool = [q("A", 0.9), q("A", 0.2), q("A", null), q("B", 0.5), q("B", null), q("C", null)];
const want = { lessons: ["A", "B"], counts: { mcq: 3, tf: 0, short: 0 }, first: "new" as const };
const ids = (l: PracticeCandidate[]) => l.map((x) => x.id);

it("takes the lessons in turn, unseen questions first", () => {
  expect(ids(choosePractice(pool, want))).toEqual(["Amới", "Bmới", "A0.2"]);
});
it("or the ones done worst first, well-done ones last", () => {
  expect(ids(choosePractice(pool, { ...want, first: "wrong" }))).toEqual(["A0.2", "B0.5", "Amới"]);
  expect(ids(choosePractice(pool, { ...want, lessons: ["A"], first: "wrong" }))).toEqual([
    "A0.2",
    "Amới",
    "A0.9",
  ]);
});
it("stops when there are no more, never leaving the chosen lessons, easy to hard", () => {
  const more = [
    ...pool,
    q("B", null, { id: "khó", level: "vd" }),
    q("B", 0, { id: "đs", kind: "tf" }),
  ];
  const r = choosePractice(more, { ...want, counts: { mcq: 40, tf: 5, short: 5 } });
  expect(r).toHaveLength(7);
  expect(ids(r).slice(-2)).toEqual(["khó", "đs"]);
  expect(r.some((x) => x.lesson === "C")).toBe(false);
});
