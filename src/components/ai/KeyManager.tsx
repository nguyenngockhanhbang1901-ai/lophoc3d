// "Khóa API Gemini": the one place where the teacher's keys are entered, changed, put in order and
// removed. Shown in "Thông tin tài khoản", and opened from every screen that uses AI.
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { leftToday } from "@/lib/ai/gemini-free";
import { MAX_KEYS } from "@/lib/ai/keys";
import { useGeminiKeys } from "./use-keys";

const nameOf = (i: number) => (i ? `Khóa dự phòng ${i}` : "Khóa chính");

export function KeyManager() {
  const { keys, where, ready, save } = useGeminiKeys();
  /** the row being typed in */
  const [typing, setTyping] = useState<{ row: number; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const left = leftToday(keys);

  async function keep(next: readonly string[], said: string) {
    setBusy(true);
    setError("");
    setDone("");
    try {
      await save(next);
      setTyping(null);
      setDone(said);
    } catch {
      setError("Chưa lưu được khóa, hãy kiểm tra mạng rồi thử lại.");
    } finally {
      setBusy(false);
    }
  }
  function add() {
    if (!typing) return;
    const key = typing.text.trim();
    if (!key) return;
    if (/\s/.test(key) || key.length < 20) return setError("Khóa này không đúng, hãy chép lại đủ.");
    if (keys.some((k, i) => k === key && i !== typing.row))
      return setError("Khóa này đã có trong danh sách.");
    const next = [...keys];
    next[typing.row] = key;
    void keep(next, "Đã lưu khóa vào tài khoản.");
  }
  const sum = (i: number, strong: boolean) =>
    left.filter((m) => m.strong === strong).reduce((n, m) => n + (m.each[i] ?? 0), 0);

  return (
    <section className="grid gap-3 text-sm" aria-label="Khóa API Gemini">
      <div>
        <h3 className="flex items-center gap-2 font-semibold">
          <KeyRound className="h-4 w-4" /> Khóa API Gemini
        </h3>
        <p className="text-xs text-muted-foreground">
          Nhập một lần, mọi phần có AI và mọi máy đăng nhập tài khoản này đều dùng được. Khóa được
          mã hóa khi lưu trên web.
        </p>
      </div>
      {!ready ? (
        <p className="text-muted-foreground">Đang tải khóa…</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {Array.from({ length: Math.min(MAX_KEYS, keys.length + 1) }, (_, i) => {
            const key = keys[i];
            const open = typing?.row === i || (!key && i === 0);
            return (
              <li key={i} className="grid gap-2 p-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <b>{nameOf(i)}</b>
                  {key ? (
                    <span className="font-mono text-muted-foreground">••••{key.slice(-4)}</span>
                  ) : (
                    i > 0 && !open && <span className="text-muted-foreground">chưa có</span>
                  )}
                  <span className="ml-auto flex gap-1">
                    {!open && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setTyping({ row: i, text: "" });
                          setError("");
                          setDone("");
                        }}
                      >
                        {key ? "Thay" : "Thêm"}
                      </Button>
                    )}
                    {key && i > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void keep([key, ...keys.filter((k) => k !== key)], "Đã đổi khóa chính.")
                        }
                      >
                        Làm khóa chính
                      </Button>
                    )}
                    {key && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              keys.length > 1
                                ? `Xóa ${nameOf(i).toLowerCase()}?`
                                : "Xóa khóa cuối cùng? Các phần có AI sẽ dừng, kể cả tự chấm bài.",
                            )
                          )
                            void keep(
                              keys.filter((k) => k !== key),
                              "Đã xóa khóa.",
                            );
                        }}
                      >
                        Xóa
                      </Button>
                    )}
                  </span>
                </div>
                {key && !open && (
                  <p className="text-xs text-muted-foreground">
                    Hôm nay còn khoảng {sum(i, true)} lượt Flash, {sum(i, false)} lượt Flash-Lite
                  </p>
                )}
                {open && (
                  <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      add();
                    }}
                  >
                    <Input
                      type="password"
                      autoComplete="off"
                      className="min-w-0 flex-1 basis-48"
                      aria-label={nameOf(i)}
                      placeholder="Dán API key Gemini"
                      value={typing?.row === i ? typing.text : ""}
                      onChange={(e) => setTyping({ row: i, text: e.target.value })}
                    />
                    <Button type="submit" disabled={busy || !typing?.text.trim()}>
                      Lưu khóa
                    </Button>
                    {(key || i > 0) && (
                      <Button type="button" variant="ghost" onClick={() => setTyping(null)}>
                        Hủy
                      </Button>
                    )}
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {ready && where === "device" && (
        <div className="grid gap-2 rounded-lg bg-amber-50 p-3 text-amber-950">
          <p>Khóa này đang chỉ lưu trên máy này. Máy khác và phần tự chấm chưa dùng được.</p>
          <Button
            size="sm"
            className="justify-self-start"
            disabled={busy}
            onClick={() => void keep(keys, "Đã chuyển khóa vào tài khoản.")}
          >
            Lưu vào tài khoản
          </Button>
        </div>
      )}
      {error && (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="text-emerald-700" role="status">
          {done}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Khóa trước hết lượt thì web tự sang khóa sau. Google tính lượt theo từng dự án, nên khóa dự
        phòng phải thuộc dự án khác thì mới có thêm lượt.{" "}
        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noreferrer"
          className="text-primary underline"
        >
          Lấy khóa ở Google AI Studio
        </a>
      </p>
    </section>
  );
}

/** One line on a screen that uses AI: which keys there are, and the way to change them. */
export function AiKeyField() {
  const { keys, where, ready } = useGeminiKeys();
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {keys.length
            ? `Khóa Gemini: 1 khóa chính${keys.length > 1 ? `, ${keys.length - 1} khóa dự phòng` : ""}${where === "device" ? " (chỉ trên máy này)" : ""}`
            : ready
              ? "Chưa có khóa Gemini"
              : "Đang tải khóa Gemini…"}{" "}
          {ready && (
            <button
              type="button"
              className="text-primary underline"
              title="Cũng có trong Thông tin tài khoản"
              onClick={() => setOpen(true)}
            >
              {keys.length ? "Quản lý khóa" : "Nhập khóa"}
            </button>
          )}
        </span>
      </p>
      {open && (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
            <DialogTitle className="sr-only">Khóa API Gemini</DialogTitle>
            <DialogDescription className="sr-only">
              Khóa của tài khoản, cũng có trong Thông tin tài khoản
            </DialogDescription>
            <KeyManager />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
