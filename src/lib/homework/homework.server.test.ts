import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { GameQuestion } from "@/lib/slides/game";

let db: FakeDb;
const stored = new Map<string, Uint8Array>();
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      getBucket: async () => ({ data: { id: "homework-photos" } }),
      createBucket: async () => ({ error: null }),
      from: () => ({
        upload: async (path: string, bytes: Uint8Array) => {
          stored.set(path, bytes);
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

const m = await import("./homework.server");

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const OTHER = "ffffffff-0000-4000-8000-000000000000";
const CLASS = "eeeeeeee-0000-4000-8000-000000000000";
const S1 = { id: "c1c1c1c1-0000-4000-8000-000000000000", class_id: CLASS };
const S2 = { id: "c2c2c2c2-0000-4000-8000-000000000000", class_id: CLASS };

const questions: GameQuestion[] = [
  {
    id: "q1",
    stem: "1 + 1 = ?",
    media: null,
    explanation: "Vì 1 + 1 = 2",
    data: { kind: "mcq", options: ["1", "2", "3", "4"], correct: 1 },
  },
  {
    id: "q2",
    stem: "Xét đúng sai",
    media: null,
    explanation: "",
    data: { kind: "tf", statements: ["a", "b", "c", "d"], correct: [true, true, false, false] },
  },
  { id: "q3", stem: "Chứng minh rằng …", media: null, explanation: "", data: { kind: "essay" } },
];

const PHOTO = `data:image/jpeg;base64,${btoa("not really a jpeg")}`;
const hour = 3600_000;

function seed() {
  db = new FakeDb();
  stored.clear();
  db.uniques.push({ table: "hw_submissions", columns: ["assignment_id", "student_id"] });
  db.rows("exam_classes").push({ id: CLASS, owner_id: OWNER, name: "11A1" });
  db.rows("exam_students").push(
    { ...S1, owner_id: OWNER, full_name: "Nguyễn Văn An", student_code: null },
    { ...S2, owner_id: OWNER, full_name: "Trần Thị Bình", student_code: null },
  );
}

const input = (over: Partial<Parameters<typeof m.saveHomework>[1]> = {}) => ({
  id: null,
  classId: CLASS,
  title: "BTVN bài 1",
  note: "",
  questions,
  opensAt: new Date(Date.now() - hour).toISOString(),
  closesAt: new Date(Date.now() + hour).toISOString(),
  targetAll: true,
  targetIds: [],
  showKey: "after_close" as const,
  ...over,
});

describe("homework", () => {
  beforeEach(seed);

  it("goes to the whole class, or only to the students picked", async () => {
    const all = await m.saveHomework(OWNER, input());
    const one = await m.saveHomework(
      OWNER,
      input({ title: "Riêng An", targetAll: false, targetIds: [S1.id] }),
    );
    expect((await m.myHomework(S1)).map((h) => h.id).sort()).toEqual([all, one].sort());
    expect((await m.myHomework(S2)).map((h) => h.id)).toEqual([all]);
    await expect(m.openMyHomework(S2, one)).rejects.toThrow("Không tìm thấy");
    const list = await m.listHomework(OWNER);
    expect(list.find((h) => h.id === one)).toMatchObject({ assigned: 1, targetIds: [S1.id] });
    expect(list.find((h) => h.id === all)).toMatchObject({ assigned: 2 });
  });

  it("refuses another teacher's class, no students picked, and a closing time before opening", async () => {
    await expect(m.saveHomework(OTHER, input())).rejects.toThrow("Không tìm thấy lớp");
    await expect(m.saveHomework(OWNER, input({ targetAll: false }))).rejects.toThrow("ít nhất một");
    await expect(
      m.saveHomework(OWNER, input({ closesAt: new Date(Date.now() - 2 * hour).toISOString() })),
    ).rejects.toThrow("sau giờ mở");
  });

  it("keeps the key from students until it closes, marks objective answers out of 10", async () => {
    const id = await m.saveHomework(OWNER, input());
    const open = await m.openMyHomework(S1, id);
    expect(open.state).toBe("open");
    expect(JSON.stringify(open)).not.toContain("Vì 1 + 1");
    expect(open.items.every((i) => i.key === null)).toBe(true);

    await m.saveMyAnswer(S1, { id, questionId: "q1", answer: "B" });
    await m.saveMyAnswer(S1, { id, questionId: "q2", answer: "DD-S" });
    await expect(m.saveMyAnswer(S1, { id, questionId: "q1", answer: "E" })).rejects.toThrow(
      "không hợp lệ",
    );
    await expect(m.saveMyAnswer(S1, { id, questionId: "q3", answer: "x" })).rejects.toThrow();
    // q1 right (1) + q2 three statements right (0.5) over 2 gradable questions
    const sub = db.rows("hw_submissions")[0]!;
    expect(sub["objective_score"]).toBe(7.5);
    expect((await m.myHomework(S1))[0]!.objectiveScore).toBeNull(); // not before closing

    await m.closeHomeworkNow(OWNER, id);
    await expect(m.saveMyAnswer(S1, { id, questionId: "q1", answer: "A" })).rejects.toThrow(
      "đã đóng",
    );
    const closed = await m.openMyHomework(S1, id);
    expect(closed.objectiveScore).toBe(7.5);
    expect(closed.items[0]).toMatchObject({ key: "B", share: 1, explanation: "Vì 1 + 1 = 2" });
  });

  it("takes photos question by question, only for essays and only while open", async () => {
    const id = await m.saveHomework(OWNER, input());
    const p = await m.addMyPhoto(S1, { id, questionId: "q3", dataUrl: PHOTO });
    expect(p.url).toContain(`/${id}/${S1.id}/q3/`);
    expect(stored.size).toBe(1);
    await expect(m.addMyPhoto(S1, { id, questionId: "q1", dataUrl: PHOTO })).rejects.toThrow(
      "bằng ảnh",
    );
    const view = await m.openMyHomework(S1, id);
    expect(view.items[2]!.photos).toHaveLength(1);

    const results = await m.homeworkResults(OWNER, id);
    expect(results.rows.find((r) => r.studentId === S1.id)).toMatchObject({
      photos: 1,
      done: 1,
      total: 3,
    });
    const work = await m.homeworkWork(OWNER, id, S1.id);
    expect(work.items[2]!.photos[0]!.url).toMatch(/^https:\/\/signed\//);

    await m.removeMyPhoto(S1, { id, photoId: p.id });
    expect(stored.size).toBe(0);
    await m.closeHomeworkNow(OWNER, id);
    await expect(m.addMyPhoto(S1, { id, questionId: "q3", dataUrl: PHOTO })).rejects.toThrow(
      "đã đóng",
    );
  });

  it("lets the teacher give a mark and a comment the student then sees", async () => {
    const id = await m.saveHomework(OWNER, input());
    await m.markHomework(OWNER, { id, studentId: S2.id, score: 8.5, note: "Trình bày tốt" });
    const v = await m.openMyHomework(S2, id);
    expect(v).toMatchObject({ teacherScore: 8.5, teacherNote: "Trình bày tốt" });
    await expect(
      m.markHomework(OTHER, { id, studentId: S2.id, score: 1, note: "" }),
    ).rejects.toThrow();
  });

  it("deletes the homework with its photos", async () => {
    const id = await m.saveHomework(OWNER, input());
    await m.addMyPhoto(S1, { id, questionId: "q3", dataUrl: PHOTO });
    await m.deleteHomework(OWNER, id);
    expect(stored.size).toBe(0);
    expect(db.rows("hw_assignments")).toHaveLength(0);
  });
});
