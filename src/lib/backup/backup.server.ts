// "Sao lưu" on the server: only reads. The lists of files, the rows of the tables and short-lived
// links to files; the files themselves go straight from the store to the teacher's device.
import { examDb } from "@/lib/exam/db.server";
import { TABLES, type BucketName, type StoredFile, type TableName } from "./backup";

const LINK_SECONDS = 3600;
const BUSY = "Máy chủ đang bận, chưa đọc được dữ liệu";
export const ROWS = 500;

interface Listed {
  name: string;
  key?: string;
  id: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  metadata?: { size?: number } | null;
}

async function bucketOf(name: BucketName) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin.storage.from(name);
}

const noBucket = (e: unknown) =>
  /bucket.*not.?found|not.?found.*bucket/i.test((e as { message?: string } | null)?.message ?? "");

const fileOf = (bucket: BucketName, path: string, f: Listed): StoredFile => ({
  bucket,
  path,
  size: Number(f.metadata?.size ?? 0),
  at: f.updated_at ?? f.created_at ?? "",
});

/** One page of all files of a store, folders and all. `flat: false` when the store cannot do that. */
export async function listFlat(bucket: BucketName, cursor?: string) {
  const { data, error } = await (
    await bucketOf(bucket)
  ).listV2({ prefix: "", limit: 1000, with_delimiter: false, ...(cursor ? { cursor } : {}) });
  if (error) {
    // a store is only made when something is first put in it
    if (noBucket(error)) return { flat: true as const, files: [], next: null };
    return { flat: false as const, files: [], next: null };
  }
  const files = (data.objects as Listed[])
    .filter((f) => f.metadata)
    .map((f) => fileOf(bucket, f.key ?? f.name, f));
  const next = data.hasNext ? (data.nextCursor ?? null) : null;
  // more to come without saying from where: counting on it would leave files out
  if (data.hasNext && !next) return { flat: false as const, files: [], next: null };
  return { flat: true as const, files, next };
}

/** The slow way: what stands directly in these folders. */
export async function listFolders(bucket: BucketName, folders: string[]) {
  const b = await bucketOf(bucket);
  const files: StoredFile[] = [];
  const inside: string[] = [];
  await Promise.all(
    folders.map(async (folder) => {
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await b.list(folder, {
          limit: 1000,
          offset,
          sortBy: { column: "name", order: "asc" },
        });
        if (error) {
          if (noBucket(error)) return;
          throw new Error(BUSY);
        }
        for (const f of data as unknown as Listed[]) {
          const path = folder ? `${folder}/${f.name}` : f.name;
          if (f.id === null) inside.push(path);
          else if (f.metadata) files.push(fileOf(bucket, path, f));
        }
        if (data.length < 1000) return;
      }
    }),
  );
  return { files, folders: inside };
}

/** Links that work for an hour, in the order asked; null where there is no such file any more. */
export async function linksTo(bucket: BucketName, paths: string[]): Promise<(string | null)[]> {
  const { data, error } = await (await bucketOf(bucket)).createSignedUrls(paths, LINK_SECONDS);
  if (error) throw new Error(BUSY);
  const byPath = new Map((data ?? []).map((r) => [r.path, r.error ? null : r.signedUrl]));
  return paths.map((p) => byPath.get(p) ?? null);
}

/** Some rows of a table as JSON text; `total` is how many the table has. */
export async function readRows(table: TableName, from: number) {
  const ordered = (TABLES[table] as readonly string[]).reduce(
    (q, c) => q.order(c),
    examDb().from(table).select("*", { count: "exact" }),
  );
  const { data, error, count } = await ordered.range(from, from + ROWS - 1);
  if (error || !data) throw new Error(BUSY);
  return {
    // the rows without the brackets, so that pages can be put one after another
    json: JSON.stringify(data).slice(1, -1),
    rows: data.length,
    total: count ?? null,
  };
}
