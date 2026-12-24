// The student's paper with "Phúc khảo": tap the place, write what is unclear, read the answer.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { MOST_ASKS } from "@/lib/appeals/appeals";
import { askAppeal, getMyAppeals, takeBackAppeal } from "@/lib/appeals/appeals.functions";
import type { MyAppeals } from "@/lib/appeals/appeals.server";
import { formatScore } from "@/lib/gradebook/scores";
import { PaperPages, type Picked } from "./PaperPages";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const when = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});

export function StudentAppeal({
  token,
  test,
  onClose,
}: {
  token: string;
  test: { id: string; title: string; score: number | null; url: string };
  onClose: () => void;
}) {
  const load = useServerFn(getMyAppeals);
  const send = useServerFn(askAppeal);
  const back = useServerFn(takeBackAppeal);
  const [d, setD] = useState<MyAppeals | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [text, setText] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { token, testId: test.id } })
      .then(setD)
      .catch((e) => setError(message(e)));
  }, [load, token, test.id]);
  const may = !!d?.open && d.asks.length < MOST_ASKS;
  async function run(job: () => Promise<MyAppeals>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      setD(await job());
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[96dvh] max-w-3xl flex-col gap-3 overflow-y-auto p-4">
        <DialogTitle className="pr-6">
          {test.title}
          {test.score !== null && ` · ${formatScore(test.score)} điểm`}
        </DialogTitle>
        <DialogDescription>
          {!d
            ? "Đang tải…"
            : may
              ? `Chỗ nào em chưa hiểu hoặc thấy chấm chưa đúng, hãy chạm vào chỗ đó trên bài rồi viết câu hỏi. Nhận đến ${when.format(new Date(d.until!))}.`
              : d.open
                ? `Mỗi bài hỏi nhiều nhất ${MOST_ASKS} chỗ.`
                : "Bài này không còn nhận phúc khảo."}
        </DialogDescription>
        {error && !picked && <p className="error-note">{error}</p>}
        {d && d.asks.length > 0 && (
          <ol className="grid gap-2">
            {d.asks.map((a, i) => (
              <li key={a.id} className="grid gap-2 rounded-lg border p-3 text-sm">
                <button
                  type="button"
                  className="flex items-start gap-2 text-left"
                  onClick={() => setActive(a.id)}
                >
                  <span
                    className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${a.answer ? "bg-emerald-600" : "bg-blue-700"}`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{a.text}</span>
                </button>
                {a.answer ? (
                  <div className="rounded-md bg-emerald-50 p-2 text-emerald-950">
                    <b>Thầy cô trả lời:</b>{" "}
                    <span className="whitespace-pre-wrap break-words">{a.answer.text}</span>
                    {a.answer.score !== a.score && a.answer.score !== null && (
                      <p className="mt-1 font-semibold">
                        Điểm bài: {a.score === null ? "chưa có" : formatScore(a.score)} →{" "}
                        {formatScore(a.answer.score)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center text-muted-foreground">
                    <span className="flex-1">Đang chờ thầy cô trả lời</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void run(() => back({ data: { token, testId: test.id, id: a.id } }))
                      }
                    >
                      Rút lại
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        <PaperPages
          url={test.url}
          active={active}
          pins={(d?.asks ?? []).map((a, i) => ({
            ...a,
            key: a.id,
            label: String(i + 1),
            done: !!a.answer,
          }))}
          onPick={
            may
              ? (p) => {
                  setError("");
                  setText("");
                  setPicked(p);
                }
              : undefined
          }
        />
        {picked && (
          <Dialog open onOpenChange={(o) => !o && !busy && setPicked(null)}>
            <DialogContent className="max-w-lg gap-3 p-4">
              <DialogTitle>Em thắc mắc điều gì ở chỗ này?</DialogTitle>
              <DialogDescription className="sr-only">Chỗ em đã chạm trên bài</DialogDescription>
              <img src={picked.cut} alt="Chỗ em đã chạm" className="w-full rounded border" />
              <Textarea
                autoFocus
                rows={3}
                maxLength={500}
                placeholder="Ví dụ: Em đã đối chiếu điều kiện ở dòng này rồi ạ."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              {error && <p className="error-note">{error}</p>}
              <Button
                disabled={busy || !text.trim()}
                onClick={() =>
                  void run(() =>
                    send({
                      data: { token, testId: test.id, ask: { ...picked, text: text.trim() } },
                    }),
                  ).then((ok) => ok && setPicked(null))
                }
              >
                {busy ? "Đang gửi…" : "Gửi phúc khảo"}
              </Button>
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  );
}
