// Server functions for slide activities in class; the logic lives in game-run.server.ts.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOwner } from "@/lib/owner-middleware";
import { codeJoinKey } from "@/lib/classroom-access";

// The generated Database types list these tables only after Lovable applies
// docs/tro-choi-slide/01-luot-choi.sql, so the admin client is used untyped here.
async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}
async function sha256(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** Same team capability check as the Bài 12 parts: invitation key or the code-join key. */
async function verifyTeam(room: { id: string }, team: { access_hash: string }, key: string) {
  return (
    team.access_hash === (await sha256(key)) ||
    key === (await codeJoinKey(room.id, team.access_hash))
  );
}

const teamAccess = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{4,12}$/),
  number: z.number().int().min(1).max(10),
  key: z.string().length(24),
});
const playerAccess = z
  .object({ playerId: z.string().uuid(), token: z.string().length(32) })
  .nullable();
const roomId = z.object({ roomId: z.string().uuid() });
const runId = z.object({ runId: z.string().uuid() });

export const listRoomGames = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(roomId)
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    const db = await admin();
    return s.roomGames(db, await s.ownedRoom(db, context.userId, data.roomId));
  });

export const openGameRun = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(roomId.extend({ slideId: z.string().min(1).max(100) }))
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    const run = await s.openRun(await admin(), context.userId, data.roomId, data.slideId);
    return { runId: run.id };
  });

export const hideGameRuns = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(roomId)
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    await s.hideRuns(await admin(), context.userId, data.roomId);
    return { ok: true };
  });

export const startGameRun = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(runId)
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    const run = await s.startRun(await admin(), context.userId, data.runId);
    return { startedAt: run.started_at };
  });

export const showGameAnswers = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(runId.extend({ shown: z.boolean() }))
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    await s.showAnswers(await admin(), context.userId, data.runId, data.shown);
    return { ok: true };
  });

export const resetGameRun = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(runId)
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    await s.resetRun(await admin(), context.userId, data.runId);
    return { ok: true };
  });

export const readTeacherGame = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(runId)
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    return s.teacherRun(await admin(), context.userId, data.runId);
  });

export const readGamePhoto = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ photoId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    return { src: await s.teacherPhoto(await admin(), context.userId, data.photoId) };
  });

export const readStudentGame = createServerFn({ method: "POST" })
  .inputValidator(z.object({ access: teamAccess, player: playerAccess }))
  .handler(async ({ data }) => {
    const s = await import("./game-run.server");
    return s.studentGame(await admin(), data.access, data.player, verifyTeam);
  });

export const joinStudentGame = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      access: teamAccess,
      name: z.string().max(100).optional(),
      examToken: z.string().min(10).max(200).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const s = await import("./game-run.server");
    const db = await admin();
    if (data.examToken) {
      const { sessionStudent } = await import("@/lib/exam/db.server");
      const session = await sessionStudent(data.examToken).catch(() => {
        throw new Error("Phiên đăng nhập đã hết, hãy đăng nhập lại");
      });
      return s.joinGame(db, data.access, { examStudent: session.student }, verifyTeam);
    }
    return s.joinGame(db, data.access, { name: data.name ?? "" }, verifyTeam);
  });

export const answerStudentGame = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      access: teamAccess,
      player: playerAccess,
      runId: z.string().uuid(),
      step: z.number().int().min(0).max(39),
      answer: z.string().max(4000).optional(),
      photo: z.string().max(400_000).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const s = await import("./game-run.server");
    return s.answerGame(
      await admin(),
      data.access,
      data.player,
      { runId: data.runId, step: data.step, answer: data.answer, photo: data.photo },
      verifyTeam,
    );
  });
