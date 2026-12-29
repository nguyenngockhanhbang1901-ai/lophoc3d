// A class of 41 playing "Đồng đội cùng làm", as on 29/12/2026 when every phone fetched the whole
// game every two seconds and the database stood still.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-supabase";
import { newStyledGame, type SlideGame } from "./game";
import { randomTeams } from "./game-teams";
import {
  answerGame,
  joinGame,
  openRun,
  saveSquad,
  startRun,
  studentGame,
  teacherRun,
  type PlayerAccess,
} from "./game-run.server";

const T0 = Date.parse("2026-12-29T06:33:26Z");
const verify = async () => true;
const access = { code: "ABC123", number: 1, key: "k" };
const game: SlideGame = {
  ...newStyledGame("relay"),
  seconds: 90,
  questions: Array.from({ length: 15 }, (_, i) => ({
    id: `q${i}`,
    stem: `Câu ${i} ${"x".repeat(1500)}`,
    media: null,
    explanation: "y".repeat(1900),
    data: { kind: "mcq", options: ["1", "2", "3", "4"] as string[], correct: i % 4 } as never,
  })),
};

async function play(poll: boolean) {
  const db = new FakeDb();
  db.rows("classrooms").push({
    id: "r",
    owner_id: "o",
    code: "ABC123",
    closed: false,
    lesson_key: "k",
    lesson_content: {
      kind: "slides",
      version: 2,
      activities: [
        {
          id: "a",
          title: "TC",
          slides: [{ id: "s", layout: "title-content", elements: [], game }],
        },
      ],
    },
  });
  db.rows("classroom_teams").push({ classroom_id: "r", number: 1, access_hash: "h" });
  const used = { asks: 0, bytes: 0, by: {} as Record<string, number> };
  const counted = {
    from(table: string) {
      const q = db.from(table) as unknown as Record<string, unknown>;
      const then = q["then"] as (a: unknown, b: unknown) => unknown;
      let columns = "*";
      const select = q["select"] as (c: string) => unknown;
      q["select"] = (c: string) => {
        columns = c;
        return select.call(q, c);
      };
      // only what was asked for travels
      const sent = (d: unknown): unknown =>
        Array.isArray(d)
          ? d.map(sent)
          : d && columns !== "*"
            ? columns.split(",").map((k) => (d as Record<string, unknown>)[k])
            : d;
      const see = <T extends { data: unknown }>(r: T) => {
        used.asks++;
        used.bytes += JSON.stringify(sent(r.data) ?? null).length;
        used.by[table] = (used.by[table] ?? 0) + 1;
        return r;
      };
      q["then"] = (ok: (v: unknown) => unknown, no: unknown) =>
        then.call(q, (v: { data: unknown }) => ok(see(v)), no);
      return q;
    },
  } as unknown as SupabaseClient;

  const members = Array.from({ length: 41 }, (_, i) => ({ id: `m${i}`, name: `Em ${i}` }));
  const run = await openRun(counted, "o", "r", "s", T0 - 60_000);
  await saveSquad(counted, "o", run.id, {
    mode: "random",
    play: "vote",
    classId: "",
    className: "",
    teams: randomTeams(members, 4),
    away: [],
  });
  const players: PlayerAccess[] = [];
  for (const m of members)
    players.push(await joinGame(counted, access, { memberId: m.id }, verify, T0 - 30_000));
  await startRun(counted, "o", run.id, T0);
  Object.assign(used, { asks: 0, bytes: 0, by: {} });

  const voted = new Set<string>();
  const lettered = new Set<string>();
  let seconds = 0;
  let peak = 0;
  for (; seconds < 900; seconds++) {
    const before = used.asks;
    // every phone asks every two seconds, spread over them
    for (let part = 0; part < 4; part++) {
      const now = T0 + seconds * 1000 + part * 250;
      vi.setSystemTime(now);
      await Promise.all(
        players.map(async (p, i) => {
          if (i % 8 !== (seconds % 2) * 4 + part) return;
          const v = await studentGame(counted, access, p, verify, now, poll);
          if (!v.run || !v.question || !v.turn?.mine) return;
          const step = v.question.step;
          // the last of a team thinks longest; five of six know the answer
          if ((seconds + i) % 7 !== 0 || voted.has(`${i}:${step}`)) return;
          voted.add(`${i}:${step}`);
          const q = v.question.data;
          if (q.kind !== "mcq") return;
          const nth = game.questions.findIndex((x) => x.stem === q.stem) % 4;
          // read on this phone: its letters are its own
          const wanted = String((i % 6 ? nth : (nth + 1) % 4) + 1);
          lettered.add(`${step}:${q.options.join("")}`);
          await answerGame(
            counted,
            access,
            p,
            { runId: run.id, step, answer: "ABCD"[q.options.indexOf(wanted)] },
            verify,
            now,
            poll,
          );
        }),
      );
    }
    peak = Math.max(peak, used.asks - before);
    if (db.rows("slide_game_players").filter((r) => r["completed_at"]).length >= 4) break;
  }
  const view = await teacherRun(counted, "o", run.id, T0 + (seconds + 1) * 1000);
  return { ...used, seconds, peak, view, orders: lettered.size };
}

describe("a whole class playing at once", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  it("costs the database little, and every team still gets through with the majority", async () => {
    const now = await play(true);
    const old = await play(false);
    console.info("asks/s, KB/s, peak", {
      now: [now.asks / now.seconds, now.bytes / now.seconds / 1024, now.peak, now.by] as unknown[],
      old: [old.asks / old.seconds, old.bytes / old.seconds / 1024, old.peak, old.by] as unknown[],
    });
    for (const r of [now, old]) {
      expect(r.view.players).toHaveLength(4);
      for (const t of r.view.players) {
        expect(t.progress.completedAt).toBeTruthy();
        expect(t.goes!.every((q) => q.length >= 1)).toBe(true);
        // most of every team chose the right words, whatever letters these had on their phones
        expect(t.progress.answers).toEqual(
          r.view.game.questions.map((q) => "ABCD"[q.data.kind === "mcq" ? q.data.correct! : 0]),
        );
      }
    }
    expect(now.orders).toBeGreaterThan(15 * 10);
    expect(now.seconds).toBeLessThan(old.seconds * 1.3);
    expect(now.bytes).toBeLessThan(old.bytes / 8);
  }, 60_000);
});
