import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { studentAnswerSchema } from "@/lib/exam/assignment";
import { questionBodySchema } from "@/lib/exam/questions";
import {
  draftLabelSchema,
  GRADES,
  levelSchema,
  placeSchema,
  prepQuestionSchema,
  prepSettingsSchema,
} from "./prep";

const id = z.string().uuid();
const ids = z.array(id).min(1).max(200);
const token = z.string().regex(/^[0-9a-f]{64}$/);
const server = () => import("./prep.server");
const me = async (t: string) =>
  (await (await import("@/lib/exam/db.server")).sessionStudent(t)).student;

// ---------- teacher ----------

export const getPrepList = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => (await server()).listPrep(context.userId));

export const addPrep = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      settings: prepSettingsSchema,
      source: z.string().max(200),
      questions: z
        .array(prepQuestionSchema.omit({ id: true }))
        .min(1)
        .max(200),
    }),
  )
  .handler(async ({ data, context }) =>
    (await server()).createPrep(context.userId, data.settings, data.source, data.questions),
  );

export const changePrep = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, settings: prepSettingsSchema }))
  .handler(async ({ data, context }) =>
    (await server()).savePrep(context.userId, data.id, data.settings),
  );

export const readPrep = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) => (await server()).prepQuestions(context.userId, data.id));

export const fixPrep = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, question: prepQuestionSchema }))
  .handler(async ({ data, context }) =>
    (await server()).fixPrepQuestion(context.userId, data.id, data.question),
  );

export const deletePrep = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) => {
    await (await server()).removePrep(context.userId, data.id);
    return { ok: true };
  });

export const getPrepResults = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) => (await server()).prepResults(context.userId, data.id));

export const getDrafts = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => (await server()).listDrafts(context.userId));

export const makeDrafts = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, questions: ids }))
  .handler(async ({ data, context }) => ({
    id: await (await server()).addDrafts(context.userId, data.id, data.questions),
  }));

export const makeOtherDrafts = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      title: z.string().trim().min(1).max(150),
      grade: z.enum(GRADES),
      questions: z
        .array(z.object({ level: levelSchema, body: questionBodySchema, bankId: id.nullable() }))
        .min(1)
        .max(200),
    }),
  )
  .handler(async ({ data, context }) => ({
    id: await (await server()).addMadeDrafts(context.userId, data, data.questions),
  }));

export const saveDraftLabels = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, labels: z.array(draftLabelSchema).min(1).max(200) }))
  .handler(async ({ data, context }) => {
    await (await server()).labelDrafts(context.userId, data.id, data.labels);
    return { ok: true };
  });

export const removeDrafts = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, questions: ids }))
  .handler(async ({ data, context }) => {
    await (await server()).dropDrafts(context.userId, data.id, data.questions);
    return { ok: true };
  });

export const acceptDrafts = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(
    z.object({
      id,
      labels: z
        .array(z.object({ id, level: levelSchema, place: placeSchema }))
        .min(1)
        .max(200),
    }),
  )
  .handler(async ({ data, context }) =>
    (await server()).confirmDrafts(context.userId, data.id, data.labels),
  );

// ---------- student (exam token) ----------

export const getMyPrep = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }) => (await server()).myPrep(await me(data.token)));

export const beginPrep = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, id, fresh: z.boolean() }))
  .handler(async ({ data }) =>
    (await server()).startPrep(await me(data.token), data.id, data.fresh),
  );

export const handInPrep = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      token,
      id,
      attemptId: id,
      answers: z.array(studentAnswerSchema.nullable()).max(200),
    }),
  )
  .handler(async ({ data }) =>
    (await server()).submitPrep(await me(data.token), data.id, data.attemptId, data.answers),
  );

export const getMyTries = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, id }))
  .handler(async ({ data }) => (await server()).myTries(await me(data.token), data.id));

export const getMyReview = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token, id, attemptId: id }))
  .handler(async ({ data }) =>
    (await server()).myReview(await me(data.token), data.id, data.attemptId),
  );
