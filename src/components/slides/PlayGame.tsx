// The page a ready game is played on. Teacher (/choi?bai=…): which class, then the game itself with
// nothing else around it. Student (/choi?ma=…, from their own page or the class code): straight in.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Gamepad2, KeyRound, Maximize, Square, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { createClassroom, findClassroom, joinClassroom } from "@/lib/classroom.functions";
import { defaultClassroomTitle } from "@/lib/classroom-title";
import { listExamClasses } from "@/lib/exam/classes.functions";
import {
  PLAY_WAYS,
  PLAY_WAY_TEXT,
  canVote,
  gameIssues,
  gameSummary,
  playWayOf,
  withPlayWay,
  type PlayWay,
} from "@/lib/slides/game";
import { findGame, restored } from "@/lib/slides/game-library";
import { endGameRoom, giveGameRoom, listGameRooms } from "@/lib/slides/game-rooms.functions";
import type { GameRoom } from "@/lib/slides/game-rooms";
import type { TeamAccess } from "@/lib/slides/game-run.server";
import { loadSlideLesson, saveSlideLesson, type SlideLessonRow } from "@/lib/slides/storage";
import { randomId } from "@/lib/slides/types";
import { StyleArt } from "./GameArt";
import { GameHost } from "./GameHost";
import { SlideFigure } from "./GameParts";
import { StudentGame } from "./StudentGame";
import { readNames, writeNames } from "@/lib/slides/names";

const said = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

function Note({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-md justify-items-center gap-4 py-16 text-center">
      {children}
    </div>
  );
}

export function TeacherPlay({ userId, lessonKey }: { userId: string; lessonKey: string }) {
  const create = useServerFn(createClassroom);
  const classesOf = useServerFn(listExamClasses);
  const roomsOf = useServerFn(listGameRooms);
  const give = useServerFn(giveGameRoom);
  const end = useServerFn(endGameRoom);
  const [lesson, setLesson] = useState<SlideLessonRow | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string; count: number }[] | null>(
    null,
  );
  const [rooms, setRooms] = useState<GameRoom[]>([]);
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  /** null: as the game was made */
  const [chosen, setChosen] = useState<PlayWay | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const row = await loadSlideLesson(supabase, userId, lessonKey);
      if (!row) throw new Error("Không tìm thấy trò chơi này, có thể đã bị xóa.");
      const fixed = restored(row.content, row.title, randomId);
      if (fixed) await saveSlideLesson(supabase, userId, { ...row, content: fixed });
      setLesson(fixed ? { ...row, content: fixed } : row);
    } catch (e) {
      setError(said(e));
    }
  }, [userId, lessonKey]);
  useEffect(() => {
    void load();
    classesOf().then(
      (list) => setClasses(list.map((c) => ({ id: c.id, name: c.name, count: c.studentCount }))),
      (e) => {
        setClasses([]);
        setError(said(e));
      },
    );
    roomsOf().then(
      (list) => setRooms(list.filter((r) => r.lessonKey === lessonKey)),
      () => undefined,
    );
  }, [load, classesOf, roomsOf, lessonKey]);

  const found = lesson && findGame(lesson.content);
  const votes = !!found && canVote(found.game);
  const wanted = chosen ?? (found ? playWayOf(found.game) : "turn");
  const way: PlayWay = wanted === "vote" && !votes ? "turn" : wanted;
  const play = async (cls: { id: string; name: string } | null) => {
    if (!lesson || busy) return;
    setBusy(cls?.id ?? "ma");
    setError("");
    try {
      // the game itself keeps how it is played: the class page and the run read it from there
      if (found && way !== playWayOf(found.game)) {
        const next = {
          ...lesson,
          content: {
            ...lesson.content,
            activities: lesson.content.activities.map((a) => ({
              ...a,
              slides: a.slides.map((s) =>
                s.id === found.slide.id ? { ...s, game: withPlayWay(found.game, way) } : s,
              ),
            })),
          },
        };
        await saveSlideLesson(supabase, userId, next);
        setLesson(next);
      }
      // the class the teams are made from, and whose names are called
      if (cls) writeNames({ ...readNames(), classId: cls.id });
      const going = rooms.find((r) => r.classId === (cls?.id ?? null));
      if (going) return setRoom(going);
      const title = `${cls ? `${cls.name} · ` : ""}${lesson.title}`.slice(0, 70);
      const made = await create({
        data: {
          title: defaultClassroomTitle(title, new Date()).slice(0, 100),
          teamCount: 4,
          mode: "default",
          lessonKey: lesson.lesson_key,
        },
      });
      setRoom(await give({ data: { roomId: made.classroom.id, classId: cls?.id ?? null } }));
    } catch (e) {
      setError(said(e));
    } finally {
      setBusy(null);
    }
  };

  const alert = error ? (
    <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
      {error}
    </p>
  ) : null;
  const back = (
    <Button size="sm" variant="ghost" asChild>
      <a href="/tro-choi">
        <ArrowLeft /> Trò chơi mẫu
      </a>
    </Button>
  );
  if (!lesson || !found)
    return (
      <Note>
        {error || lesson ? (
          <>
            {alert ?? <p>Bài này không có trò chơi.</p>}
            <Button onClick={() => void load()}>Tải lại</Button>
            {back}
          </>
        ) : (
          <p className="text-muted-foreground">Đang mở trò chơi…</p>
        )}
      </Note>
    );

  if (room)
    return (
      <main className="grid gap-3 p-3 md:p-5">
        <header className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setRoom(null)}>
            <ArrowLeft /> Đổi lớp
          </Button>
          <h1 className="mr-auto text-lg font-bold">
            {room.className || "Vào bằng mã"} · {lesson.title}
          </h1>
          <span className="text-sm">
            Mã lớp{" "}
            <b className="rounded-lg bg-primary px-2.5 py-1 font-mono text-xl tracking-widest text-primary-foreground">
              {room.code}
            </b>
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void (
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen?.()
              )?.catch(() => undefined)
            }
          >
            <Maximize /> Toàn màn hình
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!window.confirm("Kết thúc trò chơi? Máy học sinh sẽ thoát ra.")) return;
              end({ data: { roomId: room.roomId } }).then(
                () => {
                  setRooms((l) => l.filter((r) => r.roomId !== room.roomId));
                  setRoom(null);
                },
                (e) => setError(said(e)),
              );
            }}
          >
            <Square /> Kết thúc
          </Button>
        </header>
        {alert}
        <GameHost
          key={room.roomId}
          roomId={room.roomId}
          roomCode={room.code}
          forClass={room.className}
          askTeams
          slide={found.slide}
          game={found.game}
          activityTitle={found.title}
          canvas={<SlideFigure slide={found.slide} />}
        />
      </main>
    );

  const issues = gameIssues(found.game);
  return (
    <main className="mx-auto grid max-w-3xl gap-5 p-4 md:py-10">
      <div>{back}</div>
      <header className="flex flex-wrap items-center gap-4">
        <div className="w-44 overflow-hidden rounded-xl">
          <StyleArt style={found.game.style!} />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{lesson.title}</h1>
          <p className="text-sm text-muted-foreground">{gameSummary(found.game)}</p>
        </div>
      </header>
      {alert}
      {issues.length ? (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Cần sửa trước khi chơi: {issues[0]}. Bấm “Trò chơi mẫu” rồi “Sửa”.
        </p>
      ) : (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">1. Chơi theo cách nào?</h2>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Cách chơi">
            {PLAY_WAYS.map((w) => {
              const t = PLAY_WAY_TEXT[w];
              const off = w === "vote" && !votes;
              return (
                <button
                  key={w}
                  type="button"
                  role="radio"
                  aria-checked={way === w}
                  disabled={off || busy !== null}
                  onClick={() => setChosen(w)}
                  className={`rounded-xl border-2 p-3 text-left disabled:opacity-60 ${way === w ? "border-primary bg-primary/5" : "bg-background hover:border-primary"}`}
                >
                  <span className="text-2xl">{t.icon}</span>
                  <b className="block">{t.name}</b>
                  <span className="text-sm text-muted-foreground">
                    {off ? "Không dùng được vì trò chơi có câu tự luận." : t.hint}
                  </span>
                </button>
              );
            })}
          </div>
          <h2 className="mt-2 text-lg font-semibold">2. Giao trò chơi cho lớp nào?</h2>
          {classes === null ? (
            <p className="text-sm text-muted-foreground">Đang tải danh sách lớp…</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {classes.map((c) => {
                const going = rooms.some((r) => r.classId === c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void play(c)}
                    className="flex items-center gap-3 rounded-xl border-2 bg-background p-4 text-left hover:border-primary disabled:opacity-60"
                  >
                    <Users className="h-6 w-6 text-primary" />
                    <span className="flex-1">
                      <b className="block text-lg">{c.name}</b>
                      <span className="text-sm text-muted-foreground">
                        {busy === c.id
                          ? "Đang mở…"
                          : going
                            ? `${c.count} học sinh · đang chơi, bấm để quay lại`
                            : `${c.count} học sinh`}
                      </span>
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void play(null)}
                className="flex items-center gap-3 rounded-xl border-2 border-dashed p-4 text-left hover:border-primary disabled:opacity-60"
              >
                <KeyRound className="h-6 w-6 text-muted-foreground" />
                <span>
                  <b className="block">Không chọn lớp</b>
                  <span className="text-sm text-muted-foreground">
                    {busy === "ma" ? "Đang mở…" : "Ai có mã lớp thì vào"}
                  </span>
                </span>
              </button>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            Học sinh của lớp được chọn thấy ngay nút “Vào chơi” trong trang của mình, hoặc nhập mã
            lớp ở trang chủ.
          </p>
        </section>
      )}
    </main>
  );
}

export function StudentPlay({ code }: { code: string }) {
  const find = useServerFn(findClassroom);
  const join = useServerFn(joinClassroom);
  const [numbers, setNumbers] = useState<number[] | null>(null);
  const [access, setAccess] = useState<TeamAccess | null>(null);
  const [chosen, setChosen] = useState(false);
  const [error, setError] = useState("");
  const enter = useCallback(
    async (n?: number) => {
      setError("");
      try {
        const list = (await find({ data: { code } })).numbers;
        setNumbers(list);
        setAccess(await join({ data: { code, number: n ?? list[0] ?? 1 } }));
        if (n) setChosen(true);
      } catch (e) {
        setError(said(e));
      }
    },
    [code, find, join],
  );
  useEffect(() => {
    void enter();
  }, [enter]);
  if (!access)
    return (
      <Note>
        {error ? (
          <>
            <p className="text-red-700" role="alert">
              {error}
            </p>
            <Button onClick={() => void enter()}>Thử lại</Button>
            <Button variant="ghost" asChild>
              <a href="/">Về trang chủ</a>
            </Button>
          </>
        ) : (
          <p className="text-muted-foreground">Đang vào trò chơi…</p>
        )}
      </Note>
    );
  return (
    <main className="mx-auto max-w-3xl p-3">
      <StudentGame
        access={access}
        content={{}}
        askTeam={
          chosen ? undefined : (
            <Note>
              <h1 className="text-xl font-bold">Em ở tổ nào?</h1>
              {error ? <p className="text-sm text-red-700">{error}</p> : null}
              <div className="flex flex-wrap justify-center gap-2">
                {(numbers ?? []).map((n) => (
                  <Button key={n} size="lg" variant="outline" onClick={() => void enter(n)}>
                    Tổ {n}
                  </Button>
                ))}
              </div>
            </Note>
          )
        }
      >
        <Note>
          <Gamepad2 className="h-12 w-12 text-primary" />
          <p>Chờ thầy/cô mở trò chơi…</p>
          <Button size="sm" variant="ghost" asChild>
            <a href="/">Thoát</a>
          </Button>
        </Note>
      </StudentGame>
    </main>
  );
}
