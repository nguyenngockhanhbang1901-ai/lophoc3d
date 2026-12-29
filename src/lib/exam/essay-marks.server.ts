// The written part of paper exams in the private bucket app-data (no schema change):
//   <owner>/exam-essay/<assignment>/<student>.json   one approved mark, one file a student, so
//                                                    approving many at once never loses one
//   <owner>/exam-essay-de/<assignment>.json          the questions printed after the card
import { dropKept, namesKept, readKept, writeKept } from "@/lib/kept/kept.server";
import type { AssignmentSettings } from "./assignment";
import {
  essayMarkSchema,
  essayTextSchema,
  hasEssay,
  NO_ESSAY_TEXT,
  type EssayMark,
  type EssayText,
} from "./essay";

const folder = (owner: string, exam: string) => `${owner}/exam-essay/${exam}`;
const file = (owner: string, exam: string, student: string) =>
  `${folder(owner, exam)}/${student}.json`;
const textFile = (owner: string, exam: string) => `${owner}/exam-essay-de/${exam}.json`;

export async function readEssayMark(
  owner: string,
  exam: string,
  student: string,
): Promise<EssayMark | null> {
  const v = essayMarkSchema.safeParse(await readKept(file(owner, exam, student)));
  return v.success ? v.data : null;
}
/** The approved written part of a paper; null: none yet, or the exam has no such part. */
export const essayMarkOf = async (
  settings: Pick<AssignmentSettings, "paper" | "essay">,
  attempt: { owner_id: string; assignment_id: string; student_id: string },
): Promise<EssayMark | null> =>
  hasEssay(settings)
    ? readEssayMark(attempt.owner_id, attempt.assignment_id, attempt.student_id)
    : null;
export const writeEssayMark = (owner: string, exam: string, student: string, m: EssayMark) =>
  writeKept(file(owner, exam, student), m);
export const dropEssayMark = (owner: string, exam: string, student: string) =>
  dropKept([file(owner, exam, student)]);
/** Students whose written part is approved. */
export const approvedEssays = async (owner: string, exam: string): Promise<string[]> =>
  (await namesKept(folder(owner, exam)))
    .filter((n) => n.endsWith(".json"))
    .map((n) => n.slice(0, -5));

export async function readEssayText(owner: string, exam: string): Promise<EssayText> {
  const v = essayTextSchema.safeParse(await readKept(textFile(owner, exam)));
  return v.success ? v.data : NO_ESSAY_TEXT;
}
export const writeEssayText = (owner: string, exam: string, t: EssayText) =>
  writeKept(textFile(owner, exam), t);

export async function dropEssays(owner: string, exam: string): Promise<void> {
  const students = await approvedEssays(owner, exam);
  await dropKept([textFile(owner, exam), ...students.map((s) => file(owner, exam, s))]);
}
