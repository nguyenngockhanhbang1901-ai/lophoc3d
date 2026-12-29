import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { QuestionBody } from "@/lib/exam/questions";

let db: FakeDb;
const stored = new Set<string>();
const kept = new Map<string, unknown>();
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => kept.get(p) ?? null,
  writeKept: async (p: string, v: unknown) => void kept.set(p, v),
  dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
  namesKept: async () => [],
}));
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      getBucket: async () => ({ data: { id: "homework-photos" } }),
      from: () => ({
        upload: async (path: string) => {
          stored.add(path);
          return { error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) stored.delete(p);
          return { error: null };
        },
        createSignedUrls: async (paths: string[]) => ({
          data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}` })),
        }),
      }),
    },
  },
}));

const { saveCorrection, correctionStates } = await import("./correction.server");
const hw = await import("./homework.server");
const { studentReview } = await import("@/lib/exam/review.server");

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const OTHER = "ffffffff-0000-4000-8000-000000000000";
const CLASS = "eeeeeeee-0000-4000-8000-000000000000";
const EXAM = "dddddddd-0000-4000-8000-000000000000";
const S1 = { id: "c1c1c1c1-0000-4000-8000-000000000000", class_id: CLASS };
const S2 = { id: "c2c2c2c2-0000-4000-8000-000000000000", class_id: CLASS };
const S3 = { id: "c3c3c3c3-0000-4000-8000-000000000000", class_id: CLASS };
const Q = [1, 2, 3].map((n) => `0000000${n}-0000-4000-8000-000000000000`);
const hour = 3600_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const PHOTO = `data:image/jpeg;base64,${btoa("a photo")}`;

const base = { media: null, explanation: "LOI GIAI" };
const bodies: QuestionBody[] = [
  {
    ...base,
    stem: "Câu một",
    data: { kind: "mcq", options: ["m0", "m1", "m2", "m3"], correct: 0 },
  },
  {
    ...base,
    stem: "Câu hai",
    data: { kind: "tf", statements: ["a", "b", "c", "d"], correct: [true, true, true, true] },
  },
  { ...base, stem: "Câu ba", data: { kind: "short", answers: ["12345"], numeric: true } },
] as unknown as QuestionBody[];
const items = [
  { questionId: Q[0], kind: "mcq", points: 4, optionOrder: [3, 2, 1, 0] },
  { questionId: Q[1], kind: "tf", points: 4, statementOrder: [0, 1, 2, 3] },
  { questionId: Q[2], kind: "short", points: 2 },
];

function attempt(id: string, student: string, no: number, score: number, shares: number[]) {
  db.rows("exam_attempts").push({
    id,
    assignment_id: EXAM,
    student_id: student,
    owner_id: OWNER,
    attempt_no: no,
    status: "submitted",
    counts_toward_attempts: true,
    items,
    score,
    results: shares.map((share, i) => ({
      share,
      points: items[i]!.points,
      earned: share * items[i]!.points,
    })),
  });
}

function seed(closed = true) {
  db = new FakeDb();
  stored.clear();
  db.rows("exam_classes").push({ id: CLASS, owner_id: OWNER, name: "11A1" });
  for (const [s, name] of [
    [S1, "Nguyễn Văn An"],
    [S2, "Trần Thị Bình"],
    [S3, "Lê Văn Cường"],
  ] as const)
    db.rows("exam_students").push({ ...s, owner_id: OWNER, full_name: name, student_code: null });
  bodies.forEach((body, i) =>
    db.rows("exam_questions").push({ id: Q[i], owner_id: OWNER, kind: body.data.kind, body }),
  );
  db.rows("exam_assignments").push({
    id: EXAM,
    owner_id: OWNER,
    class_id: CLASS,
    title: "Đề số 2",
    opens_at: at(-3 * hour),
    closes_at: at(closed ? -hour : hour),
    settings: { scale: 10, scoreRule: "highest", review: "after_close" },
  });
  // S1: the second paper counts (question 1 wrong, 2 partly, 3 right); the first was all wrong
  attempt("a1", S1.id, 1, 0, [0, 0, 0]);
  attempt("a2", S1.id, 2, 3, [0, 0.25, 1]);
  db.rows("exam_answers").push(
    { attempt_id: "a2", item_index: 0, answer: { kind: "mcq", choice: 1 } },
    {
      attempt_id: "a2",
      item_index: 1,
      answer: { kind: "tf", choices: [true, true, false, null] },
    },
    { attempt_id: "a2", item_index: 2, answer: { kind: "short", text: "12345" } },
  );
  // S2: everything right; S3 did not take the exam
  attempt("b1", S2.id, 1, 10, [1, 1, 1]);
}
const on = (over = {}) =>
  saveCorrection(OWNER, {
    assignmentId: EXAM,
    closesAt: at(48 * hour),
    note: "Trình bày rõ",
    showKey: "after_close",
    keyNow: false,
    mode: "score" as const,
    ...over,
  });
const endNow = () => Object.assign(db.rows("hw_assignments")[0]!, { closes_at: at(-1000) });

describe("Sửa bài tập", () => {
  beforeEach(() => seed());

  it("gives each student only the questions they got wrong, without the key", async () => {
    await on();
    expect(await hw.myHomework(S1)).toMatchObject([
      { id: EXAM, correction: true, title: "Sửa bài: Đề số 2", done: 0, total: 2 },
    ]);
    expect(await hw.myHomework(S2)).toEqual([]);
    expect(await hw.myHomework(S3)).toEqual([]);

    const view = await hw.openMyHomework(S1, EXAM);
    expect(view.items.map((i) => i.question.stem)).toEqual(["Câu một", "Câu hai"]);
    // options in the order of this student's own paper
    expect(view.items[0]!.fix!.options).toEqual(["m3", "m2", "m1", "m0"]);
    expect(view.items[0]!.fix!.mistake).toContain("chọn B");
    expect(view.items[1]!.fix!.mistake).toContain("đúng 2/4 ý");
    expect(view.items.every((i) => i.key === null && i.explanation === null)).toBe(true);
    expect(JSON.stringify(view)).not.toContain("LOI GIAI");
  });

  it("shows the right answers while correcting when the teacher says so, never the solutions", async () => {
    await on({ keyNow: true });
    expect((await correctionStates([EXAM])).get(EXAM)!.keyNow).toBe(true);
    const view = await hw.openMyHomework(S1, EXAM);
    // as lettered on this student's own paper
    expect(view.items[0]!.key).toBe("D");
    expect(view.items[1]!.key).toBeTruthy();
    expect(JSON.stringify(view)).not.toContain("LOI GIAI");
    // and off again
    await on({ keyNow: false });
    expect((await hw.openMyHomework(S1, EXAM)).items.every((i) => i.key === null)).toBe(true);
  });

  it("takes photos for wrong questions only, and shows them to the teacher to mark", async () => {
    await on();
    await hw.addMyPhoto(S1, { id: EXAM, questionId: Q[0]!, dataUrl: PHOTO });
    await expect(
      hw.addMyPhoto(S1, { id: EXAM, questionId: Q[2]!, dataUrl: PHOTO }),
    ).rejects.toThrow();
    await expect(
      hw.addMyPhoto(S2, { id: EXAM, questionId: Q[0]!, dataUrl: PHOTO }),
    ).rejects.toThrow();

    const { rows } = await hw.homeworkResults(OWNER, EXAM);
    expect(rows.find((r) => r.studentId === S1.id)).toMatchObject({ done: 1, total: 2, photos: 1 });
    expect(rows.find((r) => r.studentId === S2.id)!.nothing).toBe("all_right");
    expect(rows.find((r) => r.studentId === S3.id)!.nothing).toBe("no_exam");
    expect((await correctionStates([EXAM])).get(EXAM)!.sent).toBe(1);

    const work = await hw.homeworkWork(OWNER, EXAM, S1.id);
    expect(work.items.map((i) => i.photos.length)).toEqual([1, 0]);
    expect(work.items[0]!.fix!.review.correct).toEqual({ kind: "mcq", choice: 3 });
    await hw.markHomework(OWNER, { id: EXAM, studentId: S1.id, score: 8, note: "Đạt" });
    expect(await hw.openMyHomework(S1, EXAM)).toMatchObject({
      teacherScore: 8,
      teacherNote: "Đạt",
    });
    // the exam's own score is untouched
    expect(db.rows("exam_attempts").find((r) => r["id"] === "a2")!["score"]).toBe(3);
  });

  it("hides the key in the exam review until the deadline, then shows it", async () => {
    expect((await studentReview(S1.id, "a2")).keyHidden).toBe(false);
    await on();
    const during = await studentReview(S1.id, "a2");
    expect(during.keyHidden).toBe(true);
    expect(during.fixUntil).not.toBeNull();
    expect(JSON.stringify(during)).not.toContain("LOI GIAI");
    endNow();
    expect((await studentReview(S1.id, "a2")).keyHidden).toBe(false);
    const after = await hw.openMyHomework(S1, EXAM);
    expect(after.items[0]).toMatchObject({ key: "D", explanation: "LOI GIAI" });
    await expect(
      hw.addMyPhoto(S1, { id: EXAM, questionId: Q[0]!, dataUrl: PHOTO }),
    ).rejects.toThrow("đã đóng");
  });

  it("waits until the exam itself is closed", async () => {
    seed(false);
    await expect(on({ closesAt: at(hour / 2) })).rejects.toThrow("sau giờ đóng bài thi");
    await on();
    expect(await hw.myHomework(S1)).toEqual([]);
    await expect(hw.openMyHomework(S1, EXAM)).rejects.toThrow();
  });

  it("belongs to the exam's teacher, keeps photos when the deadline moves, and turns off", async () => {
    await expect(
      saveCorrection(OTHER, {
        assignmentId: EXAM,
        closesAt: at(hour),
        note: "",
        showKey: "never",
        keyNow: false,
        mode: "score" as const,
      }),
    ).rejects.toThrow("Không tìm thấy bài thi");
    await on();
    await hw.addMyPhoto(S1, { id: EXAM, questionId: Q[0]!, dataUrl: PHOTO });
    await on({ closesAt: at(72 * hour) });
    expect(db.rows("hw_assignments")).toHaveLength(1);
    expect(db.rows("hw_photos")).toHaveLength(1);
    // not mixed into the ordinary homework list
    expect(await hw.listHomework(OWNER)).toEqual([]);
    await hw.deleteHomework(OWNER, EXAM);
    expect(stored.size).toBe(0);
    expect(db.rows("exam_attempts")).toHaveLength(3);
  });
});
