// Server side of paper exams (Thi trên giấy). A paper assignment never opens online: each
// student of the class gets one exam drawn from the matrix and kept in exam_paper_sheets until
// the teacher scans the filled-in answer card. Saving a scan writes an ordinary graded attempt
// (same items, answers in exam_answers, finishAttempt), so the student's results, review,
// statistics and "Lấy điểm" treat it exactly like an online paper — and the student sees nothing
// of it before the scan.
import { examDb, passwordKey } from "./db.server";
import { compareByGivenName } from "./accounts";
import { hasEssay, NO_ESSAY_TEXT, objectiveScale, objectiveScore } from "./essay";
import { readEssayText } from "./essay-marks.server";
import { assignedStudents, readSettings, studentAnswerSchema } from "./assignment";
import type { StudentAnswer } from "./grading";
import type { DrawnItem } from "./matrix";
import { parseQrText, qrText } from "./paper";
import { questionBodySchema, type QuestionBody } from "./questions";
import { isActive, type StudentStatus } from "@/lib/homeroom/profiles";

const encoder = new TextEncoder();
let key: Promise<CryptoKey> | null = null;

function sheetKey(): Promise<CryptoKey> {
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      encoder.encode(`lophoc3d-paper-v1:${passwordKey()}`),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    key.catch(() => (key = null));
  }
  return key;
}

/** 10 hex characters signing a sheet id: a printed QR code cannot be made up or altered. */
export async function sheetSignature(sheetId: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", await sheetKey(), encoder.encode(sheetId));
  return Array.from(new Uint8Array(sig).slice(0, 5), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
}

interface PaperAssignment {
  id: string;
  owner_id: string;
  class_id: string;
  title: string;
  settings: unknown;
  slots: unknown;
  shuffle_options: boolean;
  shuffle_order: boolean;
  shuffle_statements: boolean | null;
  duration_minutes: number;
  matrix_id: string | null;
  opens_at: string;
  closes_at: string;
  max_attempts: number;
}

async function paperAssignment(ownerId: string, assignmentId: string): Promise<PaperAssignment> {
  const { data } = await examDb()
    .from("exam_assignments")
    .select("*")
    .eq("id", assignmentId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy bài giao");
  const a = data as PaperAssignment;
  if (!readSettings(a.settings).paper) throw new Error("Bài này không phải bài thi trên giấy");
  return a;
}

/** The class's students who are still in it (left or transferred students get no sheet). */
async function classStudents(classId: string) {
  const { data, error } = await examDb()
    .from("exam_students")
    .select("id,full_name,student_code,hr_student_profiles(status)")
    .eq("class_id", classId);
  if (error) throw new Error("Không đọc được danh sách học sinh");
  type Row = {
    id: string;
    full_name: string;
    student_code: string | null;
    hr_student_profiles?: { status: StudentStatus } | { status: StudentStatus }[] | null;
  };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => {
      const p = Array.isArray(r.hr_student_profiles)
        ? r.hr_student_profiles[0]
        : r.hr_student_profiles;
      return !p?.status || isActive(p.status);
    })
    .sort((a, b) => compareByGivenName(a.full_name, b.full_name));
}

function randomCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000;
  return String(n).padStart(6, "0");
}

/** Draw an exam for every student of the class who has no sheet yet. Returns how many. */
export async function preparePaperSheets(ownerId: string, assignmentId: string): Promise<number> {
  const a = await paperAssignment(ownerId, assignmentId);
  const db = examDb();
  // given to some students only: only they get a printed exam
  const students = assignedStudents(readSettings(a.settings), await classStudents(a.class_id));
  const { data: existing } = await db
    .from("exam_paper_sheets")
    .select("student_id,code")
    .eq("assignment_id", a.id);
  const have = new Set(((existing ?? []) as { student_id: string }[]).map((r) => r.student_id));
  const codes = new Set(((existing ?? []) as { code: string }[]).map((r) => r.code));
  const todo = students.filter((s) => !have.has(s.id));
  if (!todo.length) return 0;
  const { drawForStudents } = await import("./attempt.server");
  // drawForStudents reads the assignment row the way beginAttempt does
  const exams = await drawForStudents(
    a as never,
    todo.map((s) => s.id),
  );
  const rowFor = (studentId: string) => {
    const exam = exams.get(studentId)!;
    let code = randomCode();
    while (codes.has(code)) code = randomCode();
    codes.add(code);
    return {
      owner_id: ownerId,
      assignment_id: a.id,
      student_id: studentId,
      code,
      exam_code: exam.code.slice(0, 200),
      items: exam.items as never,
    };
  };
  let made = 0;
  // the whole class in a few inserts; a clash (a code taken, a sheet made at the same moment)
  // sends that batch one sheet at a time
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    const { error } = await db.from("exam_paper_sheets").insert(batch.map((s) => rowFor(s.id)));
    if (!error) {
      made += batch.length;
      continue;
    }
    if (error.code !== "23505") throw new Error("Không tạo được đề cho học sinh");
    for (const s of batch) {
      for (let tries = 0; tries < 20; tries++) {
        const { error } = await db.from("exam_paper_sheets").insert(rowFor(s.id));
        if (!error) {
          made++;
          break;
        }
        // another sheet already has this student (made at the same moment): nothing to do
        if (error.code === "23505" && /student/.test(error.message ?? "")) break;
        if (error.code !== "23505") throw new Error("Không tạo được đề cho học sinh");
      }
    }
  }
  return made;
}

export interface PaperSheetView {
  id: string;
  studentId: string;
  fullName: string;
  studentCode: string | null;
  code: string;
  qr: string;
  items: DrawnItem[];
  scannedAt: string | null;
  score: number | null;
  /** when the sheet was drawn: sheets made before the bigger pictures keep the old sizes */
  createdAt?: string | null;
}

export interface PaperBundle {
  assignment: {
    id: string;
    title: string;
    className: string;
    durationMinutes: number;
    /** what the answer card is worth */
    scale: number;
    /** the written part, printed after it */
    essay?: {
      points: number;
      questions: { stem: string; media: import("./questions").QuestionMedia | null }[];
    } | null;
  };
  sheets: PaperSheetView[];
  /** every question used by the sheets, by id (the teacher's own questions) */
  bodies: Record<string, QuestionBody>;
}

/** Everything needed to print the sheets (and to read them back). */
export async function loadPaperSheets(ownerId: string, assignmentId: string): Promise<PaperBundle> {
  const a = await paperAssignment(ownerId, assignmentId);
  const db = examDb();
  const settings = readSettings(a.settings);
  const [{ data: cls }, { data: rows, error }, students, essay] = await Promise.all([
    db.from("exam_classes").select("name").eq("id", a.class_id).maybeSingle(),
    db
      .from("exam_paper_sheets")
      .select("id,student_id,code,items,scanned_at,attempt_id,created_at")
      .eq("assignment_id", a.id),
    classStudents(a.class_id).then((all) => assignedStudents(settings, all)),
    hasEssay(settings) ? readEssayText(ownerId, a.id) : NO_ESSAY_TEXT,
  ]);
  if (error) throw new Error("Không đọc được đề giấy");
  const list = (rows ?? []) as {
    id: string;
    student_id: string;
    code: string;
    items: DrawnItem[];
    scanned_at: string | null;
    attempt_id: string | null;
    created_at?: string | null;
  }[];
  const attemptIds = list.flatMap((r) => (r.attempt_id ? [r.attempt_id] : []));
  const scores = new Map<string, number | null>();
  if (attemptIds.length) {
    const { data } = await db.from("exam_attempts").select("id,score").in("id", attemptIds);
    for (const r of (data ?? []) as { id: string; score: number | null }[])
      scores.set(r.id, r.score);
  }
  const ids = [...new Set(list.flatMap((r) => r.items.map((i) => i.questionId)))];
  const bodies: Record<string, QuestionBody> = {};
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db
      .from("exam_questions")
      .select("id,body")
      .in("id", ids.slice(i, i + 200));
    for (const r of (data ?? []) as { id: string; body: unknown }[]) {
      const p = questionBodySchema.safeParse(r.body);
      if (p.success) bodies[r.id] = p.data;
    }
  }
  const byStudent = new Map(list.map((r) => [r.student_id, r]));
  const allStudents = new Map(students.map((s) => [s.id, s]));
  // a sheet of a student who has since left the class is still listed (it may have been printed)
  const order = [
    ...students.map((s) => s.id),
    ...list.map((r) => r.student_id).filter((id) => !allStudents.has(id)),
  ];
  let names = new Map(students.map((s) => [s.id, s]));
  const missing = order.filter((id) => !names.has(id));
  if (missing.length) {
    const { data } = await db
      .from("exam_students")
      .select("id,full_name,student_code")
      .in("id", missing);
    names = new Map([
      ...names,
      ...((data ?? []) as { id: string; full_name: string; student_code: string | null }[]).map(
        (s) => [s.id, s] as const,
      ),
    ]) as typeof names;
  }
  const sheets: PaperSheetView[] = [];
  for (const sid of order) {
    const r = byStudent.get(sid);
    if (!r) continue;
    const st = names.get(sid);
    sheets.push({
      id: r.id,
      studentId: sid,
      fullName: st?.full_name ?? "",
      studentCode: st?.student_code ?? null,
      code: r.code,
      qr: qrText(r.id, await sheetSignature(r.id)),
      items: r.items,
      scannedAt: r.scanned_at,
      score: r.attempt_id ? (scores.get(r.attempt_id) ?? null) : null,
      createdAt: r.created_at ?? null,
    });
  }
  return {
    assignment: {
      id: a.id,
      title: a.title,
      className: (cls as { name: string } | null)?.name ?? "",
      durationMinutes: a.duration_minutes,
      scale: objectiveScale(settings),
      essay: hasEssay(settings)
        ? {
            points: settings.essay!.points,
            questions: essay.questions.map(({ stem, media }) => ({ stem, media })),
          }
        : null,
    },
    sheets,
    bodies,
  };
}

/** The sheet a scanned QR code names, if it is genuine and the teacher's own. */
export async function sheetFromQr(ownerId: string, text: string) {
  const parsed = parseQrText(text);
  if (!parsed) throw new Error("Mã QR không phải phiếu của Lớp Học Số");
  if ((await sheetSignature(parsed.sheetId)) !== parsed.signature)
    throw new Error("Mã QR không hợp lệ");
  const { data } = await examDb()
    .from("exam_paper_sheets")
    .select("id,assignment_id,student_id,code,items,scanned_at,attempt_id,owner_id")
    .eq("id", parsed.sheetId)
    .maybeSingle();
  const row = data as {
    id: string;
    assignment_id: string;
    student_id: string;
    code: string;
    items: DrawnItem[];
    scanned_at: string | null;
    attempt_id: string | null;
    owner_id: string;
  } | null;
  if (!row || row.owner_id !== ownerId) throw new Error("Không tìm thấy phiếu này");
  return row;
}

export interface SavedScan {
  sheetId: string;
  fullName: string;
  /** null while the written part is not approved */
  score: number | null;
  /** the answer card alone */
  objective: number | null;
  correctCount: number | null;
  total: number;
  /** the sheet had been scanned before and this replaced it */
  replaced: boolean;
  /** the photo of the card was kept with the paper */
  photoSaved: boolean;
}

// ---------- photos of the scanned cards ----------
// A private Storage bucket made on first use (no schema change). One picture per sheet at
// <owner>/<sheet id>.jpg, replaced by a rescan; only the teacher gets a short-lived link to it.

export const SCAN_BUCKET = "exam-paper-scans";
export const SCAN_MAX_BYTES = 800_000;
const JPEG_DATA_URL = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/;

type Store = {
  getBucket(id: string): PromiseLike<{ data: unknown }>;
  createBucket(id: string, o: object): PromiseLike<{ error: { message: string } | null }>;
  from(bucket: string): {
    upload(path: string, body: Uint8Array, o: object): PromiseLike<{ error: unknown }>;
    remove(paths: string[]): PromiseLike<{ data?: unknown[] | null } | void>;
    createSignedUrl(
      path: string,
      seconds: number,
    ): PromiseLike<{ data: { signedUrl: string } | null }>;
    createSignedUrls(
      paths: string[],
      seconds: number,
    ): PromiseLike<{ data: { path: string | null; signedUrl: string }[] | null }>;
    createSignedUploadUrl(
      path: string,
      o: { upsert: boolean },
    ): PromiseLike<{ data: { token: string } | null; error: unknown }>;
  };
};

function scanStore(): Store | null {
  return ((examDb() as unknown as { storage?: Store }).storage ?? null) as Store | null;
}

const scanPath = (ownerId: string, sheetId: string) => `${ownerId}/${sheetId}.jpg`;

let bucketReady: Promise<void> | null = null;
function ensureScanBucket(store: Store): Promise<void> {
  if (!bucketReady) {
    bucketReady = (async () => {
      const { data } = await store.getBucket(SCAN_BUCKET);
      if (data) return;
      const { error } = await store.createBucket(SCAN_BUCKET, {
        public: false,
        fileSizeLimit: SCAN_MAX_BYTES,
        allowedMimeTypes: ["image/jpeg"],
      });
      if (error && !/already exists/i.test(error.message)) throw new Error(error.message);
    })();
    bucketReady.catch(() => (bucketReady = null));
  }
  return bucketReady;
}

/** Keep the card's photo with the sheet (replacing a rescan's). False when it could not be kept. */
async function keepScanPhoto(
  ownerId: string,
  sheetId: string,
  photo: string | undefined,
  rescan = true,
) {
  const store = scanStore();
  if (!store) return false;
  const path = scanPath(ownerId, sheetId);
  try {
    const m = photo ? JPEG_DATA_URL.exec(photo) : null;
    const bytes = m ? Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0)) : null;
    if (bytes && bytes.length && bytes.length <= SCAN_MAX_BYTES) {
      await ensureScanBucket(store);
      const { error } = await store
        .from(SCAN_BUCKET)
        .upload(path, bytes, { contentType: "image/jpeg", upsert: true });
      if (!error) return true;
    }
    // no new picture: an earlier scan's photo would show other marks than the saved answers
    // (a first scan has none to remove, so that round trip is skipped)
    if (rescan) await store.from(SCAN_BUCKET).remove([path]);
  } catch {
    // the paper is saved all the same
  }
  return false;
}

/** A short-lived link to the photo of a scanned paper, or null (online paper, no photo). */
export async function scanPhotoUrl(ownerId: string, attemptId: string): Promise<string | null> {
  const { data } = await examDb()
    .from("exam_paper_sheets")
    .select("id")
    .eq("attempt_id", attemptId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  const store = scanStore();
  if (!data || !store) return null;
  try {
    const { data: signed } = await store
      .from(SCAN_BUCKET)
      .createSignedUrl(scanPath(ownerId, (data as { id: string }).id), 3600);
    return signed?.signedUrl ?? null;
  } catch {
    return null;
  }
}

/**
 * Save a scanned card: the student's paper becomes a graded attempt (a rescan replaces the
 * earlier one). Answers are in the printed order, which is the attempt's own order.
 */
export async function savePaperScan(
  ownerId: string,
  input: {
    assignmentId: string;
    qr: string;
    answers: (StudentAnswer | null)[];
    /** the straightened card as a JPEG data URL */
    photo?: string | undefined;
  },
): Promise<SavedScan> {
  const sheet = await sheetFromQr(ownerId, input.qr);
  if (sheet.assignment_id !== input.assignmentId) throw new Error("Phiếu này thuộc bài giao khác");
  if (input.answers.length !== sheet.items.length)
    throw new Error("Số câu trên phiếu không khớp với đề");
  const answers = input.answers.map((a, i) => {
    if (a === null) return null;
    const p = studentAnswerSchema.safeParse(a);
    if (!p.success || p.data.kind !== sheet.items[i]!.kind) throw new Error("Đáp án không hợp lệ");
    return p.data;
  });
  const db = examDb();
  // independent reads together (each is a round trip to the database)
  const [a, { data: st }, oldStatus] = await Promise.all([
    paperAssignment(ownerId, sheet.assignment_id),
    db.from("exam_students").select("full_name").eq("id", sheet.student_id).maybeSingle(),
    sheet.attempt_id
      ? db.from("exam_attempts").select("status").eq("id", sheet.attempt_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const now = new Date().toISOString();

  // A rescan replaces the earlier paper, but only once the new one is graded and linked: the old
  // graded attempt is deleted last, so a failed save leaves the student's earlier score in place.
  // An earlier attempt still in progress (a save that broke half-way) would block the new insert
  // (one open attempt per student) and holds no finished score, so it goes first.
  const replaced = !!sheet.attempt_id;
  if (sheet.attempt_id && (oldStatus.data as { status: string } | null)?.status === "in_progress")
    await db.from("exam_attempts").delete().eq("id", sheet.attempt_id);

  const { data: created, error } = await db
    .from("exam_attempts")
    .insert({
      assignment_id: a.id,
      student_id: sheet.student_id,
      owner_id: ownerId,
      attempt_no: 1,
      code: sheet.code,
      items: sheet.items as never,
      rules_accepted_at: now,
      started_at: now,
      // in progress for an instant only: finishAttempt grades and closes it right away
      deadline_at: new Date(Date.now() + 60_000).toISOString(),
      last_heartbeat_at: now,
      user_agent: "Phiếu giấy (quét)",
      reached_index: sheet.items.length,
      completed_all_at: now,
    })
    .select("*")
    .single();
  if (error || !created) {
    if (error?.code === "23505")
      throw new Error("Học sinh này đang có bài làm dở của bài giao này");
    throw new Error("Không lưu được bài làm");
  }
  const attempt = created as import("./attempt.server").AttemptRow;
  const rows = answers.flatMap((ans, i) =>
    ans ? [{ attempt_id: attempt.id, item_index: i, answer: ans as never, updated_at: now }] : [],
  );
  if (rows.length) {
    const { error: aErr } = await db.from("exam_answers").insert(rows);
    if (aErr) {
      await db.from("exam_attempts").delete().eq("id", attempt.id);
      throw new Error("Không lưu được đáp án");
    }
  }
  const { finishAttempt } = await import("./attempt.server");
  let done: Awaited<ReturnType<typeof finishAttempt>>;
  try {
    done = await finishAttempt(attempt, "submitted");
  } catch {
    done = null;
  }
  const { error: linkErr } = done
    ? await db
        .from("exam_paper_sheets")
        .update({
          scanned_at: now,
          attempt_id: attempt.id,
          marks: answers as never,
        })
        .eq("id", sheet.id)
    : { error: { message: "not graded" } };
  if (!done || linkErr) {
    // the new paper is not complete: drop it and keep the earlier one (if any)
    await db.from("exam_attempts").delete().eq("id", attempt.id);
    throw new Error("Không lưu được bài làm, hãy quét lại");
  }
  // the photo (if the request carries one; the scanner now sends it straight to Storage, see
  // scanPhotoSlot) goes up while the earlier paper is cleared away
  const photo = keepScanPhoto(ownerId, sheet.id, input.photo, replaced);
  // the new paper is graded and linked: now the earlier one can go
  if (sheet.attempt_id && sheet.attempt_id !== attempt.id) {
    await db.from("exam_attempts").delete().eq("id", sheet.attempt_id);
    // finishAttempt synced "Lấy điểm" while the earlier paper still existed: sync once more
    const { gradebook, bonus } = readSettings(a.settings);
    if (gradebook || bonus) {
      const { syncGradebook } = await import("./regrade.server");
      await syncGradebook(a.id, sheet.student_id).catch(() => undefined);
    }
  }
  return {
    sheetId: sheet.id,
    fullName: (st as { full_name: string } | null)?.full_name ?? "",
    score: done?.score ?? null,
    objective: done ? objectiveScore(done.results, readSettings(a.settings)) : null,
    correctCount: done?.correct_count ?? null,
    total: sheet.items.length,
    replaced,
    photoSaved: await photo,
  };
}

/**
 * A one-time link for the browser to send a scanned card's photo straight to Storage (instead of
 * through this server inside the save request: a picture of up to 0.8 MB per paper). Only the
 * owner's own sheet; null when Storage is unavailable.
 */
export async function scanPhotoSlot(
  ownerId: string,
  sheetId: string,
): Promise<{ path: string; token: string } | null> {
  const { data } = await examDb()
    .from("exam_paper_sheets")
    .select("id,owner_id")
    .eq("id", sheetId)
    .maybeSingle();
  if (!data || (data as { owner_id: string }).owner_id !== ownerId)
    throw new Error("Không tìm thấy phiếu này");
  const store = scanStore();
  if (!store) return null;
  try {
    await ensureScanBucket(store);
    const path = scanPath(ownerId, sheetId);
    const { data: slot } = await store
      .from(SCAN_BUCKET)
      .createSignedUploadUrl(path, { upsert: true });
    return slot ? { path, token: slot.token } : null;
  } catch {
    return null;
  }
}

export interface ScanPhotoLink {
  studentName: string;
  url: string;
}

/** Sheets of an assignment that have been scanned, with a short-lived link to each photo. */
export async function listScanPhotos(
  ownerId: string,
  assignmentId: string,
): Promise<ScanPhotoLink[]> {
  await paperAssignment(ownerId, assignmentId);
  const db = examDb();
  const { data } = await db
    .from("exam_paper_sheets")
    .select("id,student_id,attempt_id")
    .eq("assignment_id", assignmentId)
    .eq("owner_id", ownerId);
  const sheets = (
    (data ?? []) as { id: string; student_id: string; attempt_id: string | null }[]
  ).filter((x) => x.attempt_id);
  const store = scanStore();
  if (!sheets.length || !store) return [];
  const { data: students } = await db
    .from("exam_students")
    .select("id,full_name")
    .in(
      "id",
      sheets.map((x) => x.student_id),
    );
  const names = new Map(
    ((students ?? []) as { id: string; full_name: string }[]).map((x) => [x.id, x.full_name]),
  );
  const byPath = new Map(sheets.map((x) => [scanPath(ownerId, x.id), x.student_id]));
  try {
    const { data: signed } = await store
      .from(SCAN_BUCKET)
      .createSignedUrls([...byPath.keys()], 3600);
    return (signed ?? [])
      .flatMap((r) => (r.path && r.signedUrl ? [{ id: byPath.get(r.path), url: r.signedUrl }] : []))
      .map((r) => ({ studentName: names.get(r.id ?? "") ?? "", url: r.url }))
      .sort((a, b) => compareByGivenName(a.studentName, b.studentName));
  } catch {
    return [];
  }
}

/**
 * Delete the photos kept with the scanned cards of an assignment — only the pictures: the
 * students' papers, answers and scores stay as they are.
 */
export async function deleteScanPhotos(
  ownerId: string,
  assignmentId: string,
): Promise<{ removed: number }> {
  await paperAssignment(ownerId, assignmentId);
  const { data } = await examDb()
    .from("exam_paper_sheets")
    .select("id")
    .eq("assignment_id", assignmentId)
    .eq("owner_id", ownerId);
  const paths = ((data ?? []) as { id: string }[]).map((x) => scanPath(ownerId, x.id));
  const store = scanStore();
  if (!paths.length || !store) return { removed: 0 };
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const res = await store.from(SCAN_BUCKET).remove(batch);
    removed += (res && "data" in res && res.data ? res.data.length : 0) || 0;
  }
  return { removed };
}

/**
 * The teacher corrects one answer of a scanned paper (a bubble read wrong): the answer is
 * replaced, the paper graded again with the assignment's points, the sheet's marks kept in step
 * and "Lấy điểm" synced. Only papers that came from a scan, and only the owner's.
 */
export async function correctPaperAnswer(
  ownerId: string,
  input: { attemptId: string; index: number; answer: StudentAnswer | null },
): Promise<{ score: number | null; correctCount: number | null }> {
  const db = examDb();
  const { data: row } = await db
    .from("exam_attempts")
    .select("*")
    .eq("id", input.attemptId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  const attempt = row as import("./attempt.server").AttemptRow | null;
  if (!attempt) throw new Error("Không tìm thấy bài làm");
  const { data: sheetRow } = await db
    .from("exam_paper_sheets")
    .select("id,marks")
    .eq("attempt_id", attempt.id)
    .maybeSingle();
  const sheet = sheetRow as { id: string; marks: unknown } | null;
  if (!sheet) throw new Error("Chỉ sửa được đáp án của bài làm trên giấy đã quét");
  if (attempt.status === "in_progress") throw new Error("Bài làm chưa được chấm");
  const item = attempt.items[input.index];
  if (!item) throw new Error("Không có câu này trong bài");
  let answer: StudentAnswer | null = null;
  if (input.answer) {
    const p = studentAnswerSchema.safeParse(input.answer);
    if (!p.success || p.data.kind !== item.kind) throw new Error("Đáp án không hợp lệ");
    answer = p.data;
  }

  const now = new Date().toISOString();
  const { error: delErr } = await db
    .from("exam_answers")
    .delete()
    .eq("attempt_id", attempt.id)
    .eq("item_index", input.index);
  if (delErr) throw new Error("Không sửa được đáp án");
  if (answer) {
    const { error } = await db.from("exam_answers").insert({
      attempt_id: attempt.id,
      item_index: input.index,
      answer: answer as never,
      updated_at: now,
    });
    if (error) throw new Error("Không sửa được đáp án");
  }
  const marks = Array.isArray(sheet.marks) ? [...(sheet.marks as unknown[])] : [];
  while (marks.length < attempt.items.length) marks.push(null);
  marks[input.index] = answer;
  await db
    .from("exam_paper_sheets")
    .update({ marks: marks as never })
    .eq("id", sheet.id);

  const a = await paperAssignment(ownerId, attempt.assignment_id);
  const { regradeAttempt, syncGradebook } = await import("./regrade.server");
  const graded = await regradeAttempt(attempt, a.slots, readSettings(a.settings));
  const { gradebook, bonus } = readSettings(a.settings);
  if (gradebook || bonus) await syncGradebook(a.id, attempt.student_id).catch(() => undefined);
  return graded;
}

/** Delete every sheet not yet scanned (to draw new exams); scanned ones stay. */
export async function clearUnscannedSheets(ownerId: string, assignmentId: string): Promise<number> {
  const a = await paperAssignment(ownerId, assignmentId);
  const { data, error } = await examDb()
    .from("exam_paper_sheets")
    .delete()
    .eq("assignment_id", a.id)
    .is("scanned_at", null)
    .select("id");
  if (error) throw new Error("Không xóa được đề");
  return (data ?? []).length;
}
