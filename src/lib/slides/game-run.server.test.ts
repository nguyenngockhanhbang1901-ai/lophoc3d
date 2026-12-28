import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-supabase";
import { newGame, type SlideGame } from "./game";
import {
  answerGame,
  hideRuns,
  joinGame,
  openRun,
  resetRun,
  showAnswers,
  startRun,
  studentGame,
  teacherRun,
  type TeamAccess,
} from "./game-run.server";

const OWNER = "owner-1";
const T0 = Date.parse("2026-11-30T02:00:00Z");
const verify = async (_room: { id: string }, team: { access_hash: string }, key: string) =>
  key === `key-${team.access_hash}`;
const team = (n: number): TeamAccess => ({ code: "ABC123", number: n, key: `key-h${n}` });

function lesson(game: SlideGame) {
  return {
    kind: "slides",
    version: 2,
    activities: [
      {
        id: "a1",
        title: "Luyện tập 2",
        slides: [
          { id: "s-intro", layout: "title-content", elements: [] },
          { id: "s-game", layout: "title-content", elements: [], game },
        ],
      },
    ],
  };
}
const questions: SlideGame["questions"] = [
  {
    id: "q1",
    stem: "Chọn đáp án đúng",
    media: null,
    explanation: "Vì B",
    data: { kind: "mcq", options: ["1", "2", "3", "4"], correct: 1 },
  },
  {
    id: "q2",
    stem: "Có bao nhiêu cạnh?",
    media: null,
    explanation: "",
    data: { kind: "short", mode: "number", answers: ["12"], tolerance: null },
  },
  {
    id: "q3",
    stem: "Chứng minh MN // (P)",
    media: null,
    explanation: "MN là đường trung bình",
    data: { kind: "essay" },
  },
];

function setup(game: SlideGame, teams = 2) {
  const db = new FakeDb();
  db.rows("classrooms").push({
    id: "room-1",
    owner_id: OWNER,
    code: "ABC123",
    closed: false,
    lesson_key: "slides:x",
    lesson_content: lesson(game),
  });
  for (let n = 1; n <= teams; n++)
    db.rows("classroom_teams").push({ classroom_id: "room-1", number: n, access_hash: `h${n}` });
  return { db, client: db as unknown as SupabaseClient };
}

describe("slide game run", () => {
  it("shows the cover without questions, hands out on F1 and reveals on F2", async () => {
    const game = { ...newGame(), title: "Thi đua tổ", seconds: 60, questions };
    const { client, db } = setup(game);

    expect((await studentGame(client, team(1), null, verify, T0)).run).toBeNull();
    const run = await openRun(client, OWNER, "room-1", "s-game", T0);
    const cover = await studentGame(client, team(1), null, verify, T0);
    expect(cover.run).toMatchObject({
      phase: "cover",
      title: "Thi đua tổ",
      cover: "figure",
      count: 3,
    });
    expect(cover.run && cover.question).toBeNull();
    expect(JSON.stringify(cover)).not.toContain("Chọn đáp án đúng");
    await expect(
      answerGame(client, team(1), null, { runId: run.id, step: 0, answer: "B" }, verify, T0),
    ).rejects.toThrow("Chờ giáo viên giao bài");

    await startRun(client, OWNER, run.id, T0 + 1000);
    expect(db.rows("slide_game_players").map((p) => p["player_key"])).toEqual(["team:1", "team:2"]);
    const running = await studentGame(client, team(1), null, verify, T0 + 2000);
    if (!running.run) throw new Error("no run");
    expect(running.question).toEqual({
      step: 0,
      data: { kind: "mcq", stem: "Chọn đáp án đúng", media: null, options: ["1", "2", "3", "4"] },
    });
    expect(JSON.stringify(running)).not.toContain('"correct"');

    await answerGame(
      client,
      team(1),
      null,
      { runId: run.id, step: 0, answer: "B" },
      verify,
      T0 + 3000,
    );
    await answerGame(
      client,
      team(1),
      null,
      { runId: run.id, step: 1, answer: "12" },
      verify,
      T0 + 4000,
    );
    await expect(
      answerGame(
        client,
        team(1),
        null,
        { runId: run.id, step: 1, answer: "11" },
        verify,
        T0 + 5000,
      ),
    ).rejects.toThrow();
    const done = await answerGame(
      client,
      team(1),
      null,
      { runId: run.id, step: 2, answer: "Vì M, N là trung điểm" },
      verify,
      T0 + 6000,
    );
    expect(done.completedAt).not.toBeNull();

    // Tổ 2 never answers: after 3 × 60 s every question has closed on the server clock.
    const view = await teacherRun(client, OWNER, run.id, T0 + 1000 + 181_000);
    expect(view.players.map((p) => [p.label, p.progress.completedAt !== null])).toEqual([
      ["Tổ 1", true],
      ["Tổ 2", true],
    ]);

    await showAnswers(client, OWNER, run.id, true);
    const review = await studentGame(client, team(1), null, verify, T0 + 200_000);
    if (!review.run) throw new Error("no run");
    expect(review.run.phase).toBe("answers");
    expect(review.review?.map((r) => [r.key, r.answer, r.correct])).toEqual([
      ["B", "B", true],
      ["12", "12", true],
      ["", "Vì M, N là trung điểm", null],
    ]);
    await expect(
      answerGame(
        client,
        team(2),
        null,
        { runId: run.id, step: 0, answer: "A" },
        verify,
        T0 + 200_000,
      ),
    ).rejects.toThrow("đã hiện đáp án");
  });

  it("lets individuals join by name, resumes the same name and keeps keys private", async () => {
    const game = {
      ...newGame(),
      grouping: "individual" as const,
      seconds: null,
      questions: questions.slice(0, 2),
    };
    const { client } = setup(game);
    const run = await openRun(client, OWNER, "room-1", "s-game", T0);
    const first = await studentGame(client, team(1), null, verify, T0);
    expect(first.run && first.needsJoin).toBe(true);

    const an = await joinGame(client, team(1), { name: "  Nguyễn   Văn An " }, verify, T0);
    const again = await joinGame(client, team(2), { name: "nguyễn văn an" }, verify, T0);
    expect(again).toEqual(an);
    const binh = await joinGame(client, team(1), { name: "Trần Bình" }, verify, T0);
    expect(binh.playerId).not.toBe(an.playerId);

    const forged = await studentGame(
      client,
      team(1),
      { playerId: an.playerId, token: "x".repeat(32) },
      verify,
      T0,
    );
    expect(forged.run && forged.needsJoin).toBe(true);

    await startRun(client, OWNER, run.id, T0 + 1000);
    await answerGame(
      client,
      team(1),
      an,
      { runId: run.id, step: 0, answer: "C" },
      verify,
      T0 + 5000,
    );
    const view = await teacherRun(client, OWNER, run.id, T0 + 6000);
    expect(view.players.map((p) => [p.label, p.progress.answers[0]])).toEqual([
      ["Nguyễn Văn An", "C"],
      ["Trần Bình", ""],
    ]);
    // an account of this teacher's own class may come in too, another teacher's may not
    await expect(
      joinGame(
        client,
        team(1),
        { examStudent: { id: "e1", owner_id: OWNER, full_name: "A", locked: false } },
        verify,
      ),
    ).resolves.toHaveProperty("playerId");
    await expect(
      joinGame(
        client,
        team(1),
        { examStudent: { id: "e1", owner_id: "other", full_name: "A", locked: false } },
        verify,
      ),
    ).rejects.toThrow("không thuộc lớp");
  });

  it("accepts exam accounts of this teacher only", async () => {
    const game = {
      ...newGame(),
      grouping: "individual" as const,
      entry: "exam_account" as const,
      questions,
    };
    const { client } = setup(game);
    await openRun(client, OWNER, "room-1", "s-game", T0);
    await expect(
      joinGame(
        client,
        team(1),
        { examStudent: { id: "e9", owner_id: "someone-else", full_name: "Lan", locked: false } },
        verify,
      ),
    ).rejects.toThrow("không thuộc lớp");
    const lan = await joinGame(
      client,
      team(1),
      { examStudent: { id: "e1", owner_id: OWNER, full_name: "Lê Thị Lan", locked: false } },
      verify,
    );
    const view = await studentGame(client, team(1), lan, verify, T0);
    expect(view.run && view.player?.label).toBe("Lê Thị Lan");
  });

  it("hides the activity when the teacher leaves the slide and replays after Làm lại", async () => {
    const game = { ...newGame(), questions: questions.slice(0, 1) };
    const { client, db } = setup(game);
    const run = await openRun(client, OWNER, "room-1", "s-game", T0);
    await startRun(client, OWNER, run.id, T0);
    await hideRuns(client, OWNER, "room-1");
    expect((await studentGame(client, team(1), null, verify, T0)).run).toBeNull();

    const back = await openRun(client, OWNER, "room-1", "s-game", T0 + 10_000);
    expect(back.id).toBe(run.id);
    expect(back.started_at).not.toBeNull();
    await resetRun(client, OWNER, run.id);
    expect(db.rows("slide_game_players")).toHaveLength(0);
    expect((await studentGame(client, team(1), null, verify, T0 + 11_000)).run?.phase).toBe(
      "cover",
    );
  });

  it("refuses other teachers, bad team keys and unfinished activities", async () => {
    const { client } = setup({ ...newGame(), questions: [] });
    await expect(openRun(client, "intruder", "room-1", "s-game")).rejects.toThrow(
      "Không tìm thấy lớp học",
    );
    await expect(openRun(client, OWNER, "room-1", "s-intro")).rejects.toThrow("không có bài tập");
    const run = await openRun(client, OWNER, "room-1", "s-game", T0);
    await expect(startRun(client, OWNER, run.id)).rejects.toThrow("Chưa có câu hỏi");
    await expect(studentGame(client, { ...team(1), key: "key-h2" }, null, verify)).rejects.toThrow(
      "không hợp lệ",
    );
  });
});

describe("ready games on the server", () => {
  const mcqs: SlideGame["questions"] = [0, 1, 2].map((c, i) => ({
    id: `m${i}`,
    stem: `Câu ${i + 1}`,
    media: null,
    explanation: "",
    data: { kind: "mcq", options: ["a", "b", "c", "d"], correct: c },
  }));

  it("faints an individual after a wrong answer and hides the next question until it opens", async () => {
    const game: SlideGame = {
      ...newGame("race"),
      grouping: "individual",
      seconds: 30,
      style: "relay",
      questions: mcqs,
    };
    const { client } = setup(game);
    const run = await openRun(client, OWNER, "room-1", "s-game", T0);
    await startRun(client, OWNER, run.id, T0);
    const me = await joinGame(client, team(1), { name: "Lan" }, verify, T0 + 100);
    await answerGame(
      client,
      team(1),
      me,
      { runId: run.id, step: 0, answer: "B" },
      verify,
      T0 + 2000,
    );
    const fainted = await studentGame(client, team(1), me, verify, T0 + 3000);
    expect(fainted.run && fainted.question).toBeNull();
    expect(fainted.run && fainted.feedback).toMatchObject({ verdicts: [false], waitMs: 4000 });
    await expect(
      answerGame(client, team(1), me, { runId: run.id, step: 1, answer: "B" }, verify, T0 + 4000),
    ).rejects.toThrow("Đang xỉu");
    const back = await studentGame(client, team(1), me, verify, T0 + 7100);
    expect(back.run && back.question?.step).toBe(1);
    await answerGame(
      client,
      team(1),
      me,
      { runId: run.id, step: 1, answer: "B" },
      verify,
      T0 + 8000,
    );
    const view = await teacherRun(client, OWNER, run.id, T0 + 8000);
    expect(view.players[0]?.progress.step).toBe(2);
  });

  it("ends a survival player's game at the first miss", async () => {
    const game: SlideGame = {
      ...newGame("race"),
      grouping: "team",
      seconds: 30,
      style: "survival",
      questions: mcqs,
    };
    const { client } = setup(game);
    const run = await openRun(client, OWNER, "room-1", "s-game", T0);
    await startRun(client, OWNER, run.id, T0);
    await answerGame(
      client,
      team(1),
      null,
      { runId: run.id, step: 0, answer: "D" },
      verify,
      T0 + 1000,
    );
    const out = await studentGame(client, team(1), null, verify, T0 + 2000);
    expect(out.run && out.feedback).toMatchObject({ out: true, verdicts: [false] });
    expect(out.run && out.question).toBeNull();
    await expect(
      answerGame(client, team(1), null, { runId: run.id, step: 1, answer: "B" }, verify, T0 + 3000),
    ).rejects.toThrow("bị loại");
  });
});
