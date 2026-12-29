// Server functions for slide activities in class; the logic lives in game-run.server.ts.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireOwner } from "@/lib/owner-middleware";
import { codeJoinKey } from "@/lib/classroom-access";
import { MAX_TEAMS, squadSchema } from "./game-teams";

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

/** The class shared into tổ for this run; what was chosen is remembered for the class. */
export const saveGameSquad = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(runId.extend({ squad: squadSchema.nullable() }))
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    await s.saveSquad(await admin(), context.userId, data.runId, data.squad);
    const q = data.squad;
    if (q?.mode === "assigned" && q.classId) {
      const { writeKept } = await import("@/lib/kept/kept.server");
      const of = Object.fromEntries(q.teams.flatMap((t) => t.members.map((m) => [m.id, t.number])));
      await writeKept(teamsFile(context.userId, q.classId), { count: q.teams.length, of }).catch(
        () => undefined,
      );
    }
    return { ok: true };
  });

const teamsFile = (owner: string, classId: string) => `${owner}/game-teams/${classId}.json`;
const keptTeams = z.object({
  count: z.number().int().min(2).max(MAX_TEAMS),
  of: z.record(z.string(), z.number().int().min(1).max(MAX_TEAMS)),
});
/** The tổ of a class: as last chosen for a game, else as they sit ("Sơ đồ chỗ ngồi"); null when neither. */
export const readClassTeams = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(z.object({ classId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { readKept } = await import("@/lib/kept/kept.server");
    const { parseSeat, seatPlanSchema } = await import("@/lib/homeroom/seating");
    const [kept, seats] = await Promise.all([
      readKept(teamsFile(context.userId, data.classId)).catch(() => null),
      readKept(`${context.userId}/seating/${data.classId}.json`).catch(() => null),
    ]);
    const chosen = keptTeams.safeParse(kept);
    const plan = seatPlanSchema.safeParse(seats);
    const seated =
      plan.success && plan.data.groups >= 2
        ? {
            count: plan.data.groups,
            of: Object.fromEntries(
              Object.entries(plan.data.seats).map(([k, id]) => [id, parseSeat(k).group + 1]),
            ),
          }
        : null;
    return { chosen: chosen.success ? chosen.data : null, seated };
  });

export const passGameTurn = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator(runId.extend({ team: z.number().int().min(1).max(MAX_TEAMS) }))
  .handler(async ({ data, context }) => {
    const s = await import("./game-run.server");
    await s.passTeamTurn(await admin(), context.userId, data.runId, data.team);
    return { ok: true };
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
  .inputValidator(
    z.object({ access: teamAccess, player: playerAccess, saved: z.boolean().optional() }),
  )
  .handler(async ({ data }) => {
    const s = await import("./game-run.server");
    return s.studentGame(
      await admin(),
      data.access,
      data.player,
      verifyTeam,
      Date.now(),
      data.saved ? "saved" : true,
    );
  });

export const joinStudentGame = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      access: teamAccess,
      name: z.string().max(100).optional(),
      examToken: z.string().min(10).max(200).optional(),
      memberId: z.string().min(1).max(60).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const s = await import("./game-run.server");
    const db = await admin();
    if (data.memberId) return s.joinGame(db, data.access, { memberId: data.memberId }, verifyTeam);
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
      Date.now(),
      true,
    );
  });
