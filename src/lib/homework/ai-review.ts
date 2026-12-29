// "Báo cáo bài tập" (pure): what the teacher decided, kept apart from what the AI wrote so that
// neither can undo the other; and what is given back to the students, with or without a mark.
import { z } from "zod";
import {
  fromOf,
  NO_REASON,
  openTasks,
  pairOf,
  recordSchema,
  reportAnswer,
  VERDICTS,
  type AiData,
  type AiPhoto,
  type Record_,
  type Report,
  type StudentLine,
  type Verdict,
} from "./ai-mark";

/** "score": a mark out of 10; "tell": only which questions are wrong, for homework whose answers are known. */
export const MODES = ["score", "tell"] as const;
export type Mode = (typeof MODES)[number];
export const MODE_LABEL: Record<Mode, string> = {
  score: "Lấy điểm",
  tell: "Không lấy điểm, chỉ báo câu sai",
};

// ---------- the teacher's own words ----------

export const saySchema = z.object({
  mode: z.enum(MODES),
  /** "Sửa bài": the right answers (not the worked solutions) are shown while it is being done */
  keyNow: z.boolean().optional(),
  answers: recordSchema.shape.answers,
  judged: recordSchema.shape.judged,
  /** by pair of photos; "ask" = not decided after all */
  twins: z.record(z.string().max(130), z.enum(["fine", "copy", "ask"])),
});
export type Say = z.infer<typeof saySchema>;
export const NOTHING_SAID: Say = { mode: "score", answers: {}, judged: {}, twins: {} };
export const sayPatchSchema = saySchema.partial();
export type SayPatch = z.infer<typeof sayPatchSchema>;
export function applySay(s: Say, p: SayPatch): Say {
  const judged = { ...s.judged };
  for (const [k, list] of Object.entries(p.judged ?? {})) judged[k] = { ...judged[k], ...list };
  return {
    mode: p.mode ?? s.mode,
    ...((p.keyNow ?? s.keyNow) === undefined ? {} : { keyNow: p.keyNow ?? s.keyNow }),
    answers: { ...s.answers, ...p.answers },
    judged,
    twins: { ...s.twins, ...p.twins },
  };
}

const photosOf = (d: AiData, studentId: string, questionId: string) =>
  d.photos.filter((p) => !p.old && p.studentId === studentId && p.questionId === questionId);
/** What a teacher's decision hangs on: the photos alone, not the answer or the AI. */
export const seenBy = (photos: readonly AiPhoto[]) => `gv-${fromOf(photos, "")}`;

/** The AI's record with the teacher's decisions on top. */
export function withSay(d: AiData, r: Record_, s: Say): Record_ {
  const out: Record_ = {
    ...r,
    answers: { ...r.answers, ...s.answers },
    judged: { ...r.judged },
    twins: r.twins.map((t) => {
      const x = s.twins[pairOf(t.a, t.b)];
      return x ? { ...t, fine: x === "fine", copy: x === "copy" } : t;
    }),
  };
  for (const [studentId, list] of Object.entries(s.judged))
    for (const [questionId, j] of Object.entries(list)) {
      const photos = photosOf(d, studentId, questionId);
      // another photo since: the AI judges again, and the teacher is asked again
      if (!photos.length || seenBy(photos) !== j.from) continue;
      const ref = d.students
        .find((x) => x.id === studentId)
        ?.items.find((x) => x.questionId === questionId)?.ref;
      if (!ref) continue;
      const a = reportAnswer(d, out, ref);
      out.judged[studentId] = {
        ...out.judged[studentId],
        [questionId]: {
          ...j,
          ok: true,
          from: fromOf(photos, a ? `${a.answer}|${a.solution}` : ""),
        },
      };
    }
  return out;
}
/** A decision as it is kept. */
export function decided(
  d: AiData,
  r: Record_,
  studentId: string,
  questionId: string,
  what: { verdict: Verdict; share: number; note: string },
): SayPatch {
  const had = r.judged[studentId]?.[questionId];
  return {
    judged: {
      [studentId]: {
        [questionId]: {
          verdict: what.verdict,
          share: what.verdict === "right" ? 1 : what.verdict === "partly" ? what.share : 0,
          // words meant for the teacher are not for the student
          note: what.note === NO_REASON ? "" : what.note.slice(0, 1000),
          read: had?.read ?? "",
          result: had?.result ?? "",
          unclear: "",
          from: seenBy(photosOf(d, studentId, questionId)),
          by: had?.by ?? null,
          ok: true,
        },
      },
    },
  };
}
/** Questions with photos nobody has judged yet. */
export const leftToJudge = (d: AiData, r: Record_) => openTasks(d, r).length;

// ---------- given back ----------

const backSchema = z.object({
  at: z.string().max(40),
  mode: z.enum(MODES),
  score: z.number().min(0).max(10).nullable(),
  /** wrong questions may be sent again until then */
  until: z.string().max(40).nullable(),
  q: z.record(
    z.string().max(60),
    z.object({ verdict: z.enum([...VERDICTS, "missing"]), note: z.string().max(1000) }),
  ),
});
export type Back = z.infer<typeof backSchema>;
export const backsSchema = z.record(z.string().uuid(), backSchema);
export type Backs = z.infer<typeof backsSchema>;

/** May this question be sent again now? */
export function canRedo(b: Back | undefined, questionId: string, now = Date.now()): boolean {
  if (!b?.until || now >= new Date(b.until).getTime()) return false;
  const q = b.q[questionId];
  return !!q && q.verdict !== "right";
}
/** Until when this student is redoing something; null when not. */
export function redoing(b: Back | undefined, now = Date.now()): string | null {
  return b && Object.keys(b.q).some((q) => canRedo(b, q, now)) ? b.until : null;
}
/** Photos sent before the work was given back count no more once there are newer ones. */
export function markOld(photos: readonly AiPhoto[], backs: Backs): AiPhoto[] {
  const newer = new Set(
    photos.flatMap((p) => {
      const b = backs[p.studentId];
      return b && b.q[p.questionId] && p.at > b.at ? [`${p.studentId} ${p.questionId}`] : [];
    }),
  );
  return photos.map((p) =>
    newer.has(`${p.studentId} ${p.questionId}`) && p.at <= backs[p.studentId]!.at
      ? { ...p, old: true }
      : p,
  );
}

/** What this student would be given now. */
export function backOf(
  d: AiData,
  r: Record_,
  l: StudentLine,
  mode: Mode,
  until: string | null,
  at: string,
): Back {
  const had = d.backs?.[l.id];
  // a mark the teacher gave by hand stays; one written from here follows the judgement
  const own = l.teacherScore !== null && (!had || had.score !== l.teacherScore);
  return {
    at,
    mode,
    score: mode === "tell" ? null : own ? l.teacherScore : l.suggested,
    until,
    q: Object.fromEntries(
      l.marks.map((m) => [
        m.questionId,
        {
          verdict: m.verdict === "waiting" ? ("unclear" as const) : m.verdict,
          note: r.judged[l.id]?.[m.questionId]?.note ?? "",
        },
      ]),
    ),
  };
}
const same = (a: Back, b: Back) => {
  const flat = (x: Back) =>
    JSON.stringify([
      x.mode,
      x.score,
      Object.entries(x.q)
        .sort(([p], [q]) => p.localeCompare(q))
        .map(([k, v]) => [k, v.verdict, v.note]),
    ]);
  return flat(a) === flat(b);
};
export interface Ready {
  /** can be given back now, and not given back like this before */
  send: StudentLine[];
  /** already given back just like this */
  sent: StudentLine[];
  /** handed in, but something still waits for the AI or the teacher */
  held: StudentLine[];
}
export function readyOf(
  d: AiData,
  r: Record_,
  rep: Report,
  mode: Mode,
  until: string | null,
): Ready {
  const out: Ready = { send: [], sent: [], held: [] };
  for (const l of rep.lines) {
    if (!l.done) continue;
    if (l.suggested === null || l.look.length) {
      out.held.push(l);
      continue;
    }
    const had = d.backs?.[l.id];
    const now = backOf(d, r, l, mode, until, "");
    const wrong = l.marks.some((m) => m.verdict !== "right");
    const done = had && same(had, now) && (!until || !wrong || had.until === until);
    (done ? out.sent : out.send).push(l);
  }
  return out;
}
