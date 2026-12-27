// What "Báo cáo bài tập" needs from the database, and its own record (JSON in "app-data", one file
// a homework). Three files, each with one writer: hw-ai what the AI wrote, hw-say what the teacher
// decided, hw-back what students were given back (the only one of which a student gets their part).
import { keyText } from "@/lib/slides/game-run";
import { STATEMENT_LETTERS, OPTION_LETTERS } from "@/lib/exam/questions";
import type { ReviewQuestion } from "@/lib/exam/review";
import type { GameQuestion } from "@/lib/slides/game";
import { dropKept, readKept, writeKept } from "@/lib/kept/kept.server";
import { backsSchema, NOTHING_SAID, saySchema, type Backs, type Mode, type Say } from "./ai-review";
import { EMPTY, recordSchema, type AiQuestion, type Record_ } from "./ai-mark";

const file = (owner: string, id: string) => `${owner}/hw-ai/${id}.json`;

export async function readRecord(owner: string, id: string): Promise<Record_> {
  const v = recordSchema.safeParse(await readKept(file(owner, id)));
  return v.success ? v.data : EMPTY;
}
export const writeRecord = (owner: string, id: string, r: Record_) => writeKept(file(owner, id), r);

const sayFile = (owner: string, id: string) => `${owner}/hw-say/${id}.json`;
/** `mode`: what counts until the teacher chooses. "Sửa bài" of an exam has its mark already. */
export async function readSay(owner: string, id: string, mode: Mode): Promise<Say> {
  const v = saySchema.safeParse(await readKept(sayFile(owner, id)));
  return v.success ? v.data : { ...NOTHING_SAID, mode };
}
export const writeSay = (owner: string, id: string, s: Say) => writeKept(sayFile(owner, id), s);

const backFile = (owner: string, id: string) => `${owner}/hw-back/${id}.json`;
export async function readBacks(owner: string, id: string): Promise<Backs> {
  const v = backsSchema.safeParse(await readKept(backFile(owner, id)));
  return v.success ? v.data : {};
}
export const writeBacks = (owner: string, id: string, b: Backs) =>
  writeKept(backFile(owner, id), b);

export const dropRecord = (owner: string, id: string) =>
  dropKept([
    file(owner, id),
    sayFile(owner, id),
    backFile(owner, id),
    `${owner}/hw-prints/${id}.json`,
  ]);

const image = (m: { kind: string; src?: string | undefined } | null | undefined) =>
  m?.kind === "image" ? (m.src ?? null) : null;

/** A question of the homework itself. */
export function asAiQuestion(q: GameQuestion, label: string): AiQuestion {
  const d = q.data;
  return {
    label,
    text: [
      q.stem,
      ...(d.kind === "mcq" ? d.options.map((o, i) => `${OPTION_LETTERS[i]}. ${o}`) : []),
      ...(d.kind === "tf" ? d.statements.map((o, i) => `${STATEMENT_LETTERS[i]}) ${o}`) : []),
    ].join("\n"),
    key: d.kind === "essay" ? "" : keyText(q),
    solution: q.explanation ?? "",
    image: image(q.media),
  };
}
/** A question of "Sửa bài", as it stood on this student's own paper. */
export function asFixQuestion(label: string, r: ReviewQuestion): AiQuestion {
  const c = r.correct;
  return {
    label,
    text: [
      r.stem,
      ...r.options.map((o, i) => `${OPTION_LETTERS[i]}. ${o}`),
      ...r.statements.map((o, i) => `${STATEMENT_LETTERS[i]}) ${o}`),
    ].join("\n"),
    key:
      c.kind === "mcq"
        ? c.choice === null
          ? ""
          : `${OPTION_LETTERS[c.choice]}. ${r.options[c.choice] ?? ""}`
        : c.kind === "tf"
          ? c.values
              .map((v, i) => `${STATEMENT_LETTERS[i]}) ${v === null ? "?" : v ? "Đúng" : "Sai"}`)
              .join(", ")
          : c.answers.filter(Boolean).join(" hoặc "),
    solution: r.explanation,
    image: image(r.media),
  };
}
