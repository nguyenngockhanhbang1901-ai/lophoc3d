// "Dự báo" (pure): from the marks so far, what the term average would be and what the coming
// GK / CK must be for a wanted average. Same weights as termAverage: TX ×1, GK ×2, CK ×3.
import { z } from "zod";
import { round1 } from "./scores";

export interface ForecastMark {
  label: string;
  kind: string;
  value: number | null;
}
const WEIGHT: Record<string, number> = { tx: 1, gk: 2, ck: 3 };

function parts(marks: readonly ForecastMark[]) {
  const counted = marks.filter((m) => WEIGHT[m.kind]);
  const filled = counted.filter((m) => m.value !== null);
  return {
    sum: filled.reduce((a, m) => a + m.value! * WEIGHT[m.kind]!, 0),
    weight: filled.reduce((a, m) => a + WEIGHT[m.kind]!, 0),
    filled: filled.length,
    /** the exams still to come; an empty TX column may never be used, so it is left out */
    coming: counted.filter((m) => m.value === null && m.kind !== "tx"),
  };
}

/** Labels of the exams still to come ("GK", "CK"). */
export const comingExams = (marks: readonly ForecastMark[]): string[] =>
  parts(marks).coming.map((m) => m.label);

export const averageNow = (marks: readonly ForecastMark[]): number | null => {
  const p = parts(marks);
  return p.weight ? round1(p.sum / p.weight) : null;
};

/** The term average if every exam still to come gets `mark`. */
export function averageIf(marks: readonly ForecastMark[], mark: number): number | null {
  const p = parts(marks);
  const w = p.coming.reduce((a, m) => a + WEIGHT[m.kind]!, 0);
  return p.weight + w ? round1((p.sum + mark * w) / (p.weight + w)) : null;
}

export type Need =
  | { kind: "none" }
  /** reached whatever the exams bring */
  | { kind: "sure" }
  | { kind: "mark"; mark: number }
  | { kind: "beyond" };

/** The lowest mark (in tenths) the exams still to come need for this average. */
export function needed(marks: readonly ForecastMark[], target: number): Need {
  const p = parts(marks);
  if (!p.coming.length || !p.weight) return { kind: "none" };
  for (let t = 0; t <= 100; t++)
    if (averageIf(marks, t / 10)! >= target)
      return t === 0 ? { kind: "sure" } : { kind: "mark", mark: t / 10 };
  return { kind: "beyond" };
}

export const TARGETS = [5, 6.5, 8] as const;

export const alertRuleSchema = z.object({
  on: z.boolean(),
  /** warn when the average so far is under this */
  below: z.number().min(1).max(10),
});
export type AlertRule = z.infer<typeof alertRuleSchema>;
export const DEFAULT_ALERT: AlertRule = { on: true, below: 5 };

/** Two marks at least: one bad mark at the start of a term is not a trend. */
export function isLow(marks: readonly ForecastMark[], rule: AlertRule): boolean {
  const now = averageNow(marks);
  return rule.on && now !== null && now < rule.below && parts(marks).filled >= 2;
}

const n = (x: number) => String(x).replace(".", ",");
export function needText(need: Need, coming: readonly string[]): string {
  const exams = coming.join(" và ");
  if (need.kind === "mark") return `${exams} cần từ ${n(need.mark)}`;
  if (need.kind === "sure") return "chắc chắn đạt";
  if (need.kind === "beyond") return "không còn kịp";
  return "";
}
