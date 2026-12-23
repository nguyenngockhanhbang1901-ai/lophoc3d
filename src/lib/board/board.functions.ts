import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-middleware";
import { MAX_ITEMS, boardItemSchema, boardStateSchema } from "./board";

const id = z.string().uuid();
const title = z.string().trim().min(1).max(150);

export const listBoards = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .handler(async ({ context }) => (await import("./board.server")).listOf(context.userId));

export const createBoard = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ title, items: z.array(boardItemSchema).min(1).max(MAX_ITEMS) }))
  .handler(async ({ data, context }) =>
    (await import("./board.server")).create(context.userId, data.title, data.items),
  );

export const readBoard = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) =>
    (await import("./board.server")).read(context.userId, data.id),
  );

export const saveBoardState = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, state: boardStateSchema }))
  .handler(async ({ data, context }) => {
    await (await import("./board.server")).saveState(context.userId, data.id, data.state);
    return { ok: true };
  });

export const renameBoard = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, title }))
  .handler(async ({ data, context }) =>
    (await import("./board.server")).rename(context.userId, data.id, data.title),
  );

export const deleteBoard = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id }))
  .handler(async ({ data, context }) =>
    (await import("./board.server")).remove(context.userId, data.id),
  );

export const shareBoard = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, on: z.boolean() }))
  .handler(async ({ data, context }) =>
    (await import("./board.server")).share(context.userId, data.id, data.on),
  );

export const boardFromAssignment = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ assignmentId: id }))
  .handler(async ({ data, context }) =>
    (await import("./board.server")).fromAssignment(context.userId, data.assignmentId),
  );

/** Students: whoever has the link, no account needed. */
export const watchBoard = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({ key: z.string().regex(/^[0-9a-f]{32}$/), part: z.enum(["all", "state"]) }),
  )
  .handler(async ({ data }) => (await import("./board.server")).watch(data.key, data.part));

export const setBoardClasses = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ id, classes: z.array(z.string().uuid()).max(100) }))
  .handler(async ({ data, context }) =>
    (await import("./board.server")).setClasses(context.userId, data.id, data.classes),
  );

/** A signed-in student: the boards given to their class. */
export const myBoards = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }))
  .handler(async ({ data }) => {
    const { sessionStudent } = await import("@/lib/exam/db.server");
    const { student } = await sessionStudent(data.token);
    return (await import("./board.server")).boardsOfClass(student.class_id);
  });
