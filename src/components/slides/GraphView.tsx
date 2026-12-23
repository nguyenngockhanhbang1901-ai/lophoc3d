// A function graph on a slide: axes, grid and curves drawn from their formulas. In a lesson the
// letters other than x (m, a, b…) get a slider each, so the class sees the curve move.
import { useId, useMemo, useState } from "react";
import { MathText } from "../MathText";
import { curveOf, formulaTex, paramsFor, parseFormula, ticks } from "@/lib/slides/graph";
import { boxPx } from "@/lib/slides/shapes";
import { REFERENCE_WIDTH, type SlideElement } from "@/lib/slides/types";

const shown = (n: number) =>
  String(Math.round(n * 100) / 100)
    .replace(".", ",")
    .replace("-", "−");
const cqw = (px: number) => `${(px / REFERENCE_WIDTH) * 100}cqw`;

export function GraphView({ el, live }: { el: SlideElement; live: boolean }) {
  const g = el.graph;
  const clip = useId();
  const [moved, setMoved] = useState<Record<string, number>>({});
  const { W, H } = boxPx(el);
  const size = el.fontSize ?? 18;
  const params = useMemo(() => (g ? paramsFor(g.fns, g.params) : []), [g]);
  const values = useMemo(
    () => Object.fromEntries(params.map((p) => [p.name, moved[p.name] ?? p.value])),
    [params, moved],
  );
  const curves = useMemo(
    () =>
      (g?.fns ?? []).map((fn) => {
        const p = parseFormula(fn.expr);
        return { fn, curve: p.ok && g ? curveOf(p.at, fn, g, values) : null };
      }),
    [g, values],
  );
  if (!g || !(g.xMax > g.xMin) || !(g.yMax > g.yMin))
    return <div className="slide-placeholder">Đồ thị chưa có khoảng vẽ</div>;
  const X = (x: number) => ((x - g.xMin) / (g.xMax - g.xMin)) * W;
  const Y = (y: number) => H - ((y - g.yMin) / (g.yMax - g.yMin)) * H;
  // an axis outside the window sits on its edge
  const ax = Math.min(W, Math.max(0, X(0)));
  const ay = Math.min(H, Math.max(0, Y(0)));
  const xs = ticks(g.xMin, g.xMax);
  const ys = ticks(g.yMin, g.yMax);
  const label = { fontSize: size, fill: "#334155", stroke: "#fff", strokeWidth: 4 };
  const halo = { ...label, paintOrder: "stroke" as const };
  return (
    <div className="slide-graph">
      <svg
        className="slide-shape"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Đồ thị ${g.fns.map((f) => `y = ${f.expr}`).join("; ")}`}
      >
        <clipPath id={clip}>
          <rect width={W} height={H} />
        </clipPath>
        {g.grid && (
          <g stroke="#cbd5e1" strokeWidth={1}>
            {xs.map((x) => (
              <line key={`x${x}`} x1={X(x)} x2={X(x)} y1={0} y2={H} />
            ))}
            {ys.map((y) => (
              <line key={`y${y}`} y1={Y(y)} y2={Y(y)} x1={0} x2={W} />
            ))}
          </g>
        )}
        <g stroke="#0f172a" strokeWidth={2} fill="#0f172a">
          <line x1={0} x2={W} y1={ay} y2={ay} />
          <line x1={ax} x2={ax} y1={0} y2={H} />
          <polygon points={`${W},${ay} ${W - 12},${ay - 5} ${W - 12},${ay + 5}`} stroke="none" />
          <polygon points={`${ax},0 ${ax - 5},12 ${ax + 5},12`} stroke="none" />
          {xs.map((x) => (
            <line key={x} x1={X(x)} x2={X(x)} y1={ay - 4} y2={ay + 4} />
          ))}
          {ys.map((y) => (
            <line key={y} y1={Y(y)} y2={Y(y)} x1={ax - 4} x2={ax + 4} />
          ))}
        </g>
        <g clipPath={`url(#${clip})`}>
          {curves.map(({ fn, curve }, i) => (
            <g key={i}>
              {curve?.pieces.map((p, k) => (
                <path
                  key={k}
                  d={`M${p.map(([x, y]) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join("L")}`}
                  fill="none"
                  stroke={fn.color}
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}
              {curve?.dots.map((d, k) => (
                <circle
                  key={k}
                  cx={X(d.x)}
                  cy={Y(d.y)}
                  r={6}
                  fill={d.open ? "#fff" : fn.color}
                  stroke={fn.color}
                  strokeWidth={3}
                />
              ))}
            </g>
          ))}
        </g>
        <g {...halo}>
          {xs
            .filter((x) => x !== 0 && X(x) > size && X(x) < W - size)
            .map((x) => (
              <text
                key={x}
                x={X(x)}
                y={ay + size * 1.25 > H ? ay - 8 : ay + size * 1.15}
                textAnchor="middle"
              >
                {shown(x)}
              </text>
            ))}
          {ys
            .filter((y) => y !== 0 && Y(y) > size && Y(y) < H - size * 0.6)
            .map((y) => (
              <text
                key={y}
                x={ax < size * 2 ? ax + 8 : ax - 8}
                y={Y(y) + size * 0.35}
                textAnchor={ax < size * 2 ? "start" : "end"}
              >
                {shown(y)}
              </text>
            ))}
          <g fontStyle="italic">
            <text x={W - 6} y={ay - 10 < size ? ay + size * 1.2 : ay - 10} textAnchor="end">
              x
            </text>
            <text x={ax + 12 > W - size ? ax - 12 : ax + 12} y={size}>
              y
            </text>
            {ax > size && ay < H - size && (
              <text x={ax - 6} y={ay + size} textAnchor="end">
                O
              </text>
            )}
          </g>
        </g>
      </svg>
      {g.legend && (
        <ul className="slide-graph-legend" style={{ fontSize: cqw(size * 1.1) }}>
          {g.fns
            .filter((f) => parseFormula(f.expr).ok)
            .map((f, i) => (
              <li key={i} style={{ color: f.color }}>
                <MathText text={`$y=${formulaTex(f.expr)}$`} />
              </li>
            ))}
        </ul>
      )}
      {params.length > 0 && (
        <div
          className="slide-graph-params"
          style={{ fontSize: cqw(size) }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {params.map((p) => (
            <label key={p.name}>
              <i>{p.name}</i> = {shown(values[p.name]!)}
              {live && (
                <input
                  type="range"
                  aria-label={`Tham số ${p.name}`}
                  min={p.min}
                  max={p.max}
                  step={(p.max - p.min) / 100 || 1}
                  value={values[p.name]}
                  onChange={(e) => setMoved((m) => ({ ...m, [p.name]: Number(e.target.value) }))}
                  // Enter and the arrows go back to moving the lesson on
                  onPointerUp={(e) => e.currentTarget.blur()}
                />
              )}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
