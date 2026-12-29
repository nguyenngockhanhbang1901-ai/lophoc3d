// One question looked back at: what the student chose next to the key, with points and the
// worked solution. Shared by the teacher's attempt detail and the student's review.
import { Check, X } from "lucide-react";
import { formatPoints } from "@/lib/exam/matrix";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import type { ReviewQuestion } from "@/lib/exam/review";
import { ExamMath, OptionMediaView, QuestionMediaView } from "./ExamMath";

export function ReviewQuestionCard({
  label,
  q,
  showSolution = true,
  framed = false,
  id,
}: {
  label: string;
  q: ReviewQuestion;
  showSolution?: boolean;
  /** green frame for a fully right question, red otherwise (the teacher's view of a paper) */
  framed?: boolean;
  id?: string;
}) {
  if (q.hidden) return <PaperQuestionCard label={label} q={q} />;
  const verdict =
    q.share >= 1 ? "text-green-700" : q.share > 0 ? "text-amber-700" : "text-destructive";
  const frame = !framed
    ? "border"
    : q.share >= 1
      ? "border-2 border-green-600"
      : "border-2 border-red-500";
  return (
    <article id={id} className={`grid scroll-mt-4 gap-2 rounded-lg bg-card p-3 ${frame}`}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">
          {label}
          {framed && (
            <span
              className={`ml-2 rounded px-1.5 py-0.5 text-xs font-semibold ${q.share >= 1 ? "bg-green-100 text-green-800" : q.share > 0 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}
            >
              {q.share >= 1
                ? "Đúng"
                : q.answer === null
                  ? "Không trả lời"
                  : q.share > 0
                    ? "Đúng một phần"
                    : "Sai"}
            </span>
          )}
        </h3>
        <span className={`text-sm font-medium ${verdict}`}>
          {formatPoints(Math.round(q.earned * 1000) / 1000)}/{formatPoints(q.points)} điểm
        </span>
      </header>
      <ExamMath text={q.stem} />
      <QuestionMediaView media={q.media} />
      {q.correct.kind === "mcq" && (
        <ol className="grid gap-1">
          {q.options.map((o, i) => {
            const chosen = q.answer?.kind === "mcq" && q.answer.choice === i;
            const right = q.correct.kind === "mcq" && q.correct.choice === i;
            return (
              <li
                key={i}
                className={`flex items-start gap-2 rounded-md border-2 px-2 py-1 ${
                  right
                    ? "border-green-600 bg-green-50 text-green-900"
                    : chosen
                      ? "border-red-500 bg-red-50 text-red-900"
                      : "border-transparent"
                }`}
              >
                <span className="font-semibold">{OPTION_LETTERS[i]}.</span>
                <div className="min-w-0 flex-1">
                  <ExamMath text={o} />
                  <OptionMediaView media={q.optionMedia?.[i]} />
                </div>
                {chosen && <span className="text-xs font-semibold">Em chọn</span>}
                {right && <Check size={16} aria-label="Đáp án đúng" />}
              </li>
            );
          })}
        </ol>
      )}
      {q.correct.kind === "tf" && (
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="w-7 p-1" />
              <th className="p-1">Mệnh đề</th>
              <th className="w-[4.75rem] p-1">Em chọn</th>
              <th className="w-16 p-1">Đáp án</th>
            </tr>
          </thead>
          <tbody>
            {q.statements.map((st, i) => {
              const mine = q.answer?.kind === "tf" ? q.answer.choices[i] : null;
              const key = q.correct.kind === "tf" ? q.correct.values[i] : null;
              const ok = mine !== null && mine !== undefined && mine === key;
              return (
                <tr key={i} className="border-t align-top">
                  <td className="p-1 font-semibold">{STATEMENT_LETTERS[i]})</td>
                  <td className="p-1">
                    <ExamMath text={st} />
                    <OptionMediaView media={q.optionMedia?.[i]} />
                  </td>
                  <td
                    className={`rounded-md border-2 p-1 font-medium ${ok ? "border-green-600 bg-green-50 text-green-700" : "border-red-500 bg-red-50 text-destructive"}`}
                  >
                    {mine === null || mine === undefined ? "—" : mine ? "Đúng" : "Sai"}
                    {ok ? (
                      <Check size={14} className="ml-1 inline" />
                    ) : (
                      <X size={14} className="ml-1 inline" />
                    )}
                  </td>
                  <td className="p-1">
                    {key === null || key === undefined ? "—" : key ? "Đúng" : "Sai"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {q.correct.kind === "short" && (
        <p className="text-sm">
          <span className="text-muted-foreground">Em trả lời: </span>
          <span
            className={`rounded-md border-2 px-2 py-0.5 font-mono font-semibold ${q.share >= 1 ? "border-green-600 bg-green-50 text-green-800" : "border-red-500 bg-red-50 text-red-800"}`}
          >
            {q.answer?.kind === "short" && q.answer.text ? q.answer.text : "—"}
          </span>
          <span className="ml-3 text-muted-foreground">Đáp án: </span>
          <span className="font-mono font-semibold text-green-800">
            {q.correct.answers.filter((a) => a.trim()).join(" hoặc ") || "—"}
          </span>
        </p>
      )}
      {showSolution && q.explanation.trim() && (
        <div className="rounded border-l-4 border-primary/40 bg-muted/50 p-2 text-sm">
          <div className="mb-1 font-semibold text-primary">Hướng dẫn giải</div>
          <ExamMath text={q.explanation} />
        </div>
      )}
    </article>
  );
}

/** The student's own paper without the key: what they chose, nothing marked right or wrong. */
function PaperQuestionCard({ label, q }: { label: string; q: ReviewQuestion }) {
  return (
    <article className="grid gap-2 rounded-lg border bg-card p-3">
      <h3 className="flex flex-wrap items-center gap-2 font-semibold">
        {label}
        {q.told && (
          <span
            className={`rounded px-2 text-sm ${
              q.share >= 1
                ? "bg-green-100 text-green-800"
                : q.earned > 0
                  ? "bg-amber-100 text-amber-900"
                  : "bg-red-100 text-red-800"
            }`}
          >
            {q.share >= 1 ? "Đúng" : q.earned > 0 ? "Đúng một phần" : "Sai"} ·{" "}
            {formatPoints(q.earned)}/{formatPoints(q.points)} điểm
          </span>
        )}
      </h3>
      <ExamMath text={q.stem} />
      <QuestionMediaView media={q.media} />
      {q.kind === "mcq" && (
        <ol className="grid gap-1">
          {q.options.map((o, i) => {
            const chosen = q.answer?.kind === "mcq" && q.answer.choice === i;
            return (
              <li
                key={i}
                className={`flex items-start gap-2 rounded px-2 py-1 ${
                  chosen ? "bg-primary/10 font-medium ring-1 ring-primary/40" : ""
                }`}
              >
                <span className="font-semibold">{OPTION_LETTERS[i]}.</span>
                <div className="min-w-0 flex-1">
                  <ExamMath text={o} />
                  <OptionMediaView media={q.optionMedia?.[i]} />
                </div>
                {chosen && <span className="text-xs font-semibold">Em chọn</span>}
              </li>
            );
          })}
        </ol>
      )}
      {q.kind === "tf" && (
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="w-7 p-1" />
              <th className="p-1">Mệnh đề</th>
              <th className="w-[4.75rem] p-1">Em chọn</th>
            </tr>
          </thead>
          <tbody>
            {q.statements.map((st, i) => {
              const mine = q.answer?.kind === "tf" ? q.answer.choices[i] : null;
              return (
                <tr key={i} className="border-t align-top">
                  <td className="p-1 font-semibold">{STATEMENT_LETTERS[i]})</td>
                  <td className="p-1">
                    <ExamMath text={st} />
                    <OptionMediaView media={q.optionMedia?.[i]} />
                  </td>
                  <td className="p-1 font-medium">
                    {mine === null || mine === undefined ? "—" : mine ? "Đúng" : "Sai"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {q.kind === "short" && (
        <p className="text-sm">
          <span className="text-muted-foreground">Em trả lời: </span>
          <span className="font-mono font-semibold">
            {q.answer?.kind === "short" && q.answer.text ? q.answer.text : "—"}
          </span>
        </p>
      )}
    </article>
  );
}
