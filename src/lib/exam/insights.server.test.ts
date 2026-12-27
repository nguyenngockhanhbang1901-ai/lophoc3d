import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

let db: FakeDb;
const kept = new Map<string, unknown>();
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => kept.get(p) ?? null,
  writeKept: async (p: string, v: unknown) => void kept.set(p, v),
  dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
  namesKept: async () => [],
}));
vi.mock("./db.server", () => ({ examDb: () => db }));
const m = await import("./insights.server");
const { practiceList, practiceQuestion, practiceCheck } = await import("./practice.server");
const { teacherToday } = await import("./today.server");
const { makePracticeExam, practicePool, PRACTICE_SOURCE } = await import("./practice-exam.server");

const T = "11111111-0000-4000-8000-000000000000";
const OTHER = "99999999-0000-4000-8000-000000000000";
const hour = 3600_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const body = (stem: string) => ({
  stem,
  media: null,
  explanation: "LOI GIAI",
  data: { kind: "mcq", options: ["1", "2", "3", "4"], correct: 2 },
});
let n = 0;
function paper(exam: string, student: string, shares: number[], over: object = {}) {
  db.rows("exam_attempts").push({
    id: `p${++n}`,
    assignment_id: exam,
    student_id: student,
    owner_id: T,
    attempt_no: 1,
    status: "submitted",
    counts_toward_attempts: true,
    started_at: at(-3 * hour + n),
    finished_at: at(-2 * hour),
    score: shares.reduce((s, x) => s + x, 0) * 5,
    items: shares.map((_, i) => ({
      questionId: `${exam === "e2" ? "w" : "q"}${i + 1}`,
      kind: "mcq",
    })),
    results: shares.map((share) => ({ share, points: 5, earned: share * 5 })),
    ...over,
  });
}
function exam(id: string, classId: string, closes: number, settings: object = {}) {
  db.rows("exam_assignments").push({
    id,
    owner_id: T,
    class_id: classId,
    matrix_id: "mx",
    title: "Đề 1",
    opens_at: at(closes - hour),
    closes_at: at(closes),
    settings: { scale: 10, review: "after_close", ...settings },
  });
}

beforeEach(() => {
  db = new FakeDb();
  n = 0;
  db.rows("exam_classes").push(
    { id: "A", owner_id: T, name: "11A1" },
    { id: "B", owner_id: T, name: "11A2" },
    { id: "X", owner_id: OTHER, name: "khác" },
  );
  for (const [id, c] of [
    ["a1", "A"],
    ["a2", "A"],
    ["b1", "B"],
  ] as const)
    db.rows("exam_students").push({ id, class_id: c, owner_id: T, full_name: `Em ${id}` });
  db.rows("exam_topics").push({
    id: "t",
    owner_id: T,
    level: "lesson",
    title: "Bài 6: Cấp số cộng",
  });
  db.rows("exam_banks").push(
    { id: "bank", owner_id: T, title: "Dạng 1", topic_id: "t", purpose: "bank" },
    { id: "word", owner_id: T, title: "Đề Word", topic_id: null, purpose: "word_exam" },
  );
  const q = (id: string, bank_id: string, stem: string) =>
    db.rows("exam_questions").push({
      id,
      owner_id: T,
      bank_id,
      kind: "mcq",
      level: "nb",
      topic: "",
      position: 1,
      body: body(stem),
    });
  q("q1", "bank", "Cho cấp số cộng một");
  q("q2", "word", "Hàm số liên tục hai");
  // the second exam was read from the same Word file again
  q("w1", "word", "Cho cấp số cộng  một");
  q("w2", "word", "Hàm số liên tục hai");
  exam("e1", "A", -hour);
  exam("e2", "B", -hour);
  paper("e1", "a1", [1, 0]);
  paper("e1", "a2", [0, 0]);
  paper("e2", "b1", [1, 1]);
});

describe("catalog and labels", () => {
  it("shows copies once with their results together, and labels every copy", async () => {
    const { rows } = await m.questionCatalog(T);
    expect(rows).toHaveLength(2);
    const two = rows.find((r) => r.stem.includes("liên tục"))!;
    expect(two.ids.sort()).toEqual(["q2", "w2"]);
    expect(two).toMatchObject({
      lesson: "",
      guess: "Bài 17: Hàm số liên tục",
      seen: 3,
      inBank: false,
    });
    expect(two.rate).toBeCloseTo(1 / 3);
    // the lesson of a bank question comes from the tree
    expect(rows.find((r) => r.inBank)!.lesson).toBe("Bài 6: Cấp số cộng");
    expect(await m.labelQuestions(OTHER, { ids: two.ids, level: "vd" })).toEqual({ changed: 0 });
    expect(await m.labelQuestions(T, { ids: two.ids, level: "vd", lesson: two.guess! })).toEqual({
      changed: 2,
    });
    expect(db.rows("exam_questions").filter((r) => r["level"] === "vd")).toHaveLength(2);
  });
  it("copies into the bank once, only into one's own dạng toán", async () => {
    expect(await m.copyToBank(T, { ids: ["w1", "w2"], bankId: "bank" })).toEqual({
      copied: 1,
      skipped: 1,
    });
    await expect(m.copyToBank(T, { ids: ["w2"], bankId: "word" })).rejects.toThrow();
    await expect(m.copyToBank(OTHER, { ids: ["w2"], bankId: "bank" })).rejects.toThrow();
  });
});

describe("statistics", () => {
  it("compares classes, puts one exam on one row and rates lessons", async () => {
    await m.labelQuestions(T, { ids: ["q2", "w2"], lesson: "Bài 17: Hàm số liên tục" });
    const s = await m.teacherStats(T, {});
    expect(s.classes.map((c) => [c.name, c.papers, c.mean])).toEqual([
      ["11A1", 2, 2.5],
      ["11A2", 1, 10],
    ]);
    expect(s.exams).toHaveLength(1);
    expect(s.exams[0]!.classes).toHaveLength(2);
    expect(s.lessons[0]).toMatchObject({
      lesson: "Bài 17: Hàm số liên tục",
      questions: 1,
      answers: 3,
    });
    expect(s.lessons[0]!.byClass["A"]!.rate).toBe(0);
    // the copy in the Word exam has no lesson of its own
    expect(s.unlabelled).toBeCloseTo(1 / 6);
    expect((await m.teacherStats(T, { classId: "B" })).overall.papers).toBe(1);
    await expect(m.teacherStats(T, { classId: "X" })).rejects.toThrow("Không tìm thấy lớp");
  });
  it("reports one student next to the class, and only to their teacher", async () => {
    const r = await m.studentReport(T, "a1");
    expect(r.points).toMatchObject([{ score: 5, classMean: 2.5 }]);
    await expect(m.studentReport(OTHER, "a1")).rejects.toThrow("Không tìm thấy học sinh");
  });
});

describe("Luyện lại câu sai", () => {
  it("lists wrong questions once the key is open, serves them without it, then marks", async () => {
    expect((await practiceList("a1")).map((i) => i.questionId)).toEqual(["q2"]);
    const q = await practiceQuestion("a1", "q2");
    expect(JSON.stringify(q)).not.toMatch(/correct|LOI GIAI/);
    expect((await practiceCheck("a1", "q2", { kind: "mcq", choice: 0 })).right).toBe(false);
    const ok = await practiceCheck("a1", "q2", { kind: "mcq", choice: 2 });
    expect(ok.right).toBe(true);
    expect(ok.review.explanation).toBe("LOI GIAI");
    expect(db.rows("exam_attempts").find((r) => r["student_id"] === "a1")!["score"]).toBe(5);
  });
  it("refuses questions got right, others' questions, and any whose key is still closed", async () => {
    await expect(practiceQuestion("a1", "q1")).rejects.toThrow("chưa mở");
    await expect(practiceCheck("b1", "q2", { kind: "mcq", choice: 2 })).rejects.toThrow("chưa mở");
    const e = db.rows("exam_assignments")[0]!;
    // still open
    e["closes_at"] = at(hour);
    e["settings"] = { scale: 10, review: "paper_then_key" };
    expect(await practiceList("a1")).toEqual([]);
    // the teacher never shows the key
    e["closes_at"] = at(-hour);
    e["settings"] = { scale: 10, review: "paper" };
    expect(await practiceList("a1")).toEqual([]);
    // being corrected on paper
    e["settings"] = { scale: 10, review: "after_close" };
    db.rows("hw_assignments").push({ id: "e1", closes_at: at(hour) });
    expect(await practiceList("a1")).toEqual([]);
    db.rows("hw_assignments")[0]!["closes_at"] = at(-1);
    expect(await practiceList("a1")).toHaveLength(1);
    // a second try is running
    paper("e1", "a1", [0, 0], { status: "in_progress", attempt_no: 2 });
    expect(await practiceList("a1")).toEqual([]);
  });
});

describe("Hôm nay", () => {
  it("names who has not handed in and counts photos without a mark", async () => {
    exam("e3", "A", hour / 2);
    paper("e3", "a1", [1, 1]);
    db.rows("hw_assignments").push({
      id: "h1",
      owner_id: T,
      class_id: "A",
      title: "BTVN",
      opens_at: at(-hour),
      closes_at: at(-hour / 2),
      target_all: true,
      questions: [{}],
    });
    for (const s of ["a1", "a2"])
      db.rows("hw_photos").push({ id: `f${s}`, assignment_id: "h1", student_id: s });
    db.rows("hw_submissions").push({
      id: "s1",
      assignment_id: "h1",
      student_id: "a1",
      teacher_score: null,
      teacher_note: "Tốt",
    });
    const t = await teacherToday(T);
    expect(t.exams.find((e) => e.id === "e3")).toMatchObject({
      state: "open",
      handedIn: 1,
      assigned: 2,
      missing: ["Em a2"],
    });
    expect(t.homework).toMatchObject([{ id: "h1", sent: 2, waiting: 1, open: false }]);
    expect(await teacherToday(OTHER)).toEqual({ appeals: [], exams: [], homework: [] });
  });
});

describe("practice exam of weak lessons", () => {
  const A = { classId: "A", studentId: null };
  const make = (over: object = {}) =>
    makePracticeExam(T, {
      ...A,
      title: "Đề luyện",
      lessons: ["Bài 17: Hàm số liên tục", "Bài 6: Cấp số cộng"],
      counts: { mcq: 5, tf: 0, short: 0 },
      first: "new",
      ...over,
    });
  beforeEach(() => {
    db.rows("exam_matrices").push({
      id: "mx",
      owner_id: T,
      purpose: "word_exam",
      source_bank_id: "word",
      source_file: "de.docx",
    });
  });
  it("counts what each lesson has, copies once, guessed lessons too", async () => {
    const p = await practicePool(T, A);
    expect(p.held).toBe(0);
    expect(p.lessons["Bài 17: Hàm số liên tục"]).toEqual({ mcq: 1, tf: 0, short: 0, unseen: 0 });
    expect(p.lessons["Bài 6: Cấp số cộng"]!.mcq).toBe(1);
  });
  it("keeps out questions of an exam still to come", async () => {
    exam("later", "B", 5 * hour);
    const p = await practicePool(T, A);
    // both questions have a copy in the Word exam that 11A2 has not finished with
    expect(p).toEqual({ lessons: {}, held: 2 });
    await expect(make()).rejects.toThrow("Không có câu nào");
  });
  it("makes an ordinary fixed exam worth 10 that keeps each question's lesson", async () => {
    const r = await make();
    expect(r.count).toBe(2);
    const m2 = db.rows("exam_matrices").find((x) => x["id"] === r.matrixId)!;
    expect(m2).toMatchObject({ purpose: "word_exam", source_file: PRACTICE_SOURCE });
    const slots = m2["slots"] as { points: number }[];
    expect(slots.reduce((t, s) => t + s.points, 0)).toBeCloseTo(10);
    const made = db.rows("exam_questions").filter((x) => x["bank_id"] === m2["source_bank_id"]);
    expect(made.map((x) => x["topic"]).sort()).toEqual([
      "Bài 17: Hàm số liên tục",
      "Bài 6: Cấp số cộng",
    ]);
    // made but not given out yet: it does not hold its own questions back
    expect((await practicePool(T, A)).held).toBe(0);
  });
  it("only for a student of the class", async () => {
    await expect(make({ studentId: "b1" })).rejects.toThrow("không thuộc lớp");
  });
});
