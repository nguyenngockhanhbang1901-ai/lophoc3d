// The teacher's "Tổng quan": what is open now and who has not handed in, what waits for marking,
// what opens next; and the index behind the search box on every teacher page.
import { assignedTo, readSettings, windowState } from "./assignment";
import { examDb } from "./db.server";
import { byGivenName } from "./accounts";

const DAY = 86_400_000;

export interface TodayExam {
  id: string;
  title: string;
  className: string;
  opensAt: string;
  closesAt: string;
  state: "scheduled" | "open" | "closed";
  paper: boolean;
  assigned: number;
  handedIn: number;
  working: number;
  /** names of those who have not handed in and are not working on it */
  missing: string[];
}
export interface TodayHomework {
  id: string;
  title: string;
  className: string;
  closesAt: string;
  open: boolean;
  /** "Sửa bài tập" of an exam */
  correction: boolean;
  assigned: number;
  sent: number;
  /** students whose photos have no mark and no comment yet */
  waiting: number;
  /** marked on the web by itself and not given back yet */
  judged: boolean;
}
export interface Today {
  exams: TodayExam[];
  homework: TodayHomework[];
  /** "Phúc khảo" waiting for an answer */
  appeals: { id: string; title: string; className: string; waiting: number }[];
}

type Rows<T> = { data: unknown } & { __t?: T };
const list = <T>(r: Rows<T>) => (r.data ?? []) as T[];

async function pages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = ((await page(from, from + 999)).data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function teacherToday(ownerId: string, now = Date.now()): Promise<Today> {
  const db = examDb();
  const [classRows, students, examRows, hwRows] = await Promise.all([
    db.from("exam_classes").select("id,name").eq("owner_id", ownerId),
    pages<{ id: string; full_name: string; class_id: string }>((a, b) =>
      db
        .from("exam_students")
        .select("id,full_name,class_id")
        .eq("owner_id", ownerId)
        .order("id")
        .range(a, b),
    ),
    db
      .from("exam_assignments")
      .select("id,title,class_id,opens_at,closes_at,settings")
      .eq("owner_id", ownerId)
      .gte("closes_at", new Date(now - 7 * DAY).toISOString()),
    db
      .from("hw_assignments")
      .select("id,title,class_id,opens_at,closes_at,target_all,questions")
      .eq("owner_id", ownerId)
      .gte("closes_at", new Date(now - 60 * DAY).toISOString()),
  ]);
  const className = new Map(
    list<{ id: string; name: string }>(classRows).map((c) => [c.id, c.name]),
  );
  const exams = list<{
    id: string;
    title: string;
    class_id: string;
    opens_at: string;
    closes_at: string;
    settings: unknown;
  }>(examRows);
  const homework = list<{
    id: string;
    title: string;
    class_id: string;
    opens_at: string;
    closes_at: string;
    target_all: boolean;
    questions: unknown[];
  }>(hwRows);
  const hwIds = homework.map((h) => h.id);
  const [attempts, photos, submissions, targets] = await Promise.all([
    pages<{ assignment_id: string; student_id: string; status: string }>((a, b) =>
      db
        .from("exam_attempts")
        .select("id,assignment_id,student_id,status")
        .in(
          "assignment_id",
          exams.map((e) => e.id),
        )
        .order("id")
        .range(a, b),
    ),
    pages<{ assignment_id: string; student_id: string }>((a, b) =>
      db
        .from("hw_photos")
        .select("id,assignment_id,student_id")
        .in("assignment_id", hwIds)
        .order("id")
        .range(a, b),
    ),
    pages<{
      assignment_id: string;
      student_id: string;
      teacher_score: number | null;
      teacher_note: string | null;
    }>((a, b) =>
      db
        .from("hw_submissions")
        .select("id,assignment_id,student_id,teacher_score,teacher_note")
        .in("assignment_id", hwIds)
        .order("id")
        .range(a, b),
    ),
    pages<{ assignment_id: string; student_id: string }>((a, b) =>
      db
        .from("hw_targets")
        .select("assignment_id,student_id")
        .in("assignment_id", hwIds)
        .order("student_id")
        .order("assignment_id")
        .range(a, b),
    ),
  ]);

  // given back without a mark is done too
  const { readJobs } = await import("@/lib/homework/ai-job.server");
  const { readBacks } = await import("@/lib/homework/ai-mark.server");
  const { namesKept } = await import("@/lib/kept/kept.server");
  const [jobs, names] = await Promise.all([
    readJobs(ownerId).catch(() => ({}) as Awaited<ReturnType<typeof readJobs>>),
    namesKept(`${ownerId}/hw-back`).catch(() => [] as string[]),
  ]);
  const backs = new Map(
    await Promise.all(
      hwIds
        .filter((id) => names.includes(`${id}.json`))
        .map(async (id) => [id, await readBacks(ownerId, id).catch(() => ({}))] as const),
    ),
  );

  const { openAppeals } = await import("@/lib/appeals/appeals.server");
  const waiting = await openAppeals(ownerId).catch(() => new Map<string, number>());
  const asked = waiting.size
    ? list<{ id: string; title: string; class_id: string }>(
        await db
          .from("offline_tests")
          .select("id,title,class_id")
          .eq("owner_id", ownerId)
          .in("id", [...waiting.keys()]),
      )
    : [];

  return {
    appeals: asked.map((t) => ({
      id: t.id,
      title: t.title,
      className: className.get(t.class_id) ?? "",
      waiting: waiting.get(t.id)!,
    })),
    exams: exams
      .map((e): TodayExam => {
        const settings = readSettings(e.settings);
        const given = students.filter(
          (s) => s.class_id === e.class_id && assignedTo(settings, s.id),
        );
        const own = attempts.filter((a) => a.assignment_id === e.id);
        const done = new Set(
          own
            .filter((a) => ["submitted", "timeout", "violation"].includes(a.status))
            .map((a) => a.student_id),
        );
        const working = new Set(
          own
            .filter((a) => a.status === "in_progress" && !done.has(a.student_id))
            .map((a) => a.student_id),
        );
        return {
          id: e.id,
          title: e.title,
          className: className.get(e.class_id) ?? "",
          opensAt: e.opens_at,
          closesAt: e.closes_at,
          state: windowState(e.opens_at, e.closes_at, now),
          paper: settings.paper,
          assigned: given.length,
          handedIn: given.filter((s) => done.has(s.id)).length,
          working: given.filter((s) => working.has(s.id)).length,
          missing: given
            .filter((s) => !done.has(s.id) && !working.has(s.id))
            .map((s) => ({ fullName: s.full_name }))
            .sort(byGivenName)
            .map((s) => s.fullName),
        };
      })
      .sort((a, b) => a.closesAt.localeCompare(b.closesAt)),
    homework: homework
      .map((h): TodayHomework => {
        const marked = new Set([
          ...Object.keys(backs.get(h.id) ?? {}),
          ...submissions
            .filter(
              (s) =>
                s.assignment_id === h.id && (s.teacher_score !== null || !!s.teacher_note?.trim()),
            )
            .map((s) => s.student_id),
        ]);
        const withPhotos = new Set(
          photos.filter((p) => p.assignment_id === h.id).map((p) => p.student_id),
        );
        const sent = new Set([
          ...withPhotos,
          ...submissions.filter((s) => s.assignment_id === h.id).map((s) => s.student_id),
        ]);
        return {
          id: h.id,
          title: h.title,
          className: className.get(h.class_id) ?? "",
          closesAt: h.closes_at,
          open: new Date(h.opens_at).getTime() <= now && new Date(h.closes_at).getTime() > now,
          correction: h.questions.length === 0,
          assigned: h.target_all
            ? students.filter((s) => s.class_id === h.class_id).length
            : targets.filter((t) => t.assignment_id === h.id).length,
          sent: sent.size,
          waiting: [...withPhotos].filter((id) => !marked.has(id)).length,
          judged: jobs[h.id]?.state === "done",
        };
      })
      .filter((h) => h.open || h.waiting > 0)
      .sort((a, b) => a.closesAt.localeCompare(b.closesAt)),
  };
}

export interface SearchIndex {
  students: { id: string; name: string; username: string; className: string }[];
  exams: { id: string; title: string; className: string; at: string }[];
  homework: { id: string; title: string; className: string }[];
  questions: { id: string; stem: string; bankId: string; source: string; inBank: boolean }[];
}

/** Everything the search box looks through; the browser does the matching. */
export async function searchIndex(ownerId: string): Promise<SearchIndex> {
  const db = examDb();
  const [classRows, students, exams, homework, bankRows, questions] = await Promise.all([
    db.from("exam_classes").select("id,name").eq("owner_id", ownerId),
    pages<{ id: string; full_name: string; username: string; class_id: string }>((a, b) =>
      db
        .from("exam_students")
        .select("id,full_name,username,class_id")
        .eq("owner_id", ownerId)
        .order("id")
        .range(a, b),
    ),
    pages<{ id: string; title: string; class_id: string; opens_at: string }>((a, b) =>
      db
        .from("exam_assignments")
        .select("id,title,class_id,opens_at")
        .eq("owner_id", ownerId)
        .order("id")
        .range(a, b),
    ),
    pages<{ id: string; title: string; class_id: string; questions: unknown[] }>((a, b) =>
      db
        .from("hw_assignments")
        .select("id,title,class_id,first:questions->0")
        .eq("owner_id", ownerId)
        .order("id")
        .range(a, b),
    ),
    db.from("exam_banks").select("id,title,purpose").eq("owner_id", ownerId),
    pages<{ id: string; bank_id: string; stem: string | null }>((a, b) =>
      db
        .from("exam_questions")
        .select("id,bank_id,stem:body->>stem")
        .eq("owner_id", ownerId)
        .order("id")
        .range(a, b),
    ),
  ]);
  const className = new Map(
    list<{ id: string; name: string }>(classRows).map((c) => [c.id, c.name]),
  );
  const banks = new Map(
    list<{ id: string; title: string; purpose: string }>(bankRows).map((b) => [b.id, b]),
  );
  return {
    students: students.map((s) => ({
      id: s.id,
      name: s.full_name,
      username: s.username,
      className: className.get(s.class_id) ?? "",
    })),
    exams: exams
      .map((e) => ({
        id: e.id,
        title: e.title,
        className: className.get(e.class_id) ?? "",
        at: e.opens_at,
      }))
      .sort((a, b) => b.at.localeCompare(a.at)),
    homework: homework
      // "Sửa bài" of an exam (no questions of its own) is found through the exam
      .filter((h) => (h as unknown as { first: unknown }).first)
      .map((h) => ({ id: h.id, title: h.title, className: className.get(h.class_id) ?? "" })),
    questions: questions.map((q) => ({
      id: q.id,
      stem: (q.stem ?? "").slice(0, 200),
      bankId: q.bank_id,
      source: banks.get(q.bank_id)?.title ?? "",
      inBank: banks.get(q.bank_id)?.purpose === "bank",
    })),
  };
}
