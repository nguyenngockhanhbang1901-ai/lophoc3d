// One student's exam scores in time order, with the class mean when the teacher looks.
import { useState } from "react";
import { points } from "./ScoreBars";

export interface ProgressDot {
  title: string;
  at: string;
  /** out of 10 */
  score: number;
  classMean?: number | null;
}
const day = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
});
const H = 170;
const TOP = 22;
const BOTTOM = 24;
const LEFT = 26;
const STEP = 54;

export function ProgressChart({ dots }: { dots: ProgressDot[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const width = Math.max(300, LEFT + STEP * dots.length);
  const x = (i: number) =>
    dots.length === 1
      ? LEFT + (width - LEFT) / 2
      : LEFT + STEP / 2 + (i * (width - LEFT - STEP)) / (dots.length - 1);
  const y = (s: number) => TOP + (1 - Math.min(10, Math.max(0, s)) / 10) * (H - TOP - BOTTOM);
  const line = (list: (number | null | undefined)[]) =>
    list.flatMap((s, i) => (s === null || s === undefined ? [] : [`${x(i)},${y(s)}`])).join(" ");
  const withClass = dots.some((d) => typeof d.classMean === "number");
  const shown = dots[picked ?? dots.length - 1];
  return (
    <div>
      {withClass && (
        <p className="mb-1 flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-5 bg-blue-600" />
            Học sinh
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-5 border-t-2 border-dashed border-slate-400" />
            Trung bình lớp
          </span>
        </p>
      )}
      {/* the latest exams are at the right end: start there on a phone */}
      <div
        className="overflow-x-auto"
        ref={(el) => {
          if (el && picked === null) el.scrollLeft = el.scrollWidth;
        }}
      >
        <svg
          width={width}
          height={H}
          viewBox={`0 0 ${width} ${H}`}
          className="mx-auto block"
          role="img"
          aria-label={`Điểm các bài thi: ${dots.map((d) => `${day.format(new Date(d.at))} ${points(d.score)}`).join(", ")}`}
        >
          {[0, 5, 10].map((g) => (
            <g key={g}>
              <line x1={LEFT} x2={width} y1={y(g)} y2={y(g)} stroke="#e2e8f0" />
              <text x={LEFT - 6} y={y(g) + 4} textAnchor="end" fontSize="11" fill="#64748b">
                {g}
              </text>
            </g>
          ))}
          {withClass && (
            <polyline
              points={line(dots.map((d) => d.classMean))}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          )}
          <polyline
            points={line(dots.map((d) => d.score))}
            fill="none"
            stroke="#2563eb"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {dots.map((d, i) => (
            <g
              key={i}
              tabIndex={0}
              role="button"
              aria-label={`${d.title}: ${points(d.score)} điểm`}
              className="cursor-pointer outline-none"
              onClick={() => setPicked(i)}
              onFocus={() => setPicked(i)}
              onMouseEnter={() => setPicked(i)}
            >
              <rect x={x(i) - STEP / 2} y={0} width={STEP} height={H} fill="transparent" />
              <circle
                cx={x(i)}
                cy={y(d.score)}
                r={picked === i ? 6 : 4.5}
                fill="#2563eb"
                stroke="#fff"
                strokeWidth="2"
              />
              <text
                x={x(i)}
                y={y(d.score) - 9}
                textAnchor="middle"
                fontSize="12"
                fontWeight="600"
                fill="#1e293b"
              >
                {points(Math.round(d.score * 10) / 10)}
              </text>
              <text x={x(i)} y={H - 7} textAnchor="middle" fontSize="11" fill="#64748b">
                {day.format(new Date(d.at))}
              </text>
            </g>
          ))}
        </svg>
      </div>
      {shown && (
        <p className="mt-1 text-center text-xs text-muted-foreground">
          <b className="text-foreground">{shown.title}</b> · {points(shown.score)} điểm
          {typeof shown.classMean === "number" && ` · lớp ${points(shown.classMean)}`}
        </p>
      )}
    </div>
  );
}
