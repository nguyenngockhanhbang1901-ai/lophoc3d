// Run on Vercel before the site is built: gives the standby site's own, empty database the same
// tables as the live one. Does nothing when they are there already, and never touches Lovable's.
import { readFile } from "node:fs/promises";

const LOVABLE = /lovable|cidbjmatavkwjeiaoxzy/i;
const say = (...a) => console.log("[web dự phòng]", ...a);
const stop = (why) => {
  console.error(`[web dự phòng] ${why}`);
  process.exit(1);
};

const address = process.env.POSTGRES_URL_NON_POOLING;
if (!address)
  stop(
    "Chưa có cơ sở dữ liệu. Trong dự án trên Vercel: Storage → Create Database → Supabase, nối vào dự án này rồi Redeploy.",
  );
for (const k of ["SUPABASE_URL", "POSTGRES_URL_NON_POOLING"])
  if (LOVABLE.test(process.env[k] ?? ""))
    stop(`${k} đang chỉ vào Lovable, dừng lại để giữ an toàn.`);

const { default: postgres } = await import("postgres");
const u = new URL(address);
// taken apart by hand: the address carries extra words the database itself does not know
const sql = postgres({
  host: u.hostname,
  port: Number(u.port || 5432),
  username: decodeURIComponent(u.username),
  password: decodeURIComponent(u.password),
  database: u.pathname.slice(1) || "postgres",
  ssl: process.env.DU_PHONG_KHONG_SSL === "1" ? false : "require",
  max: 1,
  prepare: false,
  onnotice: () => undefined,
});

try {
  const [schema, helpers] = await Promise.all(
    ["schema.sql", "ham.sql"].map((f) => readFile(new URL(f, import.meta.url), "utf8")),
  );
  const made = await sql.begin(async (tx) => {
    // two builds at once: the second waits, then finds everything there
    await tx`select pg_advisory_xact_lock(20270101)`;
    const [{ ready }] = await tx`select to_regclass('public.lessons') is not null as ready`;
    if (!ready) await tx.unsafe(schema);
    await tx.unsafe(helpers);
    return !ready;
  });
  // the web interface of the database learns of the new tables at once
  await sql`select pg_notify('pgrst', 'reload schema')`;
  const [{ n }] = await sql`select count(*)::int as n from pg_tables where schemaname = 'public'`;
  say(made ? "Đã tạo cơ sở dữ liệu trống:" : "Cơ sở dữ liệu đã có sẵn:", n, "bảng");
} catch (e) {
  stop(`Không tạo được cơ sở dữ liệu: ${e.message}`);
} finally {
  await sql.end({ timeout: 5 });
}
