import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

let db: FakeDb;
const kept = new Map<string, string>();
const notices: string[][] = [];
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/push/push.server", () => ({
  notifyQuietly: async (_o: string, ids: string[]) => void notices.push(ids),
}));
vi.mock("@/lib/kept/kept.server", () => {
  const readKept = async (p: string) => (kept.has(p) ? JSON.parse(kept.get(p)!) : null);
  const namesKept = async (f: string) =>
    [...kept.keys()].filter((k) => k.startsWith(`${f}/`)).map((k) => k.slice(f.length + 1));
  return {
    readKept,
    namesKept,
    writeKept: async (p: string, v: unknown) => void kept.set(p, JSON.stringify(v)),
    dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
    readMany: async (f: string, ids: string[]) =>
      new Map(
        await Promise.all(ids.map(async (id) => [id, await readKept(`${f}/${id}.json`)] as const)),
      ),
  };
});
const m = await import("./appeals.server");

const O = "aaaaaaaa-0000-4000-8000-000000000000";
const T = "bbbbbbbb-0000-4000-8000-000000000000";
const me = { id: "c1c1c1c1-0000-4000-8000-000000000000", class_id: "k", owner_id: O };
const other = { ...me, id: "c2c2c2c2-0000-4000-8000-000000000000" };
const day = 86_400_000;
const q = {
  page: 0,
  x: 0.5,
  y: 0.5,
  ratio: 1.4,
  cut: "data:image/jpeg;base64,AA==",
  text: "Em hỏi",
};
const test = (released: number | null) => {
  db.rows("offline_tests").length = 0;
  db.rows("offline_tests").push({
    id: T,
    owner_id: O,
    class_id: "k",
    title: "KT",
    released_at: released === null ? null : new Date(released).toISOString(),
  });
};
beforeEach(() => {
  db = new FakeDb();
  kept.clear();
  notices.length = 0;
  test(Date.now() - day);
  db.rows("offline_test_papers").push({
    id: "p",
    test_id: T,
    student_id: me.id,
    pages: 1,
    score: 6.5,
    path: "x.pdf",
    bytes: 9,
  });
});

describe("Phúc khảo (server)", () => {
  it("asked, answered with a new mark, told to the student", async () => {
    const mine = await m.ask(me, T, q);
    expect(mine.asks).toMatchObject([{ text: "Em hỏi", score: 6.5, answer: null }]);
    expect(await m.openAppeals(O)).toEqual(new Map([[T, 1]]));
    const id = mine.asks[0]!.id;
    await m.answer(O, { testId: T, studentId: me.id, id, text: "Cộng 0,5", score: 7 });
    expect(Number(db.rows("offline_test_papers")[0]!["score"])).toBe(7);
    expect(notices).toEqual([[me.id]]);
    expect((await m.openAppeals(O)).size).toBe(0);
    const seen = await m.myAppeals(me, T);
    expect(seen.asks[0]).toMatchObject({ score: 6.5, answer: { text: "Cộng 0,5", score: 7 } });
    await expect(m.unask(me, T, id)).rejects.toThrow("đã trả lời");
    // a corrected answer does not ring again
    await m.answer(O, { testId: T, studentId: me.id, id, text: "Cộng 0,5 nhé" });
    expect(notices).toHaveLength(1);
    expect(await m.myAppealCounts(me)).toEqual({ [T]: { asked: 1, answered: 1 } });
  });
  it("only one's own paper, handed back, and in time", async () => {
    await expect(m.ask(other, T, q)).rejects.toThrow("chưa được trả");
    test(null);
    await expect(m.ask(me, T, q)).rejects.toThrow("chưa được trả");
    test(Date.now() - 8 * day);
    await expect(m.ask(me, T, q)).rejects.toThrow("hết thời gian");
    await m.setRule(O, T, new Date(Date.now() + day).toISOString());
    expect((await m.ask(me, T, q)).asks).toHaveLength(1);
    await m.setRule(O, T, null);
    await expect(m.ask(me, T, q)).rejects.toThrow("hết thời gian");
    await expect(
      m.answer("ffffffff-0000-4000-8000-000000000000", {
        testId: T,
        studentId: me.id,
        id: "x",
        text: "a",
      }),
    ).rejects.toThrow("Không tìm thấy");
  });
  it("can be taken back before an answer; ten places at most; goes with the test", async () => {
    const one = await m.ask(me, T, q);
    expect((await m.unask(me, T, one.asks[0]!.id)).asks).toEqual([]);
    expect((await m.openAppeals(O)).size).toBe(0);
    for (let i = 0; i < 10; i++) await m.ask(me, T, q);
    await expect(m.ask(me, T, q)).rejects.toThrow("nhiều nhất 10");
    expect((await m.appealsOf(O, { id: T, releasedAt: null })).list).toHaveLength(1);
    await m.dropAppeals(O, T);
    expect(kept.size).toBe(0);
  });
});
