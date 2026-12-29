import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-supabase";
import { newStyledGame, type SlideGame } from "./game";
import {
  answerGame,
  joinGame,
  openRun,
  passTeamTurn,
  resetRun,
  saveSquad,
  startRun,
  studentGame,
  teacherRun,
  type PlayerAccess,
  type TeamAccess,
} from "./game-run.server";
import { gameResultSheets } from "./game-export";
import { pickMember, randomTeams, squadIssue, type Squad, type Turn } from "./game-teams";
import { teamAnswer, wasLevel } from "./game-vote";
import { CHEER_MS, boardCheers, cheerOf } from "./cheers";
import { styleBoard } from "./game-styles";

const OWNER = "owner-1";
const T0 = Date.parse("2026-12-28T02:00:00Z");
const verify = async () => true;
const device: TeamAccess = { code: "ABC123", number: 1, key: "k" };
const game: SlideGame = {
  ...newStyledGame("relay"),
  title: "Tiếp sức",
  seconds: 30,
  questions: [0, 1, 2, 3].map((c, i) => ({
    id: `q${i}`,
    stem: `Câu số ${i}`,
    media: null,
    explanation: "",
    data: { kind: "mcq", options: ["1", "2", "3", "4"], correct: c },
  })),
};
const m = (id: string) => ({ id, name: `Bạn ${id}` });
const squad: Squad = {
  play: "turn",
  mode: "random",
  classId: "c",
  className: "11A1",
  teams: [
    { number: 1, members: ["a", "b", "c", "d"].map(m) },
    { number: 2, members: ["e", "f"].map(m) },
  ],
  away: ["d"],
};

async function setup(g = game, slides = ["s1"]) {
  const db = new FakeDb();
  db.rows("classrooms").push({
    id: "room-1",
    owner_id: OWNER,
    code: "ABC123",
    closed: false,
    lesson_key: "slides:x",
    lesson_content: {
      kind: "slides",
      version: 2,
      activities: [
        {
          id: "a1",
          title: "TC",
          slides: slides.map((id) => ({ id, layout: "title-content", elements: [], game: g })),
        },
      ],
    },
  });
  // the room was opened with one invitation; the tổ of the game are the teacher's own
  db.rows("classroom_teams").push({ classroom_id: "room-1", number: 1, access_hash: "h1" });
  const client = db as unknown as SupabaseClient;
  const run = await openRun(client, OWNER, "room-1", slides[0]!, T0);
  const join = (id: string) => joinGame(client, device, { memberId: id }, verify, T0);
  const see = async (p: PlayerAccess | null, now: number) => {
    const v = await studentGame(client, device, p, verify, now);
    if (!v.run) throw new Error("no run");
    return v;
  };
  return { db, client, run, join, see };
}
/** The right / a wrong letter of the question on the screen. */
const letters = (stem: string) => {
  const i = Number(stem.slice(-1));
  return { right: "ABCD"[i]!, wrong: "ABCD"[(i + 1) % 4]!, wrong2: "ABCD"[(i + 2) % 4]! };
};

describe("sharing a class into tổ", () => {
  it("deals at random with sizes at most one apart, everyone once", () => {
    const all = Array.from({ length: 38 }, (_, i) => m(`s${i}`));
    const teams = randomTeams(all, 5);
    const sizes = teams.map((t) => t.members.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    expect(new Set(teams.flatMap((t) => t.members.map((x) => x.id))).size).toBe(38);
  });
  it("refuses a tổ with nobody present and a student in two", () => {
    expect(squadIssue(squad)).toBeNull();
    expect(squadIssue({ ...squad, away: ["e", "f"] })).toContain("Tổ 2");
    expect(
      squadIssue({ ...squad, teams: [squad.teams[0]!, { number: 2, members: [m("a")] }] }),
    ).toContain("hai tổ");
  });
  it("gives everyone a go before anyone gets many", () => {
    const turns: Turn[][] = Array.from({ length: 12 }, () => []);
    const pool = ["a", "b", "c", "d"];
    for (let i = 0; i < 12; i++)
      turns[i]!.push({
        id: pickMember(pool, turns, i, "s")!,
        at: "",
        end: "x",
        answer: "A",
        ok: true,
      });
    const n = pool.map((p) => turns.flat().filter((t) => t.id === p).length);
    expect(n).toEqual([3, 3, 3, 3]);
  });
});

describe("a team game by turns", () => {
  it("lets only the picked member answer, passes a wrong answer on, ends when right", async () => {
    const { client, run, join, see } = await setup();
    await saveSquad(client, OWNER, run.id, squad);
    const cover = await see(null, T0);
    expect(cover.needsJoin).toBe(true);
    expect(cover.pick?.[0]?.members.find((x) => x.id === "d")?.away).toBe(true);
    await expect(join("d")).rejects.toThrow("vắng");
    await expect(join("zz")).rejects.toThrow("chưa xếp");
    const ids = ["a", "b", "c"];
    const p = Object.fromEntries(
      await Promise.all(ids.map(async (id) => [id, await join(id)] as const)),
    ) as Record<string, PlayerAccess>;
    await startRun(client, OWNER, run.id, T0);

    const views = await Promise.all(ids.map((id) => see(p[id]!, T0 + 1000)));
    // the whole tổ sees the question and the same name; one of them may answer
    expect(new Set(views.map((v) => v.turn?.name)).size).toBe(1);
    expect(views.every((v) => v.question?.step === 0)).toBe(true);
    expect(views.filter((v) => v.turn?.mine)).toHaveLength(1);
    expect(JSON.stringify(views)).not.toContain('"explanation"');
    const first = ids[views.findIndex((v) => v.turn?.mine)]!;
    const other = ids.find((id) => id !== first)!;
    const say = (id: string, step: number, answer: string, now: number) =>
      answerGame(client, device, p[id]!, { runId: run.id, step, answer }, verify, now);
    const l = letters(views[0]!.question!.data.stem);
    await expect(say(other, 0, l.right, T0 + 2000)).rejects.toThrow(`lượt của Bạn ${first}`);
    await say(first, 0, l.wrong, T0 + 3000);

    const after = await see(p[other]!, T0 + 3500);
    expect(after.question?.step).toBe(0);
    expect(after.turn?.name).not.toBe(`Bạn ${first}`);
    expect(after.turn?.missed).toEqual([{ name: `Bạn ${first}`, answer: l.wrong }]);
    const second = after.turn!.name!.slice(-1);
    await expect(say(second, 0, l.wrong, T0 + 4000)).rejects.toThrow("đáp án khác");
    // no answer in time: the third member, whose own 30 s start then
    const late = await see(p[first]!, T0 + 3000 + 31_000);
    const third = late.turn!.name!.slice(-1);
    expect(new Set([first, second, third]).size).toBe(3);
    await say(third, 0, l.right, T0 + 40_000);
    const next = await see(p[first]!, T0 + 41_000);
    expect(next.question?.step).toBe(1);
    expect(next.turn?.name).not.toBe(`Bạn ${third}`);

    const t = await teacherRun(client, OWNER, run.id, T0 + 41_000);
    expect(t.players.map((x) => x.label)).toEqual(["Tổ 1", "Tổ 2"]);
    expect(t.players[0]!.goes![0]!.map((g) => g.ok)).toEqual([false, false, true]);
    expect(t.players[0]!.turn!.name).toBe(next.turn!.name);
    expect(t.joined!.sort()).toEqual(ids);
    const board = styleBoard(
      t.game,
      t.players.map((x, i) => ({ ...x, joinIndex: i })),
      t.run.startedAt!,
      T0 + 41_000,
    );
    expect(board.find((r) => r.teamNumber === 1)).toMatchObject({ correct: 1, done: 1 });
    const sheets = gameResultSheets(t, "x", T0 + 41_000);
    expect(sheets.map((s) => s.sheet)).toContain("Lượt trả lời");
  });

  it("gives the turn to a member whose device is in, and lets the teacher pass or mark away", async () => {
    const { client, run, join, see } = await setup();
    await saveSquad(client, OWNER, run.id, squad);
    await startRun(client, OWNER, run.id, T0);
    const e = await join("e");
    expect((await see(e, T0 + 1000)).turn).toMatchObject({ mine: true, team: 2 });
    const f = await join("f");
    await passTeamTurn(client, OWNER, run.id, 2, T0 + 2000);
    expect((await see(f, T0 + 2500)).turn?.mine).toBe(true);
    await saveSquad(client, OWNER, run.id, { ...squad, teams: [...squad.teams], away: ["f"] });
    expect((await see(e, T0 + 3000)).turn?.mine).toBe(true);
    await expect(saveSquad(client, OWNER, run.id, null)).rejects.toThrow("Làm lại");
    await expect(saveSquad(client, "other", run.id, squad)).rejects.toThrow();
  });

  it("keeps the tổ for the next race of the room and the devices after Làm lại", async () => {
    const { client, run, join, see } = await setup(game, ["s1", "s2"]);
    await saveSquad(client, OWNER, run.id, squad);
    const a = await join("a");
    await startRun(client, OWNER, run.id, T0);
    await resetRun(client, OWNER, run.id);
    expect((await see(a, T0 + 1000)).needsJoin).toBe(false);
    const next = await openRun(client, OWNER, "room-1", "s2", T0 + 5000);
    expect((await teacherRun(client, OWNER, next.id, T0 + 5000)).squad?.teams).toHaveLength(2);
    // back to one device a team: no turns left behind
    await saveSquad(client, OWNER, next.id, null);
    await startRun(client, OWNER, next.id, T0 + 6000);
    const old = await see(null, T0 + 7000);
    expect(old.needsJoin).toBe(false);
    expect(old.turn).toBeNull();
    expect(old.question?.step).toBe(0);
  });

  it("puts the tổ out at once in Sinh tồn", async () => {
    const { client, run, join, see } = await setup({ ...game, style: "survival" });
    await saveSquad(client, OWNER, run.id, squad);
    const e = await join("e");
    await startRun(client, OWNER, run.id, T0);
    const v = await see(e, T0 + 1000);
    const l = letters(v.question!.data.stem);
    await answerGame(
      client,
      device,
      e,
      { runId: run.id, step: 0, answer: l.wrong },
      verify,
      T0 + 2000,
    );
    expect((await see(e, T0 + 2500)).feedback?.out).toBe(true);
  });
});

describe("đúng/sai by turns", () => {
  it("tells the team how many statements were right and lets the question go after six misses", async () => {
    const tf = {
      ...game.questions[0]!,
      data: { kind: "tf", statements: ["a", "b", "c", "d"], correct: [true, true, true, true] },
    } as SlideGame["questions"][number];
    const { client, run, join, see } = await setup({ ...game, questions: [tf] });
    await saveSquad(client, OWNER, run.id, squad);
    const p = { e: await join("e"), f: await join("f") };
    await startRun(client, OWNER, run.id, T0);
    const tries = ["SDDD", "DSDD", "DDSD", "DDDS", "SSDD", "SSSD"];
    for (const [i, a] of tries.entries()) {
      const now = T0 + 1000 * (i + 1);
      const v = await see(p.e, now);
      if (i === 1) expect(v.turn?.missed[0]?.answer).toBe("S Đ Đ Đ: đúng 3/4 ý");
      const who = v.turn!.mine ? p.e : p.f;
      await answerGame(client, device, who, { runId: run.id, step: 0, answer: a }, verify, now);
    }
    const t = await teacherRun(client, OWNER, run.id, T0 + 9000);
    expect(t.players[1]!.progress.completedAt).toBeTruthy();
    expect(t.players[1]!.goes![0]!.some((g) => g.ok)).toBe(false);
  });
});

describe("cả tổ cùng làm: the majority answers", () => {
  const vote: Squad = {
    ...squad,
    play: "vote",
    teams: [
      { number: 1, members: ["a", "b", "c", "d", "e"].map(m) },
      { number: 2, members: [m("f")] },
    ],
    away: [],
  };
  const open = async (g = game, s = vote, ids = ["a", "b", "c", "d", "e"]) => {
    const x = await setup(g);
    await saveSquad(x.client, OWNER, x.run.id, s);
    const p: Record<string, PlayerAccess> = {};
    for (const id of ids) p[id] = await x.join(id);
    await startRun(x.client, OWNER, x.run.id, T0);
    /** the letters this member has to press for an answer given in the question's own order */
    const own = async (id: string, answer: string, now: number) => {
      const q = (await x.see(p[id]!, now)).question?.data;
      if (q?.kind === "mcq") return "ABCD"[q.options.indexOf(word(answer))]!;
      return q?.kind === "tf"
        ? q.statements.map((s) => answer["abcd".indexOf(s)]).join("")
        : answer;
    };
    const say = async (id: string, step: number, answer: string, now: number) =>
      answerGame(
        x.client,
        device,
        p[id]!,
        { runId: x.run.id, step, answer: await own(id, answer, now) },
        verify,
        now,
      );
    return { ...x, p, say, own };
  };
  const Q0 = T0 + 3000;
  /** choices are "1".."4": the words of a letter, the same on every phone */
  const word = (letter: string) => String("ABCD".indexOf(letter) + 1);

  it("takes the most chosen, level: the quicker voters (as the teacher wrote it)", () => {
    const v = (answers: string, times: number[]) =>
      [...answers].map((answer, i) => ({
        id: `${i}`,
        answer,
        at: new Date(T0 + times[i]!).toISOString(),
      }));
    const q = game.questions[0]!;
    expect(teamAnswer(q, v("AAAAABBC", [9, 9, 9, 9, 9, 1, 1, 1]), T0)).toBe("A");
    expect(teamAnswer(q, v("AABB", [5000, 6000, 2000, 7000]), T0)).toBe("B");
    expect(wasLevel(q, v("AABB", [1, 2, 3, 4]))).toBe(true);
    expect(teamAnswer(q, [], T0)).toBe("");
  });

  it("waits for everyone, opens the next question for all at the same moment", async () => {
    const { client, run, p, see, say, own } = await open();
    expect((await see(p["a"]!, T0 + 1000)).question).toBeNull(); // opens for everybody at 3 s
    const views = await Promise.all(Object.values(p).map((x) => see(x, Q0)));
    expect(views.every((v) => v.question?.step === 0 && v.turn?.mine)).toBe(true);
    const l = letters(views[0]!.question!.data.stem);
    const mineA = await own("a", l.right, Q0 + 1000);
    // all at the very same moment: nobody's answer is lost
    await Promise.all(
      ["a", "b", "c", "d"].map((id, i) => say(id, 0, i < 2 ? l.right : l.wrong, Q0 + 2000)),
    );
    const waiting = await see(p["a"]!, Q0 + 2500);
    expect(waiting.turn?.vote).toMatchObject({
      mine: mineA,
      done: 4,
      waiting: ["Bạn e"],
    });
    expect(waiting.turn?.mine).toBe(false);
    await expect(say("a", 0, l.wrong, Q0 + 2600)).rejects.toThrow("đợi các bạn");
    expect((await teacherRun(client, OWNER, run.id, Q0 + 2600)).players[0]!.vote).toEqual({
      done: 4,
      total: 5,
    });
    await say("e", 0, l.right, Q0 + 5000);
    const after = await see(p["b"]!, Q0 + 5500);
    expect(after.question).toBeNull();
    expect(after.turn?.vote?.last).toMatchObject({
      text: word(l.right),
      ok: true,
      level: false,
      counts: [{ count: 3 }, { count: 2 }],
    });
    expect((await see(p["b"]!, Q0 + 8000)).question?.step).toBe(1);
    const t = await teacherRun(client, OWNER, run.id, Q0 + 8000);
    expect(t.players[0]!.progress.answers[0]).toBe(l.right);
    expect(t.players[0]!.goes![0]).toHaveLength(5);
    expect(gameResultSheets(t, "x", Q0 + 8000).map((s) => s.sheet)).toContain("Từng em chọn");
  });

  it("time over or Chốt: only those who answered count; a wrong majority still moves on", async () => {
    const { client, run, p, see, say } = await open();
    const l = letters((await see(p["a"]!, Q0)).question!.data.stem);
    await say("a", 0, l.wrong, Q0 + 4000);
    const v = await see(p["b"]!, Q0 + 30_000);
    expect(v.turn?.vote?.last).toMatchObject({ text: word(l.wrong), ok: false });
    const l1 = letters((await see(p["b"]!, Q0 + 33_000)).question!.data.stem);
    await say("b", 1, l1.right, Q0 + 34_000);
    await passTeamTurn(client, OWNER, run.id, 1, Q0 + 35_000);
    expect((await see(p["a"]!, Q0 + 35_500)).turn?.vote?.last).toMatchObject({ step: 1, ok: true });
    // marked away: no longer waited for
    const l2 = letters((await see(p["a"]!, Q0 + 38_000)).question!.data.stem);
    await say("a", 2, l2.right, Q0 + 39_000);
    await saveSquad(client, OWNER, run.id, { ...vote, away: ["b", "c", "d", "e"] });
    expect((await see(p["a"]!, Q0 + 39_500)).turn?.vote?.last?.step).toBe(2);
  });

  it("votes đúng/sai statement by statement and starts clean after Làm lại", async () => {
    const tf = {
      ...game.questions[0]!,
      data: { kind: "tf", statements: ["a", "b", "c", "d"], correct: [true, true, true, true] },
    } as SlideGame["questions"][number];
    const { client, run, p, see, say } = await open(
      { ...game, questions: [tf] },
      { ...vote, away: ["d", "e"] },
      ["a", "b", "c"],
    );
    await say("a", 0, "SDDD", Q0 + 1000);
    await say("b", 0, "DSDD", Q0 + 1000);
    await say("c", 0, "DDSD", Q0 + 1000);
    expect(
      (await teacherRun(client, OWNER, run.id, Q0 + 2000)).players[0]!.progress.answers,
    ).toEqual(["DDDD"]);
    await resetRun(client, OWNER, run.id);
    await startRun(client, OWNER, run.id, T0 + 60_000);
    const again = await see(p["a"]!, T0 + 63_000);
    expect(again.turn?.vote).toMatchObject({ mine: null, done: 0 });
    expect(again.question?.step).toBe(0);
  });
});

describe("comments on the race", () => {
  it("come now and then, never more than two at once, and go away", () => {
    let shown = 0;
    for (let i = 0; i < 1000; i++) {
      const at = T0 + i * 137;
      if (cheerOf("p", { ok: i % 2 === 0, at }, at + 1000)) shown++;
      expect(cheerOf("p", { ok: true, at }, at + CHEER_MS + 1)).toBeNull();
    }
    expect(shown).toBeGreaterThan(180);
    expect(shown).toBeLessThan(320);
    const rows = Array.from({ length: 40 }, (_, i) => ({
      id: `p${i}`,
      event: { ok: true, at: T0 + i },
    }));
    expect(boardCheers(rows, T0 + 1000).size).toBe(2);
  });
});

describe("the way of playing", () => {
  it("is kept with the game and read back", async () => {
    const { canVote, newStyledGame, playWayOf, slideGameSchema, withPlayWay } =
      await import("./game");
    const g = newStyledGame("relay", "individual");
    expect(playWayOf(g)).toBe("alone");
    const v = slideGameSchema.parse(withPlayWay(g, "vote"));
    expect(v.grouping).toBe("team");
    expect(playWayOf(v)).toBe("vote");
    expect(playWayOf(withPlayWay(v, "alone"))).toBe("alone");
    expect(playWayOf(newStyledGame("relay"))).toBe("turn");
    expect(canVote(v)).toBe(true);
  });
});
