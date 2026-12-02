// Points of an exam made from a Word file: the teacher gives each part (Phần I, II, III) a total,
// shared equally among its questions (and among the four statements of a đúng/sai question),
// then may change any question or statement by hand. Pure, so the settings screen, its preview
// and the server build the same slots.
import { KIND_ORDER, defaultPartPoints, type MatrixSlot } from "./matrix";
import type { QuestionKind, QuestionLevel } from "./questions";

export interface QuestionScore {
  points: number;
  /** đúng/sai only: points of statements a–d */
  statementPoints: number[] | null;
}

export interface PointsPlan {
  /** per question, in file order */
  scores: QuestionScore[];
  /** đúng/sai scored by the national exam's rule instead of statement by statement */
  tfThpt: boolean;
}

/** Part names on the exam paper. */
export const PART: Record<QuestionKind, string> = {
  mcq: "Phần I – trắc nghiệm",
  tf: "Phần II – đúng/sai",
  short: "Phần III – trả lời ngắn",
};

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Hundredths for display: 0.6 → "0,6", 0.8333 → "0,83". */
export function showPoints(n: number): string {
  return (Math.round((n + Math.sign(n) * 1e-9) * 100) / 100).toString().replace(".", ",");
}

/** "0,6" or "0.6" → 0.6; null when it is not a number from 0 to 100. */
export function parsePoints(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= 100 ? n : null;
}

function spread(points: number): number[] {
  return [0, 1, 2, 3].map(() => r6(points / 4));
}

/** Part totals to start from: 10 points, shared like defaultPartPoints, rounded to hundredths. */
export function initialPartTotals(kinds: QuestionKind[], total = 10): Record<QuestionKind, number> {
  const counts: Record<QuestionKind, number> = { mcq: 0, tf: 0, short: 0 };
  for (const k of kinds) counts[k] += 1;
  const each = defaultPartPoints(counts, total);
  const used = KIND_ORDER.filter((k) => counts[k] > 0);
  const totals: Record<QuestionKind, number> = { mcq: 0, tf: 0, short: 0 };
  let left = total;
  used.forEach((k, i) => {
    totals[k] = i === used.length - 1 ? r6(left) : Math.round(each[k] * counts[k] * 100) / 100;
    left -= totals[k];
  });
  return totals;
}

/** Every question of each part gets an equal share of the part's total. */
export function planFromParts(
  kinds: QuestionKind[],
  totals: Record<QuestionKind, number>,
  tfThpt = false,
): PointsPlan {
  const n = (k: QuestionKind) => kinds.filter((x) => x === k).length;
  return {
    tfThpt,
    scores: kinds.map((k) => {
      const points = r6(totals[k] / n(k));
      return { points, statementPoints: k === "tf" ? spread(points) : null };
    }),
  };
}

/** One part's total shared equally again; other parts are left as they are. */
export function setPartTotal(
  plan: PointsPlan,
  kinds: QuestionKind[],
  kind: QuestionKind,
  total: number,
): PointsPlan {
  const n = kinds.filter((k) => k === kind).length;
  if (!n) return plan;
  const points = r6(total / n);
  return {
    ...plan,
    scores: plan.scores.map((s, i) =>
      kinds[i] === kind ? { points, statementPoints: kind === "tf" ? spread(points) : null } : s,
    ),
  };
}

/** A question's points typed by hand; a đúng/sai question shares them equally among a–d. */
export function setQuestionPoints(plan: PointsPlan, index: number, points: number): PointsPlan {
  return {
    ...plan,
    scores: plan.scores.map((s, i) =>
      i === index ? { points, statementPoints: s.statementPoints ? spread(points) : null } : s,
    ),
  };
}

/** One statement's points typed by hand; the question is worth the four together. */
export function setStatementPoints(
  plan: PointsPlan,
  index: number,
  statement: number,
  points: number,
): PointsPlan {
  return {
    ...plan,
    scores: plan.scores.map((s, i) => {
      if (i !== index || !s.statementPoints) return s;
      const statementPoints = s.statementPoints.map((p, j) => (j === statement ? points : p));
      return { points: r6(statementPoints.reduce((a, b) => a + b, 0)), statementPoints };
    }),
  };
}

export function partTotal(plan: PointsPlan, kinds: QuestionKind[], kind: QuestionKind): number {
  return r6(plan.scores.reduce((s, x, i) => s + (kinds[i] === kind ? x.points : 0), 0));
}

export function planTotal(plan: PointsPlan): number {
  return r6(plan.scores.reduce((s, x) => s + x.points, 0));
}

/** What the server is sent per question: no per-statement points when đúng/sai follows THPT. */
export function planScores(plan: PointsPlan): QuestionScore[] {
  return plan.scores.map((s) => ({
    points: s.points,
    statementPoints: plan.tfThpt ? null : s.statementPoints,
  }));
}

/** Slots in exam order (Phần I, II, III; file order inside a part), each pinned to one question. */
export function pinnedSlots(
  bankId: string,
  questions: { id: string; kind: QuestionKind; level: QuestionLevel; position: number }[],
  /** per position in the file */
  scores: { points: number; statementPoints?: number[] | null | undefined }[],
): MatrixSlot[] {
  return KIND_ORDER.flatMap((kind) =>
    questions
      .filter((q) => q.kind === kind)
      .sort((a, b) => a.position - b.position)
      .map((q) => {
        const score = scores[q.position];
        const statementPoints = kind === "tf" ? score?.statementPoints : null;
        return {
          bankId,
          kind,
          level: q.level,
          // per-statement points decide the question's points
          points: statementPoints
            ? r6(statementPoints.reduce((s, p) => s + p, 0))
            : (score?.points ?? 0),
          questionId: q.id,
          ...(statementPoints ? { statementPoints } : {}),
        };
      }),
  );
}

/** Points must add up to something: an exam worth nothing cannot be graded. */
export function examPointsProblem(slots: { points: number }[]): string | null {
  const total = slots.reduce((s, x) => s + x.points, 0);
  if (total <= 0) return "Tổng điểm của đề phải lớn hơn 0";
  if (total > 100.000001) return "Tổng điểm của đề không quá 100";
  return null;
}

/** The plan of an exam already given: its questions' points as stored. */
export function planFromSlots(
  slots: { kind: QuestionKind; points: number; statementPoints?: number[] | null | undefined }[],
): PointsPlan {
  const tf = slots.filter((s) => s.kind === "tf");
  return {
    // đúng/sai without per-statement points is scored the THPT way
    tfThpt: tf.length > 0 && tf.every((s) => !s.statementPoints),
    scores: slots.map((s) => ({
      points: s.points,
      statementPoints: s.kind === "tf" ? (s.statementPoints ?? spread(s.points)) : null,
    })),
  };
}

/** Did the teacher change anything that changes a score? */
export function samePlan(a: PointsPlan, b: PointsPlan): boolean {
  return JSON.stringify(planScores(a)) === JSON.stringify(planScores(b));
}
