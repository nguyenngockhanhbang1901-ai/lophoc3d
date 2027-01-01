import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { GameQuestion } from "@/lib/slides/game";
import { openTasks } from "./ai-mark";
import { decided, withSay } from "./ai-review";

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

const kept = new Map<string, unknown>();
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => kept.get(p) ?? null,
  writeKept: async (p: string, v: unknown) => void kept.set(p, v),
  dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
  namesKept: async (folder: string) =>
    [...kept.keys()].flatMap((k) =>
      k.startsWith(`${folder}/`) ? [k.slice(folder.length + 1)] : [],
    ),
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

  it("keeps a small copy beside the photo, shows it in lists and deletes it with the photo", async () => {
    const id = await m.saveHomework(OWNER, input());
    const smallUrl = `data:image/jpeg;base64,${btoa("small")}`;
    const p = await m.addMyPhoto(S1, { id, questionId: "q3", dataUrl: PHOTO, smallUrl });
    expect([...stored.keys()].sort()).toEqual(
      [p.url, p.small!].map((u) => u.replace("https://signed/", "")).sort(),
    );
    expect(p.small).not.toBe(p.url);
    // one photo, not two
    const results = await m.homeworkResults(OWNER, id);
    expect(results.rows.find((r) => r.studentId === S1.id)!.photos).toBe(1);
    const work = await m.homeworkWork(OWNER, id, S1.id);
    expect(work.items[2]!.photos).toMatchObject([{ id: p.id, url: p.url, small: p.small }]);
    expect((await m.homeworkForAi(OWNER, id)).photos).toMatchObject([
      { url: p.url, small: p.small },
    ]);
    await m.removeMyPhoto(S1, { id, photoId: p.id });
    expect(stored.size).toBe(0);
    await m.addMyPhoto(S1, { id, questionId: "q3", dataUrl: PHOTO, smallUrl });
    expect(stored.size).toBe(2);
    await m.deleteHomework(OWNER, id);
    expect(stored.size).toBe(0);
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

  it("gives the report what each student did, and keeps the AI's record from students", async () => {
    const id = await m.saveHomework(OWNER, input());
    await m.saveMyAnswer(S1, { id, questionId: "q1", answer: "B" });
    const p = await m.addMyPhoto(S1, { id, questionId: "q3", dataUrl: PHOTO });
    const d = await m.homeworkForAi(OWNER, id);
    expect(d.questions["q1"]).toMatchObject({ label: "Câu 1", key: "B" });
    expect(d.questions["q3"]).toMatchObject({ key: "", text: "Chứng minh rằng …" });
    expect(d.students[0]!.items).toEqual([
      { questionId: "q1", ref: "q1", share: 1, answered: true },
      { questionId: "q2", ref: "q2", share: 0, answered: false },
      { questionId: "q3", ref: "q3", share: null, answered: true },
    ]);
    expect(d.photos).toMatchObject([{ id: p.id, studentId: S1.id, questionId: "q3" }]);
    const judged = {
      verdict: "wrong" as const,
      share: 0,
      read: "x",
      result: "",
      note: "BÍ MẬT CỦA AI",
      unclear: "",
      from: "1",
      by: "gemini-3.6-flash" as const,
    };
    await m.saveAiPatch(OWNER, id, { judged: { [S1.id]: { q3: judged } } });
    expect((await m.homeworkWork(OWNER, id, S1.id)).items[2]!.ai).toEqual(judged);
    expect(JSON.stringify(await m.openMyHomework(S1, id))).not.toContain("BÍ MẬT");
    await expect(m.homeworkForAi(OTHER, id)).rejects.toThrow();
    await expect(m.saveAiPatch(OTHER, id, {})).rejects.toThrow();
    // whole = everything answered
    expect((await m.listHomework(OWNER))[0]).toMatchObject({ started: 1, finished: 0 });
    await m.saveMyAnswer(S1, { id, questionId: "q2", answer: "DDSS" });
    expect((await m.listHomework(OWNER))[0]).toMatchObject({ started: 1, finished: 1 });
    await m.deleteHomework(OWNER, id);
    expect(kept.size).toBe(0);
  });

  it("gives back only what the teacher has seen, without a mark, and lets wrong questions be sent again", async () => {
    const id = await m.saveHomework(OWNER, input({ questions: [questions[0]!, questions[2]!] }));
    await m.saveMyAnswer(S1, { id, questionId: "q1", answer: "B" });
    await m.addMyPhoto(S1, { id, questionId: "q3", dataUrl: PHOTO });
    await m.addMyPhoto(S2, { id, questionId: "q3", dataUrl: PHOTO });
    await m.closeHomeworkNow(OWNER, id);
    await m.markHomework(OWNER, { id, studentId: S1.id, score: 9, note: "" });
    const answer = { answer: "x", solution: "", by: "ai" as const, sure: true, note: "" };
    await m.saveAiPatch(OWNER, id, { answers: { q3: answer } });
    const d = await m.homeworkForAi(OWNER, id);
    const judged = Object.fromEntries(
      openTasks(d, d.record).map((t) => [
        t.studentId,
        {
          q3: {
            verdict: "wrong" as const,
            share: 0,
            read: "x",
            result: "",
            note: "Sai dấu",
            unclear: "",
            from: t.from,
            by: "gemini-3.6-flash" as const,
          },
        },
      ]),
    );
    await m.saveAiPatch(OWNER, id, { judged });
    const until = new Date(Date.now() + hour).toISOString();
    const both = { id, studentIds: [S1.id, S2.id], mode: "tell" as const, until };
    // the AI alone decides nothing
    expect(await m.giveBack(OWNER, both)).toEqual({ sent: 0 });
    const now = await m.homeworkForAi(OWNER, id);
    await m.saveSayPatch(
      OWNER,
      id,
      decided(now, now.record, S1.id, "q3", { verdict: "wrong", share: 0, note: "Xem lại dấu" }),
    );
    expect(await m.giveBack(OWNER, both)).toEqual({ sent: 1 });
    expect(await m.giveBack(OWNER, both)).toEqual({ sent: 0 });
    const v = await m.openMyHomework(S1, id);
    expect(v.teacherScore).toBeNull();
    expect(v.back).toMatchObject({ right: 1, total: 2, mode: "tell", redo: until });
    expect(v.items[1]).toMatchObject({
      back: { verdict: "wrong", note: "Xem lại dấu", redo: true },
      key: null,
    });
    // the question that was right shows its key as before
    expect(v.items[0]!.key).toContain("B");
    expect((await m.openMyHomework(S2, id)).back).toBeNull();
    // closed for the other student, open again for this question of this one
    await expect(m.addMyPhoto(S2, { id, questionId: "q3", dataUrl: PHOTO })).rejects.toThrow();
    await expect(m.removeMyPhoto(S1, { id, photoId: v.items[1]!.photos[0]!.id })).rejects.toThrow(
      "đã được chấm",
    );
    await new Promise((r) => setTimeout(r, 5));
    await m.addMyPhoto(S1, { id, questionId: "q3", dataUrl: PHOTO });
    const after = await m.homeworkForAi(OWNER, id);
    expect(after.photos.filter((p) => p.studentId === S1.id).map((p) => !!p.old)).toEqual([
      true,
      false,
    ]);
    // only the new photo is judged; what was settled stays
    const open = openTasks(after, withSay(after, after.record, after.say!));
    expect(open.map((t) => [t.studentId, t.photos.length])).toEqual([[S1.id, 1]]);
  });
});
