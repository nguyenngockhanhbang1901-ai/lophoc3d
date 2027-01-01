// Browser only: takes the site's data to this device. Files come straight from the store; each part
// is put together as a .zip in memory (the photos are packed already, so they are not squeezed
// again) and handed to the browser as one download.
import type { Zip as ZipType } from "fflate";
import {
  BUCKET_NAMES,
  placeOf,
  READ_ME,
  TABLE_NAMES,
  tablePlace,
  type BucketName,
  type Part,
  type StoredFile,
} from "@/lib/backup/backup";
import { backupFolders, backupLinks, backupList, backupRows } from "@/lib/backup/backup.functions";
import { inParallel } from "@/lib/offline/offline";

export class StoppedError extends Error {}
export interface Job {
  stopped: () => boolean;
  onStatus: (s: string) => void;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Asks again after a moment when the line or the server falters; what is refused stays refused. */
export async function again<T>(job: Job, fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let n = 1; ; n++) {
    if (job.stopped()) throw new StoppedError("Đã dừng");
    try {
      return await fn();
    } catch (e) {
      if (n >= tries || e instanceof StoppedError) throw e;
      await wait(1500 * n);
    }
  }
}

async function filesOf(bucket: BucketName, job: Job): Promise<StoredFile[]> {
  const out: StoredFile[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await again(job, () =>
      backupList({ data: { bucket, ...(cursor ? { cursor } : {}) } }),
    );
    if (!page.flat) break;
    out.push(...page.files);
    if (!page.next) return out;
    cursor = page.next;
  }
  // folder by folder
  const found: StoredFile[] = [];
  let todo = [""];
  while (todo.length) {
    const groups: string[][] = [];
    for (let i = 0; i < todo.length; i += 20) groups.push(todo.slice(i, i + 20));
    const got = await inParallel(groups, 3, (folders) =>
      again(job, () => backupFolders({ data: { bucket, folders } })),
    );
    todo = got.flatMap((g) => g.folders);
    found.push(...got.flatMap((g) => g.files));
    job.onStatus(`Đang đếm tệp: ${found.length}…`);
  }
  return found;
}

/** Every file the site holds. */
export async function listSite(job: Job): Promise<StoredFile[]> {
  const all = await inParallel(BUCKET_NAMES, 3, (b) => filesOf(b, job));
  return all.flat();
}

/** A .zip that grows in memory piece by piece, so nothing is held twice. */
async function newZip() {
  const { Zip, ZipDeflate } = await import("fflate");
  const pieces: BlobPart[] = [];
  let failed: Error | null = null;
  const zip: ZipType = new Zip((e, chunk) => {
    if (e) failed = e;
    else pieces.push(chunk as unknown as BlobPart);
  });
  return {
    add(name: string, bytes: Uint8Array, squeeze: boolean) {
      // level 0 still counts as "deflated": many phones cannot open streamed entries that are not
      const entry = new ZipDeflate(name, { level: squeeze ? 6 : 0 });
      zip.add(entry);
      entry.push(bytes, true);
      if (failed) throw failed;
    },
    done(): Blob {
      zip.end();
      if (failed) throw failed;
      return new Blob(pieces, { type: "application/zip" });
    },
  };
}

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10 * 60_000);
}

const text = (s: string) => new TextEncoder().encode(s);

/** All rows of a table as JSON text, and how many; asks again when rows came or went meanwhile. */
async function tableText(table: (typeof TABLE_NAMES)[number], job: Job) {
  for (let n = 1; ; n++) {
    const pages: string[] = [];
    let rows = 0;
    let total = 0;
    do {
      const from = rows;
      const page = await again(job, () => backupRows({ data: { table, from } }));
      if (page.json) pages.push(page.json);
      rows += page.rows;
      total = page.total ?? rows;
      if (!page.rows) break;
    } while (rows < total);
    if (rows === total) return { json: `[${pages.join(",\n")}]`, rows };
    if (n >= 3) throw new Error("Dữ liệu đang thay đổi liên tục, hãy sao lưu lúc không ai làm bài");
  }
}

/** The whole database as JSON, one file a table, with a list of what this copy holds. */
export async function takeDatabase(
  name: string,
  site: readonly StoredFile[],
  parts: readonly Part[],
  job: Job,
): Promise<number> {
  const zip = await newZip();
  const counts: Record<string, number> = {};
  for (const [i, t] of TABLE_NAMES.entries()) {
    job.onStatus(`Cơ sở dữ liệu: bảng ${i + 1}/${TABLE_NAMES.length}…`);
    const { json, rows } = await tableText(t, job);
    counts[t] = rows;
    zip.add(tablePlace(t), text(json), true);
  }
  const stores = Object.fromEntries(
    BUCKET_NAMES.map((b) => {
      const own = site.filter((f) => f.bucket === b);
      return [b, { files: own.length, bytes: own.reduce((n, f) => n + f.size, 0) }];
    }),
  );
  const made = {
    at: new Date().toISOString(),
    tables: counts,
    stores,
    parts: parts.map((p) => ({ label: p.label, files: p.files.length, bytes: p.bytes })),
  };
  zip.add("ke-khai.json", text(JSON.stringify(made, null, 2)), true);
  zip.add("DOC-TRUOC.txt", text(READ_ME), true);
  save(zip.done(), name);
  return Object.values(counts).reduce((n, c) => n + c, 0);
}

const LINKS = 50;
const AT_ONCE = 5;

/** One part of the files as a .zip; the files that could not be taken whole, if any. */
export async function takePart(part: Part, name: string, job: Job): Promise<StoredFile[]> {
  const zip = await newZip();
  const lost: StoredFile[] = [];
  let done = 0;
  const groups: StoredFile[][] = [];
  for (const f of part.files) {
    const last = groups[groups.length - 1];
    if (last && last.length < LINKS && last[0]!.bucket === f.bucket) last.push(f);
    else groups.push([f]);
  }
  for (const group of groups) {
    const bucket = group[0]!.bucket;
    const links = await again(job, () =>
      backupLinks({ data: { bucket, paths: group.map((f) => f.path) } }),
    );
    await inParallel(group, AT_ONCE, async (f, i) => {
      const url = links[i];
      try {
        if (!url) throw new Error("Không còn tệp này");
        const bytes = await again(job, async () => {
          const r = await fetch(url, { cache: "no-store" });
          if (!r.ok) throw new Error(`Lỗi ${r.status}`);
          const b = new Uint8Array(await r.arrayBuffer());
          if (b.byteLength !== f.size) throw new Error("Tệp tải về chưa đủ");
          return b;
        });
        zip.add(placeOf(f), bytes, false);
      } catch (e) {
        if (e instanceof StoppedError) throw e;
        lost.push(f);
      }
      done++;
      job.onStatus(`${part.label}: ${done}/${part.files.length} tệp`);
    });
  }
  if (lost.length === part.files.length) throw new Error("Chưa tải được tệp nào của gói này");
  save(zip.done(), name);
  return lost;
}

// Which parts this browser has taken, and when. Only a help: the check reads the .zip files.
const TAKEN = "sao-luu-da-tai";
export function takenParts(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(TAKEN) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
export function rememberPart(key: string): Record<string, string> {
  const all = { ...takenParts(), [key]: new Date().toISOString() };
  try {
    localStorage.setItem(TAKEN, JSON.stringify(all));
  } catch {
    /* a full or closed store: the part is only asked for again */
  }
  return all;
}
