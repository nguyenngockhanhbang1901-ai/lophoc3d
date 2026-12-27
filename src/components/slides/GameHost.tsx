// The teacher's (projected) screen on a slide with an activity, inside a classroom. Arriving opens
// the activity for the class (they see its cover); F1 hands it out (Giao bài), F2 shows or hides the
// answers, like the Bài 12 parts. Leaving the slide puts the students back on the lesson.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  ImageIcon,
  Play,
  RotateCcw,
  Trophy,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ExamMath, QuestionMediaView, QuestionView } from "@/components/exam/ExamMath";
import { asExamBody, gameSummary, gameTitle, type SlideGame } from "@/lib/slides/game";
import { sharedQuestion } from "@/lib/goal-progress";
import {
  UNTIMED_MS,
  answerText,
  finishedCount,
  gameRanking,
  gameStepConfig,
  isCorrect,
  keyText,
  photoIdOf,
} from "@/lib/slides/game-run";
import {
  hideGameRuns,
  openGameRun,
  readGamePhoto,
  readTeacherGame,
  resetGameRun,
  showGameAnswers,
  startGameRun,
} from "@/lib/slides/game-run.functions";
import type { TeacherRunView } from "@/lib/slides/game-run.server";
import type { Slide } from "@/lib/slides/types";
import { remainingMs } from "@/lib/timer";
import { Countdown, GameCover, SlideFigure, usePolling, useServerClock } from "./GameParts";
import { GameStage } from "./GameStage";

// Opening one slide and hiding the previous must reach the server in order.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

export function GameHost({
  roomId,
  slide,
  game,
  activityTitle,
  canvas,
}: {
  roomId: string;
  slide: Slide;
  game: SlideGame;
  activityTitle: string;
  canvas: ReactNode;
}) {
  const open = useServerFn(openGameRun);
  const hide = useServerFn(hideGameRuns);
  const read = useServerFn(readTeacherGame);
  const start = useServerFn(startGameRun);
  const reveal = useServerFn(showGameAnswers);
  const reset = useServerFn(resetGameRun);
  const [runId, setRunId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setRunId(null);
    inOrder(() => open({ data: { roomId, slideId: slide.id } })).then(
      (r) => alive && setRunId(r.runId),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : "Không mở được bài tập"),
    );
    return () => {
      alive = false;
      void inOrder(() => hide({ data: { roomId } })).catch(() => undefined);
    };
  }, [roomId, slide.id, open, hide]);

  const poll = usePolling(() => read({ data: { runId: runId as string } }), 2000, Boolean(runId), [
    runId,
  ]);
  const view = poll.value?.run.id === runId ? poll.value : null;

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      poll.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thực hiện được");
    } finally {
      setBusy(false);
    }
  };
  const handOut = () =>
    runId && view?.run.phase === "cover" && act(() => start({ data: { runId } }));
  const toggleAnswers = () =>
    runId &&
    view &&
    view.run.phase !== "cover" &&
    act(() => reveal({ data: { runId, shown: !view.run.answersShown } }));
  const keys = useRef({ handOut, toggleAnswers });
  keys.current = { handOut, toggleAnswers };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      if (e.key === "F1") {
        e.preventDefault();
        void keys.current.handOut();
      } else if (e.key === "F2") {
        e.preventDefault();
        void keys.current.toggleAnswers();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const shown = view?.game ?? game;
  const title = gameTitle(shown, activityTitle);
  const phase = view?.run.phase ?? "cover";
  return (
    <div className="grid gap-2" data-testid="game-host" data-phase={phase}>
      <div
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm"
        role="toolbar"
        aria-label="Điều khiển bài tập"
      >
        <b className="mr-auto">
          {title} <span className="font-normal text-muted-foreground">· {gameSummary(shown)}</span>
        </b>
        {phase === "cover" ? (
          <Button size="sm" disabled={busy || !runId} onClick={() => void handOut()}>
            <Play /> Giao bài (F1)
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void toggleAnswers()}
            >
              {view?.run.answersShown ? <EyeOff /> : <Eye />}
              {view?.run.answersShown ? "Ẩn đáp án (F2)" : "Hiện đáp án (F2)"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !view}
              title="Tải kết quả về máy (chỉ khi cần)"
              onClick={() =>
                view &&
                void act(async () => {
                  const { downloadGameResults } = await import("@/lib/slides/game-export");
                  // export the freshest results, not the last poll
                  await downloadGameResults(await read({ data: { runId: view.run.id } }), title);
                })
              }
            >
              <FileSpreadsheet /> Xuất Excel
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (runId && window.confirm("Xóa toàn bộ bài làm của lượt này và giao lại từ đầu?"))
                  void act(() => reset({ data: { runId } }));
              }}
            >
              <RotateCcw /> Làm lại
            </Button>
          </>
        )}
      </div>
      {error ? (
        <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {phase === "cover" || !view ? (
        shown.cover === "figure" ? (
          <>{canvas}</>
        ) : (
          <GameCover cover="title" title={title} slide={slide} note="Bấm F1 để giao bài" />
        )
      ) : (
        <RunBoard view={view} slide={slide} title={title} />
      )}
    </div>
  );
}

function RunBoard({ view, slide, title }: { view: TeacherRunView; slide: Slide; title: string }) {
  const { game, players } = view;
  const startedAt = view.run.startedAt as string;
  const now = useServerClock(view.serverNow);
  const config = gameStepConfig(game);
  const shared = sharedQuestion(
    players.map((p) => p.progress),
    startedAt,
    now,
    config,
  );
  const [picked, setPicked] = useState<number | null>(null);
  const current = picked ?? shared;
  const q = game.questions[current];
  const answers = view.run.answersShown;
  const lead = players.find((p) => finishedCount(p.progress, startedAt, now, config) === current);
  const left =
    game.seconds !== null && lead
      ? remainingMs(lead.progress.timings[current]?.started_at ?? null, now, config.limitMs)
      : null;
  const ranking =
    game.kind === "race" && !game.style
      ? gameRanking(
          game,
          players.map((p) => ({ id: p.id, label: p.label, progress: p.progress })),
          startedAt,
          now,
        )
      : [];
  const done = players.filter(
    (p) => finishedCount(p.progress, startedAt, now, config) === config.count,
  ).length;
  if (!q) return null;
  return (
    <div className="grid gap-3">
      {game.style ? <GameStage view={view} now={now} /> : null}
      <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Câu hỏi">
        {game.questions.map((_, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === current}
            className={`h-8 min-w-8 rounded-full border px-2 text-sm ${i === current ? "border-primary bg-primary text-primary-foreground" : i === shared && !answers ? "border-primary" : "hover:bg-muted"}`}
            onClick={() => setPicked(i === shared ? null : i)}
          >
            {i + 1}
          </button>
        ))}
        <span className="ml-auto text-sm text-muted-foreground">
          Đã xong {done}/{players.length || "?"}
        </span>
        {left !== null && !answers && current === shared && left < UNTIMED_MS ? (
          <Countdown ms={left} />
        ) : null}
      </div>
      <div
        className={`grid gap-3 ${game.showFigure ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""}`}
      >
        {game.showFigure ? <SlideFigure slide={slide} /> : null}
        <div className="grid content-start gap-2 rounded-lg border p-3">
          <h3 className="font-semibold">
            {title} · Câu {current + 1}
          </h3>
          {q.data.kind === "essay" ? (
            <>
              <ExamMath text={q.stem} className="text-lg" />
              <QuestionMediaView media={q.media} />
              {answers && q.explanation ? (
                <div className="rounded bg-green-50 p-2 text-sm">
                  <b>Lời giải: </b>
                  <ExamMath text={q.explanation} />
                </div>
              ) : null}
            </>
          ) : (
            <QuestionView body={asExamBody(q)} showAnswer={answers} />
          )}
        </div>
      </div>
      {game.kind === "race" && !game.style ? (
        <ol className="grid gap-1" aria-label="Bảng xếp hạng">
          {ranking.map((r, i) => (
            <li
              key={r.id}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${i === 0 && r.correct ? "border-amber-400 bg-amber-50" : ""}`}
            >
              <b className="w-6 text-center">
                {i === 0 && r.correct ? (
                  <Trophy className="inline h-4 w-4 text-amber-500" />
                ) : (
                  i + 1
                )}
              </b>
              <span className="flex-1 font-medium">{r.label}</span>
              <span className="h-2 w-40 overflow-hidden rounded bg-muted">
                <span
                  className="block h-full bg-primary"
                  style={{ width: `${(r.done / config.count) * 100}%` }}
                />
              </span>
              <span className="w-24 text-right text-sm">
                {r.correct} đúng · {r.done}/{config.count}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <PlayersTable view={view} current={current} now={now} />
    </div>
  );
}

function PlayersTable({
  view,
  current,
  now,
}: {
  view: TeacherRunView;
  current: number;
  now: number;
}) {
  const { game, players } = view;
  const startedAt = view.run.startedAt as string;
  const config = gameStepConfig(game);
  const q = game.questions[current];
  const answers = view.run.answersShown;
  const [photo, setPhoto] = useState<string | null>(null);
  if (!q) return null;
  if (!players.length)
    return (
      <p className="text-sm text-muted-foreground">
        {game.grouping === "team" ? "Chưa có tổ nào trong lớp." : "Chưa có học sinh nào vào bài."}
      </p>
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="py-1 pr-2">{game.grouping === "team" ? "Tổ" : "Học sinh"}</th>
            <th className="py-1 pr-2">Tiến độ</th>
            <th className="py-1">
              Câu {current + 1}
              {answers && keyText(q) ? ` · đáp án ${keyText(q)}` : ""}
            </th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => {
            const f = finishedCount(p.progress, startedAt, now, config);
            const a = p.progress.answers[current] ?? "";
            const ok = answers ? isCorrect(q, a) : null;
            const pid = photoIdOf(a);
            return (
              <tr key={p.id} className="border-b last:border-0">
                <td className="py-1 pr-2 font-medium">{p.label}</td>
                <td className="py-1 pr-2 text-muted-foreground">
                  {f === config.count ? "Đã xong" : `${f}/${config.count}`}
                </td>
                <td className="py-1">
                  {!answers ? (
                    current < f ? (
                      a ? (
                        "Đã trả lời"
                      ) : (
                        "Hết giờ"
                      )
                    ) : (
                      "…"
                    )
                  ) : pid ? (
                    <PhotoButton id={pid} onOpen={setPhoto} />
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      {ok === true ? (
                        <CheckCircle2 className="h-4 w-4 text-green-600" aria-label="Đúng" />
                      ) : null}
                      {ok === false ? (
                        <XCircle className="h-4 w-4 text-red-600" aria-label="Sai" />
                      ) : null}
                      <span className="whitespace-pre-wrap">
                        {answerText(q, a) || "(không trả lời)"}
                      </span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Dialog open={photo !== null} onOpenChange={(o) => !o && setPhoto(null)}>
        <DialogContent className="max-w-4xl">
          <DialogTitle>Ảnh bài làm</DialogTitle>
          {photo ? (
            <img src={photo} alt="Ảnh bài làm" className="max-h-[80vh] w-full object-contain" />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PhotoButton({ id, onOpen }: { id: string; onOpen: (src: string) => void }) {
  const load = useServerFn(readGamePhoto);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          onOpen((await load({ data: { photoId: id } })).src);
        } finally {
          setBusy(false);
        }
      }}
    >
      <ImageIcon /> Xem ảnh bài làm
    </Button>
  );
}
