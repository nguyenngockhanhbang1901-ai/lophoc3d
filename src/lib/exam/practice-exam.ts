// Which questions go into a practice exam. Pure.
import type { QuestionKind, QuestionLevel } from "./questions";

export interface PracticeCandidate {
  key: string;
  id: string;
  kind: QuestionKind;
  level: QuestionLevel;
  lesson: string;
  /** times this class (or student) answered it, and the share of its marks earned */
  seen: number;
  rate: number | null;
}

const HARD: Record<QuestionLevel, number> = { nb: 0, th: 1, vd: 2, vdc: 3 };

/**
 * Each part is filled lesson by lesson in turn, weakest lesson first, so no lesson takes over.
 * Inside a lesson: "new" = questions never met, then the ones done worst; "wrong" = the ones done
 * worst (below 80 %), then new ones. The result goes from easy to hard within each part.
 */
export function choosePractice(
  pool: PracticeCandidate[],
  want: { lessons: string[]; counts: Record<QuestionKind, number>; first: "new" | "wrong" },
  random: () => number = Math.random,
): PracticeCandidate[] {
  const order = (q: PracticeCandidate) => {
    if (q.rate === null) return want.first === "new" ? -1 : 0.8;
    return q.rate;
  };
  const out: PracticeCandidate[] = [];
  for (const kind of ["mcq", "tf", "short"] as const) {
    const queues = want.lessons.map((lesson) =>
      pool
        .filter((q) => q.lesson === lesson && q.kind === kind)
        .map((q) => ({ q, by: order(q), tie: random() }))
        .sort((a, b) => a.by - b.by || a.tie - b.tie)
        .map((x) => x.q),
    );
    const part: PracticeCandidate[] = [];
    while (part.length < want.counts[kind] && queues.some((l) => l.length))
      for (const l of queues) {
        const q = l.shift();
        if (q && part.length < want.counts[kind]) part.push(q);
      }
    out.push(...part.sort((a, b) => HARD[a.level] - HARD[b.level]));
  }
  return out;
}
