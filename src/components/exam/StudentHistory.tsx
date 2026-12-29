// The student's own attempts, and looking back at one when the teacher allows it.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { myHistory, reviewAttempt } from "@/lib/exam/attempt.functions";
import { ATTEMPT_LABEL } from "@/lib/exam/assignment";
import { EssayResult } from "./EssayResult";
import { formatPoints } from "@/lib/exam/matrix";
import type { HistoryEntry } from "@/lib/exam/review.server";
import { ReviewQuestionCard } from "./ExamReview";
import { ProgressChart, type ProgressDot } from "./ProgressChart";

// drawn only for a paper exam with a written part
const MarkedPages = lazy(() => import("../marking/MarkedPages"));

const TIME = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const time = (iso: string | null) => (iso ? TIME.format(new Date(iso)) : "—");

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

/** The best score of each exam, oldest first, out of 10. */
export function progressDots(list: HistoryEntry[]): ProgressDot[] {
  const best = new Map<string, ProgressDot>();
  for (const h of list) {
    if (h.score === null || !h.scale || !["submitted", "timeout", "violation"].includes(h.status))
      continue;
    const score = Math.round((h.score / h.scale) * 1000) / 100;
    const b = best.get(h.assignmentId);
    if (!b || score > b.score) best.set(h.assignmentId, { title: h.title, at: h.startedAt, score });
  }
  return [...best.values()].sort((a, b) => a.at.localeCompare(b.at));
}

export function HistoryList({ token, withChart = false }: { token: string; withChart?: boolean }) {
  const load = useServerFn(myHistory);
  const [list, setList] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<HistoryEntry | null>(null);
  useEffect(() => {
    load({ data: { token } })
      .then((r) => setList(r.history))
      .catch((e) => setError(message(e)));
  }, [load, token]);
  if (error) return <p className="error-note">{error}</p>;
  if (!list) return <p className="text-sm text-muted-foreground">Đang tải…</p>;
  if (!list.length)
    return (
      <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Chưa có bài làm nào.
      </p>
    );
  const dots = withChart ? progressDots(list) : [];
  return (
    <>
      {dots.length > 1 && (
        <section className="mb-4 rounded-lg border bg-card p-3">
          <h3 className="mb-1 text-sm font-semibold">Tiến bộ của em</h3>
          <p className="text-xs text-muted-foreground">
            Điểm cao nhất của mỗi bài, quy về thang 10. Bấm vào một điểm để xem tên bài.
          </p>
          <ProgressChart dots={dots} />
        </section>
      )}
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="p-2">Bài</th>
              <th className="p-2">Lượt</th>
              <th className="p-2">Bắt đầu</th>
              <th className="p-2">Kết thúc</th>
              <th className="p-2">Trạng thái</th>
              <th className="p-2">Điểm</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {list.map((h) => (
              <tr key={h.attemptId} className="border-b last:border-0">
                <td className="p-2 font-medium">
                  {h.title}
                  {/* on a phone the last column is off the screen */}
                  {h.canReview && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-1 flex sm:hidden"
                      onClick={() => setOpen(h)}
                    >
                      <Eye />
                      {h.paper ? "Xem kết quả" : "Xem lại"}
                    </Button>
                  )}
                </td>
                <td className="p-2">{h.attemptNo}</td>
                <td className="p-2 whitespace-nowrap">{time(h.startedAt)}</td>
                <td className="p-2 whitespace-nowrap">{time(h.finishedAt)}</td>
                <td className="p-2">{ATTEMPT_LABEL[h.status]}</td>
                <td className="p-2 font-semibold">
                  {h.score !== null ? (
                    `${formatPoints(h.score)}/${h.scale}`
                  ) : h.waitsEssay ? (
                    <span className="text-xs font-normal text-muted-foreground">
                      Chờ chấm tự luận
                    </span>
                  ) : (
                    ""
                  )}
                </td>
                <td className="p-2">
                  {h.canReview ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="hidden sm:inline-flex"
                      onClick={() => setOpen(h)}
                    >
                      <Eye />
                      {h.paper ? "Xem kết quả" : "Xem lại"}
                    </Button>
                  ) : h.reviewFrom ? (
                    <span className="text-xs text-muted-foreground">
                      Xem lại sau {time(h.reviewFrom)}
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {open && <ReviewView token={token} attemptId={open.attemptId} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ReviewView({ token, attemptId }: { token: string; attemptId: string }) {
  const load = useServerFn(reviewAttempt);
  const [data, setData] = useState<Awaited<ReturnType<typeof reviewAttempt>> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { token, attemptId } })
      .then(setData)
      .catch((e) => setError(message(e)));
  }, [load, token, attemptId]);
  const head = useMemo(
    () => ({ title: data?.title ?? "", name: data?.name ?? "", date: "" }),
    [data],
  );
  return (
    <div className="grid gap-3">
      <DialogTitle>{data?.title ?? "Xem lại bài làm"}</DialogTitle>
      <DialogDescription>
        {data?.score !== null && data?.score !== undefined
          ? `Điểm: ${formatPoints(data.score)}/${data.scale}`
          : data?.keyHidden
            ? "Bài làm của em."
            : "Đáp án và lời giải từng câu."}
      </DialogDescription>
      {error && <p className="error-note">{error}</p>}
      {!data && !error && <p>Đang tải…</p>}
      {data?.keyHidden && (
        <p className="text-sm text-muted-foreground">
          {data.fixUntil
            ? `Em đang sửa bài này nên chưa hiện đáp án (đến ${new Date(data.fixUntil).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}). Vào mục Bài thi, bấm “Sửa bài” để làm lại các câu sai.`
            : data.keyFrom
              ? `Bài chưa đóng nên chưa hiện đáp án. Đáp án hiện khi giáo viên đóng bài (chậm nhất ${new Date(data.keyFrom).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}).`
              : data.questions.some((q) => q.told)
                ? "Thầy cô cho xem điểm từng câu và bài đã chấm, chưa cho xem đáp án."
                : "Giáo viên chỉ cho xem lại bài làm, không hiện đáp án và đúng/sai."}
        </p>
      )}
      {data?.essay && <EssayResult essay={data.essay} />}
      {data?.marked && (
        <section className="grid gap-2">
          <h3 className="font-semibold">Bài tự luận đã chấm</h3>
          <Suspense fallback={<p className="text-sm">Đang mở bài…</p>}>
            <MarkedPages
              paper={data.marked.paper}
              items={data.marked.items}
              urls={data.marked.urls}
              head={head}
            />
          </Suspense>
        </section>
      )}
      {data?.card && (
        <details>
          <summary className="cursor-pointer font-semibold">Ảnh phiếu trả lời trắc nghiệm</summary>
          <img src={data.card} alt="Phiếu trả lời của em" className="mt-2 w-full rounded border" />
        </details>
      )}
      {data?.card !== undefined && !!data.questions.length && (
        <h3 className="font-semibold">Phần trắc nghiệm</h3>
      )}
      {data?.questions.map((q, i) => (
        <ReviewQuestionCard key={i} label={data.labels[i] ?? `Câu ${i + 1}`} q={q} />
      ))}
    </div>
  );
}
