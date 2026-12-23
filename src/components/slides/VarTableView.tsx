import { useMemo } from "react";
import { layTable } from "@/lib/slides/var-table";
import { boxPx } from "@/lib/slides/shapes";
import { REFERENCE_WIDTH, type SlideElement } from "@/lib/slides/types";
import { MathText } from "../MathText";

export function VarTableView({ el }: { el: SlideElement }) {
  const laid = useMemo(() => (el.vartable ? layTable(el.vartable) : null), [el.vartable]);
  const { W, H } = boxPx(el);
  if (!laid) return <div className="slide-placeholder">Bảng chưa có nội dung</div>;
  const X = (x: number) => (x / 100) * W;
  const Y = (y: number) => (y / 100) * H;
  const size = el.fontSize ?? 24;
  return (
    <div
      className="slide-vartable"
      role="img"
      aria-label={el.vartable?.fn ? "Bảng biến thiên" : "Bảng xét dấu"}
      style={{ fontSize: `${(size / REFERENCE_WIDTH) * 100}cqw` }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {laid.hatched.map(([x, y, w, h], i) => (
          <g key={`h${i}`} stroke="#94a3b8" strokeWidth={1.5}>
            {Array.from({ length: Math.ceil((X(w) + Y(h)) / 12) }, (_, k) => {
              // slanted lines cut at the edges of the area
              const d = k * 12;
              const x1 = Math.min(d, X(w));
              const y1 = d - x1;
              const y2 = Math.min(d, Y(h));
              return (
                <line key={k} x1={X(x) + x1} y1={Y(y) + y1} x2={X(x) + d - y2} y2={Y(y) + y2} />
              );
            })}
          </g>
        ))}
        {laid.lines.map(({ at: [a, b, c, d], thin }, i) => (
          <line
            key={i}
            x1={X(a)}
            y1={Y(b)}
            x2={X(c)}
            y2={Y(d)}
            stroke={thin ? "#94a3b8" : "#0f172a"}
            strokeWidth={thin ? 1 : 2}
          />
        ))}
        {laid.arrows.map(([a, b, c, d], i) => {
          const [x1, y1, x2, y2] = [X(a), Y(b), X(c), Y(d)];
          const len = Math.hypot(x2 - x1, y2 - y1) || 1;
          const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
          const p = (back: number, side: number) =>
            `${x2 - ux * back - uy * side},${y2 - uy * back + ux * side}`;
          return (
            <g key={`a${i}`} stroke="#0f172a" fill="#0f172a">
              <line x1={x1} y1={y1} x2={x2 - ux * 10} y2={y2 - uy * 10} strokeWidth={2.5} />
              <polygon points={`${x2},${y2} ${p(15, 6)} ${p(15, -6)}`} stroke="none" />
            </g>
          );
        })}
      </svg>
      {laid.labels.map(
        (l, i) =>
          l.tex && (
            <span key={i} data-kind={l.kind} style={{ left: `${l.x}%`, top: `${l.y}%` }}>
              <MathText text={`$${l.tex}$`} />
            </span>
          ),
      )}
    </div>
  );
}
