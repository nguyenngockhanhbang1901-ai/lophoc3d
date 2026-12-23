// Per-question analysis of an assignment for the teacher: for every question that appeared in
// the counted papers, how many students got it, answered it, got it right, partly right
// (đúng/sai) or wrong, and who. Answers are put back into the question's own order, so the
// letters match the question as the teacher wrote it, whatever shuffle each student saw.
import { toOriginalAnswer } from "./assignment";
import type { StudentAnswer } from "./grading";
import type { DrawnItem } from "./matrix";
import type { QuestionBody, QuestionKind } from "./questions";
import { answerText } from "./review";

export type Verdict = "correct" | "partial" | "wrong" | "blank";

export interface PaperForStats {
  studentId: string;
  fullName: string;
  items: Pick<DrawnItem, "questionId" | "kind" | "slot" | "optionOrder" | "statementOrder">[];
  /** answers in the order the student saw them */
  answers: (StudentAnswer | null)[];
  /** score share of each item (1 = full marks) */
  shares: number[];
}

export interface StudentOnQuestion {
  studentId: string;
  fullName: string;
  verdict: Verdict;
  /** "B", "aĐ bS cĐ dS", "2,5" — in the question's own order */
  answer: string;
  share: number;
}

/** One statement (ý) of a đúng/sai question, among the students who answered the question. */
export interface StatementStat {
  right: number;
  /** names */
  wrong: string[];
  /** answered the question but left this statement out */
  blank: string[];
}

export interface QuestionStat {
  questionId: string;
  kind: QuestionKind;
  /** position for sorting: part first, then where it sits in the exam */
  order: number;
  body: QuestionBody | null;
  /** students whose paper had this question */
  seen: number;
  answered: number;
  correct: number;
  partial: number;
  wrong: number;
  blank: number;
  /** mcq only: how many chose each option (question's own A–D) */
  choices: number[] | null;
  /** đúng/sai only: ý a–d in the question's own order (null where it has no key) */
  statements: (StatementStat | null)[] | null;
  students: StudentOnQuestion[];
}

const PART: Record<QuestionKind, number> = { mcq: 0, tf: 1, short: 2 };

function blankAnswer(a: StudentAnswer | null): boolean {
  if (!a) return true;
  if (a.kind === "mcq") return a.choice === null;
  if (a.kind === "tf") return a.choices.every((c) => c === null);
  return !a.text.trim();
}

export function questionStats(
  papers: PaperForStats[],
  bodies: Map<string, QuestionBody>,
): QuestionStat[] {
  const stats = new Map<string, QuestionStat>();
  for (const paper of papers) {
    paper.items.forEach((item, i) => {
      let s = stats.get(item.questionId);
      if (!s) {
        s = {
          questionId: item.questionId,
          kind: item.kind,
          order: PART[item.kind] * 100_000 + (item.slot ?? i) * 10 + 0,
          body: bodies.get(item.questionId) ?? null,
          seen: 0,
          answered: 0,
          correct: 0,
          partial: 0,
          wrong: 0,
          blank: 0,
          choices: item.kind === "mcq" ? [0, 0, 0, 0] : null,
          statements: null,
          students: [],
        };
        stats.set(item.questionId, s);
      }
      s.order = Math.min(s.order, PART[item.kind] * 100_000 + (item.slot ?? i) * 10);
      const shown = paper.answers[i] ?? null;
      const original = toOriginalAnswer(item, shown);
      const share = paper.shares[i] ?? 0;
      const verdict: Verdict = blankAnswer(original)
        ? "blank"
        : share >= 1
          ? "correct"
          : share > 0
            ? "partial"
            : "wrong";
      s.seen++;
      s[verdict]++;
      if (verdict !== "blank") s.answered++;
      if (s.choices && original?.kind === "mcq" && original.choice !== null)
        s.choices[original.choice] = (s.choices[original.choice] ?? 0) + 1;
      const key = s.body?.data;
      if (key?.kind === "tf") {
        s.statements ??= key.correct.map((c) =>
          c === null ? null : { right: 0, wrong: [], blank: [] },
        );
        if (original?.kind === "tf" && verdict !== "blank")
          s.statements.forEach((x, k) => {
            if (!x) return;
            const c = original.choices[k] ?? null;
            if (c === null) x.blank.push(paper.fullName);
            else if (c === key.correct[k]) x.right++;
            else x.wrong.push(paper.fullName);
          });
      }
      s.students.push({
        studentId: paper.studentId,
        fullName: paper.fullName,
        verdict,
        answer: answerText(original),
        share,
      });
    });
  }
  const names = (list: string[]) => [...list].sort((a, b) => a.localeCompare(b, "vi"));
  const byName = (a: StudentOnQuestion, b: StudentOnQuestion) =>
    a.fullName.localeCompare(b.fullName, "vi");
  return [...stats.values()]
    .map((s) => ({
      ...s,
      statements:
        s.statements?.map((x) => x && { ...x, wrong: names(x.wrong), blank: names(x.blank) }) ??
        null,
      students: s.students.sort(byName),
    }))
    .sort((a, b) => a.order - b.order || a.questionId.localeCompare(b.questionId));
}

/** Share of students who answered (0–1); 0 when nobody did. */
export function rate(part: number, of: number): number {
  return of > 0 ? part / of : 0;
}

/** The statement fewest students got right; null when everyone got everything or on a tie of all. */
export function hardestStatement(q: Pick<QuestionStat, "statements" | "answered">): number | null {
  const list = (q.statements ?? []).flatMap((s, i) => (s ? [{ i, right: s.right }] : []));
  const low = Math.min(...list.map((x) => x.right));
  if (!list.length || low >= q.answered || list.every((x) => x.right === low)) return null;
  return list.find((x) => x.right === low)!.i;
}

export function percent(x: number): string {
  return `${Math.round(x * 100)}%`;
}

export interface AnswerGroup {
  /** the answer as written in the question's own order ("B", "aĐ bS cĐ dS", "2,5") */
  answer: string;
  students: StudentOnQuestion[];
}

/**
 * Students who did not get full marks, grouped by the answer they gave, the most common wrong
 * answer first (ties by the answer itself, so B comes before C). Partly right đúng/sai answers
 * are included: they are not the key either.
 */
export function wrongGroups(q: Pick<QuestionStat, "students">): AnswerGroup[] {
  const groups = new Map<string, StudentOnQuestion[]>();
  for (const s of q.students) {
    if (s.verdict !== "wrong" && s.verdict !== "partial") continue;
    groups.set(s.answer, [...(groups.get(s.answer) ?? []), s]);
  }
  return [...groups.entries()]
    .map(([answer, students]) => ({ answer, students }))
    .sort(
      (a, b) => b.students.length - a.students.length || a.answer.localeCompare(b.answer, "vi"),
    );
}
