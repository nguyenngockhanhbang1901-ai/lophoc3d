// Pure numbers behind the teacher's statistics: score spread, class comparison, lessons, students
// to look after, what a question's real results say about its level and about its key.
import type { QuestionStat } from "./item-stats";
import type { QuestionBody, QuestionLevel } from "./questions";

/** Same words and options (in any order) = the same question; pictures and keys are not compared. */
export function questionKey(body: Pick<QuestionBody, "stem" | "data">): string {
  const d = body.data;
  const squash = (s: string) =>
    s
      .normalize("NFC")
      .toLowerCase()
      .replace(/\\(left|right|displaystyle|,|;|!|\s)|[\s{}$.,:;]/g, "");
  const parts =
    d.kind === "mcq"
      ? [...d.options.map(squash)].sort()
      : d.kind === "tf"
        ? [...d.statements.map(squash)].sort()
        : d.answers.map(squash);
  return [d.kind, squash(body.stem), ...parts].join("|");
}

const r2 = (n: number) => Math.round(n * 100) / 100;
export function mean(list: number[]): number | null {
  return list.length ? r2(list.reduce((s, x) => s + x, 0) / list.length) : null;
}
export function median(list: number[]): number | null {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return r2(s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2);
}

export interface Spread {
  papers: number;
  mean: number | null;
  median: number | null;
  /** share of papers from 5 up, and from 8 up (scores out of 10) */
  passed: number;
  good: number;
  /** papers in [0,1), [1,2) … [9,10] */
  bars: number[];
}
export function spread(scores: number[]): Spread {
  const bars = Array.from({ length: 10 }, () => 0);
  for (const s of scores) bars[Math.min(9, Math.max(0, Math.floor(s + 1e-9)))]!++;
  const share = (min: number) =>
    scores.length ? scores.filter((s) => s >= min - 1e-9).length / scores.length : 0;
  return {
    papers: scores.length,
    mean: mean(scores),
    median: median(scores),
    passed: share(5),
    good: share(8),
    bars,
  };
}

/** Fewer students than this say little about a question. */
export const ENOUGH = 15;

/** The level the results suggest (share of the marks earned), null with too few papers. */
export function suggestLevel(seen: number, rate: number): QuestionLevel | null {
  if (seen < ENOUGH) return null;
  return rate >= 0.8 ? "nb" : rate >= 0.55 ? "th" : rate >= 0.3 ? "vd" : "vdc";
}

export interface QuestionFlag {
  kind: "easy" | "hard" | "key" | "odd";
  text: string;
}

/**
 * What stands out about each question of an exam. "key": the strongest students mostly chose the
 * same answer the key calls wrong, so the key deserves a look; "odd": weak students did better
 * than strong ones.
 */
export function questionFlags(questions: QuestionStat[]): Map<string, QuestionFlag[]> {
  const total = new Map<string, number>();
  for (const q of questions)
    for (const s of q.students) total.set(s.studentId, (total.get(s.studentId) ?? 0) + s.share);
  const out = new Map<string, QuestionFlag[]>();
  for (const q of questions) {
    if (q.answered < ENOUGH || !q.body) continue;
    const flags: QuestionFlag[] = [];
    const rate = q.students.reduce((s, x) => s + x.share, 0) / q.students.length;
    if (rate >= 0.95) flags.push({ kind: "easy", text: "Quá dễ: gần như cả lớp đúng" });
    if (rate <= 0.2) flags.push({ kind: "hard", text: "Quá khó: rất ít em đúng" });
    // ranked by the rest of the paper, so the question does not vote on itself
    const ranked = q.students
      .filter((s) => s.verdict !== "blank")
      .map((s) => ({ ...s, rest: (total.get(s.studentId) ?? 0) - s.share }))
      .sort((a, b) => b.rest - a.rest);
    const n = Math.max(5, Math.round(ranked.length * 0.27));
    const top = ranked.slice(0, n);
    const low = ranked.slice(-n);
    const d = q.body.data;
    if (d.kind === "mcq" && d.correct !== null) {
      for (const [i, letter] of ["A", "B", "C", "D"].entries()) {
        const chose = top.filter((s) => s.answer === letter).length;
        if (i !== d.correct && chose / top.length >= 0.6)
          flags.push({
            kind: "key",
            text: `Nên xem lại đáp án: ${chose}/${top.length} em điểm cao nhất chọn ${letter}, đáp án đang là ${"ABCD"[d.correct]}`,
          });
      }
    }
    if (d.kind === "tf")
      for (const [i, letter] of ["a", "b", "c", "d"].entries()) {
        const key = d.correct[i];
        if (key === null || key === undefined) continue;
        const against = top.filter((s) => s.answer.includes(`${letter}${key ? "S" : "Đ"}`)).length;
        if (against / top.length >= 0.8)
          flags.push({
            kind: "key",
            text: `Nên xem lại đáp án ý ${letter}: ${against}/${top.length} em điểm cao nhất trả lời ngược đáp án`,
          });
      }
    const avg = (list: typeof ranked) => list.reduce((s, x) => s + x.share, 0) / list.length;
    if (
      !flags.some((f) => f.kind === "key") &&
      ranked.length >= 2 * n &&
      avg(low) - avg(top) >= 0.15
    )
      flags.push({
        kind: "odd",
        text: "Bất thường: em điểm thấp lại làm đúng nhiều hơn em điểm cao",
      });
    if (flags.length) out.set(q.questionId, flags);
  }
  return out;
}

export interface Attention {
  reasons: string[];
  /** larger = sooner */
  weight: number;
}
/** Scores (out of 10) in time order, and how many of the class's last exams were missed. */
export function needsAttention(scores: number[], missed: number): Attention | null {
  const reasons: string[] = [];
  let weight = 0;
  const recent = mean(scores.slice(-3));
  const before = mean(scores.slice(0, -3));
  const show = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
  if (recent !== null && scores.length >= 2 && recent < 5) {
    reasons.push(`Trung bình các bài gần đây ${show(recent)}`);
    weight += 5 - recent;
  }
  if (recent !== null && before !== null && scores.length >= 5 && before - recent >= 1.5) {
    reasons.push(`Tụt ${show(before - recent)} điểm so với trước`);
    weight += before - recent;
  }
  if (missed >= 2) {
    reasons.push(`Không làm ${missed} trong 5 bài gần nhất`);
    weight += missed;
  }
  return reasons.length ? { reasons, weight } : null;
}
