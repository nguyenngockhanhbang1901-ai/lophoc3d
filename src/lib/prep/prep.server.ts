// "Luyện thi" on the server. Everything is JSON in the private bucket "app-data" (no schema
// change): one index and one file per exam written by the teacher, one file of tries per exam and
// student written for that student only, one file per batch of drafts.
import type { StudentAnswer } from "@/lib/exam/grading";
import { examDb } from "@/lib/exam/db.server";
import { questionKey } from "@/lib/exam/insights";
import { questionDataSchema, questionGaps } from "@/lib/exam/questions";
import { dropKept, namesKept, readKept, readMany, writeKept } from "@/lib/kept/kept.server";
import {
  addDone,
  audienceProblem,
  batchSchema,
  countKinds,
  drawTry,
  markTry,
  NO_TRIES,
  prepMetaSchema,
  prepQuestionSchema,
  sees,
  shownQuestions,
  triesSchema,
  type Batch,
  type DraftLabel,
  type Place,
  type PrepMeta,
  type PrepQuestion,
  type PrepSettings,
  type QuestionLevel,
  type Tries,
} from "./prep";

export interface Student {
  id: string;
  class_id: string;
  owner_id: string;
}
const indexFile = (o: string) => `${o}/prep/index.json`;
const examFile = (o: string, id: string) => `${o}/prep/exams/${id}.json`;
const triesDir = (o: string, id: string) => `${o}/prep/tries/${id}`;
const draftDir = (o: string) => `${o}/prep/drafts`;

export async function listPrep(owner: string): Promise<PrepMeta[]> {
  const v = await readKept(indexFile(owner));
  if (v === null) return [];
  // an entry that cannot be read must stop a save, or the save would delete it
  return prepMetaSchema.array().parse((v as { exams?: unknown }).exams);
}
const saveIndex = (owner: string, exams: PrepMeta[]) => writeKept(indexFile(owner), { exams });

async function ownPrep(owner: string, id: string): Promise<PrepMeta> {
  const meta = (await listPrep(owner)).find((e) => e.id === id);
  if (!meta) throw new Error("Không tìm thấy đề luyện thi");
  return meta;
}

export async function prepQuestions(owner: string, id: string): Promise<PrepQuestion[]> {
  const v = await readKept(examFile(owner, id));
  if (v === null) throw new Error("Không đọc được nội dung đề");
  return prepQuestionSchema.array().parse((v as { questions?: unknown }).questions);
}

function mustBeWhole(list: { body: PrepQuestion["body"] }[]) {
  if (!list.length) throw new Error("Đề chưa có câu nào");
  list.forEach((q, i) => {
    const gaps = questionGaps(q.body);
    if (gaps.length) throw new Error(`Câu ${i + 1} chưa hoàn chỉnh: ${gaps.join("; ")}`);
  });
}

export async function createPrep(
  owner: string,
  settings: PrepSettings,
  source: string,
  list: Omit<PrepQuestion, "id">[],
): Promise<PrepMeta> {
  const problem = audienceProblem(settings);
  if (problem) throw new Error(problem);
  mustBeWhole(list);
  const questions = list.map((q) => ({ ...q, id: crypto.randomUUID() }));
  const meta: PrepMeta = {
    ...settings,
    id: crypto.randomUUID(),
    source: source.slice(0, 200),
    createdAt: new Date().toISOString(),
    counts: countKinds(questions),
  };
  await writeKept(examFile(owner, meta.id), { questions });
  await saveIndex(owner, [meta, ...(await listPrep(owner))]);
  return meta;
}

export async function savePrep(owner: string, id: string, settings: PrepSettings) {
  const problem = audienceProblem(settings);
  if (problem) throw new Error(problem);
  const all = await listPrep(owner);
  if (!all.some((e) => e.id === id)) throw new Error("Không tìm thấy đề luyện thi");
  const next = all.map((e) => (e.id === id ? { ...e, ...settings } : e));
  await saveIndex(owner, next);
  return next.find((e) => e.id === id)!;
}

/** A wrong key or a typing mistake: the next tries, and looking back at old ones, use the new text. */
export async function fixPrepQuestion(
  owner: string,
  id: string,
  question: PrepQuestion,
): Promise<PrepMeta> {
  await ownPrep(owner, id);
  mustBeWhole([question]);
  const questions = await prepQuestions(owner, id);
  if (!questions.some((q) => q.id === question.id)) throw new Error("Câu hỏi không thuộc đề này");
  const next = questions.map((q) => (q.id === question.id ? question : q));
  await writeKept(examFile(owner, id), { questions: next });
  const all = (await listPrep(owner)).map((e) =>
    e.id === id ? { ...e, counts: countKinds(next) } : e,
  );
  await saveIndex(owner, all);
  return all.find((e) => e.id === id)!;
}

export async function removePrep(owner: string, id: string) {
  await ownPrep(owner, id);
  await saveIndex(
    owner,
    (await listPrep(owner)).filter((e) => e.id !== id),
  );
  // the names of one folder come at most 1000 at a time
  for (;;) {
    const names = await namesKept(triesDir(owner, id));
    if (!names.length) break;
    await dropKept(names.map((n) => `${triesDir(owner, id)}/${n}`));
    if (names.length < 1000) break;
  }
  await dropKept([examFile(owner, id)]);
}

export interface PrepResult {
  studentId: string;
  fullName: string;
  classId: string;
  className: string;
  count: number;
  best: number | null;
  last: number | null;
  lastAt: number | null;
}

/** Everyone who has handed in at least one try, and nobody else. */
export async function prepResults(owner: string, id: string): Promise<PrepResult[]> {
  await ownPrep(owner, id);
  const ids = (await namesKept(triesDir(owner, id))).map((n) => n.replace(/\.json$/, ""));
  if (!ids.length) return [];
  const tries = await readMany(triesDir(owner, id), ids);
  const db = examDb();
  const students: { id: string; full_name: string; class_id: string }[] = [];
  // ids travel in the address of the request: a hundred at a time
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db
      .from("exam_students")
      .select("id,full_name,class_id")
      .eq("owner_id", owner)
      .in("id", ids.slice(i, i + 100));
    if (error) throw new Error("Không đọc được danh sách học sinh");
    students.push(...((data ?? []) as typeof students));
  }
  const { data: classes } = await db.from("exam_classes").select("id,name").eq("owner_id", owner);
  const names = new Map(
    ((classes ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]),
  );
  return students.flatMap((s) => {
    const t = triesSchema.safeParse(tries.get(s.id));
    if (!t.success || !t.data.count) return [];
    return [
      {
        studentId: s.id,
        fullName: s.full_name,
        classId: s.class_id,
        className: names.get(s.class_id) ?? "",
        count: t.data.count,
        best: t.data.best,
        last: t.data.done[0]?.score ?? null,
        lastAt: t.data.done[0]?.at ?? null,
      },
    ];
  });
}

// ---------- student ----------

const triesFile = (s: Student, id: string) => `${triesDir(s.owner_id, id)}/${s.id}.json`;
async function triesOf(s: Student, id: string): Promise<Tries> {
  const v = await readKept(triesFile(s, id));
  return v === null ? NO_TRIES : triesSchema.parse(v);
}
/** The one gate: published, and for this student. */
async function openTo(s: Student, id: string): Promise<PrepMeta> {
  const meta = (await listPrep(s.owner_id)).find((e) => e.id === id);
  if (!meta || !sees(meta, s)) throw new Error("Đề này không còn mở cho em");
  return meta;
}

export interface MyPrep {
  id: string;
  title: string;
  grade: PrepMeta["grade"];
  minutes: number;
  counts: PrepMeta["counts"];
  tries: number;
  best: number | null;
  /** a try begun and not handed in */
  open: boolean;
}

export async function myPrep(s: Student): Promise<MyPrep[]> {
  const mine = (await listPrep(s.owner_id)).filter((e) => sees(e, s));
  const { inParallel } = await import("@/lib/offline/offline");
  return inParallel(mine, 12, async (e) => {
    // one file that cannot be read now must not hide the whole list
    const t = await triesOf(s, e.id).catch(() => NO_TRIES);
    return {
      id: e.id,
      title: e.title,
      grade: e.grade,
      minutes: e.minutes,
      counts: e.counts,
      tries: t.count,
      best: t.best,
      open: !!t.open,
    };
  });
}

export async function startPrep(s: Student, id: string, fresh: boolean) {
  const meta = await openTo(s, id);
  const [questions, tries] = await Promise.all([prepQuestions(s.owner_id, id), triesOf(s, id)]);
  let open = fresh ? null : tries.open;
  if (open && open.items.some((it) => !questions.some((q) => q.id === it.q))) open = null;
  const resumed = !!open;
  if (!open) {
    open = {
      id: crypto.randomUUID(),
      startedAt: Date.now(),
      items: drawTry(questions, meta.shuffle),
    };
    await writeKept(triesFile(s, id), { ...tries, open });
  }
  return {
    attemptId: open.id,
    title: meta.title,
    resumed,
    /** time already used and allowed, so a wrong clock on the phone does not matter */
    usedMs: Date.now() - open.startedAt,
    limitMs: meta.minutes ? meta.minutes * 60_000 : null,
    questions: shownQuestions(questions, open.items),
  };
}

export async function submitPrep(
  s: Student,
  id: string,
  attemptId: string,
  answers: (StudentAnswer | null)[],
) {
  // a paper begun while the exam was open may still be handed in after the teacher hides it
  const meta = await ownPrep(s.owner_id, id);
  const [questions, tries] = await Promise.all([prepQuestions(s.owner_id, id), triesOf(s, id)]);
  // sent twice on a poor network: the first one counts
  const before = tries.done.find((d) => d.id === attemptId);
  if (before) return { ...reviewOf(meta, questions, before), seconds: before.seconds };
  if (!tries.open || tries.open.id !== attemptId)
    throw new Error("Lượt làm này đã được thay bằng lượt mới, em hãy mở lại đề");
  const { items, startedAt } = tries.open;
  const sheet = items.map((_, i) => answers[i] ?? null);
  const r = markTry(questions, items, sheet, meta.show);
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  await writeKept(
    triesFile(s, id),
    addDone(tries, {
      id: attemptId,
      at: Date.now(),
      seconds: meta.minutes ? Math.min(seconds, meta.minutes * 60) : seconds,
      score: r.score,
      right: r.right,
      total: r.total,
      items,
      answers: sheet,
    }),
  );
  return { ...r, seconds };
}

const reviewOf = (
  meta: PrepMeta,
  questions: PrepQuestion[],
  d: { items?: Tries["done"][number]["items"]; answers?: Tries["done"][number]["answers"] },
) => markTry(questions, d.items ?? [], d.answers ?? [], meta.show);

/** Earlier tries of one exam, and one of them looked back at. */
export async function myTries(s: Student, id: string) {
  await openTo(s, id);
  const t = await triesOf(s, id);
  return t.done.map(({ items, answers: _a, ...d }) => ({ ...d, whole: !!items }));
}
export async function myReview(s: Student, id: string, attemptId: string) {
  const meta = await openTo(s, id);
  const d = (await triesOf(s, id)).done.find((x) => x.id === attemptId);
  if (!d?.items) throw new Error("Bài này đã cũ, web chỉ còn giữ điểm");
  return reviewOf(meta, await prepQuestions(s.owner_id, id), d);
}

// ---------- drafts ----------

export async function listDrafts(owner: string): Promise<Batch[]> {
  const ids = (await namesKept(draftDir(owner))).map((n) => n.replace(/\.json$/, ""));
  const read = await readMany(draftDir(owner), ids);
  return [...read.values()]
    .flatMap((v) => {
      const b = batchSchema.safeParse(v);
      return b.success ? [b.data] : [];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
async function batchOf(owner: string, id: string): Promise<Batch> {
  const v = await readKept(`${draftDir(owner)}/${id}.json`);
  if (v === null) throw new Error("Không tìm thấy nhóm câu nháp");
  return batchSchema.parse(v);
}
async function saveBatch(owner: string, b: Batch) {
  const path = `${draftDir(owner)}/${b.id}.json`;
  if (b.items.length) await writeKept(path, b);
  else await dropKept([path]);
}

export async function addDrafts(owner: string, examId: string, ids: string[]): Promise<string> {
  const meta = await ownPrep(owner, examId);
  const want = new Set(ids);
  const items = (await prepQuestions(owner, examId))
    .filter((q) => want.has(q.id))
    .map((q) => ({
      id: crypto.randomUUID(),
      level: q.level,
      body: q.body,
      place: null,
      by: "" as const,
      note: "",
    }));
  if (!items.length) throw new Error("Chưa chọn câu nào");
  return saveNew(owner, meta, items);
}
async function saveNew(
  owner: string,
  of: Pick<Batch, "title" | "grade">,
  items: Batch["items"],
): Promise<string> {
  const id = crypto.randomUUID();
  await saveBatch(owner, {
    id,
    title: of.title,
    grade: of.grade,
    createdAt: new Date().toISOString(),
    items,
  });
  return id;
}
/** Questions that come from elsewhere ("Sinh đề bằng AI"), some with a dạng toán already. */
export async function addMadeDrafts(
  owner: string,
  of: Pick<Batch, "title" | "grade">,
  list: { level: QuestionLevel; body: PrepQuestion["body"]; bankId: string | null }[],
): Promise<string> {
  mustBeWhole(list);
  return saveNew(
    owner,
    of,
    list.map(({ level, body, bankId }) => ({
      id: crypto.randomUUID(),
      level,
      body,
      place: bankId ? { bankId } : null,
      by: "",
      note: "",
    })),
  );
}

export async function labelDrafts(owner: string, id: string, labels: DraftLabel[]) {
  const b = await batchOf(owner, id);
  const by = new Map(labels.map((l) => [l.id, l]));
  await saveBatch(owner, { ...b, items: b.items.map((i) => ({ ...i, ...by.get(i.id) })) });
}

export async function dropDrafts(owner: string, id: string, ids: string[]) {
  const b = await batchOf(owner, id);
  await saveBatch(owner, { ...b, items: b.items.filter((i) => !ids.includes(i.id)) });
}

/**
 * The teacher has confirmed: the questions go into the bank as they are labelled now. Those the
 * dạng toán already holds are not added twice, so pressing again after a lost answer is safe.
 */
export async function confirmDrafts(
  owner: string,
  id: string,
  labels: { id: string; level: QuestionLevel; place: Place }[],
): Promise<{ added: number; skipped: number }> {
  const b = await batchOf(owner, id);
  const by = new Map(labels.map((l) => [l.id, l]));
  const chosen = b.items.flatMap((i) => (by.has(i.id) ? [{ ...i, ...by.get(i.id)! }] : []));
  if (!chosen.length) throw new Error("Các câu này đã được xử lý, hãy tải lại trang");
  const db = examDb();
  const groups = new Map<string, typeof chosen>();
  for (const q of chosen) {
    const bank = await bankFor(owner, q.place);
    groups.set(bank, [...(groups.get(bank) ?? []), q]);
  }
  let added = 0;
  let skipped = 0;
  let left = b.items;
  for (const [bankId, list] of groups) {
    const { data: there, error: failed } = await db
      .from("exam_questions")
      .select("position,stem:body->>stem,data:body->data")
      .eq("bank_id", bankId);
    if (failed) throw new Error("Không đọc được dạng toán");
    const have = new Set<string>();
    let position = 0;
    for (const r of (there ?? []) as { position: number; stem: string | null; data: unknown }[]) {
      position = Math.max(position, r.position);
      const d = questionDataSchema.safeParse(r.data);
      if (d.success) have.add(questionKey({ stem: r.stem ?? "", data: d.data }));
    }
    const rows = list.flatMap((q) => {
      const key = questionKey(q.body);
      if (have.has(key)) {
        skipped++;
        return [];
      }
      have.add(key);
      return [
        {
          owner_id: owner,
          bank_id: bankId,
          kind: q.body.data.kind,
          level: q.level,
          topic: "",
          body: q.body,
          position: ++position,
        },
      ];
    });
    // pictures travel inside the question: a few at a time
    for (let i = 0; i < rows.length; i += 10) {
      const { error } = await db.from("exam_questions").insert(rows.slice(i, i + 10));
      if (error) throw new Error("Không lưu được câu hỏi vào ngân hàng");
    }
    added += rows.length;
    const gone = new Set(list.map((q) => q.id));
    left = left.filter((i) => !gone.has(i.id));
    await saveBatch(owner, { ...b, items: left });
  }
  return { added, skipped };
}

/** The dạng toán of a place; a new one is made once, also when several questions ask for it. */
async function bankFor(owner: string, place: Place): Promise<string> {
  const db = examDb();
  if ("bankId" in place) {
    const { data } = await db
      .from("exam_banks")
      .select("id,purpose")
      .eq("id", place.bankId)
      .eq("owner_id", owner)
      .maybeSingle();
    if ((data as { purpose: string } | null)?.purpose !== "bank")
      throw new Error("Có dạng toán không còn trong ngân hàng, hãy chọn lại");
    return place.bankId;
  }
  if (place.topicId) {
    const { data } = await db
      .from("exam_topics")
      .select("id,level")
      .eq("id", place.topicId)
      .eq("owner_id", owner)
      .maybeSingle();
    if ((data as { level: string } | null)?.level !== "lesson")
      throw new Error("Có bài học không còn trong cây phân loại, hãy chọn lại");
  }
  const { data: banks, error } = await db
    .from("exam_banks")
    .select("id,title,topic_id,position")
    .eq("owner_id", owner)
    .eq("purpose", "bank");
  if (error) throw new Error("Không đọc được ngân hàng đề");
  const list = (banks ?? []) as {
    id: string;
    title: string;
    topic_id: string | null;
    position: number;
  }[];
  const inside = list.filter((x) => (x.topic_id ?? null) === place.topicId);
  const same = inside.find(
    (x) => x.title.trim().toLocaleLowerCase("vi") === place.form.trim().toLocaleLowerCase("vi"),
  );
  if (same) return same.id;
  const { data: made, error: failed } = await db
    .from("exam_banks")
    .insert({
      owner_id: owner,
      title: place.form.trim(),
      topic: "",
      description: "",
      purpose: "bank",
      topic_id: place.topicId,
      position: Math.max(0, ...inside.map((x) => x.position)) + 1,
    })
    .select("id")
    .single();
  if (failed || !made) throw new Error("Không tạo được dạng toán mới");
  return (made as { id: string }).id;
}
