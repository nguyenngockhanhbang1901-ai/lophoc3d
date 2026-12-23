// Teacher: every question of an assignment with how many students answered it and the share
// right / partly right / wrong; opening a question shows it with its key and who got what.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ChevronDown, ChevronRight, Maximize } from "lucide-react";
import { Button } from "@/components/ui/button";
import { assignmentQuestionStats } from "@/lib/exam/assignments.functions";
import type { QuestionAnalysis } from "@/lib/exam/analysis.server";
import { percent, rate, type QuestionStat, type Verdict } from "@/lib/exam/item-stats";
import { KIND_LABEL, OPTION_LETTERS } from "@/lib/exam/questions";
import { itemLabels } from "@/lib/exam/review";
import { ExamMath, QuestionView } from "./ExamMath";
import { points, ScoreBars, share, SpreadLine } from "./ScoreBars";
import { StatementLine, StatementRate } from "./StatementRates";
import { QuestionStatsFull } from "./QuestionStatsFull";

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

type Sort = "exam" | "wrong" | "right";

const VERDICT: Record<Verdict, { label: string; tone: string }> = {
  correct: { label: "Đúng", tone: "border-green-300 bg-green-50 text-green-900" },
  partial: { label: "Đúng một phần", tone: "border-amber-300 bg-amber-50 text-amber-900" },
  wrong: { label: "Sai", tone: "border-red-300 bg-red-50 text-red-900" },
  blank: { label: "Không trả lời", tone: "border-border bg-muted text-muted-foreground" },
};

/** The first line of a stem, without pictures, for the table. */
function preview(stem: string): string {
  const line = stem.split("\n").find((l) => l.trim()) ?? "";
  return line.length > 140 ? `${line.slice(0, 140)}…` : line;
}

/** The exam's score spread, next to the other classes given the same exam. */
function Spreads({ spreads }: { spreads: QuestionAnalysis["spreads"] }) {
  const [own, ...others] = spreads;
  if (!own?.spread.papers) return null;
  return (
    <section
      className={`grid gap-4 rounded-lg border p-3 ${others.length ? "md:grid-cols-2" : "max-w-xl"}`}
    >
      <div>
        <h3 className="mb-1 font-semibold">Phổ điểm lớp {own.className}</h3>
        <SpreadLine spread={own.spread} />
        <ScoreBars spread={own.spread} label={`Phổ điểm lớp ${own.className}`} />
      </div>
      {others.length > 0 && (
        <div className="overflow-x-auto">
          <h3 className="mb-1 font-semibold">So với các lần giao khác của đề này</h3>
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="p-1.5">Lớp</th>
                <th className="p-1.5 text-right">Số bài</th>
                <th className="p-1.5 text-right">Trung bình</th>
                <th className="p-1.5 text-right">Từ 5</th>
                <th className="p-1.5 text-right">Từ 8</th>
              </tr>
            </thead>
            <tbody>
              {spreads.map((s, i) => (
                <tr key={i} className={`border-b last:border-0 ${i ? "" : "font-semibold"}`}>
                  <td className="p-1.5">{s.className}</td>
                  <td className="p-1.5 text-right">{s.spread.papers}</td>
                  <td className="p-1.5 text-right">{points(s.spread.mean)}</td>
                  <td className="p-1.5 text-right">{share(s.spread.passed)}</td>
                  <td className="p-1.5 text-right">{share(s.spread.good)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function QuestionStats({ assignmentId }: { assignmentId: string }) {
  const load = useServerFn(assignmentQuestionStats);
  const [data, setData] = useState<QuestionAnalysis | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("exam");
  const [full, setFull] = useState<number | null>(null);
  useEffect(() => {
    load({ data: { assignmentId } })
      .then(setData)
      .catch((e) => setError(message(e)));
  }, [load, assignmentId]);

  const labels = useMemo(() => {
    const list = data?.questions ?? [];
    const names = itemLabels(list.map((q) => q.kind));
    return new Map(list.map((q, i) => [q.questionId, names[i]!]));
  }, [data]);
  const rows = useMemo(() => {
    const list = [...(data?.questions ?? [])];
    const wrongShare = (q: QuestionStat) => rate(q.wrong + q.partial, q.answered);
    if (sort === "wrong") list.sort((a, b) => wrongShare(b) - wrongShare(a) || a.order - b.order);
    if (sort === "right")
      list.sort(
        (a, b) => rate(b.correct, b.answered) - rate(a.correct, a.answered) || a.order - b.order,
      );
    return list;
  }, [data, sort]);

  const closeFull = useCallback(() => setFull(null), []);

  if (error) return <p className="error-note">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Đang tải…</p>;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        {data.papers}/{data.classSize} học sinh có bài được tính điểm. Mỗi câu tính trên bài được
        tính điểm của từng em; tỉ lệ tính trên số em đã trả lời câu đó. Phương án ghi theo đúng đề
        gốc (đã bỏ phần đảo).
        {!data.ready && " Bài chưa đóng và vẫn còn em chưa nộp, nên số liệu có thể còn thay đổi."}
      </p>
      <Spreads spreads={data.spreads} />
      <div className="flex flex-wrap items-center gap-1 text-sm">
        <span className="mr-1 text-muted-foreground">Sắp xếp:</span>
        {(
          [
            ["exam", "Theo thứ tự đề"],
            ["wrong", "Sai nhiều nhất"],
            ["right", "Đúng nhiều nhất"],
          ] as const
        ).map(([k, label]) => (
          <Button
            key={k}
            size="sm"
            variant={sort === k ? "secondary" : "ghost"}
            onClick={() => setSort(k)}
          >
            {label}
          </Button>
        ))}
        {rows.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() =>
              setFull(
                Math.max(
                  0,
                  rows.findIndex((r) => r.questionId === open),
                ),
              )
            }
          >
            <Maximize />
            Toàn màn hình
          </Button>
        )}
      </div>
      {full !== null && (
        <QuestionStatsFull rows={rows} labels={labels} start={full} onClose={closeFull} />
      )}
      {!rows.length ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          Chưa có bài nào được tính điểm.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="p-2">Câu</th>
                <th className="p-2">Nội dung</th>
                <th className="p-2 text-right">Số HS trả lời</th>
                <th className="p-2 text-right">Tỉ lệ đúng</th>
                <th className="p-2 text-right">Tỉ lệ sai</th>
                <th className="p-2 w-40" />
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => {
                const isOpen = open === q.questionId;
                const right = rate(q.correct, q.answered);
                const part = rate(q.partial, q.answered);
                const wrong = rate(q.wrong, q.answered);
                return (
                  <Fragment key={q.questionId}>
                    <tr
                      className={`cursor-pointer border-b hover:bg-muted/50 ${isOpen ? "bg-muted/50" : ""}`}
                      onClick={() => setOpen(isOpen ? null : q.questionId)}
                      aria-expanded={isOpen}
                    >
                      <td className="whitespace-nowrap p-2 font-medium">
                        {isOpen ? (
                          <ChevronDown size={14} className="mr-1 inline" />
                        ) : (
                          <ChevronRight size={14} className="mr-1 inline" />
                        )}
                        {labels.get(q.questionId)}
                        <div className="text-xs font-normal text-muted-foreground">
                          {KIND_LABEL[q.kind]}
                        </div>
                      </td>
                      <td className="max-w-md p-2">
                        {q.body ? (
                          <ExamMath text={preview(q.body.stem)} className="line-clamp-2" />
                        ) : (
                          <span className="text-muted-foreground">(câu hỏi đã bị xóa)</span>
                        )}
                        <StatementLine q={q} />
                        {(data.flags[q.questionId] ?? []).map((f) => (
                          <p
                            key={f.text}
                            className={`mt-1 flex w-fit items-start gap-1 rounded px-1.5 py-0.5 text-xs ${f.kind === "key" ? "bg-red-100 text-red-900" : "bg-amber-100 text-amber-900"}`}
                          >
                            <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />
                            {f.text}
                          </p>
                        ))}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {q.answered}/{q.seen}
                      </td>
                      <td className="p-2 text-right tabular-nums text-green-700">
                        {q.correct} · {percent(right)}
                        {q.partial > 0 && (
                          <div className="text-xs text-amber-700">
                            một phần {q.partial} · {percent(part)}
                          </div>
                        )}
                      </td>
                      <td className="p-2 text-right tabular-nums text-red-700">
                        {q.wrong} · {percent(wrong)}
                      </td>
                      <td className="p-2">
                        <div
                          className="flex h-2.5 overflow-hidden rounded-full bg-muted"
                          aria-hidden
                        >
                          <span className="bg-green-500" style={{ width: `${right * 100}%` }} />
                          <span className="bg-amber-400" style={{ width: `${part * 100}%` }} />
                          <span className="bg-red-500" style={{ width: `${wrong * 100}%` }} />
                        </div>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b">
                        <td colSpan={6} className="bg-muted/30 p-3">
                          <Detail q={q} />
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-2"
                            onClick={() => setFull(rows.indexOf(q))}
                          >
                            <Maximize />
                            Xem câu này toàn màn hình
                          </Button>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Detail({ q }: { q: QuestionStat }) {
  const groups: Verdict[] = ["correct", "partial", "wrong", "blank"];
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="rounded-md border bg-card p-3">
        {q.body ? (
          <QuestionView
            body={q.body}
            showAnswer
            underStatement={(i) => <StatementRate q={q} index={i} />}
          />
        ) : (
          <p>(Câu hỏi đã bị xóa)</p>
        )}
        {q.choices && (
          <div className="mt-3 grid gap-1 text-sm">
            <span className="font-medium">Số em chọn từng phương án</span>
            {q.choices.map((n, i) => {
              const key = q.body?.data.kind === "mcq" && q.body.data.correct === i;
              return (
                <div key={i} className="flex items-center gap-2">
                  <span className={`w-5 font-semibold ${key ? "text-green-700" : ""}`}>
                    {OPTION_LETTERS[i]}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className={key ? "h-full bg-green-500" : "h-full bg-slate-400"}
                      style={{ width: `${rate(n, q.answered) * 100}%` }}
                    />
                  </div>
                  <span className="w-24 text-right tabular-nums text-muted-foreground">
                    {n} em · {percent(rate(n, q.answered))}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="grid content-start gap-2">
        {groups.map((v) => {
          const list = q.students.filter((s) => s.verdict === v);
          if (!list.length) return null;
          return (
            <section key={v} className={`rounded-md border p-2 ${VERDICT[v].tone}`}>
              <h4 className="mb-1 text-sm font-semibold">
                {VERDICT[v].label} ({list.length})
              </h4>
              <ul className="grid gap-0.5 text-sm sm:grid-cols-2">
                {list.map((s) => (
                  <li key={s.studentId} className="flex justify-between gap-2">
                    <span className="truncate">{s.fullName}</span>
                    {v !== "blank" && (
                      <span className="shrink-0 font-mono text-xs opacity-80">{s.answer}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
