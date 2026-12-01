// Points of an exam, part by part: a total per part shared equally among its questions (a
// đúng/sai question among its four statements), every question and statement editable, and
// the THPT rule for đúng/sai as a tick. Used when making an exam from a Word file and when
// changing an assignment's points later (papers are then graded again).
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { KIND_ORDER } from "@/lib/exam/matrix";
import { STATEMENT_LETTERS, type QuestionKind } from "@/lib/exam/questions";
import {
  parsePoints,
  partTotal,
  setPartTotal,
  setQuestionPoints,
  setStatementPoints,
  PART,
  showPoints,
  type PointsPlan,
} from "@/lib/exam/word-points";

/** A small points box: shows hundredths, accepts "0,6" or "0.6", reports each valid number. */
export function PointBox({
  value,
  onChange,
  label,
  className = "w-16",
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState(showPoints(value));
  useEffect(() => {
    const typed = parsePoints(text);
    // follow changes made elsewhere (a part total shared again), not the box's own typing
    if (typed === null || Math.abs(typed - value) > 0.005) setText(showPoints(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input
      inputMode="decimal"
      aria-label={label}
      className={`h-8 px-2 text-right tabular-nums ${className}`}
      value={text}
      aria-invalid={parsePoints(text) === null}
      onChange={(e) => {
        setText(e.target.value);
        const n = parsePoints(e.target.value);
        if (n !== null) onChange(n);
      }}
      onBlur={() => setText(showPoints(value))}
    />
  );
}

export function PointsEditor({
  kinds,
  plan,
  onChange,
}: {
  /** kind of each question, in the plan's order */
  kinds: QuestionKind[];
  plan: PointsPlan;
  onChange: (update: (p: PointsPlan) => PointsPlan) => void;
}) {
  const kindsUsed = KIND_ORDER.filter((k) => kinds.includes(k));
  return (
    <>
      {kindsUsed.map((k) => {
        const indexes = kinds.flatMap((x, i) => (x === k ? [i] : []));
        const part = partTotal(plan, kinds, k);
        const perStatement = k === "tf" && !plan.tfThpt;
        return (
          <section key={k} className="grid gap-2 rounded-md border bg-muted/20 p-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{PART[k]}</span>
              <span className="text-muted-foreground">{indexes.length} câu · tổng</span>
              <PointBox
                label={`Tổng điểm ${PART[k]}`}
                className="w-20"
                value={part}
                onChange={(n) => onChange((p) => setPartTotal(p, kinds, k, n))}
              />
              <span className="text-muted-foreground">điểm</span>
              {k === "tf" && (
                <label className="ml-auto flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={plan.tfThpt}
                    onChange={(e) => onChange((p) => ({ ...p, tfThpt: e.target.checked }))}
                  />
                  Tính theo THPT (đúng 1 ý 10%, 2 ý 25%, 3 ý 50%, 4 ý 100% điểm câu)
                </label>
              )}
            </div>
            <div className={perStatement ? "grid gap-1" : "flex flex-wrap gap-x-3 gap-y-1"}>
              {indexes.map((qi, n) => {
                const sc = plan.scores[qi]!;
                return (
                  <div key={qi} className="flex items-center gap-1">
                    <span className="w-14 text-xs text-muted-foreground">Câu {n + 1}</span>
                    {perStatement && sc.statementPoints ? (
                      <>
                        {sc.statementPoints.map((sp, j) => (
                          <span key={j} className="flex items-center gap-0.5">
                            <span className="text-xs font-semibold">{STATEMENT_LETTERS[j]})</span>
                            <PointBox
                              label={`Câu ${n + 1} ý ${STATEMENT_LETTERS[j]}`}
                              className="w-14"
                              value={sp}
                              onChange={(v) => onChange((p) => setStatementPoints(p, qi, j, v))}
                            />
                          </span>
                        ))}
                        <span className="ml-1 text-xs text-muted-foreground">=</span>
                        <PointBox
                          label={`Điểm ${PART[k]} câu ${n + 1}`}
                          value={sc.points}
                          onChange={(v) => onChange((p) => setQuestionPoints(p, qi, v))}
                        />
                      </>
                    ) : (
                      <PointBox
                        label={`Điểm ${PART[k]} câu ${n + 1}`}
                        value={sc.points}
                        onChange={(v) => onChange((p) => setQuestionPoints(p, qi, v))}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
