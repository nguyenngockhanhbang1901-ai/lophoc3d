// Small JSON documents in the private Storage bucket "app-data" (made on first use, so no schema
// change): seat plans, the teacher's stock remarks, a student's weekly goal and cards, phones that
// asked for notices. One file per thing that is written by one person at a time.
const BUCKET = "app-data";

async function storage() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin.storage;
}

/** null when there is none yet; a failed read is an error, never "none" (it would be written over). */
export async function readKept(path: string): Promise<unknown> {
  const { data, error } = await (await storage()).from(BUCKET).download(path);
  if (data) return JSON.parse(await data.text()) as unknown;
  const e = error as { message?: string; status?: number; originalError?: { status?: number } };
  const status = e?.status ?? e?.originalError?.status;
  if (status === 404 || status === 400 || /not.?found/i.test(e?.message ?? "")) return null;
  throw new Error("Chưa đọc được dữ liệu, hãy thử lại");
}

export async function writeKept(path: string, value: unknown): Promise<void> {
  const s = await storage();
  const put = () =>
    s.from(BUCKET).upload(path, new Blob([JSON.stringify(value)]), {
      contentType: "application/json",
      upsert: true,
      cacheControl: "0",
    });
  let { error } = await put();
  if (error && /bucket/i.test(error.message)) {
    await s.createBucket(BUCKET, { public: false });
    ({ error } = await put());
  }
  if (error) throw new Error("Không lưu được, hãy thử lại");
}

export async function dropKept(paths: string[]): Promise<void> {
  if (paths.length) await (await storage()).from(BUCKET).remove(paths);
}

/** File names in a folder (none when the folder does not exist yet). */
export async function namesKept(folder: string): Promise<string[]> {
  const { data } = await (await storage()).from(BUCKET).list(folder, { limit: 1000 });
  return (data ?? []).map((f) => f.name);
}

/** The documents of these students in a folder of the owner; those without one are left out. */
export async function readMany(
  folder: string,
  ids: readonly string[],
): Promise<Map<string, unknown>> {
  const there = new Set(await namesKept(folder));
  const wanted = ids.filter((id) => there.has(`${id}.json`));
  const { inParallel } = await import("@/lib/offline/offline");
  const read = await inParallel(wanted, 12, async (id) => {
    const v = await readKept(`${folder}/${id}.json`).catch(() => null);
    return [id, v] as const;
  });
  return new Map(read.filter(([, v]) => v !== null));
}

/**
 * Takes a document as a lock: made only when it is not there, so of two at once one gets it. One
 * whose time is over is taken away first. The holder writes a later time while it works.
 */
export async function claim(path: string, until: number, now = Date.now()): Promise<boolean> {
  const bucket = (await storage()).from(BUCKET);
  const put = async () => {
    const { error } = await bucket.upload(path, new Blob([JSON.stringify({ until })]), {
      contentType: "application/json",
      upsert: false,
      cacheControl: "0",
    });
    return !error;
  };
  if (await put()) return true;
  const held = (await readKept(path).catch(() => ({ until: Infinity }))) as {
    until?: number;
  } | null;
  if (held && (held.until ?? 0) > now) return false;
  await bucket.remove([path]);
  return put();
}
