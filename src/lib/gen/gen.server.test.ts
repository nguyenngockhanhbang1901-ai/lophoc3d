import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestionBody } from "@/lib/exam/questions";

const kept = new Map<string, string>();
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => (kept.has(p) ? JSON.parse(kept.get(p)!) : null),
  writeKept: async (p: string, v: unknown) => void kept.set(p, JSON.stringify(v)),
  dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
  namesKept: async (f: string) =>
    [...kept.keys()].filter((k) => k.startsWith(`${f}/`)).map((k) => k.slice(f.length + 1)),
}));
const body = (stem: string): QuestionBody => ({
  stem,
  media: null,
  explanation: "",
  data: { kind: "short", mode: "number", answers: ["1"], tolerance: null },
});
const NOW = Date.parse("2026-12-25T00:00:00Z");
const papers: unknown[] = [];
const questions = ["a", "b", "c", "a"].map((s, i) => ({
  id: `q${i}`,
  stem: s,
  data: body(s).data,
  level: "th",
  shelf: `Bài ${s}`,
}));
vi.mock("@/lib/exam/insights.server", () => ({
  loadPapers: async () => ({ papers, students: [{ id: "s1" }] }),
  loadQuestions: async () => ({ questions }),
  questionBodies: async (_: string, ids: string[]) =>
    new Map(ids.map((id) => [id, body(questions.find((q) => q.id === id)!.stem)])),
}));
const m = await import("./gen.server");
const paper = (studentId: string, shares: Record<string, number>, closesAt = "2026-12-20") => ({
  studentId,
  exam: { closesAt: `${closesAt}T00:00:00Z` },
  items: Object.entries(shares).map(([questionId, share]) => ({ questionId, share })),
});
const ask = (p = {}) =>
  m.missedQuestions("o", { classId: null, studentId: null, days: 60, limit: 20, ...p }, NOW);

beforeEach(() => {
  kept.clear();
  papers.length = 0;
});
describe("questions students got wrong", () => {
  it("worst first, copies counted together, open exams and rare questions left out", async () => {
    for (let i = 1; i <= 5; i++)
      papers.push(paper(`s${i}`, { [i % 2 ? "q0" : "q3"]: 0, q1: i > 3 ? 0.5 : 1, q2: 1 }));
    papers.push(paper("s1", { q2: 0 }, "2026-12-30"));
    expect((await ask()).map((r) => [r.body.stem, r.wrong, r.seen])).toEqual([
      ["a", 5, 5],
      ["b", 2, 5],
    ]);
    expect((await ask({ studentId: "s1" })).map((r) => r.body.stem)).toEqual(["a"]);
    await expect(ask({ studentId: "khác" })).rejects.toThrow(/không thuộc/);
    papers.length = 3;
    expect(await ask()).toEqual([]);
  });
});
describe("jobs kept", () => {
  it("saves, lists, opens and removes", async () => {
    const { newItem, specsFromRequest, NATIONAL } = await import("./gen");
    const id = "00000000-0000-4000-9000-000000000001";
    const job = {
      title: "Đề",
      grade: "11" as const,
      wishes: "",
      writer: null,
      checker: null,
      fallback: true,
      items: specsFromRequest(NATIONAL, []).map(newItem),
    };
    await m.saveJob("o", id, job);
    expect(await m.listJobs("o")).toMatchObject([{ id, made: 0, total: 22 }]);
    expect(await m.readJob("o", id)).toEqual(job);
    await expect(m.readJob("khác", id)).rejects.toThrow(/Không tìm thấy/);
    await m.removeJob("o", id);
    expect([await m.listJobs("o"), [...kept.keys()]]).toEqual([[], ["o/gen-list.json"]]);
  });
});
