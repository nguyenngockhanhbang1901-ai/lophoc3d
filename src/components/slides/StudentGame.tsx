// What a student's device shows while the teacher is on a slide with an activity. Without one, the
// lesson (children) is shown as usual. Before F1: the cover (picture or title) only; after F1: the
// question the student (or team) has reached, on the server clock; after F2: answers and solutions.
import { useMemo, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Camera, CheckCircle2, Clock, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ExamMath } from "@/components/exam/ExamMath";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import { studentLogin } from "@/lib/exam/student.functions";
import { readStudentToken, writeStudentToken } from "@/lib/exam/student-token";
import { getDeviceId } from "@/lib/exam/device-id";
import { GAME_KIND_LABEL, STYLE_NAME } from "@/lib/slides/game";
import { UNTIMED_MS, TF_FALSE, TF_TRUE, type PublicQuestion } from "@/lib/slides/game-run";
import {
  answerStudentGame,
  joinStudentGame,
  readStudentGame,
} from "@/lib/slides/game-run.functions";
import type { PlayerAccess, StudentGameView, TeamAccess } from "@/lib/slides/game-run.server";
import { allSlides, parseSlideContent } from "@/lib/slides/model";
import { remainingMs } from "@/lib/timer";
import { imageFileToDataUrl } from "./media-files";
import { StyleFeedbackPanel } from "./StyleFeedback";
import {
  Countdown,
  GameCover,
  PublicQuestionView,
  SlideFigure,
  usePolling,
  useServerClock,
} from "./GameParts";

const PLAYER_KEY = (runId: string) => `slide-game-player:${runId}`;
function savedPlayer(runId: string): PlayerAccess | null {
  try {
    const raw = window.localStorage.getItem(PLAYER_KEY(runId));
    const p = raw ? (JSON.parse(raw) as PlayerAccess) : null;
    return p && typeof p.playerId === "string" && typeof p.token === "string" ? p : null;
  } catch {
    return null;
  }
}
function savePlayer(runId: string, p: PlayerAccess) {
  try {
    window.localStorage.setItem(PLAYER_KEY(runId), JSON.stringify(p));
  } catch {
    /* private mode: the student can join again with the same name */
  }
}

type ActiveView = Extract<StudentGameView, { run: object }>;

export function StudentGame({
  access,
  content,
  children,
}: {
  access: TeamAccess;
  content: unknown;
  children: ReactNode;
}) {
  const read = useServerFn(readStudentGame);
  const [runId, setRunId] = useState<string | null>(null);
  const [player, setPlayer] = useState<PlayerAccess | null>(null);
  const poll = usePolling(
    async () => {
      const v = await read({ data: { access, player } });
      if (v.run && v.run.id !== runId) {
        setRunId(v.run.id);
        const p = savedPlayer(v.run.id);
        if (p && (!player || p.playerId !== player.playerId)) setPlayer(p);
      }
      return v;
    },
    2000,
    true,
    [access.code, access.number, access.key, player?.playerId],
  );
  const view = poll.value;
  const slides = useMemo(() => {
    const lesson = parseSlideContent(content);
    return lesson ? allSlides(lesson) : [];
  }, [content]);
  if (!view?.run) return <>{children}</>;
  const slide = slides.find((s) => s.id === view.run.slideId) ?? null;
  return (
    <section
      className="practice-workspace grid gap-3"
      data-testid="student-game"
      aria-label="Bài tập trên slide"
    >
      {poll.error ? (
        <p className="text-xs text-amber-700" role="status">
          {poll.error}
        </p>
      ) : null}
      <GameScreen
        view={view}
        slide={slide}
        access={access}
        player={player}
        onJoined={(p) => {
          savePlayer(view.run.id, p);
          setPlayer(p);
        }}
        onChanged={poll.refresh}
      />
    </section>
  );
}

function GameScreen({
  view,
  slide,
  access,
  player,
  onJoined,
  onChanged,
}: {
  view: ActiveView;
  slide: ReturnType<typeof allSlides>[number] | null;
  access: TeamAccess;
  player: PlayerAccess | null;
  onJoined: (p: PlayerAccess) => void;
  onChanged: () => void;
}) {
  const answer = useServerFn(answerStudentGame);
  const run = view.run;
  const title = run.title.trim() || (run.style ? STYLE_NAME[run.style] : GAME_KIND_LABEL[run.kind]);
  const now = useServerClock(view.serverNow);
  const who = view.player ? (
    <p className="text-sm text-muted-foreground">
      Đang làm: <b>{view.player.label}</b>
    </p>
  ) : null;

  if (view.needsJoin)
    return (
      <GameCover
        cover={run.cover}
        title={title}
        slide={slide}
        note="Nhập thông tin để vào bài tập."
      >
        <JoinForm access={access} entry={run.entry} onJoined={onJoined} />
      </GameCover>
    );

  if (run.phase === "cover")
    return (
      <GameCover
        cover={run.cover}
        title={title}
        slide={slide}
        note="Chờ giáo viên giao bài. Câu hỏi sẽ hiện ra khi giáo viên bắt đầu."
      >
        {who}
      </GameCover>
    );

  if (run.phase === "answers" && view.review)
    return (
      <div className="grid gap-3">
        <header className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-xl font-bold">{title} · Đáp án</h2>
          {who}
        </header>
        <ol className="grid gap-3">
          {view.review.map((r, i) => (
            <li key={i} className="grid gap-2 rounded-lg border p-3">
              <PublicQuestionView q={r.question} number={i + 1} />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>
                  Em trả lời: <b>{r.answerLabel || "(không trả lời)"}</b>
                </span>
                {r.correct === true ? (
                  <CheckCircle2 className="h-5 w-5 text-green-600" aria-label="Đúng" />
                ) : null}
                {r.correct === false ? (
                  <XCircle className="h-5 w-5 text-red-600" aria-label="Sai" />
                ) : null}
                {r.key ? (
                  <span className="rounded bg-green-50 px-2 py-0.5">
                    Đáp án: <b>{r.key}</b>
                  </span>
                ) : null}
              </div>
              {r.explanation ? (
                <div className="rounded bg-green-50 p-2 text-sm">
                  <b>Lời giải: </b>
                  <ExamMath text={r.explanation} />
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    );

  // running
  const progress = view.player?.progress;
  const feedback = view.feedback ? (
    <StyleFeedbackPanel feedback={view.feedback} count={run.count} onWaitOver={onChanged} />
  ) : null;
  if (feedback && (!view.question || !progress))
    return (
      <div className="grid gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {who}
        {feedback}
        {view.feedback && !view.feedback.out && view.feedback.waitMs <= 0 ? (
          <p className="text-sm text-muted-foreground" role="status">
            Đã làm xong. Chờ giáo viên hiện đáp án.
          </p>
        ) : null}
      </div>
    );
  if (!view.question || !progress)
    return (
      <GameCover
        cover={run.cover}
        title={title}
        slide={slide}
        note="Đã nộp bài. Chờ giáo viên hiện đáp án."
      >
        {who}
      </GameCover>
    );
  const step = view.question.step;
  const limit = run.seconds === null ? UNTIMED_MS : run.seconds * 1000;
  const left = remainingMs(progress.timings[step]?.started_at ?? null, now, limit);
  return (
    <div
      className={`grid gap-3 ${run.showFigure && slide ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""}`}
    >
      {run.showFigure && slide ? <SlideFigure slide={slide} /> : null}
      <div className="grid content-start gap-3">
        <header className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-bold">
            {title} · Câu {step + 1}/{run.count}
          </h2>
          {run.seconds !== null ? <Countdown ms={left} /> : null}
        </header>
        {who}
        {feedback}
        <PublicQuestionView q={view.question.data} number={step + 1} />
        <AnswerBox
          key={`${run.id}-${step}`}
          q={view.question.data}
          race={run.kind === "race"}
          essayMode={run.essayMode}
          disabled={run.seconds !== null && left <= 0}
          send={async (a) => {
            await answer({ data: { access, player, runId: run.id, step, ...a } });
            onChanged();
          }}
        />
      </div>
    </div>
  );
}

function AnswerBox({
  q,
  race,
  essayMode,
  disabled,
  send,
}: {
  q: PublicQuestion;
  race: boolean;
  essayMode: "text" | "photo";
  disabled: boolean;
  send: (a: { answer?: string; photo?: string }) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<string>("");
  const [tf, setTf] = useState<(string | null)[]>([null, null, null, null]);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState("");
  const go = async (a: { answer?: string; photo?: string }) => {
    setBusy(true);
    setError("");
    try {
      await send(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gửi được, hãy thử lại");
    } finally {
      setBusy(false);
    }
  };
  const off = busy || disabled;
  const submit = (label = "Gửi câu trả lời", value?: { answer?: string; photo?: string }) => (
    <Button
      className="justify-self-start"
      disabled={off || !value}
      onClick={() => value && void go(value)}
    >
      <Send /> {label}
    </Button>
  );
  let body: ReactNode = null;
  if (q.kind === "mcq")
    body = (
      <div className="grid gap-2">
        <div
          className="grid grid-cols-2 gap-2 md:grid-cols-4"
          role="group"
          aria-label="Chọn đáp án"
        >
          {OPTION_LETTERS.map((l) => (
            <Button
              key={l}
              size="lg"
              variant={choice === l ? "default" : "outline"}
              className="h-14 text-xl font-bold"
              disabled={off}
              aria-pressed={choice === l}
              onClick={() => (race ? void go({ answer: l }) : setChoice(l))}
            >
              {l}
            </Button>
          ))}
        </div>
        {race ? null : submit("Gửi câu trả lời", choice ? { answer: choice } : undefined)}
      </div>
    );
  else if (q.kind === "tf")
    body = (
      <div className="grid gap-2">
        {STATEMENT_LETTERS.map((l, i) => (
          <div key={l} className="flex items-center gap-2" role="group" aria-label={`Ý ${l}`}>
            <b className="w-6">{l})</b>
            {[TF_TRUE, TF_FALSE].map((v) => (
              <Button
                key={v}
                size="sm"
                variant={tf[i] === v ? "default" : "outline"}
                aria-pressed={tf[i] === v}
                disabled={off}
                onClick={() => setTf(tf.map((x, k) => (k === i ? v : x)))}
              >
                {v === TF_TRUE ? "Đúng" : "Sai"}
              </Button>
            ))}
          </div>
        ))}
        {submit("Gửi câu trả lời", tf.every(Boolean) ? { answer: tf.join("") } : undefined)}
      </div>
    );
  else if (q.kind === "short")
    body = (
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs text-lg"
          aria-label="Câu trả lời"
          inputMode={q.numeric ? "decimal" : "text"}
          maxLength={200}
          value={text}
          disabled={off}
          onChange={(e) => setText(e.target.value)}
        />
        {submit("Gửi", text.trim() ? { answer: text } : undefined)}
      </div>
    );
  else if (essayMode === "photo")
    body = (
      <div className="grid gap-2">
        <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 hover:bg-muted">
          <Camera className="h-4 w-4" /> {photo ? "Chụp / chọn lại ảnh" : "Chụp ảnh bài làm"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={off}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                setPhoto(await imageFileToDataUrl(f));
                setError("");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Không đọc được ảnh");
              }
            }}
          />
        </label>
        {photo ? (
          <img src={photo} alt="Ảnh bài làm" className="max-h-72 w-fit rounded border" />
        ) : null}
        {submit("Gửi ảnh bài làm", photo ? { photo } : undefined)}
      </div>
    );
  else
    body = (
      <div className="grid gap-2">
        <Textarea
          rows={6}
          maxLength={4000}
          aria-label="Bài làm"
          placeholder="Trình bày lời giải…"
          value={text}
          disabled={off}
          onChange={(e) => setText(e.target.value)}
        />
        {submit("Gửi bài làm", text.trim() ? { answer: text } : undefined)}
      </div>
    );
  return (
    <div className="grid gap-2">
      {body}
      {disabled ? (
        <p className="flex items-center gap-1 text-sm text-muted-foreground" role="status">
          <Clock className="h-4 w-4" /> Hết giờ câu này, đang chuyển câu…
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function JoinForm({
  access,
  entry,
  onJoined,
}: {
  access: TeamAccess;
  entry: "code_name" | "exam_account";
  onJoined: (p: PlayerAccess) => void;
}) {
  const join = useServerFn(joinStudentGame);
  const login = useServerFn(studentLogin);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasToken = typeof window !== "undefined" && Boolean(readStudentToken());
  const run = async (fn: () => Promise<PlayerAccess>) => {
    setBusy(true);
    setError("");
    try {
      onJoined(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không vào được bài tập");
    } finally {
      setBusy(false);
    }
  };
  if (entry === "code_name")
    return (
      <form
        className="flex w-full max-w-md flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => join({ data: { access, name } }));
        }}
      >
        <Input
          aria-label="Họ và tên"
          placeholder="Họ và tên của em"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={busy || name.trim().length < 2}>
          Vào bài
        </Button>
        {error ? (
          <p className="w-full text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    );
  return (
    <div className="grid w-full max-w-md gap-2">
      {hasToken ? (
        <Button
          disabled={busy}
          onClick={() => void run(() => join({ data: { access, examToken: readStudentToken() } }))}
        >
          Vào bằng tài khoản thi online đang đăng nhập
        </Button>
      ) : null}
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const r = await login({ data: { username, password, deviceId: await getDeviceId() } });
            writeStudentToken(r.token);
            return join({ data: { access, examToken: r.token } });
          });
        }}
      >
        <Input
          aria-label="Tên đăng nhập"
          placeholder="Tên đăng nhập"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <Input
          aria-label="Mật khẩu"
          type="password"
          placeholder="Mật khẩu"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" disabled={busy || !username || !password}>
          Đăng nhập và vào bài
        </Button>
      </form>
      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
