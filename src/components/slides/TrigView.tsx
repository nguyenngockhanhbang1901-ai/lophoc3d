// The unit circle: the point M is dragged round it and the values follow.
import { useEffect, useState, type PointerEvent } from "react";
import {
  TRIG_COLOR,
  norm,
  radTex,
  snapAngle,
  trigTex,
  trigValue,
  type TrigFn,
} from "@/lib/slides/trig";
import { boxPx } from "@/lib/slides/shapes";
import { REFERENCE_WIDTH, type SlideElement } from "@/lib/slides/types";
import { MathText } from "../MathText";

export function TrigView({ el, live }: { el: SlideElement; live: boolean }) {
  const t = el.trig;
  const [deg, setDeg] = useState(t?.deg ?? 30);
  useEffect(() => setDeg(t?.deg ?? 30), [t?.deg]);
  if (!t) return null;
  const { W, H } = boxPx(el);
  const size = el.fontSize ?? 20;
  // the circle on the left, the values on the right (or below in a tall box)
  const wide = W > H * 1.15;
  const S = Math.min(H, wide ? W * 0.66 : W);
  const R = S * 0.33;
  const C = S / 2;
  const r = (deg * Math.PI) / 180;
  const M = { x: C + R * Math.cos(r), y: C - R * Math.sin(r) };
  const shows = (f: TrigFn) => t.show.includes(f);
  const tan = trigValue("tan", deg);
  const cot = trigValue("cot", deg);
  const reach = C / R - 0.04;
  const drag = (e: PointerEvent<SVGSVGElement>) => {
    if (!live || (e.type === "pointermove" && !(e.buttons & 1))) return;
    e.stopPropagation();
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture?.(e.pointerId);
    const b = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - b.left) / b.width) * S - C;
    const y = C - ((e.clientY - b.top) / b.height) * S;
    const d = (Math.atan2(y, x) * 180) / Math.PI;
    setDeg(t.snap === false ? norm(Math.round(d)) : snapAngle(d));
  };
  const seg = (x1: number, y1: number, x2: number, y2: number, color: string, w = 5) => (
    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={w} strokeLinecap="round" />
  );
  const arcEnd = { x: C + R * 0.26 * Math.cos(r), y: C - R * 0.26 * Math.sin(r) };
  const a = norm(deg);
  const word = (x: number, y: number, s: string, anchor: "start" | "middle" | "end" = "middle") => (
    <text x={x} y={y} textAnchor={anchor} fontSize={size} fill="#334155" fontStyle="italic">
      {s}
    </text>
  );
  return (
    <div className="slide-trig" data-wide={wide || undefined}>
      <svg
        viewBox={`0 0 ${S} ${S}`}
        style={{ width: `${(S / W) * 100}%`, height: `${(S / H) * 100}%` }}
        data-live={live || undefined}
        role="img"
        aria-label={`Đường tròn lượng giác, góc ${a} độ`}
        onPointerDown={drag}
        onPointerMove={drag}
        onClick={(e) => live && e.stopPropagation()}
      >
        <g stroke="#0f172a" strokeWidth={2} fill="#0f172a">
          <line x1={0} x2={S} y1={C} y2={C} />
          <line y1={0} y2={S} x1={C} x2={C} />
          <polygon points={`${S},${C} ${S - 11},${C - 5} ${S - 11},${C + 5}`} stroke="none" />
          <polygon points={`${C},0 ${C - 5},11 ${C + 5},11`} stroke="none" />
        </g>
        <circle cx={C} cy={C} r={R} fill="none" stroke="#334155" strokeWidth={2.5} />
        {shows("tan") && (
          <>
            <line x1={C + R} x2={C + R} y1={0} y2={S} stroke="#94a3b8" strokeWidth={1.5} />
            {tan !== null && Math.abs(tan) <= reach && (
              <>
                {seg(C, C, C + R, C - R * tan, "#94a3b8", 1.5)}
                {seg(C + R, C, C + R, C - R * tan, TRIG_COLOR.tan)}
              </>
            )}
          </>
        )}
        {shows("cot") && (
          <>
            <line y1={C - R} y2={C - R} x1={0} x2={S} stroke="#94a3b8" strokeWidth={1.5} />
            {cot !== null && Math.abs(cot) <= reach && (
              <>
                {seg(C, C, C + R * cot, C - R, "#94a3b8", 1.5)}
                {seg(C, C - R, C + R * cot, C - R, TRIG_COLOR.cot)}
              </>
            )}
          </>
        )}
        <g stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="6 5">
          <line x1={M.x} y1={M.y} x2={M.x} y2={C} />
          <line x1={M.x} y1={M.y} x2={C} y2={M.y} />
        </g>
        {shows("cos") && seg(C, C, M.x, C, TRIG_COLOR.cos)}
        {shows("sin") && seg(C, C, C, M.y, TRIG_COLOR.sin)}
        {a > 0 && (
          <path
            d={`M${C + R * 0.26} ${C}A${R * 0.26} ${R * 0.26} 0 ${a > 180 ? 1 : 0} 0 ${arcEnd.x} ${arcEnd.y}`}
            fill="none"
            stroke="#7c3aed"
            strokeWidth={3}
          />
        )}
        {seg(C, C, M.x, M.y, "#7c3aed", 3)}
        <circle cx={M.x} cy={M.y} r={9} fill="#7c3aed" stroke="#fff" strokeWidth={2.5} />
        {word(
          M.x + (Math.cos(r) >= 0 ? 14 : -14),
          M.y - 10,
          "M",
          Math.cos(r) >= 0 ? "start" : "end",
        )}
        {word(C - 8, C + size, "O", "end")}
        {word(C + R + 6, C + size, "A", "start")}
        {word(S - 6, C - 10, "x", "end")}
        {word(C + 12, size, "y", "start")}
      </svg>
      <ul style={{ fontSize: `${((size * 1.15) / REFERENCE_WIDTH) * 100}cqw` }}>
        <li style={{ color: "#7c3aed" }}>
          <MathText
            text={t.rad ? `$\\alpha=${radTex(a)}$ ($${a}^\\circ$)` : `$\\alpha=${a}^\\circ$`}
          />
        </li>
        {(["sin", "cos", "tan", "cot"] as const).filter(shows).map((f) => (
          <li key={f} style={{ color: TRIG_COLOR[f] }}>
            <MathText
              text={`$\\${f}\\alpha${trigTex(f, a).startsWith("\\approx") ? "" : "="}${trigTex(f, a)}$`}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
