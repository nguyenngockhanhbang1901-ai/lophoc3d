// Đúng/sai, statement by statement: how many students got ý a, b, c, d right, wrong or left it
// blank, shown right under the statement so the teacher knows which one to go over.
import { STATEMENT_LETTERS } from "@/lib/exam/questions";
import {
  hardestStatement,
  percent,
  rate,
  type QuestionStat,
  type StatementStat,
} from "@/lib/exam/item-stats";

export function StatementRate({
  q,
  index,
  large = false,
}: {
  q: QuestionStat;
  index: number;
  /** on the projector: readable from the back of the room */
  large?: boolean;
}) {
  const s = q.statements?.[index];
  if (!s) return null;
  const right = rate(s.right, q.answered);
  const wrong = rate(s.wrong.length, q.answered);
  const hardest = hardestStatement(q) === index;
  return (
    <div className={`mt-1 leading-normal ${large ? "text-xl" : "text-sm"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
        <span
          className={`flex overflow-hidden rounded-full bg-muted ${large ? "h-3 w-64" : "h-2 w-32"}`}
          aria-hidden
        >
          <span className="bg-green-500" style={{ width: `${right * 100}%` }} />
          <span className="bg-red-500" style={{ width: `${wrong * 100}%` }} />
        </span>
        <span className="font-medium text-green-700">
          Đúng {s.right} · {percent(right)}
        </span>
        <span className="font-medium text-red-700">
          Sai {s.wrong.length} · {percent(wrong)}
        </span>
        {s.blank.length > 0 && (
          <span className="text-muted-foreground">Bỏ trống {s.blank.length}</span>
        )}
        {hardest && (
          <span className="rounded bg-red-600 px-1.5 text-[0.85em] font-semibold text-white">
            Sai nhiều nhất
          </span>
        )}
      </div>
      {s.wrong.length + s.blank.length > 0 && (
        <details>
          <summary className="w-fit cursor-pointer text-[0.85em] text-muted-foreground">
            Xem em làm sai ý {STATEMENT_LETTERS[index]}
          </summary>
          {s.wrong.length > 0 && <p className="text-[0.85em] text-red-900">{s.wrong.join(", ")}</p>}
          {s.blank.length > 0 && (
            <p className="text-[0.85em] text-muted-foreground">Bỏ trống: {s.blank.join(", ")}</p>
          )}
        </details>
      )}
    </div>
  );
}

/** One line for the table: the share right of each statement, the hardest one in red. */
export function StatementLine({ q }: { q: QuestionStat }) {
  if (!q.statements || !q.answered) return null;
  const hardest = hardestStatement(q);
  return (
    <div className="mt-1 flex flex-wrap gap-x-2 text-xs tabular-nums text-muted-foreground">
      <span>Đúng từng ý:</span>
      {q.statements.map((s: StatementStat | null, i) =>
        s ? (
          <span key={i} className={i === hardest ? "font-semibold text-red-700" : ""}>
            {STATEMENT_LETTERS[i]} {percent(rate(s.right, q.answered))}
          </span>
        ) : null,
      )}
    </div>
  );
}
