// Score spread (phổ điểm): how many papers fall in each point from 0 to 10, one colour, every bar
// labelled with its count so it reads without hovering.
import type { Spread } from "@/lib/exam/insights";

export const points = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : String(Math.round(n * 100) / 100).replace(".", ",");
export const share = (n: number) => `${Math.round(n * 100)}%`;

export function ScoreBars({ spread, label }: { spread: Spread; label: string }) {
  const most = Math.max(1, ...spread.bars);
  return (
    <figure>
      <div
        className="flex h-36 items-end gap-0.5 border-b border-slate-300 sm:gap-1"
        role="img"
        aria-label={`${label}: ${spread.bars.map((n, i) => `${i} đến ${i + 1} điểm có ${n} bài`).join("; ")}`}
      >
        {spread.bars.map((n, i) => (
          <div
            key={i}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            title={`${i === 9 ? "Từ 9 đến 10" : `Từ ${i} đến dưới ${i + 1}`} điểm: ${n} bài`}
          >
            {n > 0 && <span className="text-xs tabular-nums text-slate-700">{n}</span>}
            <span
              className="w-full max-w-9 rounded-t bg-blue-600"
              style={{ height: n ? `${Math.max(2, (n / most) * 82)}%` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-0.5 text-center text-[11px] tabular-nums text-muted-foreground sm:gap-1">
        {spread.bars.map((_, i) => (
          <span key={i} className="min-w-0 flex-1">
            {i}–{i + 1}
          </span>
        ))}
      </div>
      <figcaption className="mt-1 text-xs text-muted-foreground">
        Số bài theo khoảng điểm (thang 10)
      </figcaption>
    </figure>
  );
}

export function SpreadLine({ spread: s }: { spread: Spread }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <span>
        <b>{s.papers}</b> bài
      </span>
      <span>
        Trung bình <b>{points(s.mean)}</b>
      </span>
      <span>
        Trung vị <b>{points(s.median)}</b>
      </span>
      <span>
        Từ 5 trở lên <b>{share(s.passed)}</b>
      </span>
      <span>
        Từ 8 trở lên <b>{share(s.good)}</b>
      </span>
    </p>
  );
}
