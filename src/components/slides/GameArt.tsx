// Drawings of the ten ready games ("Trò chơi mẫu"): the little figures that move on the projector and
// a picture for each game in the library. All drawn here as SVG (no pictures from elsewhere).
import type { GameStyle } from "@/lib/slides/game";
import { WHEEL_VALUES } from "@/lib/slides/game-styles";

export const LANE_COLORS = [
  "#ef4444",
  "#3b82f6",
  "#22c55e",
  "#f59e0b",
  "#a855f7",
  "#ec4899",
  "#14b8a6",
  "#f97316",
  "#6366f1",
  "#84cc16",
  "#0ea5e9",
  "#e11d48",
];
export const laneColor = (i: number) => LANE_COLORS[i % LANE_COLORS.length]!;

/** A runner; `fainted` lies them down with stars, `baton` puts the relay stick in the hand. */
export function Runner({
  color,
  moving = true,
  fainted = false,
  baton = false,
  size = 44,
}: {
  color: string;
  moving?: boolean;
  fainted?: boolean;
  baton?: boolean;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 44 44"
      aria-hidden
      className={fainted ? "" : moving ? "game-bob" : ""}
      style={fainted ? { transform: "rotate(-80deg) translateX(-6px)" } : undefined}
    >
      <circle cx="24" cy="8" r="5.5" fill="#fcd9b6" stroke="#7c4a2d" strokeWidth="1" />
      <path d="M19 6 Q24 0 29 6" fill="#3f2a1d" />
      <rect x="18" y="13" width="11" height="13" rx="4" fill={color} />
      <g stroke="#7c4a2d" strokeWidth="3" strokeLinecap="round">
        <line x1="20" y1="15" x2="12" y2="21" className={moving && !fainted ? "game-arm" : ""} />
        <line x1="28" y1="15" x2="35" y2="10" />
        <line x1="21" y1="26" x2="15" y2="38" className={moving && !fainted ? "game-leg" : ""} />
        <line x1="26" y1="26" x2="33" y2="36" className={moving && !fainted ? "game-leg2" : ""} />
      </g>
      {baton ? <rect x="33" y="5" width="3" height="9" rx="1.5" fill="#fbbf24" /> : null}
      {fainted ? <Stars /> : null}
    </svg>
  );
}

function Stars() {
  return (
    <g className="game-spin-slow" style={{ transformOrigin: "24px 4px" }}>
      {[0, 120, 240].map((a) => (
        <path
          key={a}
          transform={`rotate(${a} 24 4) translate(24 -4)`}
          d="M0 -3 L1 -1 L3 0 L1 1 L0 3 L-1 1 L-3 0 L-1 -1 Z"
          fill="#facc15"
        />
      ))}
    </g>
  );
}

export function Boat({
  color,
  spinning = false,
  size = 52,
}: {
  color: string;
  spinning?: boolean;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size * 0.7}
      viewBox="0 0 52 36"
      aria-hidden
      className={spinning ? "game-spin" : "game-rock"}
    >
      <path d="M4 22 H48 L40 32 H12 Z" fill={color} stroke="#1f2937" strokeWidth="1.2" />
      <circle cx="26" cy="14" r="4" fill="#fcd9b6" stroke="#7c4a2d" />
      <rect x="22" y="17" width="8" height="6" rx="2" fill="#fde68a" />
      <line
        x1="16"
        y1="12"
        x2="40"
        y2="30"
        stroke="#7c4a2d"
        strokeWidth="2.2"
        strokeLinecap="round"
        className="game-oar"
      />
      <ellipse cx="41" cy="30" rx="4" ry="2" fill="#7c4a2d" />
    </svg>
  );
}

export function Climber({
  color,
  size = 34,
  fainted = false,
}: {
  color: string;
  size?: number;
  fainted?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 34 34"
      aria-hidden
      className={fainted ? "game-shake" : ""}
    >
      <circle cx="17" cy="7" r="4.5" fill="#fcd9b6" stroke="#7c4a2d" />
      <path d="M12.5 6 Q17 0 21.5 6" fill={color} />
      <rect x="12" y="11" width="10" height="10" rx="3" fill={color} />
      <rect x="20" y="12" width="5" height="8" rx="1.5" fill="#92400e" />
      <g stroke="#7c4a2d" strokeWidth="2.5" strokeLinecap="round">
        <line x1="13" y1="13" x2="7" y2="6" />
        <line x1="21" y1="13" x2="27" y2="7" />
        <line x1="14" y1="21" x2="10" y2="31" />
        <line x1="20" y1="21" x2="25" y2="29" />
      </g>
      {fainted ? <Stars /> : null}
    </svg>
  );
}

export function Rocket({
  color,
  flying = true,
  size = 40,
  fainted = false,
}: {
  color: string;
  flying?: boolean;
  size?: number;
  fainted?: boolean;
}) {
  return (
    <svg
      width={size * 0.7}
      height={size}
      viewBox="0 0 28 40"
      aria-hidden
      className={fainted ? "game-shake" : ""}
    >
      {flying && !fainted ? (
        <path
          d="M10 30 Q14 42 18 30 Z"
          fill="#f97316"
          className="game-flame"
          style={{ transformOrigin: "14px 30px" }}
        />
      ) : null}
      <path
        d="M14 2 Q24 12 21 28 H7 Q4 12 14 2 Z"
        fill="#f1f5f9"
        stroke="#334155"
        strokeWidth="1.2"
      />
      <circle cx="14" cy="14" r="3.5" fill={color} stroke="#334155" />
      <path d="M7 22 L2 31 L8 28 Z M21 22 L26 31 L20 28 Z" fill={color} />
      {fainted ? (
        <path d="M8 34 q3 -3 6 0 q3 3 6 0" stroke="#94a3b8" fill="none" strokeWidth="2" />
      ) : null}
    </svg>
  );
}

/** The prize wheel; `turn` is the rotation in degrees (animated by CSS). */
export function PrizeWheel({
  size = 180,
  turn = 0,
  spinning = false,
}: {
  size?: number;
  turn?: number;
  spinning?: boolean;
}) {
  const n = WHEEL_VALUES.length;
  const colors = ["#f43f5e", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7"];
  return (
    <svg width={size} height={size} viewBox="-52 -56 104 108" aria-hidden>
      <g
        className={spinning ? "game-spin-slow" : ""}
        style={{
          transform: `rotate(${turn}deg)`,
          transition: "transform 2.4s cubic-bezier(.2,.8,.2,1)",
        }}
      >
        {WHEEL_VALUES.map((v, i) => {
          const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
          const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
          const mid = (a0 + a1) / 2;
          return (
            <g key={v}>
              <path
                d={`M0 0 L${48 * Math.cos(a0)} ${48 * Math.sin(a0)} A48 48 0 0 1 ${48 * Math.cos(a1)} ${48 * Math.sin(a1)} Z`}
                fill={colors[i]}
                stroke="#fff"
                strokeWidth="1.5"
              />
              <text
                x={30 * Math.cos(mid)}
                y={30 * Math.sin(mid)}
                fill="#fff"
                fontSize="11"
                fontWeight="700"
                textAnchor="middle"
                dominantBaseline="middle"
              >
                {v}
              </text>
            </g>
          );
        })}
        <circle r="7" fill="#fff" stroke="#334155" strokeWidth="1.5" />
      </g>
      <path d="M0 -44 L-6 -55 H6 Z" fill="#334155" />
    </svg>
  );
}

/** The library's picture of each game. */
export function StyleArt({ style, className = "" }: { style: GameStyle; className?: string }) {
  const box = `relative flex h-28 items-center justify-center overflow-hidden rounded-xl ${className}`;
  switch (style) {
    case "arena":
      return (
        <div className={`${box} bg-gradient-to-br from-indigo-600 to-sky-500`}>
          <div className="flex items-end gap-1.5">
            {[
              [2, 46, "#cbd5e1"],
              [1, 64, "#facc15"],
              [3, 34, "#f59e0b"],
            ].map(([n, h, c]) => (
              <div
                key={n as number}
                className="flex w-10 flex-col items-center justify-start rounded-t-md pt-1 text-lg font-black text-indigo-900"
                style={{ height: h as number, background: c as string }}
              >
                {n}
              </div>
            ))}
          </div>
          <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2 text-xs font-bold text-indigo-700">
            +200
          </span>
        </div>
      );
    case "survival":
      return (
        <div className={`${box} bg-gradient-to-br from-rose-600 to-orange-400`}>
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: 10 }, (_, i) => (
              <span
                key={i}
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${[1, 4, 6, 8].includes(i) ? "bg-white text-rose-600" : "bg-black/25 text-white/60 line-through"}`}
              >
                {i + 1}
              </span>
            ))}
          </div>
        </div>
      );
    case "wheel":
      return (
        <div className={`${box} bg-gradient-to-br from-amber-400 to-pink-500`}>
          <PrizeWheel size={100} spinning />
        </div>
      );
    case "keyword":
      return (
        <div className={`${box} bg-gradient-to-br from-emerald-600 to-teal-400`}>
          <div className="flex gap-1">
            {["H", null, "N", null, "H", "Ọ", null].map((c, i) => (
              <span
                key={i}
                className={`flex h-8 w-7 items-center justify-center rounded border-2 text-lg font-black ${c ? "border-white bg-white text-emerald-700" : "border-white/70 bg-emerald-800/40 text-transparent"}`}
              >
                {c ?? "?"}
              </span>
            ))}
          </div>
        </div>
      );
    case "streak":
      return (
        <div className={`${box} bg-gradient-to-br from-orange-500 to-red-600`}>
          <div className="flex items-end gap-1">
            {[10, 20, 30, 40].map((v, i) => (
              <span
                key={v}
                className="flex items-end justify-center rounded-t bg-white/90 px-1.5 text-sm font-black text-orange-600"
                style={{ height: 18 + i * 14 }}
              >
                {v}
              </span>
            ))}
          </div>
          <span className="absolute right-2 top-2 rounded-full bg-yellow-300 px-2 text-xs font-black text-red-700">
            x4
          </span>
        </div>
      );
    case "relay":
      return (
        <div className={`${box} flex-col gap-1 bg-gradient-to-b from-sky-200 to-lime-200 px-3`}>
          {[0, 1].map((i) => (
            <div key={i} className="relative h-10 w-full rounded bg-[#c2410c]/80">
              <div className="absolute inset-y-0 right-3 w-1 bg-white" />
              <div className="absolute -top-1" style={{ left: i ? "55%" : "30%" }}>
                <Runner color={laneColor(i)} size={40} baton />
              </div>
            </div>
          ))}
        </div>
      );
    case "boat":
      return (
        <div className={`${box} flex-col gap-1 bg-gradient-to-b from-sky-300 to-blue-600 px-3`}>
          {[0, 1].map((i) => (
            <div key={i} className="relative h-10 w-full">
              <div className="absolute" style={{ left: i ? "50%" : "22%", top: 4 }}>
                <Boat color={laneColor(i + 2)} size={50} />
              </div>
            </div>
          ))}
        </div>
      );
    case "climb":
      return (
        <div className={`${box} bg-gradient-to-b from-sky-300 to-sky-100`}>
          <svg
            viewBox="0 0 160 100"
            className="absolute inset-0 h-full w-full"
            preserveAspectRatio="none"
            aria-hidden
          >
            <path d="M0 100 L80 12 L160 100 Z" fill="#78716c" />
            <path d="M66 28 L80 12 L94 28 L86 24 L80 30 L74 24 Z" fill="#fff" />
            <line x1="80" y1="12" x2="80" y2="0" stroke="#1f2937" strokeWidth="1.5" />
            <path d="M80 0 L92 4 L80 8 Z" fill="#ef4444" />
          </svg>
          <div className="absolute" style={{ left: "38%", top: "52%" }}>
            <Climber color={laneColor(4)} />
          </div>
        </div>
      );
    case "tug":
      return (
        <div className={`${box} bg-gradient-to-b from-lime-200 to-lime-400`}>
          <svg viewBox="0 0 160 60" className="h-24 w-full" aria-hidden>
            <line x1="10" y1="34" x2="150" y2="34" stroke="#a16207" strokeWidth="4" />
            <line
              x1="80"
              y1="18"
              x2="80"
              y2="50"
              stroke="#fff"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <rect x="70" y="30" width="6" height="8" fill="#ef4444" />
            {[18, 36, 112, 130].map((x, i) => (
              <g key={x} transform={`translate(${x} 14)`}>
                <circle cx="6" cy="4" r="4" fill="#fcd9b6" />
                <rect
                  x="2"
                  y="8"
                  width="8"
                  height="10"
                  rx="3"
                  fill={i < 2 ? "#3b82f6" : "#ef4444"}
                />
                <line
                  x1="3"
                  y1="18"
                  x2={i < 2 ? -2 : 14}
                  y2="30"
                  stroke="#7c4a2d"
                  strokeWidth="2.5"
                />
                <line
                  x1="9"
                  y1="18"
                  x2={i < 2 ? 6 : 8}
                  y2="30"
                  stroke="#7c4a2d"
                  strokeWidth="2.5"
                />
              </g>
            ))}
          </svg>
        </div>
      );
    case "rocket":
      return (
        <div className={`${box} bg-gradient-to-b from-slate-900 to-indigo-800`}>
          {[12, 30, 58, 77, 88, 45].map((x, i) => (
            <span
              key={x}
              className="absolute h-1 w-1 rounded-full bg-white"
              style={{ left: `${x}%`, top: `${((i * 23) % 80) + 6}%` }}
            />
          ))}
          <span className="absolute right-4 top-3 h-8 w-8 rounded-full bg-yellow-100 shadow-[0_0_14px_#fef9c3]" />
          <div className="absolute" style={{ left: "35%", top: "40%" }}>
            <Rocket color={laneColor(0)} />
          </div>
          <div className="absolute" style={{ left: "55%", top: "55%" }}>
            <Rocket color={laneColor(1)} />
          </div>
        </div>
      );
  }
}
