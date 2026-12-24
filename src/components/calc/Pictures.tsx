// The drawings of "Hộp toán học": sets on the number line, the circle of angles, the clock.
import type { Val } from "@/lib/calc/exact";
import type { Unit } from "@/lib/calc/expr";

const short = (n: number) => String(Number(n.toPrecision(6))).replace("-", "−");
/** 0 x<a … 8 a≤x≤b, as in the menu */
export function NumberLine({ sets }: { sets: { type: number; a: Val; b: Val }[] }) {
  const ends = sets.flatMap((s) => (s.type < 5 ? [s.a.n] : [s.a.n, s.b.n]));
  const [lo, hi] = [Math.min(...ends), Math.max(...ends)];
  const pad = Math.max((hi - lo) * 0.35, Math.abs(hi) * 0.1, 1);
  const x = (v: number) => 12 + ((v - lo + pad) / (hi - lo + 2 * pad)) * 276;
  const spots = [...new Set(ends)].sort((a, b) => a - b);
  return (
    <svg viewBox="0 0 300 104" className="calc-picture" role="img" aria-label="Trục số">
      <path d="M4 82H296M290 78l6 4l-6 4" />
      {spots.map((v) => (
        <g key={v}>
          <path d={`M${x(v)} 78v8`} />
          <text x={x(v)} y={99}>
            {short(v)}
          </text>
        </g>
      ))}
      {sets.map((s, i) => {
        const y = 62 - i * 22;
        const closedA = [1, 2, 4, 6, 8].includes(s.type);
        const closedB = [7, 8].includes(s.type);
        const [a, b] = [x(s.a.n), x(s.b.n)];
        const to = s.type < 2 ? 10 : s.type === 3 || s.type === 4 ? 290 : s.type === 2 ? a : b;
        return (
          <g key={i} className="set">
            <text x={6} y={y - 5} className="name">
              {"ABC"[i]}
            </text>
            <path d={`M${a} ${y}H${to}`} strokeWidth={3} />
            {s.type < 2 && <path d={`M16 ${y - 4}l-6 4l6 4`} strokeWidth={2} />}
            {(s.type === 3 || s.type === 4) && (
              <path d={`M284 ${y - 4}l6 4l-6 4`} strokeWidth={2} />
            )}
            <path d={`M${a} ${y}V82`} strokeDasharray="2 3" />
            <circle cx={a} cy={y} r={4} data-full={closedA || undefined} />
            {s.type > 4 && (
              <>
                <path d={`M${b} ${y}V82`} strokeDasharray="2 3" />
                <circle cx={b} cy={y} r={4} data-full={closedB || undefined} />
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}
export function CirclePicture({
  type,
  a,
  b,
  unit,
}: {
  type: string;
  a: Val;
  b: Val | null;
  unit: Unit;
}) {
  const half = { d: 180, r: Math.PI, g: 200 }[unit];
  const sign = { d: "°", r: " rad", g: " g" }[unit];
  if (type === "clock") {
    const small = Math.min((a.n % 12) * 30, 360 - (a.n % 12) * 30);
    const t = ((a.n % 12) * 30 * Math.PI) / 180;
    return (
      <div className="calc-round">
        <svg viewBox="-52 -52 104 104" className="calc-picture" role="img" aria-label="Mặt đồng hồ">
          <circle r={46} />
          {Array.from({ length: 12 }, (_, i) => {
            const q = ((i + 1) * Math.PI) / 6;
            return (
              <text key={i} x={38 * Math.sin(q)} y={-38 * Math.cos(q) + 4}>
                {i + 1}
              </text>
            );
          })}
          <path d="M0 0V-29" strokeWidth={2} />
          <path d={`M0 0L${20 * Math.sin(t)} ${-20 * Math.cos(t)}`} strokeWidth={4} />
        </svg>
        <p>
          <span>{a.n} giờ</span>
          <span>θ₁ = {small}°</span>
          <span>θ₂ = {360 - small}°</span>
        </p>
      </div>
    );
  }
  const angles = [a, ...(b ? [b] : [])];
  return (
    <div className="calc-round">
      <svg
        viewBox={type === "half" ? "-58 -56 116 66" : "-58 -58 116 116"}
        className="calc-picture"
        role="img"
        aria-label="Đường tròn"
      >
        {type === "half" ? <path d="M-46 0A46 46 0 0 1 46 0Z" /> : <circle r={46} />}
        <path d={type === "half" ? "M-56 0H56M0 0V-54" : "M-56 0H56M0 56V-56"} strokeWidth={0.7} />
        {angles.map((v, i) => {
          const t = (v.n / half) * Math.PI;
          const [x, y] = [46 * Math.cos(t), -46 * Math.sin(t)];
          return (
            <g key={i} className="set">
              <path d={`M0 0L${x} ${y}`} strokeWidth={2.4} />
              <path d={`M${x} ${y}V0M${x} ${y}H0`} strokeDasharray="2 3" />
              <circle cx={x} cy={y} r={3} data-full />
            </g>
          );
        })}
      </svg>
      <p>
        {angles.map((v, i) => {
          const t = (v.n / half) * Math.PI;
          return (
            <span key={i}>
              θ{"₁₂"[i]} = {short(v.n)}
              {sign}
              <br />
              cos = {short(Math.abs(Math.cos(t)) < 1e-12 ? 0 : Math.cos(t))}
              <br />
              sin = {short(Math.abs(Math.sin(t)) < 1e-12 ? 0 : Math.sin(t))}
            </span>
          );
        })}
      </p>
    </div>
  );
}
