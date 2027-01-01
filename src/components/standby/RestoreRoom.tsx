// "Nạp bản sao lưu" on the standby site: the teacher picks the files "Sao lưu" gave them; the
// database, the files and the passwords go back in turn. Can be done again with a newer copy.
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Square, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StoppedError, type Job } from "@/components/backup/take";
import {
  openChosen,
  ownerInCopy,
  putDatabase,
  putFiles,
  putPasswordLists,
  type Chosen,
} from "./restore-copy";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function RestoreRoom({ userId }: { userId: string }) {
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const stop = useRef(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const job: Job = { stopped: () => stop.current, onStatus: setStatus };

  async function pick(files: File[]) {
    setError("");
    setDone([]);
    const got = await openChosen(files);
    if (got.broken.length)
      setError(`Không đọc được: ${got.broken.join(", ")}. Các tệp này sẽ bị bỏ qua.`);
    setChosen(got);
  }

  async function start() {
    if (!chosen || busy) return;
    stop.current = false;
    setBusy(true);
    setError("");
    setDone([]);
    const said: string[] = [];
    const say = (s: string) => {
      said.push(s);
      setDone([...said]);
    };
    let awake: { release: () => Promise<void> } | undefined;
    try {
      awake = await navigator.wakeLock?.request("screen").catch(() => undefined);
      if (chosen.database) {
        const owners = await ownerInCopy(chosen.database);
        if (owners.length && !owners.includes(userId))
          throw new Error(
            "Tài khoản đang đăng nhập không phải chủ của bản sao lưu này. Hãy tạo lại tài khoản ở trang Thiết lập với đúng gói 01.",
          );
        const n = await putDatabase(chosen.database, job);
        say(`Cơ sở dữ liệu: đủ ${n.toLocaleString("vi-VN")} dòng.`);
      }
      if (chosen.files.length) {
        const r = await putFiles(chosen.files, job);
        if (stop.current) throw new StoppedError("Đã dừng");
        say(`Ảnh và tệp: nạp ${r.sent}, đã có sẵn ${r.had}, lỗi ${r.failed.length}.`);
        if (r.failed.length)
          setError(
            `${r.failed.length} tệp chưa nạp được. Chọn lại các gói ảnh và bấm Nạp lần nữa.`,
          );
      }
      if (chosen.sheets.length)
        say(`Mật khẩu: ${await putPasswordLists(chosen.sheets, job)} học sinh.`);
    } catch (e) {
      setError(e instanceof StoppedError ? "Đã dừng giữa chừng. Hãy nạp lại cho đủ." : message(e));
    } finally {
      void awake?.release().catch(() => undefined);
      setBusy(false);
      setStatus("");
    }
  }

  const nothing = !chosen || (!chosen.database && !chosen.files.length && !chosen.sheets.length);

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Nạp bản sao lưu</h1>
        <p className="text-muted-foreground">
          Đưa bản sao lưu của web chính vào web dự phòng này. Web chính không bị ảnh hưởng.
        </p>
      </header>
      <section className="space-y-3 rounded-lg border p-4">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Chọn các gói saoluu-….zip và các tệp Excel danh sách mật khẩu.</li>
          <li>Có thể nạp nhiều lần, mỗi lần vài gói. Tệp đã có thì không gửi lại.</li>
          <li>
            Gói 01 (cơ sở dữ liệu) thay toàn bộ dữ liệu đang có trên web dự phòng bằng bản sao lưu.
          </li>
        </ul>
        <input
          ref={picker}
          type="file"
          multiple
          accept=".zip,.xlsx,application/zip"
          className="hidden"
          aria-label="Chọn bản sao lưu"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) void pick(files);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => picker.current?.click()}>
            Chọn tệp
          </Button>
          <Button disabled={busy || nothing} onClick={() => void start()}>
            {busy ? <Loader2 className="animate-spin" /> : <Upload />}
            Nạp vào web dự phòng
          </Button>
          {busy && (
            <Button variant="outline" onClick={() => (stop.current = true)}>
              <Square />
              Dừng
            </Button>
          )}
        </div>
        {chosen && (
          <p className="text-sm">
            Đã chọn: {chosen.database ? "gói cơ sở dữ liệu" : "không có gói cơ sở dữ liệu"},{" "}
            {chosen.files.length} gói ảnh và tệp, {chosen.sheets.length} danh sách mật khẩu.
          </p>
        )}
        <div aria-live="polite" className="space-y-1 text-sm">
          {status && <p>{status}</p>}
          {done.map((d) => (
            <p key={d} className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-4" />
              {d}
            </p>
          ))}
          {error && <p className="text-destructive">{error}</p>}
        </div>
      </section>
      <p className="text-sm text-muted-foreground">
        Không nạp: thiết bị đã gắn và phiên đăng nhập của học sinh, thông báo trên điện thoại, khóa
        Gemini, mật khẩu mặc định của lớp. Những thứ này phải đặt lại trên web dự phòng.
      </p>
    </div>
  );
}
