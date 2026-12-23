// The unit circle on a slide. Pure.
import { z } from "zod";

export const TRIG_FNS = ["sin", "cos", "tan", "cot"] as const;
export type TrigFn = (typeof TRIG_FNS)[number];
export const trigSchema = z.object({
  /** where the angle starts, degrees */
  deg: z.number().min(-720).max(720),
  show: z.array(z.enum(TRIG_FNS)).max(4),
  rad: z.boolean().optional(),
  /** stops at 0°, 30°, 45°, 60°… */
  snap: z.boolean().optional(),
});
export type Trig = z.infer<typeof trigSchema>;
export const newTrig = (): Trig => ({ deg: 30, show: ["sin", "cos"], rad: true, snap: true });
export const TRIG_COLOR: Record<TrigFn, string> = {
  sin: "#dc2626",
  cos: "#2563eb",
  tan: "#059669",
  cot: "#d97706",
};

export const norm = (deg: number) => ((deg % 360) + 360) % 360;
const SPECIAL = Array.from({ length: 24 }, (_, i) => i * 15).filter(
  (d) => d % 30 === 0 || d % 45 === 0,
);
/** The nearest special angle when within `reach` degrees, else a whole degree. */
export function snapAngle(deg: number, reach = 4): number {
  const d = norm(deg);
  for (const s of [...SPECIAL, 360]) if (Math.abs(d - s) <= reach) return norm(s);
  return norm(Math.round(d));
}

const ROOT: [number, string][] = [
  [0, "0"],
  [0.5, "\\frac{1}{2}"],
  [Math.SQRT1_2, "\\frac{\\sqrt2}{2}"],
  [Math.sqrt(3) / 2, "\\frac{\\sqrt3}{2}"],
  [1, "1"],
  [1 / Math.sqrt(3), "\\frac{\\sqrt3}{3}"],
  [Math.sqrt(3), "\\sqrt3"],
];
export function trigValue(fn: TrigFn, deg: number): number | null {
  const d = norm(deg);
  const r = (d * Math.PI) / 180;
  if (fn === "sin") return Math.sin(r);
  if (fn === "cos") return Math.cos(r);
  if (fn === "tan") return d % 180 === 90 ? null : Math.tan(r);
  return d % 180 === 0 ? null : 1 / Math.tan(r);
}
/** The value as TeX: exact at special angles, else three decimals. */
export function trigTex(fn: TrigFn, deg: number): string {
  const v = trigValue(fn, deg);
  if (v === null) return "\\text{không xác định}";
  const special = SPECIAL.includes(norm(deg));
  const hit = special ? ROOT.find(([n]) => Math.abs(Math.abs(v) - n) < 1e-9) : undefined;
  if (hit) return hit[0] === 0 ? "0" : `${v < 0 ? "-" : ""}${hit[1]}`;
  return `\\approx ${v.toFixed(3).replace(".", "{,}")}`;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** 150 → \frac{5\pi}{6} */
export function radTex(deg: number): string {
  const d = Math.round(deg);
  if (!d) return "0";
  const g = gcd(Math.abs(d), 180);
  const p = Math.abs(d) / g;
  const q = 180 / g;
  const top = `${p === 1 ? "" : p}\\pi`;
  return `${d < 0 ? "-" : ""}${q === 1 ? top : `\\frac{${top}}{${q}}`}`;
}
