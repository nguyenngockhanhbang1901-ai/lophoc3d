// What a student's device shows while the teacher is on a slide with an activity. Without one, the
// lesson (children) is shown as usual. Before F1: the cover (picture or title) only; after F1: the
// question the student (or team) has reached, on the server clock; after F2: answers and solutions.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Camera, CheckCircle2, Clock, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ExamMath } from "@/components/exam/ExamMath";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import { studentLogin } from "@/lib/exam/student.functions";
import { readStudentToken, writeStudentToken } from "@/lib/exam/student-token";
import { signInPatiently } from "@/lib/exam/sign-in";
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

// who sits at this device, so that the next team game of the lesson does not ask again
const ME_KEY = (code: string) => `slide-game-me:${code}`;
function savedMe(code: string): string | null {
  try {
    return window.localStorage.getItem(ME_KEY(code));
  } catch {
    return null;
  }
}
function saveMe(code: string, id: string) {
  try {
    window.localStorage.setItem(ME_KEY(code), id);
  } catch {
    /* private mode: asked again next time */
  }
}

let wrongName = false;
function dropPlayer(runId: string, code: string) {
  wrongName = true;
  try {
    window.localStorage.removeItem(PLAYER_KEY(runId));
    window.localStorage.removeItem(ME_KEY(code));
  } catch {
    /* nothing was kept */
  }
}

type ActiveView = Extract<StudentGameView, { run: object }>;

export function StudentGame({
  access,
  content,
  askTeam,
  children,
}: {
  access: TeamAccess;
  content: unknown;
  /** shown when each tổ hands in one work and this device has not said which tổ */
  askTeam?: ReactNode;
  children: ReactNode;
}) {
  const read = useServerFn(readStudentGame);
  const [runId, setRunId] = useState<string | null>(null);
  const [player, setPlayer] = useState<PlayerAccess | null>(null);
  /** just answered: the next look must show it */
  const saved = useRef(false);
  const poll = usePolling(
    async () => {
      const mine = saved.current;
      saved.current = false;
      const v = await read({ data: { access, player, ...(mine ? { saved: true } : {}) } });
      if (v.run && v.run.id !== runId) {
        setRunId(v.run.id);
        const p = savedPlayer(v.run.id);
        if (p && (!player || p.playerId !== player.playerId)) setPlayer(p);
      }
      return v;
    },
    2500,
    true,
    [access.code, access.number, access.key, player?.playerId],
  );
  const view = poll.value;
  const slides = useMemo(() => {
    const lesson = parseSlideContent(content);
    return lesson ? allSlides(lesson) : [];
  }, [content]);
  if (!view?.run) return <>{children}</>;
  if (
    askTeam &&
    view.run.grouping === "team" &&
    !view.pick &&
    !view.turn &&
    view.run.phase !== "cover"
  )
    return <>{askTeam}</>;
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
        onLeft={() => {
          dropPlayer(view.run.id, access.code);
          setPlayer(null);
        }}
        onChanged={() => poll.refresh()}
        onSent={() => {
          saved.current = true;
          poll.refresh();
        }}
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
  onLeft,
  onChanged,
  onSent,
}: {
  view: ActiveView;
  slide: ReturnType<typeof allSlides>[number] | null;
  access: TeamAccess;
  player: PlayerAccess | null;
  onJoined: (p: PlayerAccess) => void;
  /** the wrong name was chosen */
  onLeft: () => void;
  onChanged: () => void;
  /** an answer of this device was saved */
  onSent: () => void;
}) {
  const answer = useServerFn(answerStudentGame);
  const run = view.run;
  const title = run.title.trim() || (run.style ? STYLE_NAME[run.style] : GAME_KIND_LABEL[run.kind]);
  const now = useServerClock(view.serverNow);
  const turn = view.turn ?? null;
  const who = turn ? (
    <p className="text-sm text-muted-foreground">
      <b>Tổ {turn.team}</b> · Em là <b>{turn.me}</b>
    </p>
  ) : view.player ? (
    <p className="text-sm text-muted-foreground">
      Đang làm: <b>{view.player.label}</b>
    </p>
  ) : null;

  if (view.needsJoin && view.pick)
    return (
      <GameCover cover="title" title={title} slide={slide} note="Chọn tên của em để vào tổ.">
        <PickMe access={access} teams={view.pick} onJoined={onJoined} />
      </GameCover>
    );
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
        {turn ? (
          <Button size="sm" variant="ghost" onClick={onLeft}>
            Không phải em? Chọn lại tên
          </Button>
        ) : null}
        {turn ? (
          <p className="text-sm">
            Cùng tổ:{" "}
            {turn.members
              .filter((m) => m.name !== turn.me && !m.away)
              .map((m) => m.name)
              .join(", ")}
          </p>
        ) : null}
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
    <StyleFeedbackPanel
      feedback={view.feedback}
      count={run.count}
      onWaitOver={onChanged}
      seed={view.player?.id}
      now={now}
    />
  ) : null;
  // voting: the team's result while every device waits for the same moment to open the next question
  if (turn?.vote && progress && !progress.completedAt && !view.question)
    return (
      <div className="grid gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {who}
        <VoteResult last={turn.vote.last} />
        <NextIn
          ms={Math.max(0, Date.parse(turn.startedAt ?? "") - view.serverNow)}
          step={progress.step + 1}
          onOver={onChanged}
        />
        {feedback}
      </div>
    );
  if (feedback && (!view.question || !progress))
    return (
      <div className="grid gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {who}
        {turn?.vote ? <VoteResult last={turn.vote.last} /> : null}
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
  const left = remainingMs(
    (turn ? turn.startedAt : progress.timings[step]?.started_at) ?? null,
    now,
    limit,
  );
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
        {turn?.vote ? <VoteBanner vote={turn.vote} /> : turn ? <TurnBanner turn={turn} /> : null}
        {feedback}
        <PublicQuestionView q={view.question.data} number={step + 1} />
        {turn && !turn.mine ? null : (
          <AnswerBox
            key={`${run.id}-${step}-${turn?.startedAt ?? ""}`}
            tried={turn?.tried}
            q={view.question.data}
            race={run.kind === "race"}
            essayMode={run.essayMode}
            disabled={run.seconds !== null && left <= 0}
            send={async (a) => {
              await answer({ data: { access, player, runId: run.id, step, ...a } });
              onSent();
            }}
          />
        )}
      </div>
    </div>
  );
}

type Vote = NonNullable<NonNullable<ActiveView["turn"]>["vote"]>;

function VoteBanner({ vote }: { vote: Vote }) {
  const all = vote.done + vote.waiting.length;
  if (vote.mine === null)
    return (
      <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-950">
        Cả tổ cùng làm câu này, mỗi em tự chọn. Đáp án nhiều bạn chọn nhất là đáp án của tổ. Máy mỗi
        bạn xếp A, B, C, D khác nhau nên hãy đọc nội dung, đừng hỏi chữ cái.
        {vote.done ? ` Đã có ${vote.done}/${all} bạn làm xong.` : ""}
      </p>
    );
  return (
    <div
      className="game-pop grid gap-1 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950"
      role="status"
      data-testid="vote-wait"
    >
      <b className="text-xl">⏳ Đợi thành viên trong tổ làm bài</b>
      <span>
        Em đã chọn <b>{vote.mine}</b> · {vote.done}/{all} bạn đã xong
      </span>
      {vote.waiting.length ? (
        <span className="text-sm">Đang đợi: {vote.waiting.join(", ")}</span>
      ) : null}
    </div>
  );
}

function VoteResult({ last }: { last: Vote["last"] }) {
  if (!last) return null;
  const look =
    last.ok === false
      ? "border-red-400 bg-red-50 text-red-950"
      : "border-green-500 bg-green-50 text-green-950";
  return (
    <div
      className={`game-pop grid gap-1 rounded-2xl border-2 p-4 ${look}`}
      data-testid="vote-result"
    >
      <b className="text-xl">
        {last.answer
          ? `Câu ${last.step + 1}: đáp án của tổ là ${last.answer}${last.ok === null ? "" : last.ok ? " · Đúng ✓" : " · Sai ✗"}`
          : `Câu ${last.step + 1}: cả tổ chưa ai trả lời`}
      </b>
      {last.text ? (
        <span>
          <ExamMath text={last.text} />
        </span>
      ) : null}
      {last.counts.length ? (
        <span>{last.counts.map((c) => `${c.count} bạn chọn ${c.answer}`).join(" · ")}</span>
      ) : null}
      {last.level ? (
        <span className="text-sm">Số bạn chọn bằng nhau nên lấy đáp án được chọn nhanh hơn.</span>
      ) : null}
    </div>
  );
}

/** Counts down to the next question; every device asks for it at the same moment. */
function NextIn({ ms, step, onOver }: { ms: number; step: number; onOver: () => void }) {
  const [left, setLeft] = useState(ms);
  const over = useRef(onOver);
  over.current = onOver;
  useEffect(() => {
    const until = Date.now() + ms;
    const t = window.setInterval(() => {
      const rest = until - Date.now();
      setLeft(Math.max(0, rest));
      if (rest <= 0) {
        window.clearInterval(t);
        over.current();
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [ms, step]);
  return (
    <p className="text-center text-lg" role="status">
      Câu {step} mở sau <b>{Math.max(1, Math.ceil(left / 1000))}</b>…
    </p>
  );
}

/** By turns: who may answer. The whole tổ sees the name; on the chosen device it says so loudly. */
function TurnBanner({ turn }: { turn: NonNullable<ActiveView["turn"]> }) {
  return (
    <div
      key={turn.startedAt}
      className={`game-pop grid gap-1 rounded-2xl border-2 p-3 ${turn.mine ? "border-green-500 bg-green-50 text-green-900" : "border-sky-300 bg-sky-50 text-sky-950"}`}
      role="status"
      data-testid="turn-banner"
    >
      {turn.mine ? (
        <b className="text-xl">🎯 Tới lượt em! Cả tổ đang chờ câu trả lời của em</b>
      ) : turn.name ? (
        <span className="text-lg">
          🎤 Lượt trả lời của <b>{turn.name}</b>
          <span className="block text-sm">
            Em cùng suy nghĩ, bạn trả lời sai thì có thể tới em.
          </span>
        </span>
      ) : (
        <span>Đang chọn bạn trả lời…</span>
      )}
      {turn.missed.length ? (
        <span className="text-sm">
          Chưa đúng:{" "}
          {turn.missed
            .map(
              (m) =>
                `${m.name}${m.answer && m.answer.length < 40 ? ` (${m.answer})` : m.answer ? "" : " (chưa trả lời)"}`,
            )
            .join(", ")}
        </span>
      ) : null}
    </div>
  );
}

function PickMe({
  access,
  teams,
  onJoined,
}: {
  access: TeamAccess;
  teams: NonNullable<ActiveView["pick"]>;
  onJoined: (p: PlayerAccess) => void;
}) {
  const join = useServerFn(joinStudentGame);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asked, setAsked] = useState<{ id: string; name: string; joined: boolean } | null>(null);
  const go = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      const p = await join({ data: { access, memberId: id } });
      saveMe(access.code, id);
      onJoined(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không vào được, hãy thử lại");
      setBusy(false);
    }
  };
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    const id = savedMe(access.code);
    if (id && teams.some((t) => t.members.some((m) => m.id === id && !m.away))) void go(id);
    // signed in to their own page: the account says who it is
    else if (!wrongName && readStudentToken())
      join({ data: { access, examToken: readStudentToken() } }).then(onJoined, () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="grid w-full gap-3 text-left">
      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
      {asked ? (
        <div className="grid justify-items-center gap-2 rounded-xl border-2 border-primary bg-background p-4 text-center">
          <p className="text-lg">
            Em là <b>{asked.name}</b>?
          </p>
          {asked.joined ? (
            <p className="text-sm text-amber-700">
              Tên này đã vào ở một máy khác. Chỉ bấm tiếp nếu đúng là em.
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => void go(asked.id)}>
              Đúng, vào tổ
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setAsked(null)}>
              Chọn lại
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {teams.map((t) => (
            <section key={t.number} className="rounded-xl border bg-background p-2">
              <b>Tổ {t.number}</b>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {t.members.map((m) => (
                  <Button
                    key={m.id}
                    size="sm"
                    variant={m.joined ? "secondary" : "outline"}
                    disabled={busy || m.away}
                    onClick={() => setAsked(m)}
                  >
                    {m.name}
                    {m.away ? " (vắng)" : m.joined ? " ✓" : ""}
                  </Button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <p className="text-center text-xs text-muted-foreground">
        Không thấy tên hoặc bị ghi vắng? Báo thầy/cô để sửa danh sách tổ.
      </p>
    </div>
  );
}

function AnswerBox({
  q,
  race,
  essayMode,
  disabled,
  tried = [],
  send,
}: {
  q: PublicQuestion;
  race: boolean;
  essayMode: "text" | "photo";
  disabled: boolean;
  /** answers a teammate gave that were wrong */
  tried?: string[] | undefined;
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
              disabled={off || tried.includes(l)}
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
          <Clock className="h-4 w-4" /> Hết giờ, đang chuyển tiếp…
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
        {hasToken ? (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={() =>
              void run(() => join({ data: { access, examToken: readStudentToken() } }))
            }
          >
            Vào bằng tài khoản của em
          </Button>
        ) : null}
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
            const r = await signInPatiently(login, username, password);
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
