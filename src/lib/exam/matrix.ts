// Exam matrices: an ordered list of slots, each saying "one question of this kind (and level)
// from this bank, worth this many points". Every student gets their own draw. Pure, so the
// teacher's preview and the server's real draw (stage 5) follow exactly the same rules.
import { z } from "zod";
import type { QuestionBody, QuestionKind, QuestionLevel } from "./questions";
import { compactOptionMedia, optionMediaOf } from "./questions";

export const matrixSlotSchema = z.object({
  bankId: z.string().uuid(),
  kind: z.enum(["mcq", "tf", "short"]),
  /** null = any level in the bank */
  level: z.enum(["nb", "th", "vd", "vdc"]).nullable(),
  points: z.number().min(0).max(100),
  /** a slot pinned to one question (exams made from a Word file): always that question */
  questionId: z.string().uuid().optional(),
  /**
   * a slot drawing from a whole khối, chương or bài of the classification tree (every dạng
   * toán below it); bankId then repeats this id
   */
  topicId: z.string().uuid().optional(),
  /**
   * đúng/sai only: points of statements a–d (question's own order), each earned on its own;
   * absent = the national exam's rule (1 → 10%, 2 → 25%, 3 → 50%, 4 → 100% of points)
   */
  statementPoints: z.array(z.number().min(0).max(100)).length(4).optional(),
});
export const matrixSlotsSchema = z.array(matrixSlotSchema).max(200);
export type MatrixSlot = z.infer<typeof matrixSlotSchema>;

/** Points per question in the 2025 national maths exam: 12 × 0,25 + 4 × 1 + 6 × 0,5 = 10. */
export const THPT_POINTS: Record<QuestionKind, number> = { mcq: 0.25, tf: 1, short: 0.5 };
export const KIND_ORDER: QuestionKind[] = ["mcq", "tf", "short"];

/**
 * How a matrix's đúng/sai questions are scored: "thpt" = the national exam's shares (1 statement
 * right 10%, 2 → 25%, 3 → 50%, 4 → 100%), "even" = each statement a quarter of the question.
 * Stored in the slots themselves: even ⇔ the tf slots carry statementPoints.
 */
export type TfScoring = "thpt" | "even";

export function tfScoring(slots: Pick<MatrixSlot, "kind" | "statementPoints">[]): TfScoring {
  return slots.some((s) => s.kind === "tf" && s.statementPoints) ? "even" : "thpt";
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const sum = (xs: readonly number[]) => xs.reduce((t, x) => t + x, 0);

/** The points of a đúng/sai slot's statements a–d: its own, or the question's split equally. */
export function statementPointsOf(slot: Pick<MatrixSlot, "points" | "statementPoints">): number[] {
  const sp = slot.statementPoints;
  return sp && sp.length === 4 && close(sum(sp), slot.points)
    ? [...sp]
    : [0, 1, 2, 3].map(() => slot.points / 4);
}

/**
 * The slots with their đúng/sai scoring set: "even" keeps each slot's per-statement points
 * (a, b, c, d; equal by default, adding up to the question), "thpt" drops them.
 */
export function withTfScoring(slots: MatrixSlot[], mode: TfScoring): MatrixSlot[] {
  return slots.map((s) => {
    if (s.kind !== "tf") return s;
    const { statementPoints: _old, ...rest } = s;
    return mode === "even" ? { ...rest, statementPoints: statementPointsOf(s) } : rest;
  });
}

/** New points for a đúng/sai question scored by statement: the statements keep their proportions. */
export function scaledStatementPoints(
  slot: Pick<MatrixSlot, "points" | "statementPoints">,
  points: number,
): number[] {
  const sp = statementPointsOf(slot);
  const total = sum(sp);
  return total > 0 ? sp.map((p) => (p * points) / total) : [0, 1, 2, 3].map(() => points / 4);
}

/** What the matrix needs to know about a usable question (not hidden, nothing missing). */
export interface PoolQuestion {
  id: string;
  bankId: string;
  kind: QuestionKind;
  level: QuestionLevel;
  position: number;
  /** the bài, chương and khối above the question's dạng toán (empty: unclassified) */
  topicPath?: string[];
}

export interface MatrixProblem {
  /** slot index (0-based), or null for the whole matrix */
  slot: number | null;
  severity: "error" | "warning";
  message: string;
}

export interface MatrixAnalysis {
  slotCount: number;
  byKind: Record<QuestionKind, { count: number; points: number }>;
  totalPoints: number;
  /** usable questions for each slot */
  poolSizes: number[];
  /** number of different exams (0 when the matrix cannot be filled) */
  distinctExams: number;
  /** expected number of questions two students have in common */
  expectedShared: number;
  problems: MatrixProblem[];
}

/** Whether a question lies in the slot's source: its dạng (bank) or a topic above it. */
export function inSource(slot: Pick<MatrixSlot, "bankId" | "topicId">, q: PoolQuestion): boolean {
  return slot.topicId ? (q.topicPath ?? []).includes(slot.topicId) : q.bankId === slot.bankId;
}

export function poolFor(slot: MatrixSlot, questions: PoolQuestion[]): PoolQuestion[] {
  return questions
    .filter((q) =>
      slot.questionId
        ? q.id === slot.questionId && q.kind === slot.kind
        : inSource(slot, q) &&
          q.kind === slot.kind &&
          (slot.level === null || q.level === slot.level),
    )
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

/** n·(n−1)·…·(n−k+1): ways to fill k slots from n questions without repeating one. */
function arrangements(n: number, k: number): number {
  if (k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r *= n - i;
  return r;
}

const LEVEL_TEXT: Record<QuestionLevel, string> = {
  nb: "nhận biết",
  th: "thông hiểu",
  vd: "vận dụng",
  vdc: "vận dụng cao",
};
const KIND_TEXT: Record<QuestionKind, string> = {
  mcq: "trắc nghiệm",
  tf: "đúng/sai",
  short: "trả lời ngắn",
};

export function analyzeMatrix(
  slots: MatrixSlot[],
  questions: PoolQuestion[],
  banks: { id: string; title: string }[],
  scale = 10,
): MatrixAnalysis {
  const problems: MatrixProblem[] = [];
  const byKind: MatrixAnalysis["byKind"] = {
    mcq: { count: 0, points: 0 },
    tf: { count: 0, points: 0 },
    short: { count: 0, points: 0 },
  };
  const bankTitle = new Map(banks.map((b) => [b.id, b.title]));
  const poolSizes = slots.map((s) => poolFor(s, questions).length);

  slots.forEach((s, i) => {
    byKind[s.kind].count += 1;
    byKind[s.kind].points += s.points;
    if (!bankTitle.has(s.topicId ?? s.bankId))
      problems.push({
        slot: i,
        severity: "error",
        message: `Vị trí ${i + 1}: ${s.topicId ? "nhánh" : "ngân hàng / dạng toán"} không còn tồn tại`,
      });
    else if (s.questionId && poolSizes[i] === 0)
      problems.push({
        slot: i,
        severity: "error",
        message: `Câu ${i + 1}: câu hỏi đã bị xóa hoặc còn thiếu nội dung/đáp án`,
      });
    else if (s.questionId) {
      // pinned: nothing to draw from
    } else if (poolSizes[i] === 0)
      problems.push({
        slot: i,
        severity: "error",
        message: `Vị trí ${i + 1}: “${bankTitle.get(s.topicId ?? s.bankId)}” không có câu ${KIND_TEXT[s.kind]}${s.level ? ` mức ${LEVEL_TEXT[s.level]}` : ""} nào dùng được`,
      });
    else if ((poolSizes[i] ?? 0) < 3)
      problems.push({
        slot: i,
        severity: "warning",
        message: `Vị trí ${i + 1}: chỉ có ${poolSizes[i]} câu để rút, nhiều học sinh sẽ trùng câu (nên có từ 3 câu)`,
      });
    if (s.points === 0)
      problems.push({ slot: i, severity: "warning", message: `Vị trí ${i + 1}: điểm bằng 0` });
  });

  // Count exams and shared questions group by group: slots of one bank and kind compete for the
  // same questions; level-specific slots take from their level, "any level" slots from what is left.
  let distinct = slots.length ? 1 : 0;
  let shared = 0;
  const groups = new Map<string, number[]>();
  const pinned = new Set<string>();
  slots.forEach((s, i) => {
    if (s.questionId) {
      // always the same question: one way to fill it, and every student shares it
      if (pinned.has(s.questionId))
        problems.push({ slot: i, severity: "error", message: `Câu ${i + 1} bị lặp lại trong đề` });
      pinned.add(s.questionId);
      shared += 1;
      return;
    }
    const key = `${s.topicId ? "t" : "b"}|${s.topicId ?? s.bankId}|${s.kind}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  for (const [key, idx] of groups) {
    const [source, bankId, kind] = key.split("|") as ["t" | "b", string, QuestionKind];
    const from = source === "t" ? { bankId, topicId: bankId } : { bankId };
    const all = questions.filter((q) => inSource(from, q) && q.kind === kind && !pinned.has(q.id));
    const specific = new Map<QuestionLevel, number>();
    let anyLevel = 0;
    for (const i of idx) {
      const level = slots[i]!.level;
      if (level) specific.set(level, (specific.get(level) ?? 0) + 1);
      else anyLevel += 1;
    }
    let taken = 0;
    const chance = new Map<string, number>();
    for (const [level, k] of specific) {
      const pool = all.filter((q) => q.level === level);
      distinct *= arrangements(pool.length, k);
      if (pool.length < k && pool.length > 0)
        problems.push({
          slot: idx.find((i) => slots[i]!.level === level) ?? null,
          severity: "error",
          message: `Ngân hàng “${bankTitle.get(bankId) ?? "?"}” có ${pool.length} câu ${KIND_TEXT[kind]} mức ${LEVEL_TEXT[level]} nhưng ma trận cần ${k} câu khác nhau`,
        });
      for (const q of pool) chance.set(q.id, pool.length ? Math.min(1, k / pool.length) : 0);
      taken += k;
    }
    if (anyLevel) {
      const left = all.length - taken;
      distinct *= arrangements(left, anyLevel);
      if (left < anyLevel && all.length > 0)
        problems.push({
          slot: idx.find((i) => slots[i]!.level === null) ?? null,
          severity: "error",
          message: `Ngân hàng “${bankTitle.get(bankId) ?? "?"}” có ${all.length} câu ${KIND_TEXT[kind]} nhưng ma trận cần ${taken + anyLevel} câu khác nhau`,
        });
      const extra = left > 0 ? Math.min(1, anyLevel / left) : 0;
      for (const q of all) {
        const p = chance.get(q.id) ?? 0;
        chance.set(q.id, p + (1 - p) * extra);
      }
    }
    for (const p of chance.values()) shared += p * p;
  }
  if (problems.some((p) => p.severity === "error")) distinct = 0;

  const totalPoints = Math.round(slots.reduce((sum, s) => sum + s.points, 0) * 1000) / 1000;
  if (slots.length && Math.abs(totalPoints - scale) > 1e-6)
    problems.push({
      slot: null,
      severity: "warning",
      message: `Tổng điểm là ${formatPoints(totalPoints)}, chưa bằng ${scale}`,
    });
  if (!slots.length)
    problems.push({ slot: null, severity: "error", message: "Ma trận chưa có vị trí nào" });

  return {
    slotCount: slots.length,
    byKind,
    totalPoints,
    poolSizes,
    distinctExams: distinct,
    expectedShared: shared,
    problems,
  };
}

export function formatPoints(n: number): string {
  return (Math.round(n * 1000) / 1000).toString().replace(".", ",");
}

/** "9.765.625", or "hơn 1 triệu tỉ" for numbers too large to be meaningful. */
export function formatExamCount(n: number): string {
  if (n >= 1e15) return "hơn 1 triệu tỉ";
  return Math.round(n).toLocaleString("vi-VN");
}

// ---------- drawing an exam ----------

/** Small seeded generator (mulberry32) so a preview can be repeated; the server passes crypto randomness. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export interface DrawnItem {
  slot: number;
  questionId: string;
  kind: QuestionKind;
  points: number;
  /** 1-based number of the question in its slot's pool (part of the exam code) */
  poolNumber: number;
  /** order the four options are shown in (original indices), mcq only */
  optionOrder: number[] | null;
  /** order the four statements are shown in (original indices), tf only; absent = a, b, c, d */
  statementOrder?: number[] | null;
  /** đúng/sai scored per statement (copied from the slot); absent = THPT rule */
  statementPoints?: number[] | null;
  /**
   * "Chạy trạm": seconds of each step, set when the attempt starts (one for mcq/short, four for
   * tf in the order the student sees the statements); absent = an ordinary timed exam
   */
  stationSeconds?: number[] | null;
  /** "chạy trạm": steps the student ended early with "Sang câu tiếp" */
  stationSkipped?: boolean[] | null;
  /** "kiểm tra không cần mạng": this paper runs on the student's device (set on every item) */
  local?: boolean;
}

export interface DrawnExam {
  /** questions in the order the student sees them: Phần I, II, III */
  items: DrawnItem[];
  /** one number per slot in matrix order, e.g. "3-1-4-2" */
  code: string;
}

export function drawExam(
  slots: MatrixSlot[],
  questions: PoolQuestion[],
  random: () => number,
  options: { shuffleOptions: boolean; shuffleOrder: boolean; shuffleStatements?: boolean },
  /** questions to steer away from when the pool allows (e.g. a retake after a cancelled attempt) */
  avoid: ReadonlySet<string> = new Set(),
): DrawnExam {
  const used = new Set<string>();
  const picked: (DrawnItem | null)[] = slots.map(() => null);
  // pinned slots first, then level-specific ones, so an "any level" slot never takes a question
  // a later slot needs
  // (a whole khối/chương/bài comes after single dạng toán, which have fewer questions)
  const rank = (s: MatrixSlot) =>
    s.questionId ? 0 : (s.topicId ? 2 : 0) + (s.level === null ? 2 : 1);
  const order = slots.map((s, i) => i).sort((a, b) => rank(slots[a]!) - rank(slots[b]!) || a - b);
  for (const i of order) {
    const slot = slots[i]!;
    const pool = poolFor(slot, questions);
    const free = pool.filter((q) => !used.has(q.id));
    if (!free.length) throw new Error(`Vị trí ${i + 1} không còn câu để rút`);
    const fresh = free.filter((q) => !avoid.has(q.id));
    const from = fresh.length ? fresh : free;
    const q = from[Math.floor(random() * from.length)]!;
    used.add(q.id);
    picked[i] = {
      slot: i,
      questionId: q.id,
      kind: slot.kind,
      points: slot.points,
      poolNumber: pool.indexOf(q) + 1,
      optionOrder:
        slot.kind === "mcq"
          ? options.shuffleOptions
            ? shuffle([0, 1, 2, 3], random)
            : [0, 1, 2, 3]
          : null,
      ...(slot.kind === "tf" && options.shuffleStatements
        ? { statementOrder: shuffle([0, 1, 2, 3], random) }
        : {}),
      ...(slot.kind === "tf" && slot.statementPoints
        ? { statementPoints: slot.statementPoints }
        : {}),
    };
  }
  const allPinned = slots.length > 0 && slots.every((s) => s.questionId);
  const items: DrawnItem[] = [];
  for (const kind of KIND_ORDER) {
    const part = picked.filter((p): p is DrawnItem => p !== null && p.kind === kind);
    items.push(...(options.shuffleOrder ? shuffle(part, random) : part));
  }
  // a Word exam has one question per slot: its code tells the shuffles apart instead
  const code = allPinned ? shuffleCode(items) : picked.map((p) => p!.poolNumber).join("-");
  return { items, code };
}

/** A short number naming one arrangement of a fixed exam, like the "mã đề" of a paper test. */
function shuffleCode(items: DrawnItem[]): string {
  const text = JSON.stringify(items.map((i) => [i.slot, i.optionOrder, i.statementOrder]));
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return String(1000 + ((h >>> 0) % 9000));
}

/** The question as this student sees it: options in their drawn order, answer moved with them. */
export function withOptionOrder(
  body: QuestionBody,
  order: number[] | null,
  statementOrder?: number[] | null,
): QuestionBody {
  if (body.data.kind === "tf" && statementOrder) {
    const d = body.data;
    return {
      ...body,
      optionMedia: compactOptionMedia(optionMediaOf(body, statementOrder)),
      data: {
        ...d,
        statements: statementOrder.map((i) => d.statements[i] ?? "") as typeof d.statements,
        correct: statementOrder.map((i) => d.correct[i] ?? null) as typeof d.correct,
      },
    };
  }
  if (!order || body.data.kind !== "mcq") return body;
  const d = body.data;
  const options = order.map((i) => d.options[i] ?? "") as [string, string, string, string];
  const at = d.correct === null ? -1 : order.indexOf(d.correct);
  return {
    ...body,
    optionMedia: compactOptionMedia(optionMediaOf(body, order)),
    data: { ...d, options, correct: at < 0 ? null : at },
  };
}

export function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] ?? 1;
}

// ---------- points for a whole exam (Word exams) ----------

/** Round to hundredths (score display), nudged so 8.125 → 8.13 despite floating point. */
export function round2(n: number): string {
  return (Math.round((n + Math.sign(n) * 1e-9) * 100) / 100).toString().replace(".", ",");
}

/**
 * Default points per question so the exam adds up to `total`: one kind of question → shared
 * equally; several kinds → the THPT exam's proportions (0,25 / 1 / 0,5) scaled to `total`.
 */
export function defaultPartPoints(
  counts: Record<QuestionKind, number>,
  total: number,
  mode: "auto" | "even" | "thpt" = "auto",
): Record<QuestionKind, number> {
  const kinds = (Object.keys(counts) as QuestionKind[]).filter((k) => counts[k] > 0);
  const n = kinds.reduce((s, k) => s + counts[k], 0);
  if (!n) return { mcq: 0, tf: 0, short: 0 };
  if (mode === "even" || (mode === "auto" && kinds.length === 1)) {
    const each = total / n;
    return { mcq: each, tf: each, short: each };
  }
  const weight = kinds.reduce((s, k) => s + counts[k] * THPT_POINTS[k], 0);
  const f = total / weight;
  return { mcq: THPT_POINTS.mcq * f, tf: THPT_POINTS.tf * f, short: THPT_POINTS.short * f };
}

/**
 * Points actually stored per question: the teacher's per-question values kept in proportion
 * but scaled so that all questions add up to exactly `total`. A paper with every answer right
 * therefore scores `total`, and each right answer is worth its share of it.
 */
export function normalizedPartPoints(
  counts: Record<QuestionKind, number>,
  points: Record<QuestionKind, number>,
  total: number,
): Record<QuestionKind, number> {
  const sum = (Object.keys(counts) as QuestionKind[]).reduce(
    (s, k) => s + counts[k] * points[k],
    0,
  );
  if (sum <= 0) return defaultPartPoints(counts, total, "even");
  const f = total / sum;
  return { mcq: points.mcq * f, tf: points.tf * f, short: points.short * f };
}

/** Assignment scale suggested by an exam: its total points, rounded to hundredths, within 1–100. */
export function suggestedScale(slots: { points: number }[]): number {
  const total = Math.round(slots.reduce((s, x) => s + x.points, 0) * 100) / 100;
  return total >= 1 && total <= 100 ? total : 10;
}
