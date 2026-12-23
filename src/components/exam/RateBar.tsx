import { share } from "./ScoreBars";

/** Share of the marks earned, as a bar with its number; few answers are said to be few. */
export function RateBar({ rate, answers }: { rate: number; answers?: number }) {
  return (
    <span
      className="flex items-center gap-2 tabular-nums"
      title={answers === undefined ? undefined : `${answers} lượt trả lời`}
    >
      <span className="h-2 min-w-12 flex-1 overflow-hidden rounded-full bg-slate-200" aria-hidden>
        <span
          className="block h-full rounded-full bg-blue-600"
          style={{ width: `${Math.round(rate * 100)}%` }}
        />
      </span>
      <b className="w-10 text-right font-semibold">{share(rate)}</b>
    </span>
  );
}
