import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { QuestionBody } from "@/lib/exam/questions";
import type { PrepSettings } from "./prep";

let db: FakeDb;
const kept = new Map<string, string>();
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
vi.mock("@/lib/kept/kept.server", () => {
  const readKept = async (p: string) => (kept.has(p) ? JSON.parse(kept.get(p)!) : null);
  return {
    readKept,
    namesKept: async (f: string) =>
      [...kept.keys()].filter((k) => k.startsWith(`${f}/`)).map((k) => k.slice(f.length + 1)),
    writeKept: async (p: string, v: unknown) => void kept.set(p, JSON.stringify(v)),
    dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
    readMany: async (f: string, ids: string[]) =>
      new Map(
        await Promise.all(ids.map(async (id) => [id, await readKept(`${f}/${id}.json`)] as const)),
      ),
  };
});
const m = await import("./prep.server");
const { gradeOf, sees } = await import("./prep");
const { readSort, shelfOf, sortPrompt } = await import("./sort-ai");

const u = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const O = u(1);
const K1 = u(11);
const K2 = u(12);
const an = { id: u(21), class_id: K1, owner_id: O };
const binh = { id: u(22), class_id: K2, owner_id: O };
const mcq = (stem: string): QuestionBody => ({
  stem,
  media: null,
  explanation: "vì thế",
  data: { kind: "mcq", options: ["một", "hai", "ba", "bốn"], correct: 1 },
});
const tf: QuestionBody = {
  stem: "Xét các ý",
  media: null,
  explanation: "",
  data: { kind: "tf", statements: ["a", "b", "c", "d"], correct: [true, false, true, false] },
};
const short: QuestionBody = {
  stem: "Tính",
  media: null,
  explanation: "",
  data: { kind: "short", mode: "number", answers: ["2,5"], tolerance: null },
};
const settings = (p: Partial<PrepSettings> = {}): PrepSettings => ({
  title: "Đề 1",
  grade: "11",
  minutes: 90,
  show: "key",
  shuffle: true,
  published: true,
  audience: { all: false, classes: [K1], students: [] },
  ...p,
});
const list = [short, mcq("Câu A"), tf, mcq("Câu B")].map((body) => ({
  level: "th" as const,
  body,
}));
const make = (p?: Partial<PrepSettings>) => m.createPrep(O, settings(p), "de.docx", list);

beforeEach(() => {
  db = new FakeDb();
  kept.clear();
  db.rows("exam_students").push(
    { ...an, full_name: "Nguyễn Văn An" },
    { ...binh, full_name: "Lê Bình" },
  );
  db.rows("exam_classes").push(
    { id: K1, owner_id: O, name: "11A1" },
    { id: K2, owner_id: O, name: "12A2" },
  );
});

describe("who sees a practice exam", () => {
  it("reads the khối from the class name", () => {
    expect(["11A1", "Lớp 12C", "10", "A10B", "9A", "2011"].map(gradeOf)).toEqual([
      "11",
      "12",
      "10",
      "10",
      null,
      null,
    ]);
  });
  it("everyone, chosen classes, chosen students, or nobody while hidden", async () => {
    const students = [{ id: binh.id, fullName: "", classId: K2, className: "" }];
    const see = (audience: PrepSettings["audience"], published = true) =>
      [an, binh].map((s) => sees({ published, audience }, s));
    expect(see({ all: true, classes: [], students: [] })).toEqual([true, true]);
    expect(see({ all: false, classes: [K1], students: [] })).toEqual([true, false]);
    expect(see({ all: false, classes: [], students })).toEqual([false, true]);
    expect(see({ all: true, classes: [], students: [] }, false)).toEqual([false, false]);
    await expect(make({ audience: { all: false, classes: [], students: [] } })).rejects.toThrow(
      /công khai với ai/,
    );
    const e = await make();
    expect(await m.myPrep(binh)).toEqual([]);
    await expect(m.startPrep(binh, e.id, false)).rejects.toThrow(/không còn mở/);
    await expect(m.myReview(binh, e.id, u(5))).rejects.toThrow(/không còn mở/);
  });
});

/** Every answer right, whatever order this try shows. */
const right = (p: Awaited<ReturnType<typeof m.startPrep>>) =>
  p.questions.map((q) =>
    q.kind === "mcq"
      ? { kind: "mcq" as const, choice: q.options.indexOf("hai") }
      : q.kind === "tf"
        ? { kind: "tf" as const, choices: [true, false, true, false] }
        : { kind: "short" as const, text: "2.5" },
  );

describe("taking one as often as one likes", () => {
  it("never sends the key, goes on where it was left, scores every try", async () => {
    const e = await make();
    const p = await m.startPrep(an, e.id, false);
    expect(p.questions.map((q) => q.kind)).toEqual(["mcq", "mcq", "tf", "short"]);
    expect(JSON.stringify(p)).not.toMatch(/correct|vì thế|2,5/);
    const again = await m.startPrep(an, e.id, false);
    expect([again.attemptId, again.resumed]).toEqual([p.attemptId, true]);
    expect(again.questions).toEqual(p.questions);

    const r = await m.submitPrep(an, e.id, p.attemptId, right(p));
    expect([r.score, r.right, r.total]).toEqual([10, 4, 4]);
    expect(r.review[0]!.explanation).toBe("vì thế");
    // the same paper sent twice counts once
    expect((await m.submitPrep(an, e.id, p.attemptId, [])).score).toBe(10);

    const second = await m.startPrep(an, e.id, false);
    expect(second.attemptId).not.toBe(p.attemptId);
    expect((await m.submitPrep(an, e.id, second.attemptId, [])).score).toBe(0);
    expect(await m.myPrep(an)).toMatchObject([{ tries: 2, best: 10, open: false }]);
    expect((await m.myTries(an, e.id)).map((t) => t.score)).toEqual([0, 10]);
    expect((await m.myReview(an, e.id, p.attemptId)).score).toBe(10);
    expect(await m.prepResults(O, e.id)).toMatchObject([
      { fullName: "Nguyễn Văn An", className: "11A1", count: 2, best: 10, last: 0 },
    ]);
  });
  it("a replaced try is refused; a hundred tries keep every count but few papers", async () => {
    const e = await make();
    const p = await m.startPrep(an, e.id, false);
    await m.startPrep(an, e.id, true);
    await expect(m.submitPrep(an, e.id, p.attemptId, [])).rejects.toThrow(/lượt mới/);
    for (let i = 0; i < 100; i++) {
      const t = await m.startPrep(an, e.id, true);
      await m.submitPrep(an, e.id, t.attemptId, []);
    }
    expect(await m.myPrep(an)).toMatchObject([{ tries: 100 }]);
    const tries = await m.myTries(an, e.id);
    expect([tries.length, tries.filter((t) => t.whole).length]).toEqual([50, 5]);
  });
  it("score only: right or wrong and the key stay on the server", async () => {
    const e = await make({ show: "score" });
    const p = await m.startPrep(an, e.id, false);
    const r = await m.submitPrep(an, e.id, p.attemptId, right(p));
    expect(r.score).toBe(10);
    expect(r.review.every((q) => q.hidden && q.explanation === "" && q.share === 0)).toBe(true);
    expect((await m.myReview(an, e.id, p.attemptId)).review.every((q) => q.hidden)).toBe(true);
  });
  it("a paper begun before the exam was hidden can still be handed in; deleting removes all", async () => {
    const e = await make();
    const p = await m.startPrep(an, e.id, false);
    await m.savePrep(O, e.id, settings({ published: false }));
    expect((await m.submitPrep(an, e.id, p.attemptId, right(p))).score).toBe(10);
    await m.removePrep(O, e.id);
    expect([...kept.keys()]).toEqual([`${O}/prep/index.json`]);
  });
  it("another teacher cannot touch it", async () => {
    const e = await make();
    await expect(m.savePrep(u(2), e.id, settings())).rejects.toThrow(/Không tìm thấy/);
    await expect(m.addDrafts(u(2), e.id, [u(3)])).rejects.toThrow(/Không tìm thấy/);
  });
});

describe("questions for the bank", () => {
  const LESSON = u(31);
  const BANK = u(41);
  beforeEach(() => {
    db.rows("exam_topics").push({ id: LESSON, owner_id: O, level: "lesson", title: "Bài 1" });
    db.rows("exam_banks").push({
      id: BANK,
      owner_id: O,
      purpose: "bank",
      title: "Dạng 1",
      topic_id: LESSON,
      position: 1,
    });
  });
  it("nothing enters the bank before the teacher confirms; one new dạng for all that ask for it", async () => {
    const e = await make();
    const qs = await m.prepQuestions(O, e.id);
    const id = await m.addDrafts(
      O,
      e.id,
      qs.slice(0, 3).map((q) => q.id),
    );
    const [b] = await m.listDrafts(O);
    expect(b!.items).toHaveLength(3);
    await m.labelDrafts(O, id, [
      { id: b!.items[0]!.id, level: "vd", place: { bankId: BANK }, by: "ai", note: "" },
    ]);
    expect(db.rows("exam_questions")).toHaveLength(0);
    const fresh = { topicId: LESSON, form: "Dạng mới" };
    const labels = [
      { id: b!.items[0]!.id, level: "vd" as const, place: { bankId: BANK } },
      { id: b!.items[1]!.id, level: "nb" as const, place: fresh },
      { id: b!.items[2]!.id, level: "th" as const, place: { ...fresh, form: "dạng mới " } },
    ];
    expect(await m.confirmDrafts(O, id, labels.slice(0, 2))).toEqual({ added: 2, skipped: 0 });
    expect((await m.listDrafts(O))[0]!.items).toHaveLength(1);
    expect(await m.confirmDrafts(O, id, labels.slice(2))).toEqual({ added: 1, skipped: 0 });
    expect(await m.listDrafts(O)).toEqual([]);
    expect(db.rows("exam_banks").map((x) => x["title"])).toEqual(["Dạng 1", "Dạng mới"]);
    expect(db.rows("exam_questions").map((q) => [q["level"], q["owner_id"]])).toEqual([
      ["vd", O],
      ["nb", O],
      ["th", O],
    ]);
    // the same questions again: already there
    const id2 = await m.addDrafts(O, e.id, [qs[0]!.id]);
    const again = (await m.listDrafts(O))[0]!.items[0]!;
    expect(
      await m.confirmDrafts(O, id2, [{ id: again.id, level: "vd", place: { bankId: BANK } }]),
    ).toEqual({ added: 0, skipped: 1 });
  });
  it("refuses a dạng of someone else or a hidden Word exam", async () => {
    db.rows("exam_banks").push(
      { id: u(42), owner_id: u(2), purpose: "bank", title: "x", topic_id: null, position: 1 },
      { id: u(43), owner_id: O, purpose: "word_exam", title: "y", topic_id: null, position: 1 },
    );
    const e = await make();
    const qs = await m.prepQuestions(O, e.id);
    const id = await m.addDrafts(O, e.id, [qs[0]!.id]);
    const item = (await m.listDrafts(O))[0]!.items[0]!;
    for (const bankId of [u(42), u(43)])
      await expect(
        m.confirmDrafts(O, id, [{ id: item.id, level: "nb", place: { bankId } }]),
      ).rejects.toThrow(/không còn trong ngân hàng/);
    expect((await m.listDrafts(O))[0]!.items).toHaveLength(1);
  });
  it("reads the AI's numbers against the teacher's own tree only", async () => {
    const e = await make();
    await m.addDrafts(
      O,
      e.id,
      (await m.prepQuestions(O, e.id)).map((q) => q.id),
    );
    const items = (await m.listDrafts(O))[0]!.items;
    const shelf = shelfOf(
      [
        { id: u(30), parent_id: null, level: "grade", title: "Khối 11", position: 1 },
        { id: LESSON, parent_id: u(30), level: "lesson", title: "Bài 1", position: 1 },
      ],
      [{ id: BANK, title: "Dạng 1", topic_id: LESSON, position: 1 }],
    );
    expect(sortPrompt(shelf, items, "11")).toContain("1. Khối 11 › Bài 1 › Dạng 1");
    const got = readSort(
      JSON.stringify({
        cau: [
          { so: 1, dang: 1, muc: "vdc", vi_sao: "rõ" },
          { so: 2, dang: 9, bai: 1, dang_moi: "Dạng khác", muc: "lạ" },
          { so: 3, dang: null, bai: null, dang_moi: "" },
        ],
      }),
      shelf,
      items,
    );
    expect(got[0]).toMatchObject({ level: "vdc", place: { bankId: BANK }, by: "ai" });
    expect(got[1]).toMatchObject({ level: "th", place: { topicId: LESSON, form: "Dạng khác" } });
    expect(got[2]!.place).toBeNull();
    expect(got[3]).toBeNull();
    expect(readSort("không phải JSON", shelf, items)).toEqual([null, null, null, null]);
  });
});
