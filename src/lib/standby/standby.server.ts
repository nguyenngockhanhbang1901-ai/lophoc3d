// The standby site's own server work: making the teacher's account the first time, and putting a
// copy made by "Sao lưu" back. Refuses to run anywhere but on the standby site.
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { BucketName, TableName } from "@/lib/backup/backup";
import { examDb, passwordKey } from "@/lib/exam/db.server";
import { encryptSecret } from "@/lib/exam/secrets";
import { isOwnerEmail, NOT_OWNER_MESSAGE, OWNER_EMAILS } from "@/lib/site-owner";
import { LEFT_OUT, RESTORE_ORDER, type PasswordRow } from "./restore";
import { isStandby, NOT_STANDBY } from "./standby";

/** Built as the standby site, and with a database that is not Lovable's. */
export function assertStandby(): void {
  const url = process.env["SUPABASE_URL"] ?? "";
  if (!isStandby() || !url || /lovable|cidbjmatavkwjeiaoxzy/i.test(url))
    throw new Error(NOT_STANDBY);
}

const BUCKET_OPTIONS = {
  "lesson-media": { public: true },
  "teacher-avatars": { public: true },
} as Partial<Record<BucketName, { public: boolean }>>;

async function sameText(a: string, b: string): Promise<boolean> {
  const hash = async (t: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

async function accountOf(email: string): Promise<User | null> {
  for (let page = 1; ; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error("Chưa đọc được danh sách tài khoản, hãy thử lại");
    const had = data.users.find((u) => u.email?.toLowerCase() === email);
    if (had) return had;
    if (data.users.length < 1000) return null;
  }
}

/**
 * The teacher's account, once: with the same id as on the live site, so that everything in the copy
 * belongs to it. Only with the code the teacher put in the host's settings, never to change one.
 */
export async function makeTeacher(d: {
  code: string;
  email: string;
  password: string;
  /** whose data the copy holds: the main teacher first, then the site's other teacher account */
  ids: string[];
}): Promise<void> {
  assertStandby();
  const code = process.env["MA_THIET_LAP"] ?? "";
  if (code.length < 10)
    throw new Error("Chưa đặt MA_THIET_LAP (ít nhất 10 ký tự) trong Environment Variables.");
  if (!(await sameText(code, d.code))) {
    await new Promise((r) => setTimeout(r, 1500));
    throw new Error("Mã thiết lập không đúng.");
  }
  const email = d.email.trim().toLowerCase();
  if (!isOwnerEmail(email)) throw new Error(NOT_OWNER_MESSAGE);
  const had = await accountOf(email);
  if (had?.email_confirmed_at)
    throw new Error("Tài khoản này đã có. Hãy đăng nhập, hoặc dùng Quên mật khẩu.");
  // somebody typed this email at the sign-up form without being able to confirm it
  if (had) await supabaseAdmin.auth.admin.deleteUser(had.id);
  const [id, second] = d.ids;
  const { error } = await supabaseAdmin.auth.admin.createUser({
    ...(id ? { id } : {}),
    email,
    password: d.password,
    email_confirm: true,
  });
  if (error) throw new Error(`Chưa tạo được tài khoản: ${error.message}`);
  // rows of the other account can only be put back when that account is there; nobody is told its
  // password, "Quên mật khẩu" gives it one
  const other = OWNER_EMAILS.find((e) => e !== email);
  if (second && other && !(await accountOf(other))) {
    const made = await supabaseAdmin.auth.admin.createUser({
      id: second,
      email: other,
      password: `${crypto.randomUUID()}${crypto.randomUUID()}`.slice(0, 64),
      email_confirm: true,
    });
    if (made.error) throw new Error(`Chưa tạo được tài khoản thứ hai: ${made.error.message}`);
  }
}

/** Empties the standby database; the accounts of teachers stay. */
export async function wipe(): Promise<void> {
  assertStandby();
  const { error } = await examDb().rpc("du_phong_xoa_het");
  if (error) throw new Error("Chưa dọn được dữ liệu cũ của web dự phòng, hãy thử lại");
}

export async function putRows(table: TableName, rows: unknown[]): Promise<number> {
  assertStandby();
  if (LEFT_OUT.includes(table) || !RESTORE_ORDER.includes(table))
    throw new Error("Bảng này không nạp được");
  const { data, error } = await examDb().rpc("du_phong_nap", { bang: table, dong: rows });
  if (error) throw new Error(`Bảng ${table}: ${error.message}`);
  return Number(data ?? 0);
}

/** New rows get numbers after the ones put back; then how many rows each table holds. */
export async function finish(): Promise<Record<string, number>> {
  assertStandby();
  const { data, error } = await examDb().rpc("du_phong_xong");
  if (error) throw new Error("Chưa đếm lại được dữ liệu, hãy thử lại");
  return data as Record<string, number>;
}

/** Places to put these files, good for two hours; the browser sends them straight to the store. */
export async function uploadSlots(bucket: BucketName, paths: string[]) {
  assertStandby();
  const s = supabaseAdmin.storage;
  const { error } = await s.getBucket(bucket);
  if (error) {
    const made = await s.createBucket(bucket, BUCKET_OPTIONS[bucket] ?? { public: false });
    if (made.error && !/exist/i.test(made.error.message))
      throw new Error("Chưa tạo được kho ảnh, hãy thử lại");
  }
  return Promise.all(
    paths.map(async (path) => {
      const r = await s.from(bucket).createSignedUploadUrl(path, { upsert: true });
      if (r.error) throw new Error("Chưa mở được kho ảnh, hãy thử lại");
      return r.data.token;
    }),
  );
}

/** The passwords teachers can look up, sealed again with this server's own key. */
export async function putPasswords(rows: PasswordRow[]): Promise<number> {
  assertStandby();
  const key = passwordKey();
  let n = 0;
  await Promise.all(
    rows.map(async (r) => {
      const { data, error } = await examDb()
        .from("exam_students")
        .update({ password_enc: await encryptSecret(r.password, key) })
        .eq("username", r.username)
        .select("id");
      if (error) throw new Error("Chưa lưu được mật khẩu, hãy thử lại");
      n += (data ?? []).length;
    }),
  );
  return n;
}

/** A few small questions, so that a free database is not put to sleep. */
export async function keepAwake(): Promise<boolean> {
  assertStandby();
  for (const t of ["lessons", "exam_classes", "exam_assignments"]) {
    const { error } = await examDb().from(t).select("id").limit(1);
    if (error) return false;
  }
  return true;
}
