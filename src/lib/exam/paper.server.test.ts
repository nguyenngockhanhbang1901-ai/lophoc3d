import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { QuestionBody } from "./questions";
import type { StudentAnswer } from "./grading";

let db: FakeDb;
vi.mock("./db.server", () => ({ examDb: () => db, passwordKey: () => "test-key" }));

const {
  preparePaperSheets,
  loadPaperSheets,
  savePaperScan,
  clearUnscannedSheets,
  scanPhotoUrl,
  scanPhotoSlot,
  listScanPhotos,
  deleteScanPhotos,
  correctPaperAnswer,
} = await import("./paper.server");
const { studentHistory } = await import("./review.server");

const OWNER = "aaaaaaaa-0000-4000-8000-000000000000";
const BANK = "bbbbbbbb-0000-4000-8000-000000000000";
const CLASS = "eeeeeeee-0000-4000-8000-000000000000";
const A = "dddddddd-0000-4000-8000-000000000000";
const S1 = "c1c1c1c1-0000-4000-8000-000000000000";
const S2 = "c2c2c2c2-0000-4000-8000-000000000000";

const mcq = (i: number): QuestionBody => ({
  stem: `TN ${i}`,
  media: null,
  explanation: "",
  data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: 1 },
});
const tf: QuestionBody = {
  stem: "ĐS",
  media: null,
  explanation: "",
  data: { kind: "tf", statements: ["1", "2", "3", "4"], correct: [true, true, false, false] },
};

function seed(paper = true) {
  db = new FakeDb();
  db.uniques.push(
    {
      table: "exam_attempts",
      columns: ["assignment_id", "student_id"],
      where: (r) => r["status"] === "in_progress",
    },
    { table: "exam_paper_sheets", columns: ["assignment_id", "student_id"] },
  );
  const add = (body: QuestionBody, position: number) =>
    db.rows("exam_questions").push({
      id: db.id(),
      owner_id: OWNER,
      bank_id: BANK,
      kind: body.data.kind,
      level: "nb",
      position,
      hidden: false,
      body,
    });
  [1, 2, 3, 4].forEach((i) => add(mcq(i), i));
  add(tf, 5);
  db.rows("exam_classes").push({ id: CLASS, owner_id: OWNER, name: "11A1" });
  db.rows("exam_students").push(
    { id: S1, class_id: CLASS, owner_id: OWNER, full_name: "Nguyễn Văn An", student_code: null },
    { id: S2, class_id: CLASS, owner_id: OWNER, full_name: "Trần Thị Bình", student_code: null },
  );
  db.rows("exam_assignments").push({
    id: A,
    owner_id: OWNER,
    class_id: CLASS,
    title: "Kiểm tra 15 phút",
    slots: [
      { bankId: BANK, kind: "mcq", level: null, points: 2 },
      { bankId: BANK, kind: "mcq", level: null, points: 2 },
      { bankId: BANK, kind: "tf", level: null, points: 6 },
    ],
    shuffle_options: true,
    shuffle_order: false,
    shuffle_statements: true,
    opens_at: "2026-12-07T01:00:00Z",
    closes_at: "2026-12-07T02:00:00Z",
    duration_minutes: 15,
    max_attempts: 1,
    matrix_id: null,
    settings: { scale: 10, paper, review: "immediate" },
  });
}

/** the right answers in the sheet's own (shuffled) order */
function rightAnswers(
  items: {
    questionId: string;
    kind: string;
    optionOrder: number[] | null;
    statementOrder?: number[] | null;
  }[],
): StudentAnswer[] {
  return items.map((it) => {
    const body = db.rows("exam_questions").find((q) => q["id"] === it.questionId)![
      "body"
    ] as QuestionBody;
    if (body.data.kind === "mcq")
      return { kind: "mcq", choice: (it.optionOrder ?? [0, 1, 2, 3]).indexOf(body.data.correct!) };
    if (body.data.kind === "tf") {
      const d = body.data;
      return {
        kind: "tf",
        choices: (it.statementOrder ?? [0, 1, 2, 3]).map((o) => d.correct[o] ?? null),
      };
    }
    throw new Error("unexpected");
  });
}

describe("paper exams", () => {
  beforeEach(() => seed());

  it("draws one exam per student once, with a signed QR code and a 6-digit sheet code", async () => {
    expect(await preparePaperSheets(OWNER, A)).toBe(2);
    expect(await preparePaperSheets(OWNER, A)).toBe(0);
    const b = await loadPaperSheets(OWNER, A);
    expect(b.assignment).toMatchObject({ title: "Kiểm tra 15 phút", className: "11A1" });
    expect(b.sheets.map((s) => s.fullName)).toEqual(["Nguyễn Văn An", "Trần Thị Bình"]);
    for (const s of b.sheets) {
      expect(s.code).toMatch(/^\d{6}$/);
      expect(s.qr).toMatch(/^LH1\.[0-9A-F]{32}\.[0-9A-F]{10}$/);
      expect(s.items.map((i) => i.kind)).toEqual(["mcq", "mcq", "tf"]);
      for (const it of s.items) expect(b.bodies[it.questionId]).toBeTruthy();
    }
    expect(new Set(b.sheets.map((s) => s.code)).size).toBe(2);
  });

  it("prints sheets only for the students the assignment was given to", async () => {
    const a = db.rows("exam_assignments")[0]!;
    a["settings"] = { ...(a["settings"] as object), students: [S2] };
    expect(await preparePaperSheets(OWNER, A)).toBe(1);
    const b = await loadPaperSheets(OWNER, A);
    expect(b.sheets.map((s) => s.fullName)).toEqual(["Trần Thị Bình"]);
  });

  it("draws a whole class in a few queries; a code clash falls back to one sheet at a time", async () => {
    for (let i = 0; i < 70; i++)
      db.rows("exam_students").push({
        id: `c3c3c3c3-0000-4000-8000-${String(i).padStart(12, "0")}`,
        class_id: CLASS,
        owner_id: OWNER,
        full_name: `Học sinh ${i}`,
        student_code: null,
      });
    db.uniques.push({ table: "exam_paper_sheets", columns: ["assignment_id", "code"] });
    const tables: string[] = [];
    const realFrom = db.from.bind(db);
    let clashed = false;
    db.from = ((table: string) => {
      tables.push(table);
      const q = realFrom(table);
      const insert = q.insert.bind(q);
      // another teacher's tab makes a sheet with the first batch's first code at that moment
      q.insert = ((rows: Record<string, unknown> | Record<string, unknown>[]) => {
        if (table === "exam_paper_sheets" && Array.isArray(rows) && !clashed) {
          clashed = true;
          db.rows("exam_paper_sheets").push({
            id: db.id(),
            owner_id: OWNER,
            assignment_id: A,
            student_id: "f0f0f0f0-0000-4000-8000-000000000000",
            code: rows[0]!["code"],
            items: [],
          });
        }
        return insert(rows);
      }) as typeof q.insert;
      return q;
    }) as typeof db.from;
    expect(await preparePaperSheets(OWNER, A)).toBe(72);
    db.from = realFrom;
    expect(clashed).toBe(true);
    const sheets = db
      .rows("exam_paper_sheets")
      .filter(
        (r) =>
          r["assignment_id"] === A && r["student_id"] !== "f0f0f0f0-0000-4000-8000-000000000000",
      );
    expect(sheets).toHaveLength(72);
    expect(new Set(db.rows("exam_paper_sheets").map((r) => r["code"])).size).toBe(73);
    // questions read once for the class, not once per student
    expect(tables.filter((t) => t === "exam_questions").length).toBeLessThanOrEqual(2);
    // read + 2 batches + the clashing batch's 50 one by one (+1 retry for the taken code)
    expect(tables.filter((t) => t === "exam_paper_sheets").length).toBeLessThanOrEqual(54);
  });

  it("refuses an online assignment and another teacher", async () => {
    seed(false);
    await expect(preparePaperSheets(OWNER, A)).rejects.toThrow("không phải bài thi trên giấy");
    seed();
    await expect(preparePaperSheets("ffffffff-0000-4000-8000-000000000000", A)).rejects.toThrow(
      "Không tìm thấy",
    );
  });

  it("turns a scan into a graded paper the student sees; a rescan replaces it", async () => {
    await preparePaperSheets(OWNER, A);
    const sheet = (await loadPaperSheets(OWNER, A)).sheets[0]!;
    // nothing for the student before the scan
    expect(await studentHistory(sheet.studentId)).toEqual([]);

    const right = rightAnswers(sheet.items as never);
    const r = await savePaperScan(OWNER, { assignmentId: A, qr: sheet.qr, answers: right });
    expect(r).toMatchObject({ fullName: "Nguyễn Văn An", score: 10, total: 3, replaced: false });
    const attempts = db.rows("exam_attempts").filter((x) => x["student_id"] === sheet.studentId);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ status: "submitted", score: 10 });
    expect(
      db.rows("exam_paper_sheets").find((x) => x["id"] === sheet.id)!["scanned_at"],
    ).toBeTruthy();
    const history = await studentHistory(sheet.studentId);
    expect(history).toHaveLength(1);

    // the teacher corrects a bubble: first question left blank
    const again = await savePaperScan(OWNER, {
      assignmentId: A,
      qr: sheet.qr,
      answers: [null, ...right.slice(1)],
    });
    expect(again).toMatchObject({ score: 8, replaced: true });
    expect(
      db.rows("exam_attempts").filter((x) => x["student_id"] === sheet.studentId),
    ).toHaveLength(1);
    expect((await loadPaperSheets(OWNER, A)).sheets[0]!.score).toBe(8);
  });

  it("lets the teacher correct an answer read wrong from the card: the paper is graded again", async () => {
    await preparePaperSheets(OWNER, A);
    const sheet = (await loadPaperSheets(OWNER, A)).sheets[0]!;
    const right = rightAnswers(sheet.items as never);
    // the card was read with the first answer blank
    await savePaperScan(OWNER, {
      assignmentId: A,
      qr: sheet.qr,
      answers: [null, ...right.slice(1)],
    });
    const attempt = db.rows("exam_attempts").find((x) => x["student_id"] === sheet.studentId)!;
    expect(attempt["score"]).toBe(8);

    const fixed = await correctPaperAnswer(OWNER, {
      attemptId: attempt["id"] as string,
      index: 0,
      answer: right[0]!,
    });
    expect(fixed).toEqual({ score: 10, correctCount: 3 });
    expect(db.rows("exam_attempts").find((x) => x["id"] === attempt["id"])).toMatchObject({
      score: 10,
      correct_count: 3,
    });
    expect(
      (db.rows("exam_paper_sheets").find((x) => x["id"] === sheet.id)!["marks"] as unknown[])[0],
    ).toEqual(right[0]);
    expect((await loadPaperSheets(OWNER, A)).sheets[0]!.score).toBe(10);

    // back to blank, a wrong kind, another teacher
    expect(
      await correctPaperAnswer(OWNER, {
        attemptId: attempt["id"] as string,
        index: 0,
        answer: null,
      }),
    ).toMatchObject({ score: 8 });
    await expect(
      correctPaperAnswer(OWNER, {
        attemptId: attempt["id"] as string,
        index: 0,
        answer: { kind: "short", text: "1" },
      }),
    ).rejects.toThrow("Đáp án không hợp lệ");
    await expect(
      correctPaperAnswer("99999999-9999-4999-8999-999999999999", {
        attemptId: attempt["id"] as string,
        index: 0,
        answer: null,
      }),
    ).rejects.toThrow("Không tìm thấy bài làm");
  });

  it("keeps the earlier graded paper when a rescan cannot be saved", async () => {
    await preparePaperSheets(OWNER, A);
    const sheet = (await loadPaperSheets(OWNER, A)).sheets[0]!;
    const right = rightAnswers(sheet.items as never);
    await savePaperScan(OWNER, { assignmentId: A, qr: sheet.qr, answers: right });
    const first = db.rows("exam_attempts").find((x) => x["student_id"] === sheet.studentId)!;

    // the rescan's answers cannot be written (network, timeout…)
    const realFrom = db.from.bind(db);
    db.from = ((table: string) => {
      const q = realFrom(table);
      if (table === "exam_answers")
        (q as unknown as { insert: () => unknown }).insert = () => ({
          then: (ok: (v: unknown) => unknown) =>
            Promise.resolve({ data: null, error: { message: "timeout" } }).then(ok),
        });
      return q;
    }) as typeof db.from;
    await expect(
      savePaperScan(OWNER, { assignmentId: A, qr: sheet.qr, answers: [null, ...right.slice(1)] }),
    ).rejects.toThrow("Không lưu được");
    db.from = realFrom;

    const left = db.rows("exam_attempts").filter((x) => x["student_id"] === sheet.studentId);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ id: first["id"], status: "submitted", score: 10 });
    expect((await loadPaperSheets(OWNER, A)).sheets[0]!.score).toBe(10);

    // a later rescan that works replaces it as before
    const again = await savePaperScan(OWNER, {
      assignmentId: A,
      qr: sheet.qr,
      answers: [null, ...right.slice(1)],
    });
    expect(again).toMatchObject({ score: 8, replaced: true });
    expect(
      db.rows("exam_attempts").filter((x) => x["student_id"] === sheet.studentId),
    ).toHaveLength(1);
  });

  it("keeps the card's photo with the paper, only the teacher gets a link, a rescan replaces it", async () => {
    const files = new Map<string, Uint8Array>();
    const buckets: { id: string; o: { public: boolean } }[] = [];
    (db as unknown as { storage: unknown }).storage = {
      getBucket: async (id: string) => ({ data: buckets.find((b) => b.id === id) ?? null }),
      createBucket: async (id: string, o: { public: boolean }) => (
        buckets.push({ id, o }),
        { error: null }
      ),
      from: () => ({
        upload: async (path: string, body: Uint8Array) => (files.set(path, body), { error: null }),
        remove: async (paths: string[]) => paths.forEach((p) => files.delete(p)),
        createSignedUrl: async (path: string) => ({
          data: files.has(path) ? { signedUrl: `https://signed/${path}` } : null,
        }),
      }),
    };
    await preparePaperSheets(OWNER, A);
    const sheet = (await loadPaperSheets(OWNER, A)).sheets[0]!;
    const jpeg = `data:image/jpeg;base64,${btoa("JPEGDATA")}`;
    const r = await savePaperScan(OWNER, {
      assignmentId: A,
      qr: sheet.qr,
      answers: [null, null, null],
      photo: jpeg,
    });
    expect(r.photoSaved).toBe(true);
    expect(buckets[0]?.o.public).toBe(false);
    const path = `${OWNER}/${sheet.id}.jpg`;
    expect(new TextDecoder().decode(files.get(path))).toBe("JPEGDATA");
    const attemptId = db.rows("exam_attempts").find((x) => x["student_id"] === sheet.studentId)![
      "id"
    ] as string;
    expect(await scanPhotoUrl(OWNER, attemptId)).toBe(`https://signed/${path}`);
    expect(await scanPhotoUrl("ffffffff-0000-4000-8000-000000000000", attemptId)).toBeNull();

    // a picture that is not a JPEG is not kept, and the earlier photo goes with the earlier marks
    const again = await savePaperScan(OWNER, {
      assignmentId: A,
      qr: sheet.qr,
      answers: [null, null, null],
      photo: "data:text/html;base64,PHA+",
    });
    expect(again.photoSaved).toBe(false);
    expect(files.has(path)).toBe(false);
  });

  it("sends the photo straight to Storage, and the teacher can list and delete the photos only", async () => {
    const files = new Map<string, Uint8Array>();
    (db as unknown as { storage: unknown }).storage = {
      getBucket: async () => ({ data: {} }),
      createBucket: async () => ({ error: null }),
      from: () => ({
        upload: async (path: string, body: Uint8Array) => (files.set(path, body), { error: null }),
        remove: async (paths: string[]) => ({
          data: paths.filter((p) => files.delete(p)).map((name) => ({ name })),
        }),
        createSignedUrl: async () => ({ data: null }),
        createSignedUrls: async (paths: string[]) => ({
          data: paths
            .filter((p) => files.has(p))
            .map((path) => ({ path, signedUrl: `https://signed/${path}` })),
        }),
        createSignedUploadUrl: async (path: string) => ({
          data: { token: `tok-${path}` },
          error: null,
        }),
      }),
    };
    await preparePaperSheets(OWNER, A);
    const sheet = (await loadPaperSheets(OWNER, A)).sheets[0]!;
    const path = `${OWNER}/${sheet.id}.jpg`;
    expect(await scanPhotoSlot(OWNER, sheet.id)).toEqual({ path, token: `tok-${path}` });
    await expect(scanPhotoSlot("ffffffff-0000-4000-8000-000000000000", sheet.id)).rejects.toThrow();

    // the save carries no photo; the browser then puts the picture at the path it was given
    const r = await savePaperScan(OWNER, {
      assignmentId: A,
      qr: sheet.qr,
      answers: [null, null, null],
    });
    expect(r.photoSaved).toBe(false);
    files.set(path, new Uint8Array([1]));
    expect((await listScanPhotos(OWNER, A)).map((x) => x.url)).toEqual([`https://signed/${path}`]);

    const attempts = db.rows("exam_attempts").length;
    expect(await deleteScanPhotos(OWNER, A)).toEqual({ removed: 1 });
    expect(files.size).toBe(0);
    expect(await listScanPhotos(OWNER, A)).toEqual([]);
    // the paper itself is untouched
    expect(db.rows("exam_attempts")).toHaveLength(attempts);
  });

  it("refuses a forged or foreign QR code and answers that do not fit the sheet", async () => {
    await preparePaperSheets(OWNER, A);
    const sheet = (await loadPaperSheets(OWNER, A)).sheets[0]!;
    const forged = sheet.qr.replace(/\.[0-9A-F]{10}$/, ".0000000000");
    await expect(
      savePaperScan(OWNER, { assignmentId: A, qr: forged, answers: [null, null, null] }),
    ).rejects.toThrow("không hợp lệ");
    await expect(
      savePaperScan(OWNER, { assignmentId: A, qr: "hello", answers: [null, null, null] }),
    ).rejects.toThrow("không phải phiếu");
    await expect(
      savePaperScan(OWNER, { assignmentId: A, qr: sheet.qr, answers: [null, null] }),
    ).rejects.toThrow("không khớp");
    await expect(
      savePaperScan(OWNER, {
        assignmentId: A,
        qr: sheet.qr,
        answers: [{ kind: "tf", choices: [true, true, true, true] }, null, null],
      }),
    ).rejects.toThrow("không hợp lệ");
  });

  it("draws again only for sheets not scanned yet", async () => {
    await preparePaperSheets(OWNER, A);
    const [s1] = (await loadPaperSheets(OWNER, A)).sheets;
    await savePaperScan(OWNER, { assignmentId: A, qr: s1!.qr, answers: [null, null, null] });
    expect(await clearUnscannedSheets(OWNER, A)).toBe(1);
    expect(await preparePaperSheets(OWNER, A)).toBe(1);
    const sheets = (await loadPaperSheets(OWNER, A)).sheets;
    expect(sheets.find((s) => s.studentId === S1)!.id).toBe(s1!.id);
  });
});
