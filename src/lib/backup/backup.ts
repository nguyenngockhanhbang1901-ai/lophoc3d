// "Sao lưu": what a full copy of the site's data is made of and how it is cut into .zip files the
// teacher's own device can take. Pure, so that it can be tested; nothing here reads the site.

/** Every table of the database and the columns that tell its rows apart (the order they are read in). */
export const TABLES = {
  classroom_teams: ["id"],
  classrooms: ["id"],
  exam_answer_events: ["id"],
  exam_answers: ["attempt_id", "item_index"],
  exam_assignments: ["id"],
  exam_attempts: ["id"],
  exam_banks: ["id"],
  exam_classes: ["id"],
  exam_connection_events: ["id"],
  exam_device_bindings: ["id"],
  exam_device_logs: ["id"],
  exam_device_settings: ["id"],
  exam_devices: ["id"],
  exam_lesson_assignments: ["id"],
  exam_lesson_views: ["lesson_assignment_id", "student_id"],
  exam_login_logs: ["id"],
  exam_matrices: ["id"],
  exam_notifications: ["id"],
  exam_paper_sheets: ["id"],
  exam_questions: ["id"],
  exam_retake_grants: ["id"],
  exam_student_sessions: ["token_hash"],
  exam_students: ["id"],
  exam_topics: ["id"],
  exam_violations: ["id"],
  gb_bonus: ["book_id", "student_id"],
  gb_bonus_log: ["id"],
  gb_books: ["id"],
  gb_scores: ["book_id", "student_id", "column_key"],
  gb_subscores: ["book_id", "student_id", "column_key", "slot"],
  hr_absences: ["id"],
  hr_attendance_days: ["class_id", "day", "session"],
  hr_behavior_events: ["id"],
  hr_class_settings: ["class_id"],
  hr_evaluations: ["class_id", "student_id", "term"],
  hr_guardians: ["id"],
  hr_incidents: ["id"],
  hr_parent_contacts: ["id"],
  hr_student_profiles: ["student_id"],
  hr_weekly_results: ["class_id", "student_id", "week_start"],
  hw_assignments: ["id"],
  hw_photos: ["id"],
  hw_submissions: ["id"],
  hw_targets: ["assignment_id", "student_id"],
  lesson111_students: ["id"],
  lesson_ai_prepared: ["owner_id", "question_key"],
  lesson_ai_solutions: ["id"],
  lessons: ["id"],
  offline_test_papers: ["id"],
  offline_tests: ["id"],
  slide_game_photos: ["id"],
  slide_game_players: ["id"],
  slide_game_runs: ["id"],
} as const satisfies Record<string, readonly string[]>;

export type TableName = keyof typeof TABLES;
export const TABLE_NAMES = Object.keys(TABLES) as [TableName, ...TableName[]];

/** Every store of files, what it holds, and the word for it in a file name. */
export const BUCKETS = {
  "homework-photos": { label: "Ảnh bài tập về nhà", slug: "anh-bai-tap" },
  "offline-tests": { label: "Bài kiểm tra đã trả", slug: "bai-kiem-tra" },
  "hand-marking": { label: "Bài chấm viết tay", slug: "cham-viet-tay" },
  "exam-paper-scans": { label: "Phiếu thi đã quét", slug: "phieu-quet" },
  "lesson-media": { label: "Ảnh trong bài giảng", slug: "tep-khac" },
  "board-lessons": { label: "Bảng viết", slug: "tep-khac" },
  "lesson-versions": { label: "Bản cũ của bài giảng", slug: "tep-khac" },
  "teacher-avatars": { label: "Ảnh đại diện", slug: "tep-khac" },
  "app-data": { label: "Cài đặt và kết quả chấm", slug: "tep-khac" },
} as const;

export type BucketName = keyof typeof BUCKETS;
export const BUCKET_NAMES = Object.keys(BUCKETS) as [BucketName, ...BucketName[]];

export interface StoredFile {
  bucket: BucketName;
  path: string;
  size: number;
  /** when it was last written, as the server says it */
  at: string;
}

export interface Part {
  /** the same files of the same sizes give the same key, so a part taken before is recognised */
  key: string;
  label: string;
  slug: string;
  files: StoredFile[];
  bytes: number;
}

/** What one .zip holds at most: small enough for the memory of a phone. */
export const PART_BYTES = 60 * 1024 * 1024;

/** FNV-1a, only to tell parts apart. */
function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/**
 * Cuts the files into parts. Oldest first within a kind: new photos only change the last part, so
 * the next copy takes only what is new.
 */
export function planParts(files: readonly StoredFile[], max = PART_BYTES): Part[] {
  const kinds = new Map<string, StoredFile[]>();
  for (const b of BUCKET_NAMES) {
    const own = files
      .filter((f) => f.bucket === b)
      .sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : x.path < y.path ? -1 : 1));
    if (own.length) kinds.set(BUCKETS[b].slug, [...(kinds.get(BUCKETS[b].slug) ?? []), ...own]);
  }
  const parts: Part[] = [];
  for (const [slug, own] of kinds) {
    const cuts: StoredFile[][] = [[]];
    let bytes = 0;
    for (const f of own) {
      if (bytes && bytes + f.size > max) {
        cuts.push([]);
        bytes = 0;
      }
      cuts[cuts.length - 1]!.push(f);
      bytes += f.size;
    }
    const name = slug === "tep-khac" ? "Tệp khác" : BUCKETS[own[0]!.bucket].label;
    cuts.forEach((cut, i) =>
      parts.push({
        key: `${slug}-${cut.length}-${shortHash(cut.map((f) => `${f.path}|${f.size}|${f.at}`).join("\n"))}`,
        label: cuts.length > 1 ? `${name} (${i + 1}/${cuts.length})` : name,
        slug: cuts.length > 1 ? `${slug}-${i + 1}` : slug,
        files: cut,
        bytes: cut.reduce((n, f) => n + f.size, 0),
      }),
    );
  }
  return parts;
}

/** Where a file stands inside the .zip. */
export const placeOf = (f: Pick<StoredFile, "bucket" | "path">) => `tep/${f.bucket}/${f.path}`;
export const tablePlace = (t: string) => `du-lieu/${t}.json`;

/** "412 MB", "3,4 MB", "12 KB". */
export function sizeText(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${Math.round(mb).toLocaleString("vi-VN")} MB`;
  if (mb >= 0.1) return `${mb.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

const u16 = (b: DataView, at: number) => b.getUint16(at, true);
const u32 = (b: DataView, at: number) => b.getUint32(at, true);
const BROKEN = "Tệp này bị hỏng hoặc chưa tải xong";

interface ZipEntry {
  size: number;
  packed: number;
  /** 0 as it is, 8 deflated */
  method: number;
  at: number;
}

/**
 * What a .zip holds, read from the list at its end only: a part of 60 MB is looked through without
 * opening it. A download that was cut off has no such list.
 */
export async function entriesInZip(file: Blob): Promise<Map<string, ZipEntry>> {
  const tailFrom = Math.max(0, file.size - 65_557);
  const tail = new DataView(await file.slice(tailFrom).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && u32(tail, end) !== 0x06054b50) end--;
  if (end < 0) throw new Error(BROKEN);
  const count = u16(tail, end + 10);
  const length = u32(tail, end + 12);
  const from = u32(tail, end + 16);
  if (from + length > file.size) throw new Error(BROKEN);
  const list = new DataView(await file.slice(from, from + length).arrayBuffer());
  const out = new Map<string, ZipEntry>();
  const text = new TextDecoder();
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > list.byteLength || u32(list, at) !== 0x02014b50) throw new Error(BROKEN);
    const nameLength = u16(list, at + 28);
    const name = new Uint8Array(list.buffer, at + 46, nameLength);
    out.set(text.decode(name), {
      size: u32(list, at + 24),
      packed: u32(list, at + 20),
      method: u16(list, at + 10),
      at: u32(list, at + 42),
    });
    at += 46 + nameLength + u16(list, at + 30) + u16(list, at + 32);
  }
  return out;
}

export async function namesInZip(file: Blob): Promise<Map<string, number>> {
  return new Map([...(await entriesInZip(file))].map(([name, e]) => [name, e.size]));
}

/** One file out of a .zip; only its own bytes are read. */
export async function readEntry(file: Blob, e: ZipEntry): Promise<Uint8Array> {
  const head = new DataView(await file.slice(e.at, e.at + 30).arrayBuffer());
  if (head.byteLength < 30 || u32(head, 0) !== 0x04034b50) throw new Error(BROKEN);
  const from = e.at + 30 + u16(head, 26) + u16(head, 28);
  const packed = new Uint8Array(await file.slice(from, from + e.packed).arrayBuffer());
  const { inflateSync } = await import("fflate");
  const bytes = e.method === 0 ? packed : inflateSync(packed, { out: new Uint8Array(e.size) });
  if (bytes.byteLength !== e.size) throw new Error(BROKEN);
  return bytes;
}

export interface CheckResult {
  files: number;
  tables: number;
  missing: string[];
}

/** What the .zip files the teacher kept hold, against what the site holds now. */
export function compareCopy(
  site: readonly StoredFile[],
  kept: ReadonlyMap<string, number>,
): CheckResult {
  const missing: string[] = [];
  let files = 0;
  let tables = 0;
  for (const t of TABLE_NAMES) {
    if (kept.has(tablePlace(t))) tables++;
    else missing.push(tablePlace(t));
  }
  for (const f of site) {
    if (kept.get(placeOf(f)) === f.size) files++;
    else missing.push(placeOf(f));
  }
  return { files, tables, missing };
}

export const READ_ME = `BẢN SAO LƯU WEB LỚP HỌC SỐ

- du-lieu/<tên bảng>.json: toàn bộ các dòng của từng bảng trong cơ sở dữ liệu.
- tep/<tên kho>/...: ảnh và tệp, giữ nguyên đường dẫn như trên web.
- ke-khai.json: số dòng từng bảng, số tệp từng kho lúc sao lưu.

Bản sao lưu có tên, điểm và ảnh bài làm của học sinh. Hãy cất ở nơi riêng tư, đặt mật khẩu,
không gửi lên mạng công khai.

Tài khoản đăng nhập của giáo viên không có ở đây: nó nằm trong tệp Export data của Lovable.
`;
