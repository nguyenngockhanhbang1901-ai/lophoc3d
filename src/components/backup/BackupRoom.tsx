// "Sao lưu": the teacher takes everything the site holds to their own device, in .zip parts, and
// checks afterwards that the kept parts hold every file. Only reads; nothing on the site changes.
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Download, KeyRound, Loader2, SearchCheck, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  compareCopy,
  namesInZip,
  planParts,
  sizeText,
  TABLE_NAMES,
  type CheckResult,
  type Part,
  type StoredFile,
} from "@/lib/backup/backup";
import { listClassStudents, listExamClasses } from "@/lib/exam/classes.functions";
import { downloadClassList } from "@/lib/exam/files";
import {
  listSite,
  rememberPart,
  StoppedError,
  takeDatabase,
  takenParts,
  takePart,
  type Job,
} from "./take";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const DATABASE = "co-so-du-lieu";
const two = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const dayOf = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

interface Plan {
  site: StoredFile[];
  parts: Part[];
}

export function BackupRoom() {
  const loadClasses = useServerFn(listExamClasses);
  const loadStudents = useServerFn(listClassStudents);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [taken, setTaken] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [lost, setLost] = useState<Record<string, number>>({});
  const [check, setCheck] = useState<(CheckResult & { broken: string[] }) | null>(null);
  const stop = useRef(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => setTaken(takenParts()), []);

  // leaving in the middle would lose the part being put together
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  const job: Job = { stopped: () => stop.current, onStatus: setStatus };

  /** One thing at a time; the screen is kept awake, for a phone stops the work when it sleeps. */
  async function run(what: string, work: () => Promise<void>) {
    if (busy) return;
    stop.current = false;
    setBusy(what);
    setError("");
    setNote("");
    setStatus("");
    let awake: { release: () => Promise<void> } | undefined;
    try {
      awake = await navigator.wakeLock?.request("screen").catch(() => undefined);
      await work();
    } catch (e) {
      if (e instanceof StoppedError) setNote("Đã dừng. Các gói đã tải xong vẫn được tính.");
      else setError(message(e));
    } finally {
      void awake?.release().catch(() => undefined);
      setBusy(null);
      setStatus("");
    }
  }

  async function makePlan(): Promise<Plan> {
    setStatus("Đang đếm tệp trên web…");
    const site = await listSite(job);
    const made = { site, parts: planParts(site) };
    setPlan(made);
    return made;
  }

  const numberOf = (i: number) => two(i + 2);
  async function takeOne(p: Plan, i: number) {
    const part = p.parts[i]!;
    const gone = await takePart(part, `saoluu-${today()}-${numberOf(i)}-${part.slug}.zip`, job);
    setLost((had) => ({ ...had, [part.key]: gone.length }));
    if (!gone.length) setTaken(rememberPart(part.key));
  }
  async function takeData(p: Plan) {
    await takeDatabase(`saoluu-${today()}-01-${DATABASE}.zip`, p.site, p.parts, job);
    setTaken(rememberPart(DATABASE));
  }

  const takeAll = (everything: boolean) =>
    run("all", async () => {
      const p = await makePlan();
      const had = takenParts();
      await takeData(p);
      let n = 1;
      for (const [i, part] of p.parts.entries()) {
        if (!everything && had[part.key]) continue;
        // the browser needs a moment to put the last download away
        await new Promise((r) => setTimeout(r, 1500));
        if (stop.current) throw new StoppedError("Đã dừng");
        await takeOne(p, i);
        n++;
      }
      setNote(
        `Đã tải ${n} gói vào thư mục Tải xuống. Hãy làm tiếp bước 2 để chắc chắn không thiếu tệp nào.`,
      );
    });

  const checkCopy = (chosen: File[]) =>
    run("check", async () => {
      const broken: string[] = [];
      const kept = new Map<string, number>();
      for (const [i, f] of chosen.entries()) {
        setStatus(`Đang đọc gói ${i + 1}/${chosen.length}…`);
        try {
          for (const [name, size] of await namesInZip(f)) kept.set(name, size);
        } catch {
          broken.push(f.name);
        }
      }
      const p = await makePlan();
      setCheck({ ...compareCopy(p.site, kept), broken });
    });

  const takePasswords = () =>
    run("passwords", async () => {
      const classes = await loadClasses();
      let n = 0;
      for (const c of classes) {
        setStatus(`Mật khẩu lớp ${c.name}…`);
        const students = await loadStudents({ data: { classId: c.id } });
        if (!students.length) continue;
        await downloadClassList(c.name, students);
        n++;
        await new Promise((r) => setTimeout(r, 800));
      }
      setNote(`Đã tải danh sách mật khẩu của ${n} lớp (tệp Excel).`);
    });

  const total = useMemo(() => plan?.parts.reduce((n, p) => n + p.bytes, 0) ?? 0, [plan]);
  const ready = plan ? plan.parts.filter((p) => taken[p.key]).length : 0;
  const good = check && !check.missing.length && !check.broken.length;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Sao lưu</h1>
        <p className="text-muted-foreground">
          Tải toàn bộ dữ liệu của web về máy của bạn: cơ sở dữ liệu, ảnh bài làm, bài kiểm tra, bài
          giảng. Trang này chỉ đọc, không thay đổi gì trên web.
        </p>
      </header>

      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">Bước 1 · Tải về máy</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Làm lúc không có học sinh nào đang thi hoặc nộp bài, và dùng Wi-Fi.</li>
          <li>Giữ trang này mở đến khi xong. Nếu trình duyệt hỏi tải nhiều tệp, chọn Cho phép.</li>
          <li>Lần sau chỉ tải cơ sở dữ liệu và các gói có tệp mới.</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void takeAll(false)} disabled={!!busy}>
            {busy === "all" ? <Loader2 className="animate-spin" /> : <Download />}
            {ready ? "Tải phần còn lại" : "Tải tất cả về máy"}
          </Button>
          {!!ready && (
            <Button variant="outline" onClick={() => void takeAll(true)} disabled={!!busy}>
              Tải lại từ đầu
            </Button>
          )}
          {!plan && (
            <Button
              variant="outline"
              onClick={() => void run("plan", async () => void (await makePlan()))}
              disabled={!!busy}
            >
              {busy === "plan" && <Loader2 className="animate-spin" />}
              Xem trước các gói
            </Button>
          )}
          {busy && (
            <Button variant="outline" onClick={() => (stop.current = true)}>
              <Square />
              Dừng
            </Button>
          )}
        </div>
        <div aria-live="polite" className="space-y-1 text-sm">
          {status && <p>{status}</p>}
          {note && <p className="font-medium">{note}</p>}
          {error && <p className="text-destructive">{error}</p>}
        </div>
        {plan && (
          <div className="space-y-2">
            <p className="text-sm">
              {plan.site.length.toLocaleString("vi-VN")} tệp, {sizeText(total)}, chia thành{" "}
              {plan.parts.length} gói, cộng 1 gói cơ sở dữ liệu. Đã tải {ready}/{plan.parts.length}{" "}
              gói ảnh và tệp.
            </p>
            <Progress value={plan.parts.length ? (ready / plan.parts.length) * 100 : 0} />
            <ul className="divide-y rounded-md border text-sm">
              <PartRow
                name={`01 · Cơ sở dữ liệu (${TABLE_NAMES.length} bảng)`}
                at={taken[DATABASE]}
                busy={!!busy}
                onTake={() => void run("one", () => takeData(plan))}
              />
              {plan.parts.map((p, i) => (
                <PartRow
                  key={p.key}
                  name={`${numberOf(i)} · ${p.label}`}
                  detail={`${p.files.length} tệp, ${sizeText(p.bytes)}`}
                  at={taken[p.key]}
                  lost={lost[p.key]}
                  busy={!!busy}
                  onTake={() => void run("one", () => takeOne(plan, i))}
                />
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">Bước 2 · Kiểm tra đã đủ chưa</h2>
        <p className="text-sm text-muted-foreground">
          Chọn tất cả các gói saoluu-….zip vừa tải (trên điện thoại: chạm giữ để chọn nhiều tệp).
          Web so với dữ liệu đang có và báo tệp nào thiếu. Các gói không bị gửi lên mạng.
        </p>
        <input
          ref={picker}
          type="file"
          accept=".zip,application/zip"
          multiple
          className="hidden"
          aria-label="Chọn các gói đã tải"
          onChange={(e) => {
            const chosen = [...(e.target.files ?? [])];
            e.target.value = "";
            if (chosen.length) void checkCopy(chosen);
          }}
        />
        <Button variant="outline" disabled={!!busy} onClick={() => picker.current?.click()}>
          {busy === "check" ? <Loader2 className="animate-spin" /> : <SearchCheck />}
          Chọn các gói để kiểm tra
        </Button>
        {check && (
          <div className="space-y-1 text-sm" role="status">
            {good ? (
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="size-4" />
                Bản sao lưu đủ.
              </p>
            ) : (
              <p className="font-medium text-destructive">Bản sao lưu chưa đủ.</p>
            )}
            <p>
              Có {check.tables}/{TABLE_NAMES.length} bảng và {check.files.toLocaleString("vi-VN")}/
              {plan?.site.length.toLocaleString("vi-VN") ?? "?"} tệp.
            </p>
            {!!check.broken.length && (
              <p>Gói hỏng hoặc chưa tải xong: {check.broken.join(", ")}. Hãy tải lại gói này.</p>
            )}
            {!!check.missing.length && (
              <details>
                <summary className="cursor-pointer">
                  Còn thiếu {check.missing.length.toLocaleString("vi-VN")} mục
                </summary>
                <ul className="mt-1 max-h-60 overflow-auto break-all text-xs text-muted-foreground">
                  {check.missing.slice(0, 200).map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">Mật khẩu học sinh</h2>
        <p className="text-sm text-muted-foreground">
          Trong gói cơ sở dữ liệu, mật khẩu để bạn xem lại đang được khóa và chỉ web này mở được.
          Nếu sẽ chuyển web, hãy tải thêm danh sách này. Mỗi lớp một tệp Excel có mật khẩu đọc được,
          nên cất thật kín.
        </p>
        <Button variant="outline" disabled={!!busy} onClick={() => void takePasswords()}>
          {busy === "passwords" ? <Loader2 className="animate-spin" /> : <KeyRound />}
          Tải danh sách mật khẩu
        </Button>
      </section>

      <p className="text-sm text-muted-foreground">
        Các gói có tên, điểm và ảnh bài làm của học sinh. Hãy chép sang máy tính hoặc USB, đặt mật
        khẩu, và không đưa lên nơi công khai.
      </p>
    </div>
  );
}

function PartRow({
  name,
  detail,
  at,
  lost,
  busy,
  onTake,
}: {
  name: string;
  detail?: string;
  at?: string | undefined;
  lost?: number | undefined;
  busy: boolean;
  onTake: () => void;
}) {
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{name}</p>
        <p className="text-xs text-muted-foreground">
          {[detail, at && `đã tải ${dayOf(at)}`].filter(Boolean).join(" · ")}
        </p>
        {!!lost && (
          <p className="text-xs text-destructive">{lost} tệp chưa tải được, bấm Tải lại</p>
        )}
      </div>
      <Button size="sm" variant={at ? "ghost" : "outline"} disabled={busy} onClick={onTake}>
        {at || lost ? "Tải lại" : "Tải"}
      </Button>
    </li>
  );
}
