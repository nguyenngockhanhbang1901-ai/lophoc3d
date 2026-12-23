// Teacher: the per-question statistics on the whole screen, one question at a time. The question
// takes two thirds of the width; a narrow column has the counts and the students who got it
// wrong, grouped by the answer they gave, the most common wrong answer first.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { percent, rate, wrongGroups, type QuestionStat } from "@/lib/exam/item-stats";
import { KIND_LABEL, OPTION_LETTERS } from "@/lib/exam/questions";
import { StatementRate } from "./StatementRates";
import { QuestionView } from "./ExamMath";

function groupTitle(kind: QuestionStat["kind"], answer: string): string {
  if (kind === "short") return `Trả lời ${answer || "—"}`;
  return `Chọn ${answer || "—"}`;
}

export function QuestionStatsFull({
  rows,
  labels,
  start,
  onClose,
}: {
  rows: QuestionStat[];
  labels: Map<string, string>;
  start: number;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(Math.min(Math.max(start, 0), rows.length - 1));
  const q = rows[index];

  useEffect(() => {
    const el = panel.current;
    let entered = false;
    if (el?.requestFullscreen)
      el.requestFullscreen()
        .then(() => (entered = true))
        .catch(() => undefined);
    const left = () => {
      if (entered && !document.fullscreenElement) onClose();
    };
    document.addEventListener("fullscreenchange", left);
    return () => {
      document.removeEventListener("fullscreenchange", left);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [onClose]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown")
        setIndex((i) => Math.min(i + 1, rows.length - 1));
      if (e.key === "ArrowLeft" || e.key === "PageUp") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [rows.length]);

  if (!q) return null;
  const right = rate(q.correct, q.answered);
  const part = rate(q.partial, q.answered);
  const wrong = rate(q.wrong, q.answered);
  const groups = wrongGroups(q);
  const wrongCount = groups.reduce((n, g) => n + g.students.length, 0);
  const correctList = q.students.filter((s) => s.verdict === "correct");
  const blankList = q.students.filter((s) => s.verdict === "blank");

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label="Thống kê từng câu toàn màn hình"
      className="fixed inset-0 z-[60] flex flex-col bg-background text-foreground"
    >
      <header className="flex items-center gap-2 border-b px-4 py-2">
        <Button
          size="icon"
          variant="outline"
          aria-label="Câu trước"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          size="icon"
          variant="outline"
          aria-label="Câu sau"
          disabled={index === rows.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          <ChevronRight />
        </Button>
        <h2 className="text-lg font-semibold">
          {labels.get(q.questionId)}
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {KIND_LABEL[q.kind]} · {index + 1}/{rows.length}
          </span>
        </h2>
        <Button className="ml-auto" variant="outline" onClick={onClose}>
          <X />
          Thoát toàn màn hình
        </Button>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="overflow-y-auto p-6 text-[1.75rem] leading-relaxed">
          {q.body ? (
            <QuestionView
              body={q.body}
              showAnswer
              underStatement={(i) => <StatementRate key={q.questionId} q={q} index={i} large />}
            />
          ) : (
            <p>(Câu hỏi đã bị xóa)</p>
          )}
        </section>
        <aside className="grid content-start gap-3 overflow-y-auto border-l bg-muted/30 p-3 text-sm">
          <div className="grid grid-cols-3 gap-1 text-center">
            <div className="rounded border bg-card p-1">
              <div className="text-xs text-muted-foreground">Trả lời</div>
              <div className="font-semibold tabular-nums">
                {q.answered}/{q.seen}
              </div>
            </div>
            <div className="rounded border border-green-300 bg-green-50 p-1 text-green-900">
              <div className="text-xs">Đúng</div>
              <div className="font-semibold tabular-nums">
                {q.correct} · {percent(right)}
              </div>
            </div>
            <div className="rounded border border-red-300 bg-red-50 p-1 text-red-900">
              <div className="text-xs">Sai</div>
              <div className="font-semibold tabular-nums">
                {q.wrong} · {percent(wrong)}
              </div>
            </div>
          </div>
          {q.partial > 0 && (
            <p className="-mt-2 text-xs text-amber-800">
              Đúng một phần: {q.partial} · {percent(part)}
            </p>
          )}
          <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="bg-green-500" style={{ width: `${right * 100}%` }} />
            <span className="bg-amber-400" style={{ width: `${part * 100}%` }} />
            <span className="bg-red-500" style={{ width: `${wrong * 100}%` }} />
          </div>
          {q.choices && (
            <div className="flex gap-1 text-center text-xs">
              {q.choices.map((n, i) => {
                const key = q.body?.data.kind === "mcq" && q.body.data.correct === i;
                return (
                  <span
                    key={i}
                    className={`flex-1 rounded border px-1 py-0.5 tabular-nums ${key ? "border-green-400 bg-green-100 font-semibold text-green-900" : "bg-card"}`}
                  >
                    {OPTION_LETTERS[i]}: {n} · {percent(rate(n, q.answered))}
                  </span>
                );
              })}
            </div>
          )}

          <h3 className="mt-1 font-semibold text-red-800">Học sinh trả lời sai ({wrongCount})</h3>
          {!groups.length && <p className="text-xs text-muted-foreground">Không có em nào sai.</p>}
          {groups.map((g) => (
            <section key={g.answer} className="rounded-md border border-red-200 bg-card p-2">
              <h4 className="mb-1 flex justify-between font-semibold text-red-900">
                <span>{groupTitle(q.kind, g.answer)}</span>
                <span className="tabular-nums">{g.students.length} em</span>
              </h4>
              <ol className="grid list-decimal grid-cols-2 gap-x-4 pl-5 text-xs leading-5">
                {g.students.map((s) => (
                  <li key={s.studentId} className="truncate">
                    {s.fullName}
                  </li>
                ))}
              </ol>
            </section>
          ))}
          {correctList.length > 0 && (
            <details className="rounded-md border border-green-200 bg-card p-2">
              <summary className="cursor-pointer font-semibold text-green-900">
                Trả lời đúng ({correctList.length})
              </summary>
              <ol className="mt-1 grid list-decimal grid-cols-2 gap-x-4 pl-5 text-xs leading-5">
                {correctList.map((s) => (
                  <li key={s.studentId} className="truncate">
                    {s.fullName}
                  </li>
                ))}
              </ol>
            </details>
          )}
          {blankList.length > 0 && (
            <details className="rounded-md border bg-card p-2">
              <summary className="cursor-pointer font-semibold text-muted-foreground">
                Không trả lời ({blankList.length})
              </summary>
              <ol className="mt-1 grid list-decimal grid-cols-2 gap-x-4 pl-5 text-xs leading-5">
                {blankList.map((s) => (
                  <li key={s.studentId} className="truncate">
                    {s.fullName}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}
