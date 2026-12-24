// "Phúc khảo" (pure): a student points at a place on a paper that was handed back and says what
// they do not agree with or understand; the teacher answers and may change the mark. The student
// writes one file (questions) and the teacher another (answers), so neither writes over the other.
import { z } from "zod";

/** Open this long after a paper was handed back, unless the teacher says otherwise. */
export const APPEAL_DAYS = 7;
export const MOST_ASKS = 10;

const share = z.number().min(0).max(1);
/** A small picture of the place, so it is still known after the paper was corrected and redrawn. */
const cut = z
  .string()
  .max(80_000)
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/);
export const newAskSchema = z.object({
  page: z.number().int().min(0).max(30),
  x: share,
  y: share,
  /** height / width of the page it was pointed at */
  ratio: z.number().min(0.05).max(20),
  cut,
  text: z.string().trim().min(1, "Em hãy viết điều thắc mắc").max(500),
});
export type NewAsk = z.infer<typeof newAskSchema>;
const mark = z.number().nullable();
const askSchema = newAskSchema.extend({
  id: z.string().uuid(),
  at: z.number(),
  /** the mark of the paper when it was asked */
  score: mark,
});
export type Ask = z.infer<typeof askSchema>;
const answerSchema = z.object({ text: z.string().max(1000), at: z.number(), score: mark });
export type Answer = z.infer<typeof answerSchema>;
export type AskView = Ask & { answer: Answer | null };

export function readAsks(v: unknown): Ask[] {
  const r = z.object({ asks: z.array(askSchema) }).safeParse(v);
  return r.success ? r.data.asks : [];
}
export function readAnswers(v: unknown): Record<string, Answer> {
  const r = z.object({ answers: z.record(z.string(), answerSchema) }).safeParse(v);
  return r.success ? r.data.answers : {};
}
export const join = (asks: readonly Ask[], answers: Record<string, Answer>): AskView[] =>
  [...asks].sort((a, b) => a.at - b.at).map((a) => ({ ...a, answer: answers[a.id] ?? null }));

export const ruleSchema = z.object({
  /** the last moment to ask; null: not taken for this test */
  until: z.string().datetime({ offset: true }).nullable(),
});
export type AppealRule = z.infer<typeof ruleSchema>;

/** Until when students may ask; null when they may not. */
export function appealUntil(rule: unknown, releasedAt: string | null): string | null {
  const own = ruleSchema.safeParse(rule);
  if (own.success) return own.data.until;
  return releasedAt
    ? new Date(new Date(releasedAt).getTime() + APPEAL_DAYS * 86_400_000).toISOString()
    : null;
}
export const isOpen = (until: string | null, now = Date.now()) =>
  until !== null && new Date(until).getTime() > now;

/** The page still has the shape it had: the pin can be drawn on it. */
export const samePage = (ratio: number, now: number) => Math.abs(ratio / now - 1) < 0.004;
