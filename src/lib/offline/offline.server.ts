// "Chấm điểm & trả bài" on the server: paper tests scanned to one PDF, split in the teacher's
// browser into one PDF per student. Rows (offline_tests, offline_test_papers) are service-role
// only and reached after checking the teacher owns the class, or (students) the exam session.
// Files live in the private Storage bucket "offline-tests" (made on first use): the browser
// uploads each student's file straight to Storage with a one-time signed upload link, and
// reading is only ever through short-lived signed links.
import { examDb } from "@/lib/exam/db.server";
import { compareByGivenName } from "@/lib/exam/accounts";
import { firstCopy, inParallel, paperPath, studentQrText } from "./offline";

export const OFFLINE_BUCKET = "offline-tests";
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const LINK_SECONDS = 3600;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

async function storage() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin.storage;
}

async function ensureBucket() {
  const s = await storage();
  const { data } = await s.getBucket(OFFLINE_BUCKET);
  if (data) return;
  const { error } = await s.createBucket(OFFLINE_BUCKET, {
    public: false,
    fileSizeLimit: MAX_FILE_BYTES,
    allowedMimeTypes: ["application/pdf"],
  });
  if (error && !/already exists/i.test(error.message)) throw new Error("Không tạo được kho bài");
}

async function links(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const s = await storage();
  const { data } = await s.from(OFFLINE_BUCKET).createSignedUrls(paths, LINK_SECONDS);
  for (const r of data ?? []) if (r.path && r.signedUrl) out.set(r.path, r.signedUrl);
  return out;
}

async function ownedClass(ownerId: string, classId: string) {
  const { data } = await examDb()
    .from("exam_classes")
    .select("id,name")
    .eq("id", classId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy lớp");
  return data as { id: string; name: string };
}

interface TestRow {
  id: string;
  owner_id: string;
  class_id: string;
  title: string;
  subject: string;
  test_date: string;
  released_at: string | null;
  created_at: string;
}

interface PaperRow {
  id: string;
  test_id: string;
  student_id: string;
  pages: number;
  score: unknown;
  path: string | null;
  bytes: number | null;
}

export async function ownedTest(ownerId: string, testId: string): Promise<TestRow> {
  const { data } = await examDb()
    .from("offline_tests")
    .select("*")
    .eq("id", testId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy bài kiểm tra");
  return data as TestRow;
}

// ---------- teacher ----------

export interface QrStudent {
  id: string;
  fullName: string;
  qr: string;
}

/** Every student of the class (ABC by given name) with the text of their QR label. */
export async function classQrRoster(
  ownerId: string,
  classId: string,
): Promise<{ className: string; students: QrStudent[] }> {
  const cls = await ownedClass(ownerId, classId);
  const { data, error } = await examDb()
    .from("exam_students")
    .select("id,full_name")
    .eq("class_id", classId);
  if (error) throw new Error("Không đọc được danh sách học sinh");
  const students = ((data ?? []) as { id: string; full_name: string }[])
    .sort((a, b) => compareByGivenName(a.full_name, b.full_name))
    .map((s) => ({ id: s.id, fullName: s.full_name, qr: studentQrText(s.id) }));
  return { className: cls.name, students };
}

export interface OfflineTestSummary {
  id: string;
  classId: string;
  className: string;
  title: string;
  subject: string;
  testDate: string;
  releasedAt: string | null;
  papers: number;
  /** students waiting for an answer to "Phúc khảo" */
  appeals: number;
  createdAt: string;
}

export async function listOfflineTests(ownerId: string): Promise<OfflineTestSummary[]> {
  const db = examDb();
  const { data, error } = await db
    .from("offline_tests")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Không đọc được danh sách bài kiểm tra");
  const tests = (data ?? []) as TestRow[];
  if (!tests.length) return [];
  const ids = tests.map((t) => t.id);
  const classIds = [...new Set(tests.map((t) => t.class_id))];
  const { openAppeals } = await import("@/lib/appeals/appeals.server");
  const [{ data: classes }, { data: papers }, waiting] = await Promise.all([
    db.from("exam_classes").select("id,name").in("id", classIds),
    db.from("offline_test_papers").select("test_id").in("test_id", ids),
    openAppeals(ownerId).catch(() => new Map<string, number>()),
  ]);
  const names = new Map(
    ((classes ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]),
  );
  const count = new Map<string, number>();
  for (const p of (papers ?? []) as { test_id: string }[])
    count.set(p.test_id, (count.get(p.test_id) ?? 0) + 1);
  return tests.map((t) => ({
    id: t.id,
    classId: t.class_id,
    className: names.get(t.class_id) ?? "",
    title: t.title,
    subject: t.subject,
    testDate: t.test_date,
    releasedAt: t.released_at,
    papers: count.get(t.id) ?? 0,
    appeals: waiting.get(t.id) ?? 0,
    createdAt: t.created_at,
  }));
}

export interface NewOfflineTest {
  classId: string;
  title: string;
  subject: string;
  testDate: string;
  /** when students see it (now, a later time) or null to hand back later */
  releaseAt: string | null;
  papers: { studentId: string; pages: number; score: number | null }[];
}

export interface UploadSlot {
  studentId: string;
  path: string;
  token: string;
}

/**
 * Save a test and its papers, and hand out one signed upload link per student; the browser
 * sends each student's PDF there, then calls markUploaded. A student shows up only once.
 */
export async function createOfflineTest(
  ownerId: string,
  input: NewOfflineTest,
): Promise<{ testId: string; uploads: UploadSlot[] }> {
  await ownedClass(ownerId, input.classId);
  const ids = input.papers.map((p) => p.studentId);
  if (new Set(ids).size !== ids.length) throw new Error("Một học sinh có hai bài");
  const db = examDb();
  const { data: inClass } = await db
    .from("exam_students")
    .select("id")
    .eq("class_id", input.classId)
    .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const valid = new Set(((inClass ?? []) as { id: string }[]).map((s) => s.id));
  if (ids.some((id) => !valid.has(id))) throw new Error("Có học sinh không thuộc lớp này");
  await ensureBucket();

  const { data: created, error } = await db
    .from("offline_tests")
    .insert({
      owner_id: ownerId,
      class_id: input.classId,
      title: input.title.trim(),
      subject: input.subject.trim(),
      test_date: input.testDate,
      released_at: input.releaseAt,
    })
    .select("id")
    .single();
  if (error || !created) throw new Error("Không lưu được bài kiểm tra");
  const testId = (created as { id: string }).id;
  if (input.papers.length) {
    const { error: pErr } = await db.from("offline_test_papers").insert(
      input.papers.map((p) => ({
        test_id: testId,
        student_id: p.studentId,
        owner_id: ownerId,
        pages: p.pages,
        score: p.score,
        path: paperPath(ownerId, testId, p.studentId),
      })),
    );
    if (pErr) {
      await db.from("offline_tests").delete().eq("id", testId);
      throw new Error("Không lưu được bài của học sinh");
    }
  }
  const s = await storage();
  // one signed link per student, several at a time (a class used to wait for 40 round trips)
  const uploads = await inParallel(input.papers, 8, async (p): Promise<UploadSlot> => {
    const path = paperPath(ownerId, testId, p.studentId);
    const { data, error: uErr } = await s
      .from(OFFLINE_BUCKET)
      .createSignedUploadUrl(path, { upsert: true });
    if (uErr || !data) throw new Error("Không tạo được đường gửi bài");
    return { studentId: p.studentId, path, token: data.token };
  });
  return { testId, uploads };
}

/** After the browser has sent the files: note each one's size (a paper without one is not shown). */
export async function markUploaded(
  ownerId: string,
  testId: string,
  files: { studentId: string; bytes: number }[],
): Promise<void> {
  await ownedTest(ownerId, testId);
  const db = examDb();
  const now = new Date().toISOString();
  await inParallel(files, 8, async (f) => {
    const { error } = await db
      .from("offline_test_papers")
      .update({ bytes: f.bytes, updated_at: now })
      .eq("test_id", testId)
      .eq("student_id", f.studentId);
    if (error) throw new Error("Không lưu được bài của học sinh");
  });
}

export interface OfflinePaperView {
  studentId: string;
  fullName: string;
  pages: number;
  score: number | null;
  uploaded: boolean;
  bytes: number;
  /** the teacher took the file off the web, the mark stays */
  gone: boolean;
  url: string | null;
}

export interface OfflineTestDetail extends Omit<OfflineTestSummary, "appeals"> {
  papers: number;
  list: OfflinePaperView[];
  /** students of the class without a paper in this test */
  missing: { id: string; fullName: string }[];
}

export async function offlineTestDetail(
  ownerId: string,
  testId: string,
): Promise<OfflineTestDetail> {
  const t = await ownedTest(ownerId, testId);
  const db = examDb();
  const [{ data: papers }, { data: students }, cls] = await Promise.all([
    db.from("offline_test_papers").select("*").eq("test_id", testId),
    db.from("exam_students").select("id,full_name").eq("class_id", t.class_id),
    ownedClass(ownerId, t.class_id),
  ]);
  const rows = (papers ?? []) as PaperRow[];
  const names = new Map(
    ((students ?? []) as { id: string; full_name: string }[]).map((s) => [s.id, s.full_name]),
  );
  const urls = await links(rows.filter((r) => r.path && r.bytes).map((r) => r.path!));
  const list = rows
    .map((r) => ({
      studentId: r.student_id,
      fullName: names.get(r.student_id) ?? "",
      pages: r.pages,
      score: num(r.score),
      uploaded: !!r.bytes,
      bytes: Number(r.bytes ?? 0),
      gone: !r.path,
      url: r.path ? (urls.get(r.path) ?? null) : null,
    }))
    .sort((a, b) => compareByGivenName(a.fullName, b.fullName));
  const have = new Set(rows.map((r) => r.student_id));
  const missing = [...names]
    .filter(([id]) => !have.has(id))
    .map(([id, fullName]) => ({ id, fullName }))
    .sort((a, b) => compareByGivenName(a.fullName, b.fullName));
  return {
    id: t.id,
    classId: t.class_id,
    className: cls.name,
    title: t.title,
    subject: t.subject,
    testDate: t.test_date,
    releasedAt: t.released_at,
    papers: rows.length,
    createdAt: t.created_at,
    list,
    missing,
  };
}

export async function setPaperScore(
  ownerId: string,
  testId: string,
  studentId: string,
  score: number | null,
): Promise<void> {
  await ownedTest(ownerId, testId);
  const { error } = await examDb()
    .from("offline_test_papers")
    .update({ score, updated_at: new Date().toISOString() })
    .eq("test_id", testId)
    .eq("student_id", studentId);
  if (error) throw new Error("Không lưu được điểm");
}

/** Hand the test back now / at a time, or take it back (null). */
export async function setRelease(
  ownerId: string,
  testId: string,
  releaseAt: string | null,
): Promise<void> {
  const test = await ownedTest(ownerId, testId);
  const { error } = await examDb()
    .from("offline_tests")
    .update({ released_at: releaseAt, updated_at: new Date().toISOString() })
    .eq("id", testId);
  if (error) throw new Error("Không lưu được");
  if (releaseAt && !test.released_at && new Date(releaseAt).getTime() <= Date.now() + 60_000) {
    const { data } = await examDb()
      .from("offline_test_papers")
      .select("student_id")
      .eq("test_id", testId);
    const { notifyQuietly } = await import("@/lib/push/push.server");
    await notifyQuietly(
      ownerId,
      ((data ?? []) as { student_id: string }[]).map((p) => p.student_id),
      {
        title: "Thầy cô đã trả bài",
        body: `"${test.title}": em xem điểm và bài đã chấm.`,
        tag: `test-${testId}`,
        tab: "history",
      },
    );
  }
}

// ---------- marking on a paper that was handed in ----------

async function paperRow(testId: string, studentId: string): Promise<PaperRow & { path: string }> {
  const { data } = await examDb()
    .from("offline_test_papers")
    .select("*")
    .eq("test_id", testId)
    .eq("student_id", studentId)
    .maybeSingle();
  const row = data as PaperRow | null;
  if (!row?.path) throw new Error("Bài này không còn file trên web");
  return row as PaperRow & { path: string };
}

/** A link for the corrected copy; the paper as it was first sent is put aside once. */
export async function replacePaper(
  ownerId: string,
  testId: string,
  studentId: string,
): Promise<UploadSlot> {
  await ownedTest(ownerId, testId);
  const row = await paperRow(testId, studentId);
  const b = (await storage()).from(OFFLINE_BUCKET);
  const { error: had } = await b.copy(row.path, firstCopy(row.path));
  if (had && !/exist|duplicate/i.test(had.message)) throw new Error("Không giữ được bản gốc");
  const { data, error } = await b.createSignedUploadUrl(row.path, { upsert: true });
  if (error || !data) throw new Error("Không tạo được đường gửi bài");
  return { studentId, path: row.path, token: data.token };
}

export async function paperReplaced(
  ownerId: string,
  testId: string,
  studentId: string,
  v: { score: number | null; bytes: number },
): Promise<void> {
  await ownedTest(ownerId, testId);
  const { error } = await examDb()
    .from("offline_test_papers")
    .update({ score: v.score, bytes: v.bytes, updated_at: new Date().toISOString() })
    .eq("test_id", testId)
    .eq("student_id", studentId);
  if (error) throw new Error("Không lưu được điểm");
}

/** The paper and its mark as they were first sent. */
export async function restorePaper(
  ownerId: string,
  testId: string,
  studentId: string,
  score: number | null,
): Promise<void> {
  await ownedTest(ownerId, testId);
  const row = await paperRow(testId, studentId);
  const b = (await storage()).from(OFFLINE_BUCKET);
  const { data } = await b.download(firstCopy(row.path));
  if (!data) throw new Error("Không còn bản gốc của bài này");
  const { error } = await b.upload(row.path, data, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) throw new Error("Không khôi phục được bài gốc");
  await paperReplaced(ownerId, testId, studentId, { score, bytes: data.size });
}

async function dropFiles(ownerId: string, testId: string) {
  const { data } = await examDb().from("offline_test_papers").select("path").eq("test_id", testId);
  const paths = ((data ?? []) as { path: string | null }[]).flatMap((p) =>
    p.path ? [p.path, firstCopy(p.path)] : [],
  );
  if (paths.length) {
    const { error } = await (await storage()).from(OFFLINE_BUCKET).remove(paths);
    if (error) throw new Error("Không xóa được file bài làm");
  }
  const { dropTest } = await import("@/lib/marking/marking.server");
  await dropTest(ownerId, testId);
}

/** Frees the space of a test: files and photos go, the test and every mark stay. */
export async function removeFiles(ownerId: string, testId: string): Promise<void> {
  await ownedTest(ownerId, testId);
  await dropFiles(ownerId, testId);
  const { error } = await examDb()
    .from("offline_test_papers")
    .update({ path: null, bytes: null, updated_at: new Date().toISOString() })
    .eq("test_id", testId);
  if (error) throw new Error("Không cập nhật được danh sách bài");
}

export async function deleteOfflineTest(ownerId: string, testId: string): Promise<void> {
  await ownedTest(ownerId, testId);
  const db = examDb();
  await dropFiles(ownerId, testId);
  const { dropAppeals } = await import("@/lib/appeals/appeals.server");
  await dropAppeals(ownerId, testId).catch(() => undefined);
  const { error } = await db.from("offline_tests").delete().eq("id", testId);
  if (error) throw new Error("Không xóa được bài kiểm tra");
}

// ---------- for "Phúc khảo" (src/lib/appeals) ----------

export async function ownedRelease(ownerId: string, testId: string) {
  const t = await ownedTest(ownerId, testId);
  return { id: t.id, releasedAt: t.released_at };
}
export async function ownedPaper(ownerId: string, testId: string, studentId: string) {
  const t = await ownedTest(ownerId, testId);
  const { data } = await examDb()
    .from("offline_test_papers")
    .select("*")
    .eq("test_id", testId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (!data) throw new Error("Không tìm thấy bài của em này");
  return { title: t.title, score: num((data as PaperRow).score) };
}
/** Tests handed back to this student. */
export async function releasedTests(student: { id: string; class_id: string }): Promise<string[]> {
  const db = examDb();
  const { data: papers } = await db
    .from("offline_test_papers")
    .select("test_id")
    .eq("student_id", student.id);
  const ids = ((papers ?? []) as { test_id: string }[]).map((p) => p.test_id);
  if (!ids.length) return [];
  const { data } = await db
    .from("offline_tests")
    .select("id")
    .in("id", ids)
    .eq("class_id", student.class_id)
    .lte("released_at", new Date().toISOString());
  return ((data ?? []) as { id: string }[]).map((t) => t.id);
}
/** The student's own paper of a test that was handed back; anything else is refused. */
export async function releasedPaper(
  student: { id: string; class_id: string },
  testId: string,
): Promise<{ releasedAt: string; score: number | null; hasFile: boolean }> {
  const db = examDb();
  const [{ data: test }, { data: paper }] = await Promise.all([
    db
      .from("offline_tests")
      .select("*")
      .eq("id", testId)
      .eq("class_id", student.class_id)
      .maybeSingle(),
    db
      .from("offline_test_papers")
      .select("*")
      .eq("test_id", testId)
      .eq("student_id", student.id)
      .maybeSingle(),
  ]);
  const at = (test as TestRow | null)?.released_at;
  if (!at || !paper || new Date(at).getTime() > Date.now())
    throw new Error("Bài này chưa được trả");
  const row = paper as PaperRow;
  return { releasedAt: at, score: num(row.score), hasFile: !!(row.path && row.bytes) };
}

// ---------- student ----------

export interface MyOfflineTest {
  id: string;
  title: string;
  subject: string;
  testDate: string;
  score: number | null;
  pages: number;
  url: string | null;
}

/** The student's own papers of tests handed back (release time reached), newest first. */
export async function myOfflineTests(student: {
  id: string;
  class_id: string;
}): Promise<MyOfflineTest[]> {
  const db = examDb();
  const { data: papers } = await db
    .from("offline_test_papers")
    .select("*")
    .eq("student_id", student.id);
  const mine = ((papers ?? []) as PaperRow[]).filter(
    (p) => (p.bytes && p.path) || (!p.path && p.score !== null),
  );
  if (!mine.length) return [];
  const { data: tests } = await db
    .from("offline_tests")
    .select("*")
    .in(
      "id",
      mine.map((p) => p.test_id),
    )
    .eq("class_id", student.class_id)
    .lte("released_at", new Date().toISOString());
  const shown = new Map(((tests ?? []) as TestRow[]).map((t) => [t.id, t]));
  const kept = mine.filter((p) => shown.has(p.test_id));
  const urls = await links(kept.flatMap((p) => (p.path ? [p.path] : [])));
  return kept
    .map((p) => {
      const t = shown.get(p.test_id)!;
      return {
        id: t.id,
        title: t.title,
        subject: t.subject,
        testDate: t.test_date,
        score: num(p.score),
        pages: p.pages,
        url: (p.path && urls.get(p.path)) || null,
      };
    })
    .sort((a, b) => (a.testDate < b.testDate ? 1 : a.testDate > b.testDate ? -1 : 0));
}
