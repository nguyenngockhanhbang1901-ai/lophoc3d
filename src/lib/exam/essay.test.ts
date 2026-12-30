import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import { newPaper, type Paper } from "@/lib/marking/marking";
import { DEFAULT_SETTINGS } from "./assignment";
import {
  essayPoints,
  essayLine,
  objectiveScale,
  scaleWith,
  wholeScore,
  type EssayMark,
} from "./essay";

const files = new Map<string, unknown>();
const kept = new Map<string, unknown>();
let db: FakeDb;
vi.mock("./db.server", () => ({ examDb: () => db, passwordKey: () => "k" }));
vi.mock("@/lib/kept/kept.server", () => ({
  readKept: async (p: string) => structuredClone(kept.get(p) ?? null),
  writeKept: async (p: string, v: unknown) => void kept.set(p, structuredClone(v)),
  dropKept: async (l: string[]) => l.forEach((p) => kept.delete(p)),
  namesKept: async (f: string) =>
    [...kept.keys()].filter((k) => k.startsWith(`${f}/`)).map((k) => k.slice(f.length + 1)),
  claim: async () => true,
}));
vi.mock("@/lib/ai/keys.server", () => ({
  keyOwners: async () => [OWNER],
  readAiKeys: async () => ["key-1"],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      getBucket: async () => ({ data: { id: "x" } }),
      from: () => ({
        upload: async (p: string, b: Blob) => {
          const text = await new Promise<string>((done) => {
            const r = new FileReader();
            r.onload = () => done(String(r.result));
            r.readAsText(b);
          });
          files.set(p, text);
          return { error: null };
        },
        download: async (p: string) => ({
          data: files.has(p)
            ? { text: async () => files.get(p), arrayBuffer: async () => new ArrayBuffer(4) }
            : null,
        }),
        list: async (f: string) => ({
          data: [...files.keys()]
            .filter((k) => k.startsWith(`${f}/`))
            .map((k) => ({ name: k.slice(f.length + 1) })),
        }),
        createSignedUrls: async () => ({ data: [] }),
        remove: async (l: string[]) => (l.forEach((p) => files.delete(p)), { error: null }),
      }),
    },
  },
}));

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const EXAM = "dddddddd-0000-4000-8000-000000000000";
const CLASS = "eeeeeeee-0000-4000-8000-000000000000";
const S1 = "c1c1c1c1-0000-4000-8000-000000000000";
const S2 = "c2c2c2c2-0000-4000-8000-000000000000";
const Q1 = "f1f1f1f1-0000-4000-8000-000000000000";
const Q2 = "f2f2f2f2-0000-4000-8000-000000000000";
const PID = "aaaaaaaa-0000-4000-8000-000000000001";
const room = await import("./essay-room.server");
const { essayTick, markedElsewhere, startEssays, stopEssays } = await import("./essay-job.server");
const marking = await import("@/lib/marking/marking.server");
const { countedScores } = await import("./counted.server");
const { studentHistory, studentReview } = await import("./review.server");
const { finishAttempt } = await import("./attempt.server");

const settings = {
  ...DEFAULT_SETTINGS,
  paper: true,
  review: "immediate" as const,
  essay: { points: 3 },
};
const item = (id: string) => ({ slot: 0, questionId: id, kind: "mcq", points: 1 });
const job = {
  title: "Tự luận",
  classId: CLASS,
  wishes: "",
  model: "careful" as const,
  confirmed: true,
  sheets: [
    {
      code: "",
      items: [
        {
          id: "1",
          kind: "essay" as const,
          max: 3,
          key: "x = 2",
          guide: "",
          steps: [
            { text: "Điều kiện", points: 1 },
            { text: "Giải", points: 2 },
          ],
        },
      ],
    },
  ],
};
const photo = `${OWNER}/${EXAM}/img/${PID}-abcdefgh.jpg`;
const paper = (over: Partial<Paper> = {}): Paper => ({
  ...newPaper(PID, [{ path: photo, w: 100, h: 140 }], 1000),
  studentId: S1,
  ...over,
});
const result = {
  id: "1",
  got: "x = 2",
  score: 2,
  note: "",
  sure: true,
  steps: [
    { got: "", score: 0, note: "Thiếu điều kiện." },
    { got: "x = 2", score: 2, note: "" },
  ],
};
const scoreOf = () => db.rows("exam_attempts").find((r) => r["student_id"] === S1)!["score"];

beforeEach(async () => {
  files.clear();
  kept.clear();
  db = new FakeDb();
  db.rows("exam_students").push(
    { id: S1, class_id: CLASS, owner_id: OWNER, full_name: "Nguyễn Văn An" },
    { id: S2, class_id: CLASS, owner_id: OWNER, full_name: "Trần Thị Bình" },
  );
  db.rows("exam_assignments").push({
    id: EXAM,
    owner_id: OWNER,
    class_id: CLASS,
    title: "Giữa kì",
    closes_at: new Date(Date.now() - 60_000).toISOString(),
    slots: [],
    settings,
  });
  for (const id of [Q1, Q2])
    db.rows("exam_questions").push({
      id,
      owner_id: OWNER,
      kind: "mcq",
      body: {
        stem: "Câu",
        media: null,
        explanation: "",
        data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 0 },
      },
    });
  // one of two right on the card: 3,5 of its 7 points
  const row = {
    id: "a1",
    owner_id: OWNER,
    assignment_id: EXAM,
    student_id: S1,
    attempt_no: 1,
    status: "in_progress",
    counts_toward_attempts: true,
    items: [item(Q1), item(Q2)],
    started_at: new Date().toISOString(),
    deadline_at: new Date(Date.now() + 60_000).toISOString(),
    score: null,
  };
  db.rows("exam_attempts").push(row);
  db.rows("exam_answers").push(
    { attempt_id: "a1", item_index: 0, answer: { kind: "mcq", choice: 0 } },
    { attempt_id: "a1", item_index: 1, answer: { kind: "mcq", choice: 2 } },
  );
  await finishAttempt(row as never, "submitted");
  await room.openEssay(OWNER, EXAM);
  await marking.saveJob(OWNER, EXAM, job);
  files.set(photo, "jpg");
});

describe("the points of both parts", () => {
  it("shares the scale and waits for the written part", () => {
    expect(objectiveScale(settings)).toBe(7);
    const m = { got: 1.5, max: 2 } as EssayMark;
    expect(essayPoints(settings, m)).toBe(2.25);
    expect(wholeScore(settings, 5.5, m)).toBe(7.75);
    expect(wholeScore(settings, 5.5, null)).toBeNull();
    expect(wholeScore({ ...settings, essay: null }, 5.5, null)).toBe(5.5);
  });
  it("makes room for it in the scale", () => {
    expect(scaleWith(7, 3)).toBe(10);
    expect(scaleWith(10, 3)).toBe(10);
    expect(scaleWith(10, null)).toBe(10);
    expect(scaleWith(15, 5)).toBe(20);
  });
});

describe("a paper exam with a written part", () => {
  it("has no score until the teacher approves, then both parts together", async () => {
    expect(scoreOf()).toBeNull();
    expect((await countedScores(EXAM, settings)).size).toBe(0);
    expect((await studentHistory(S1))[0]).toMatchObject({ score: null, waitsEssay: true });

    await marking.savePaper(OWNER, EXAM, paper({ status: "done", results: [result] }));
    expect(scoreOf()).toBeNull();
    expect(await room.approveEssays(OWNER, EXAM, [PID])).toBe(1);
    expect(scoreOf()).toBe(5.5);
    const seen = await studentReview(S1, "a1");
    expect(seen.score).toBe(5.5);
    expect(seen.essay).toMatchObject({ objective: 3.5, objectiveMax: 7, got: 2, points: 3 });
    expect(seen.essay!.mark!.items[0]!.notes).toEqual(["Thiếu điều kiện."]);

    // what the student sees of it: the marked page without the key it was marked by
    expect(seen.marked!.paper.id).toBe(PID);
    expect(seen.marked!.items.every((i) => i.key === "" && i.guide === "")).toBe(true);
    const row = db.rows("exam_assignments")[0]!;
    const as = (v: object) => (row["settings"] = { ...settings, ...v });
    as({ result: "marks" });
    const plain = await studentReview(S1, "a1");
    expect(plain.keyHidden).toBe(true);
    expect(plain.questions[0]).toMatchObject({ told: true, correct: { choice: null } });
    expect(plain.questions[0]!.points).toBeGreaterThan(0);
    // exams given before this could be chosen, and those where only the score is to be seen
    as({ review: "none" });
    expect((await studentHistory(S1))[0]).toMatchObject({ canReview: true, paper: true });
    as({ result: "off" });
    expect((await studentHistory(S1))[0]).toMatchObject({ canReview: false, score: 5.5 });
    await expect(studentReview(S1, "a1")).rejects.toThrow("không cho xem");
    as({});
    const closes = row["closes_at"];
    row["closes_at"] = new Date(Date.now() + 3600_000).toISOString();
    expect((await studentHistory(S1))[0]!.canReview).toBe(false);
    await expect(studentReview(S1, "a1")).rejects.toThrow("sau khi thầy cô chấm xong");
    row["closes_at"] = closes;

    // the teacher changes a mark afterwards
    const p = (await marking.readPaper(OWNER, EXAM, PID))!;
    await marking.savePaper(OWNER, EXAM, { ...p, results: [{ ...result, score: 3 }] });
    expect(scoreOf()).toBe(6.5);
    // given to another student by mistake no longer: the first one waits again
    await marking.savePaper(OWNER, EXAM, { ...p, studentId: S2 });
    expect(scoreOf()).toBeNull();
    await marking.savePaper(OWNER, EXAM, p);
    expect(scoreOf()).toBe(5.5);
    await marking.removePaper(OWNER, EXAM, PID, false);
    expect(scoreOf()).toBeNull();
  });

  it("gives 0 to those without a written part when the teacher says so", async () => {
    await marking.savePaper(OWNER, EXAM, paper({ studentId: S2 }));
    expect(await room.noEssays(OWNER, EXAM)).toBe(1);
    expect(scoreOf()).toBe(3.5);
    expect((await room.essayStates(OWNER, [EXAM]))[EXAM]).toMatchObject({
      papers: 1,
      approved: 1,
      key: true,
    });
  });
});

describe("marking on the web once the teacher pressed", () => {
  const reply = {
    ho_ten: "Nguyen Van An",
    cau: [
      {
        id: "1",
        doc: "x = 2",
        chac: true,
        buoc: [
          { doc: "x ≥ 1", diem: 1 },
          { doc: "x = 2", diem: 1, nhan_xet: "Sai dấu." },
        ],
      },
    ],
  };
  const answer = async (..._: unknown[]) =>
    Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] });
  const ask = vi.fn(answer);
  beforeEach(() => {
    ask.mockReset().mockImplementation(answer);
    vi.stubGlobal("fetch", ask);
  });

  const here = `${OWNER}/essay-here.json`;
  /** pressed, and the device switched off since */
  const press = async (...ids: string[]) => {
    await startEssays(OWNER, EXAM, ids.length ? ids : [PID]);
    kept.delete(here);
  };
  const state = async () => {
    const { text, going } = (await room.essayStates(OWNER, [EXAM]))[EXAM]!;
    return { text, going };
  };
  const other = "aaaaaaaa-0000-4000-8000-000000000002";

  it("marks nothing before the press, however long the exam is closed", async () => {
    await marking.savePaper(OWNER, EXAM, paper());
    expect(await essayTick()).toBe("");
    expect(await essayTick(() => Date.now() + 3_600_000)).toBe("");
    expect(ask).not.toHaveBeenCalled();
    expect(await state()).toEqual({ text: "1 bài chờ thầy cô bấm Bắt đầu chấm", going: false });
  });

  it("marks what was asked for, but nothing counts before the teacher's yes", async () => {
    await marking.savePaper(OWNER, EXAM, paper({ studentId: null }));
    await press();
    expect(await state()).toEqual({ text: "AI đang chấm 0/1 bài", going: true });
    expect(await essayTick()).toBe("tu-luan 1/1");
    const p = (await marking.readPaper(OWNER, EXAM, PID))!;
    expect(p).toMatchObject({ status: "done", checked: false, studentId: S1 });
    expect(p.results[0]!.score).toBe(2);
    expect(scoreOf()).toBeNull();
    expect(await state()).toEqual({ text: "Đã chấm xong 1 bài", going: false });
    // done: not asked again, and off the list
    expect(await essayTick()).toBe("");
    expect(kept.get(`${OWNER}/essay-asks.json`)).toEqual({});
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("needs a confirmed key", async () => {
    await marking.savePaper(OWNER, EXAM, paper());
    await marking.saveJob(OWNER, EXAM, { ...job, confirmed: false });
    await expect(press()).rejects.toThrow("Chưa xác nhận đáp án");
    expect(await essayTick()).toBe("");
    // unconfirmed again after the press: it waits
    await marking.saveJob(OWNER, EXAM, job);
    await press();
    await marking.saveJob(OWNER, EXAM, { ...job, confirmed: false });
    expect(await essayTick()).toBe("");
    expect((await state()).text).toBe("1 bài chờ chấm: chưa xác nhận đáp án");
    expect(ask).not.toHaveBeenCalled();
  });

  it("a photo added or turned after the press waits for another press", async () => {
    await marking.savePaper(OWNER, EXAM, paper());
    await press();
    const pages = [{ path: photo.replace("abcdefgh", "turned00"), w: 140, h: 100 }];
    files.set(pages[0]!.path, "jpg");
    await marking.savePaper(OWNER, EXAM, paper({ pages }));
    await marking.savePaper(OWNER, EXAM, { ...paper({ studentId: S2 }), id: other });
    expect(await essayTick()).toBe("");
    expect(ask).not.toHaveBeenCalled();
    expect((await state()).text).toBe("2 bài chờ thầy cô bấm Bắt đầu chấm");
    await press(PID);
    expect((await state()).text).toBe("AI đang chấm 0/2 bài, 1 bài chờ thầy cô bấm Bắt đầu chấm");
    expect(await essayTick()).toBe("tu-luan 1/1");
    expect((await marking.readPaper(OWNER, EXAM, other))!.status).toBe("new");
  });

  it("stops when the teacher says so", async () => {
    await marking.savePaper(OWNER, EXAM, paper());
    await press();
    await stopEssays(OWNER, EXAM);
    expect(await essayTick()).toBe("");
    expect(await state()).toEqual({ text: "1 bài chờ thầy cô bấm Bắt đầu chấm", going: false });
  });

  it("gives a paper up after three answers that cannot be used, until asked again", async () => {
    ask.mockImplementation(async () =>
      Response.json({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }),
    );
    await marking.savePaper(OWNER, EXAM, paper());
    await press();
    // ten minutes apart, so that the requests need no waiting for each other
    const at = Date.now();
    for (let i = 0; i < 5; i++) await essayTick(() => at + i * 600_000);
    expect(ask).toHaveBeenCalledTimes(3);
    expect((await marking.readPaper(OWNER, EXAM, PID))!.status).toBe("error");
    expect((await state()).text).toMatch(/^1 bài AI chưa đọc được/);
    ask.mockImplementation(answer);
    await press();
    expect(await essayTick(() => at + 6 * 600_000)).toBe("tu-luan 1/1");
  });

  it("keeps out of the way while the teacher's device marks, and goes on afterwards", async () => {
    await marking.savePaper(OWNER, EXAM, paper());
    await startEssays(OWNER, EXAM, [PID]);
    expect(await essayTick()).toBe("");
    await markedElsewhere(OWNER);
    expect(await essayTick()).toBe("");
    expect(ask).not.toHaveBeenCalled();
    expect(await essayTick(() => Date.now() + 130_000)).toBe("tu-luan 1/1");
  });

  it("papers marked on the teacher's device meanwhile are counted and not asked again", async () => {
    await marking.savePaper(OWNER, EXAM, paper());
    await marking.savePaper(OWNER, EXAM, { ...paper({ at: 2000, studentId: S2 }), id: other });
    await press(PID, other);
    ask.mockImplementationOnce(async () => {
      const p = (await marking.readPaper(OWNER, EXAM, other))!;
      await marking.savePaper(OWNER, EXAM, { ...p, status: "done", results: [result] });
      return answer();
    });
    expect(await essayTick()).toBe("tu-luan 1/2");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await state()).toEqual({ text: "Đã chấm xong 2 bài", going: false });
    expect((await marking.readPaper(OWNER, EXAM, other))!.results).toEqual([result]);
  });

  it("never touches a paper marked or approved before", async () => {
    await marking.savePaper(OWNER, EXAM, paper({ status: "done", results: [result] }));
    await marking.savePaper(OWNER, EXAM, { ...paper({ checked: true, studentId: S2 }), id: other });
    await press(PID, other);
    expect(await essayTick()).toBe("");
    expect(ask).not.toHaveBeenCalled();
  });

  it("tells why it waits", () => {
    const c = { papers: 19, done: 16, asked: 3, lost: 0, keyProblem: "", why: "" };
    expect(essayLine(c)).toEqual({ text: "AI đang chấm 16/19 bài", going: true });
    expect(essayLine({ ...c, why: "Hết lượt. Mở lại lúc 15:00." })).toEqual({
      text: "Đã chấm 16/19 bài. Hết lượt. Mở lại lúc 15:00",
      going: false,
    });
    expect(essayLine({ ...c, done: 19, asked: 0 }).text).toBe("Đã chấm xong 19 bài");
    expect(essayLine({ ...c, papers: 0, done: 0, asked: 0 }).text).toBe("");
  });
});
