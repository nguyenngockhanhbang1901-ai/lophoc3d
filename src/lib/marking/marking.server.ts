// "Chấm bài viết tay" in the private Storage bucket "hand-marking" (made on first use, no schema
// change): <owner>/list.json, <owner>/<job>/job.json, <owner>/<job>/papers/<paper>.json (one file
// a paper, so the phone that takes pictures and the computer that marks never overwrite each
// other) and the photos <owner>/<job>/img/<paper>-<code>.jpg.
import { jobSchema, paperSchema, sheetFor, type Job, type JobSummary, type Paper } from "./marking";

export const MARKING_BUCKET = "hand-marking";
const LINK_SECONDS = 6 * 3600;

let client: Promise<typeof import("@/integrations/supabase/client.server")> | null = null;
const admin = () => (client ??= import("@/integrations/supabase/client.server"));
async function bucket() {
  const { supabaseAdmin } = await admin();
  return supabaseAdmin.storage.from(MARKING_BUCKET);
}
async function ensure() {
  const { supabaseAdmin } = await admin();
  const { data } = await supabaseAdmin.storage.getBucket(MARKING_BUCKET);
  if (data) return;
  const { error } = await supabaseAdmin.storage.createBucket(MARKING_BUCKET, { public: false });
  if (error && !/already exists/i.test(error.message))
    throw new Error("Không tạo được kho bài chấm");
}
async function put(path: string, value: unknown) {
  const { error } = await (
    await bucket()
  ).upload(path, new Blob([JSON.stringify(value)]), {
    contentType: "application/json",
    upsert: true,
    cacheControl: "0",
  });
  if (error) throw new Error("Không lưu được bài chấm");
}
async function get(path: string): Promise<unknown> {
  const { data, error } = await (await bucket()).download(path);
  // "not there" is an answer, a database that is too busy is not: the list would look empty
  if (error && !/not.?found|not exist/i.test(error.message)) {
    const status = Number((error as { status?: unknown }).status);
    if (status !== 404 && status !== 400) throw new Error("Máy chủ đang bận, hãy thử lại");
  }
  if (!data) return null;
  try {
    return JSON.parse(await data.text());
  } catch {
    return null;
  }
}
async function names(folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data } = await (await bucket()).list(folder, { limit: 1000, offset });
    out.push(...(data ?? []).map((f) => f.name));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

export async function listOf(owner: string): Promise<JobSummary[]> {
  const v = await get(`${owner}/list.json`);
  return Array.isArray(v) ? (v as JobSummary[]) : [];
}
async function changeList(owner: string, fn: (l: JobSummary[]) => JobSummary[]) {
  const next = fn(await listOf(owner));
  await put(`${owner}/list.json`, next);
  return next;
}
async function owned(owner: string, id: string) {
  const row = (await listOf(owner)).find((r) => r.id === id);
  if (!row) throw new Error("Không tìm thấy bài chấm này");
  return row;
}

export async function create(
  owner: string,
  job: Job,
  /** the test or exam these papers belong to */
  test?: string,
  kind: "test" | "exam" = "test",
): Promise<{ id: string }> {
  await ensure();
  const id = test ?? crypto.randomUUID();
  await put(`${owner}/${id}/job.json`, job);
  await changeList(owner, (l) => [
    {
      id,
      title: job.title,
      at: Date.now(),
      classId: job.classId,
      ...(test ? { [kind]: true } : {}),
    },
    ...l,
  ]);
  return { id };
}
export async function saveJob(owner: string, id: string, job: Job) {
  const row = await owned(owner, id);
  await put(`${owner}/${id}/job.json`, job);
  if (row.title !== job.title || row.classId !== job.classId)
    await changeList(owner, (l) =>
      l.map((r) => (r.id === id ? { ...r, title: job.title, classId: job.classId } : r)),
    );
}

/** The marking of a test's papers, made the first time one is opened. */
export async function openTest(
  owner: string,
  test: { id: string; title: string; classId: string },
) {
  if ((await listOf(owner)).some((r) => r.id === test.id)) return;
  await create(
    owner,
    { title: test.title, classId: test.classId, wishes: "", model: "careful", sheets: [] },
    test.id,
  );
}
/** The marking of a paper exam's written part, made the first time it is opened. */
export async function openExam(
  owner: string,
  exam: { id: string; title: string; classId: string },
) {
  if ((await listOf(owner)).some((r) => r.id === exam.id)) return;
  await create(
    owner,
    { title: exam.title, classId: exam.classId, wishes: "", model: "careful", sheets: [] },
    exam.id,
    "exam",
  );
}
export async function dropTest(owner: string, test: string) {
  if ((await listOf(owner)).some((r) => r.id === test)) await remove(owner, test);
}

const papersDir = (owner: string, id: string) => `${owner}/${id}/papers`;
export async function jobOf(owner: string, id: string): Promise<Job | null> {
  const job = jobSchema.safeParse(await get(`${owner}/${id}/job.json`));
  return job.success ? job.data : null;
}
/** The key and how many papers there are, without reading them. */
export async function countOf(owner: string, id: string) {
  const [job, files] = await Promise.all([jobOf(owner, id), names(papersDir(owner, id))]);
  return { job, papers: files.length };
}
export async function readPaper(owner: string, id: string, paper: string): Promise<Paper | null> {
  const p = paperSchema.safeParse(await get(`${papersDir(owner, id)}/${paper}.json`));
  return p.success ? p.data : null;
}
/** Photos as Gemini takes them (base64). */
export async function photosOf(paths: readonly string[]): Promise<string[]> {
  const b = await bucket();
  return Promise.all(
    paths.map(async (path) => {
      const { data } = await b.download(path);
      if (!data) throw new Error("Không đọc được ảnh bài làm");
      return Buffer.from(await data.arrayBuffer()).toString("base64");
    }),
  );
}
export async function read(owner: string, id: string, links = true) {
  await owned(owner, id);
  const [raw, files] = await Promise.all([
    get(`${owner}/${id}/job.json`),
    names(papersDir(owner, id)),
  ]);
  const job = jobSchema.safeParse(raw);
  if (!job.success) throw new Error("Không đọc được bài chấm này");
  const { inParallel } = await import("@/lib/offline/offline");
  const papers = (
    await inParallel(files, 12, async (f): Promise<Paper | null> => {
      const p = paperSchema.safeParse(await get(`${papersDir(owner, id)}/${f}`));
      return p.success ? p.data : null;
    })
  )
    .filter((p): p is Paper => !!p)
    .sort((a, b) => a.at - b.at);
  const paths = papers.flatMap((p) => p.pages.map((x) => x.path));
  const urls: Record<string, string> = {};
  if (links && paths.length) {
    const { data } = await (await bucket()).createSignedUrls(paths, LINK_SECONDS);
    for (const r of data ?? []) if (r.path && r.signedUrl) urls[r.path] = r.signedUrl;
  }
  return { job: job.data, papers, urls };
}

/** A marked paper for its student: what is drawn, without the key it was marked by. */
export async function shownPaper(owner: string, id: string, paper: string, student: string) {
  const [p, job] = await Promise.all([readPaper(owner, id, paper), jobOf(owner, id)]);
  if (!p?.checked || p.studentId !== student || !job) return null;
  const { data } = await (
    await bucket()
  ).createSignedUrls(
    p.pages.map((x) => x.path),
    LINK_SECONDS,
  );
  const urls: Record<string, string> = {};
  for (const r of data ?? []) if (r.path && r.signedUrl) urls[r.path] = r.signedUrl;
  const items = (sheetFor(job.sheets, p.code)?.items ?? []).map((i) => ({
    id: i.id,
    kind: i.kind,
    max: i.max,
    key: "",
    guide: "",
    ...(i.steps ? { steps: i.steps.map((s) => ({ text: "", points: s.points })) } : {}),
  }));
  // the student sees the paper, the marks and the remarks; never what the AI read on it
  const { by: _by, ...rest } = p;
  const shown: Paper = {
    ...rest,
    results: p.results.map((r) => ({
      ...r,
      got: "",
      ...(r.steps ? { steps: r.steps.map((x) => ({ ...x, got: "" })) } : {}),
    })),
  };
  return { paper: shown, items, urls };
}

/** Links for sending a paper's photos straight to Storage. */
export async function photoSlots(owner: string, id: string, paper: string, count: number) {
  await owned(owner, id);
  const b = await bucket();
  return Promise.all(
    Array.from({ length: count }, async () => {
      // a new name each time: pages are added to a paper later on
      const path = `${owner}/${id}/img/${paper}-${crypto.randomUUID().slice(0, 8)}.jpg`;
      const { data, error } = await b.createSignedUploadUrl(path, { upsert: true });
      if (error || !data) throw new Error("Không tạo được đường gửi ảnh");
      return { path, token: data.token };
    }),
  );
}
export async function savePaper(owner: string, id: string, paper: Paper) {
  const row = await owned(owner, id);
  // a paper only ever shows this job's own photos
  if (paper.pages.some((p) => !p.path.startsWith(`${owner}/${id}/img/`) || p.path.includes("..")))
    throw new Error("Ảnh bài làm không hợp lệ");
  const before = row.exam ? await readPaper(owner, id, paper.id) : null;
  await put(`${papersDir(owner, id)}/${paper.id}.json`, paper);
  if (row.exam && (before?.checked || paper.checked)) await tellExam(owner, id, before, paper);
  // approved marks approve the lines read while marking (training data for the teacher's model)
  if (paper.checked)
    await import("@/lib/ink/ink.server")
      .then((m) =>
        m.approveFor(
          owner,
          "mark",
          paper.pages.map((p) => p.path),
        ),
      )
      .catch(() => undefined);
}
/** An approved paper (or one no longer approved) changes the exam's score. */
async function tellExam(owner: string, id: string, before: Paper | null, after: Paper | null) {
  const job = await jobOf(owner, id);
  if (!job) return;
  const { essayChanged } = await import("@/lib/exam/essay-room.server");
  await essayChanged(owner, id, job, before, after);
}
/** `keepPhotos`: the pages went to another paper. */
export async function removePaper(owner: string, id: string, paper: string, keepPhotos: boolean) {
  const row = await owned(owner, id);
  const path = `${papersDir(owner, id)}/${paper}.json`;
  const p = paperSchema.safeParse(await get(path));
  await (
    await bucket()
  ).remove([path, ...(p.success && !keepPhotos ? p.data.pages.map((x) => x.path) : [])]);
  if (row.exam && p.success && p.data.checked) await tellExam(owner, id, p.data, null);
}
export async function remove(owner: string, id: string) {
  await owned(owner, id);
  const [papers, photos] = await Promise.all([
    names(papersDir(owner, id)),
    names(`${owner}/${id}/img`),
  ]);
  const all = [
    `${owner}/${id}/job.json`,
    ...papers.map((f) => `${papersDir(owner, id)}/${f}`),
    ...photos.map((f) => `${owner}/${id}/img/${f}`),
  ];
  const b = await bucket();
  for (let i = 0; i < all.length; i += 500) {
    const { error } = await b.remove(all.slice(i, i + 500));
    if (error) throw new Error("Không xóa được bài chấm");
  }
  return changeList(owner, (l) => l.filter((r) => r.id !== id));
}
