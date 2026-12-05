// Turning stored question rows (without pictures) into the usable pool a matrix draws from.
import type { PoolQuestion } from "./matrix";
import {
  questionDataSchema,
  questionGaps,
  type OptionMedia,
  type QuestionKind,
  type QuestionLevel,
} from "./questions";

export const POOL_COLUMNS =
  "id,bank_id,kind,level,position,hidden,stem:body->>stem,data:body->data," +
  // only the kinds of the option pictures (not the pictures), so image-only options count as filled
  "om0:body->optionMedia->0->>kind,om1:body->optionMedia->1->>kind,om2:body->optionMedia->2->>kind,om3:body->optionMedia->3->>kind";

export interface PoolRow {
  id: string;
  bank_id: string;
  kind: QuestionKind;
  level: QuestionLevel;
  position: number;
  hidden: boolean;
  stem: string | null;
  data: unknown;
  om0?: string | null;
  om1?: string | null;
  om2?: string | null;
  om3?: string | null;
}

/** Placeholders standing for the option pictures a row has (enough for questionGaps). */
function pictureFlags(q: PoolRow): OptionMedia | null {
  const kinds = [q.om0, q.om1, q.om2, q.om3];
  if (!kinds.some(Boolean)) return null;
  return kinds.map((k) => (k ? { kind: "image" as const, src: "-" } : null)) as OptionMedia;
}

/** Questions that can go into an exam: not hidden and nothing missing. */
export function toPool(
  rows: PoolRow[],
  /** bank id → the bài, chương, khối above it, so slots can draw from a whole branch */
  paths?: Map<string, string[]>,
): PoolQuestion[] {
  const out: PoolQuestion[] = [];
  for (const q of rows) {
    if (q.hidden) continue;
    const parsed = questionDataSchema.safeParse(q.data);
    if (!parsed.success) continue;
    if (
      questionGaps({
        stem: q.stem ?? "",
        media: null,
        optionMedia: pictureFlags(q),
        explanation: "",
        data: parsed.data,
      }).length
    )
      continue;
    out.push({
      id: q.id,
      bankId: q.bank_id,
      kind: q.kind,
      level: q.level,
      position: q.position,
      ...(paths ? { topicPath: paths.get(q.bank_id) ?? [] } : {}),
    });
  }
  return out;
}
