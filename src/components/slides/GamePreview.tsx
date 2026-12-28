// "Xem trước" a ready game: the teacher puts in questions (Word, a saved game, or sample ones), says
// how many teams or students, and watches a made-up class play it on the real projector board, with
// one student's device beside it. Nothing is sent anywhere; the contest is simulated in the browser.
import { useEffect, useMemo, useState } from "react";
import { Eye, FileUp, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ImportWord } from "@/components/exam/ImportWord";
import {
  GAME_STYLES,
  MAX_GAME_QUESTIONS,
  MAX_KEYWORD,
  STYLE_NAME,
  fromImported,
  type GameStyle,
  type SlideGame,
} from "@/lib/slides/game";
import { STYLE_RULE, isAnimated, styleFeedback } from "@/lib/slides/game-styles";
import { publicQuestion } from "@/lib/slides/game-run";
import {
  MAX_SIM_PLAYERS,
  SIM_START,
  SIM_T0,
  finishMs,
  longestMs,
  sampleQuestions,
  simulate,
  type SimSetup,
} from "@/lib/slides/game-sim";
import { passesOn } from "@/lib/slides/game-teams";
import type { TeacherRunView } from "@/lib/slides/game-run.server";
import { randomId } from "@/lib/slides/types";
import { clockLabel } from "@/lib/timer";
import { GameStage } from "./GameStage";
import { PublicQuestionView } from "./GameParts";
import { StyleFeedbackPanel } from "./StyleFeedback";

const SPEEDS = [1, 2, 5, 10] as const;

export function GamePreview({
  userId,
  initial,
  onClose,
}: {
  userId: string;
  /** the game to try; its questions, style and grouping are the starting point */
  initial: SlideGame;
  onClose: () => void;
}) {
  const [style, setStyle] = useState<GameStyle>(initial.style ?? "relay");
  const [keyword, setKeyword] = useState(initial.keyword || "SONG SONG");
  const [questions, setQuestions] = useState(initial.questions);
  const [seconds, setSeconds] = useState(initial.seconds ?? 30);
  const [grouping, setGrouping] = useState<SlideGame["grouping"]>(initial.grouping);
  const [players, setPlayers] = useState(initial.grouping === "team" ? 4 : 40);
  const [accuracy, setAccuracy] = useState(70);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(2);
  const [seed, setSeed] = useState(1);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const [importing, setImporting] = useState(false);

  const own = questions.filter((q) => q.data.kind === "mcq");
  const usingSamples = own.length === 0;
  const game: SlideGame = useMemo(
    () => ({
      ...initial,
      kind: "race",
      style,
      keyword,
      seconds,
      grouping,
      questions: usingSamples ? sampleQuestions(10) : own,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initial, style, keyword, seconds, grouping, questions],
  );
  const setup: SimSetup = useMemo(
    () => ({ grouping, players, accuracy: accuracy / 100, seed }),
    [grouping, players, accuracy, seed],
  );
  const longest = longestMs(game, grouping);
  const finish = useMemo(() => finishMs(game, setup), [game, setup]);
  const end = finish ?? longest;

  // any change of the contest starts it again from F1
  useEffect(() => {
    setElapsed(0);
    setShowAnswers(false);
  }, [game, setup]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      setElapsed((e) => {
        const next = e + 250 * speed;
        if (next >= end) {
          setRunning(false);
          return end;
        }
        return next;
      });
    }, 250);
    return () => clearInterval(t);
  }, [running, speed, end]);

  const sim = useMemo(() => simulate(game, setup, elapsed), [game, setup, elapsed]);
  const over = elapsed >= end;
  const byTurns = grouping === "team" && passesOn(game);
  const view: TeacherRunView = {
    run: {
      id: "xem-truoc",
      slideId: "xem-truoc",
      startedAt: SIM_START,
      answersShown: showAnswers || over,
      phase: showAnswers || over ? "answers" : "running",
    },
    game: byTurns ? { ...game, turns: true } : game,
    players: sim.map((p) => ({ ...p, photos: {} })),
    teamNumbers: grouping === "team" ? sim.map((_, i) => i + 1) : [1],
    serverNow: SIM_T0 + elapsed,
  };
  const now = SIM_T0 + elapsed;
  const first = sim[0];
  const feedback = first ? styleFeedback(game, first.id, first.progress, null, now) : null;
  const turnStart = first?.turn?.at ?? first?.progress.timings[first.progress.step]?.started_at;
  const firstStep = first && !first.progress.completedAt ? first.progress.step : null;
  const limit = seconds * 1000;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[96vh] max-w-[min(96vw,1400px)] overflow-y-auto">
        <DialogTitle className="flex items-center gap-2">
          <Eye className="h-5 w-5 text-primary" /> Xem trước · {STYLE_NAME[style]}
        </DialogTitle>
        <DialogDescription>
          Mô phỏng một lớp chơi thử trên máy này (không gửi gì cho học sinh). Bảng bên trái là màn
          hình chiếu của giáo viên, bên phải là máy của{" "}
          {grouping === "team" ? "Tổ 1" : "Học sinh 01"}.
        </DialogDescription>

        <div className="grid gap-3 rounded-lg border p-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="grid gap-1">
            <Label htmlFor="sim-style">Trò chơi</Label>
            <select
              id="sim-style"
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={style}
              onChange={(e) => setStyle(e.target.value as GameStyle)}
            >
              <optgroup label="Chọn đáp án">
                {GAME_STYLES.filter((x) => !isAnimated(x)).map((x) => (
                  <option key={x} value={x}>
                    {STYLE_NAME[x]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Hoạt hình">
                {GAME_STYLES.filter((x) => isAnimated(x)).map((x) => (
                  <option key={x} value={x}>
                    {STYLE_NAME[x]}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="grid gap-1">
            <span className="text-sm font-medium">Đề</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
                <FileUp /> Tải đề Word
              </Button>
              <span className="text-xs text-muted-foreground">
                {usingSamples ? "Đang dùng 10 câu mẫu" : `${own.length} câu trắc nghiệm`}
              </span>
            </div>
          </div>
          <div className="grid gap-1">
            <span className="text-sm font-medium">Hình thức và số lượng</span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Hình thức"
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={grouping}
                onChange={(e) => {
                  const g = e.target.value as SlideGame["grouping"];
                  setGrouping(g);
                  setPlayers(g === "team" ? 4 : 40);
                }}
              >
                <option value="team">Theo tổ</option>
                <option value="individual">Cá nhân</option>
              </select>
              <Input
                type="number"
                className="h-9 w-20"
                aria-label={grouping === "team" ? "Số tổ" : "Số học sinh"}
                min={grouping === "team" ? 2 : 1}
                max={grouping === "team" ? 10 : MAX_SIM_PLAYERS}
                value={players}
                onChange={(e) =>
                  setPlayers(
                    Math.max(
                      grouping === "team" ? 2 : 1,
                      Math.min(
                        grouping === "team" ? 10 : MAX_SIM_PLAYERS,
                        Number(e.target.value) || 1,
                      ),
                    ),
                  )
                }
              />
              <span className="text-sm">{grouping === "team" ? "tổ" : "học sinh"}</span>
            </div>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="sim-acc">Lớp trả lời đúng khoảng {accuracy}%</Label>
            <input
              id="sim-acc"
              type="range"
              min={20}
              max={100}
              step={5}
              value={accuracy}
              onChange={(e) => setAccuracy(Number(e.target.value))}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="sim-seconds">Thời gian mỗi câu (giây)</Label>
            <Input
              id="sim-seconds"
              type="number"
              className="h-9 w-24"
              min={10}
              max={300}
              value={seconds}
              onChange={(e) =>
                setSeconds(Math.max(10, Math.min(300, Number(e.target.value) || 10)))
              }
            />
          </div>
          {style === "keyword" ? (
            <div className="grid gap-1">
              <Label htmlFor="sim-keyword">Từ khóa bí mật</Label>
              <Input
                id="sim-keyword"
                maxLength={MAX_KEYWORD}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground md:col-span-2">{STYLE_RULE[style]}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
          <Button
            size="sm"
            onClick={() => (over ? (setElapsed(0), setRunning(true)) : setRunning(!running))}
          >
            {running ? <Pause /> : <Play />}{" "}
            {running ? "Tạm dừng" : over ? "Chơi lại" : elapsed ? "Tiếp tục" : "Bắt đầu (F1)"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setRunning(false);
              setSeed((s) => s + 1);
            }}
            title="Một lớp khác, kết quả khác"
          >
            <RotateCcw /> Lớp khác
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!elapsed}
            onClick={() => setShowAnswers((v) => !v)}
          >
            {showAnswers ? "Ẩn đáp án (F2)" : "Hiện đáp án (F2)"}
          </Button>
          <span className="text-sm">Tốc độ:</span>
          {SPEEDS.map((x) => (
            <Button
              key={x}
              size="sm"
              variant={speed === x ? "default" : "ghost"}
              onClick={() => setSpeed(x)}
            >
              x{x}
            </Button>
          ))}
          <input
            type="range"
            aria-label="Thời điểm"
            className="min-w-40 flex-1"
            min={0}
            max={end}
            step={1000}
            value={elapsed}
            onChange={(e) => {
              setRunning(false);
              setElapsed(Number(e.target.value));
            }}
          />
          <span className="font-mono text-sm tabular-nums">
            {clockLabel(elapsed)} / {clockLabel(end)}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {game.questions.length} câu × {seconds} giây{byTurns ? " mỗi lượt" : ""}: lâu nhất khoảng{" "}
          {clockLabel(longest)}
          {finish !== null ? `; lớp mô phỏng này làm xong sau khoảng ${clockLabel(finish)}.` : "."}
          {grouping === "individual" && isAnimated(style) ? " Sai thì xỉu 5 giây." : ""}
          {byTurns ? " Thi theo tổ: mỗi lượt một em trả lời, sai thì chuyển bạn khác." : ""}
        </p>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid content-start gap-2">
            {byTurns && elapsed && !over ? (
              <ul
                className="grid grid-cols-2 gap-1 text-sm lg:grid-cols-4"
                aria-label="Lượt trả lời"
              >
                {sim.map((p) => (
                  <li key={p.id} className="truncate rounded-lg bg-muted/50 px-2 py-1">
                    {p.label}: <b>{p.turn ? `🎯 ${p.turn.name}` : "🏁"}</b>
                  </li>
                ))}
              </ul>
            ) : null}
            <GameStage view={view} now={now} />
          </div>
          <aside
            className="grid content-start gap-2 rounded-2xl border-4 border-slate-800 bg-background p-3"
            aria-label="Máy của học sinh"
          >
            <p className="text-center text-xs text-muted-foreground">
              Máy của {first?.label ?? "học sinh"}
            </p>
            {!elapsed ? (
              <p className="py-6 text-center text-sm">Chờ giáo viên giao bài…</p>
            ) : feedback ? (
              <>
                <StyleFeedbackPanel
                  feedback={feedback}
                  count={game.questions.length}
                  onWaitOver={() => undefined}
                  seed={first!.id}
                  now={now}
                />
                {firstStep !== null && feedback.waitMs <= 0 && !feedback.out && !over ? (
                  <div className="grid gap-1 rounded-lg border p-2 text-sm">
                    <b>
                      Câu {firstStep + 1}/{game.questions.length}
                    </b>
                    <PublicQuestionView
                      q={publicQuestion(game.questions[firstStep]!)}
                      number={firstStep + 1}
                    />
                    <span className="text-xs text-muted-foreground">
                      Còn{" "}
                      {Math.ceil(
                        Math.max(0, Date.parse(turnStart ?? SIM_START) + limit - now) / 1000,
                      )}{" "}
                      giây
                    </span>
                  </div>
                ) : null}
              </>
            ) : null}
          </aside>
        </div>

        <Dialog open={importing} onOpenChange={(o) => !o && setImporting(false)}>
          <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
            <ImportWord
              userId={userId}
              bankTitle="Xem trước trò chơi"
              defaultTopic=""
              busy={false}
              mode="slide"
              onClose={() => setImporting(false)}
              onSave={(list) => {
                setQuestions(
                  fromImported(
                    list.map((x) => x.body),
                    randomId,
                  ).slice(0, MAX_GAME_QUESTIONS),
                );
                setImporting(false);
              }}
            />
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
