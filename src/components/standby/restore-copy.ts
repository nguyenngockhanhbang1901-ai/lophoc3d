// Browser only: reads the .zip files of "Sao lưu" on this device and puts them into the standby site.
// Files go straight to the store; what is there already in the same size is not sent again.
import { BUCKETS, entriesInZip, readEntry, tablePlace, type BucketName } from "@/lib/backup/backup";
import { inLoads, ownersOf, passwordsIn, RESTORE_ORDER, uselessFile } from "@/lib/standby/restore";
import {
  standbyFinish,
  standbyPasswords,
  standbyRows,
  standbySlots,
  standbyWipe,
} from "@/lib/standby/standby.functions";
import { inParallel } from "@/lib/offline/offline";
import { again, listSite, type Job } from "@/components/backup/take";

type Entries = Awaited<ReturnType<typeof entriesInZip>>;
interface Opened {
  file: File;
  entries: Entries;
}
export interface Chosen {
  database: Opened | null;
  files: Opened[];
  sheets: File[];
  broken: string[];
}

/** Sorts what was chosen: the database, parts of files, lists of passwords, and what cannot be read. */
export async function openChosen(chosen: readonly File[]): Promise<Chosen> {
  const out: Chosen = { database: null, files: [], sheets: [], broken: [] };
  for (const file of chosen) {
    if (/\.xlsx$/i.test(file.name)) {
      out.sheets.push(file);
      continue;
    }
    try {
      const entries = await entriesInZip(file);
      if (entries.has(tablePlace("lessons"))) out.database = { file, entries };
      else if ([...entries.keys()].some((n) => n.startsWith("tep/")))
        out.files.push({ file, entries });
      else out.broken.push(file.name);
    } catch {
      out.broken.push(file.name);
    }
  }
  return out;
}

async function rowsOf(db: Opened, table: string): Promise<Record<string, unknown>[]> {
  const e = db.entries.get(tablePlace(table));
  if (!e) throw new Error(`Bản sao lưu thiếu bảng ${table}`);
  return JSON.parse(new TextDecoder().decode(await readEntry(db.file, e))) as Record<
    string,
    unknown
  >[];
}

/** The id the teacher has on the live site, from what the copy says belongs to them. */
export async function ownerInCopy(db: Opened): Promise<string[]> {
  return ownersOf([
    ...(await rowsOf(db, "exam_classes")),
    ...(await rowsOf(db, "exam_banks")),
    ...(await rowsOf(db, "lessons")),
    ...(await rowsOf(db, "classrooms")),
  ]);
}

/** Empties the standby database and puts every table back; checks the numbers afterwards. */
export async function putDatabase(db: Opened, job: Job): Promise<number> {
  // all of it is read before anything is emptied: a damaged copy changes nothing
  for (const t of RESTORE_ORDER)
    if (!db.entries.has(tablePlace(t))) throw new Error(`Bản sao lưu thiếu bảng ${t}`);
  const counts: Record<string, number> = {};
  job.onStatus("Đang dọn dữ liệu cũ của web dự phòng…");
  await again(job, () => standbyWipe());
  for (const [i, table] of RESTORE_ORDER.entries()) {
    const rows = await rowsOf(db, table);
    counts[table] = rows.length;
    for (const [n, load] of inLoads(rows).entries()) {
      job.onStatus(`Cơ sở dữ liệu: bảng ${i + 1}/${RESTORE_ORDER.length}, lượt ${n + 1}…`);
      await again(job, () => standbyRows({ data: { table, rows: load } }));
    }
  }
  const now = await again(job, () => standbyFinish());
  const wrong = RESTORE_ORDER.filter((t) => now[t] !== counts[t]);
  if (wrong.length) throw new Error(`Chưa nạp đủ các bảng: ${wrong.join(", ")}. Hãy nạp lại.`);
  return Object.values(counts).reduce((n, c) => n + c, 0);
}

const KINDS: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  json: "application/json",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
};
const kindOf = (path: string) =>
  KINDS[path.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

/** Files of the chosen parts into the store; how many were sent, were there already, and failed. */
export async function putFiles(parts: readonly Opened[], job: Job) {
  const there = new Map<string, number>();
  for (const f of await listSite(job)) there.set(`${f.bucket}/${f.path}`, f.size);
  const { supabase } = await import("@/integrations/supabase/client");
  const todo = parts.flatMap((p) =>
    [...p.entries].flatMap(([name, entry]) => {
      const [top, bucket, ...rest] = name.split("/");
      if (top !== "tep" || !bucket || !(bucket in BUCKETS) || !rest.length) return [];
      const path = rest.join("/");
      if (uselessFile(bucket, path)) return [];
      return [{ file: p.file, entry, bucket: bucket as BucketName, path }];
    }),
  );
  const need = todo.filter(
    // small notes change without changing size: always sent again
    (f) => f.bucket === "app-data" || there.get(`${f.bucket}/${f.path}`) !== f.entry.size,
  );
  let sent = 0;
  let seen = 0;
  const failed: string[] = [];
  const groups: (typeof need)[] = [];
  for (const f of need) {
    const last = groups[groups.length - 1];
    if (last && last.length < 30 && last[0]!.bucket === f.bucket) last.push(f);
    else groups.push([f]);
  }
  for (const group of groups) {
    const bucket = group[0]!.bucket;
    const tokens = await again(job, () =>
      standbySlots({ data: { bucket, paths: group.map((f) => f.path) } }),
    );
    await inParallel(group, 4, async (f, i) => {
      try {
        const bytes = await readEntry(f.file, f.entry);
        await again(job, async () => {
          const { error } = await supabase.storage
            .from(bucket)
            .uploadToSignedUrl(
              f.path,
              tokens[i]!,
              new Blob([bytes as BlobPart], { type: kindOf(f.path) }),
              { contentType: kindOf(f.path), upsert: true },
            );
          if (error) throw error;
        });
        sent++;
      } catch {
        if (job.stopped()) return;
        failed.push(`${bucket}/${f.path}`);
      }
      seen++;
      job.onStatus(`Ảnh và tệp: ${seen}/${need.length}`);
    });
    if (job.stopped()) break;
  }
  return { sent, had: todo.length - need.length, failed };
}

export async function putPasswordLists(sheets: readonly File[], job: Job): Promise<number> {
  const { readSheet } = await import("read-excel-file/browser");
  let n = 0;
  for (const s of sheets) {
    job.onStatus(`Mật khẩu: ${s.name}…`);
    const rows = passwordsIn((await readSheet(s)) as unknown[][]);
    for (let i = 0; i < rows.length; i += 100)
      n += await again(job, () => standbyPasswords({ data: { rows: rows.slice(i, i + 100) } }));
  }
  return n;
}
