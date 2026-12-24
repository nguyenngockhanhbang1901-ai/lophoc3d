// "Luyện thi" (student): the exams the teacher opened for them, by khối, each taken as often as
// they like. Answers stay on this device until handed in, so a poor network never loses them.
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Clock, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AnswerQuestion, emptyAnswer } from "@/components/exam/AnswerQuestion";
import { ReviewQuestionCard } from "@/components/exam/ExamReview";
import { answerComplete } from "@/lib/exam/assignment";
import type { StudentAnswer } from "@/lib/exam/grading";
import { formatPoints } from "@/lib/exam/matrix";
import { itemLabels, type ReviewQuestion } from "@/lib/exam/review";
import { GRADES, gradeOf, type Grade } from "@/lib/prep/prep";
import {
  beginPrep,
  getMyPrep,
  getMyReview,
  getMyTries,
  handInPrep,
} from "@/lib/prep/prep.functions";
import type { MyPrep } from "@/lib/prep/prep.server";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const PART = { mcq: "Phần I", tf: "Phần II", short: "Phần III" } as const;

export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ""}${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}
export function lasted(seconds: number): string {
  return seconds < 60 ? `${seconds} giây` : `${Math.round(seconds / 60)} phút`;
}
const saveKey = (attempt: string) => `luyen-thi:${attempt}`;
function readSaved(attempt: string): (StudentAnswer | null)[] {
  try {
    const v = JSON.parse(localStorage.getItem(saveKey(attempt)) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as (StudentAnswer | null)[]) : [];
  } catch {
    return [];
  }
}
function writeSaved(attempt: string, answers: (StudentAnswer | null)[] | null) {
  try {
    if (answers) localStorage.setItem(saveKey(attempt), JSON.stringify(answers));
    else localStorage.removeItem(saveKey(attempt));
  } catch {
    /* private mode: the answers live as long as the page */
  }
}

type Paper = Awaited<ReturnType<typeof beginPrep>>;
type Marked = {
  score: number;
  right: number;
  total: number;
  seconds?: number;
  review: ReviewQuestion[];
};

export function StudentPrep({
  token,
  student,
  className,
}: {
  token: string;
  student: string;
  className: string;
}) {
  const load = useServerFn(getMyPrep);
  const begin = useServerFn(beginPrep);
  const [list, setList] = useState<MyPrep[] | null>(null);
  const [picked, setPicked] = useState<Grade | null>(null);
  const [running, setRunning] = useState<{ id: string; paper: Paper } | null>(null);
  const [history, setHistory] = useState<MyPrep | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    load({ data: { token } })
      .then((l) => {
        setList(l);
        setError("");
      })
      .catch((e) => setError(message(e)));
  }, [load, token]);
  useEffect(refresh, [refresh]);

  async function start(id: string, fresh: boolean) {
    setBusy(id);
    setError("");
    try {
      let paper = await begin({ data: { token, id, fresh } });
      // begun long ago with nothing written on this device: a new try, not a paper of zeros
      if (
        paper.limitMs !== null &&
        paper.usedMs >= paper.limitMs &&
        !readSaved(paper.attemptId).length
      )
        paper = await begin({ data: { token, id, fresh: true } });
      setRunning({ id, paper });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  if (running)
    return (
      <Runner
        key={running.paper.attemptId}
        token={token}
        id={running.id}
        paper={running.paper}
        busy={!!busy}
        error={error}
        onAgain={() => void start(running.id, true)}
        onExit={() => {
          setRunning(null);
          refresh();
        }}
      />
    );
  if (!list)
    return error ? (
      <div className="grid justify-items-start gap-2">
        <p className="error-note">{error}</p>
        <Button variant="outline" onClick={refresh}>
          Thử lại
        </Button>
      </div>
    ) : (
      <p className="text-sm text-muted-foreground">Đang tải…</p>
    );
  const own = gradeOf(className);
  const grade =
    picked ??
    (own && list.some((e) => e.grade === own) ? own : null) ??
    GRADES.find((g) => list.some((e) => e.grade === g)) ??
    own ??
    "10";
  const shown = list.filter((e) => e.grade === grade);
  return (
    <div className="grid gap-4" data-student={student}>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Luyện thi</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Mỗi đề em làm bao nhiêu lần cũng được. Điểm ở đây để tự luyện, không vào sổ điểm.
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Chọn khối">
          {GRADES.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={g === grade}
              onClick={() => setPicked(g)}
              className={`rounded-full border px-4 py-2 text-sm font-medium ${g === grade ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
            >
              Khối {g} ({list.filter((e) => e.grade === g).length})
            </button>
          ))}
        </div>
      </section>
      {error && <p className="error-note">{error}</p>}
      {!shown.length && (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Chưa có đề khối {grade} nào mở cho em.
        </p>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {shown.map((e) => (
          <li key={e.id} className="grid content-between gap-3 rounded-xl border bg-card p-4">
            <div>
              <h3 className="font-semibold text-[color:var(--site-navy)]">{e.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {e.counts.mcq + e.counts.tf + e.counts.short} câu ·{" "}
                {e.minutes ? `${e.minutes} phút` : "không giới hạn thời gian"}
              </p>
              <p className="mt-1 text-sm">
                {e.tries ? (
                  <>
                    Đã làm {e.tries} lần · cao nhất{" "}
                    <b className="text-primary">{formatPoints(e.best ?? 0)}</b> điểm
                  </>
                ) : (
                  "Chưa làm lần nào"
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!!busy} onClick={() => void start(e.id, false)}>
                {busy === e.id
                  ? "Đang mở đề…"
                  : e.open
                    ? "Làm tiếp"
                    : e.tries
                      ? "Làm lại"
                      : "Làm bài"}
                <ArrowRight />
              </Button>
              {e.open && (
                <Button variant="outline" disabled={!!busy} onClick={() => void start(e.id, true)}>
                  <RotateCcw />
                  Bỏ, làm từ đầu
                </Button>
              )}
              {e.tries > 0 && (
                <Button variant="ghost" onClick={() => setHistory(e)}>
                  Các lần trước
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {history && <History token={token} exam={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

function Runner({
  token,
  id,
  paper,
  busy,
  error: outside,
  onAgain,
  onExit,
}: {
  token: string;
  id: string;
  paper: Paper;
  busy: boolean;
  error: string;
  onAgain: () => void;
  onExit: () => void;
}) {
  const send = useServerFn(handInPrep);
  const total = paper.questions.length;
  const [answers, setAnswers] = useState<(StudentAnswer | null)[]>(() => {
    const saved = readSaved(paper.attemptId);
    // only answers of the right kind: the teacher may have changed a question meanwhile
    return paper.questions.map((q, i) => (saved[i]?.kind === q.kind ? saved[i]! : null));
  });
  const [index, setIndex] = useState(0);
  const [marked, setMarked] = useState<Marked | null>(null);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  // counted from when the paper arrived, so the phone's own clock does not matter
  const [arrived] = useState(() => performance.now());
  const [used, setUsed] = useState(paper.usedMs);
  useEffect(() => {
    if (marked) return;
    const t = window.setInterval(() => setUsed(paper.usedMs + performance.now() - arrived), 500);
    return () => window.clearInterval(t);
  }, [marked, paper.usedMs, arrived]);
  const left = paper.limitMs === null ? null : paper.limitMs - used;

  const latest = useRef(answers);
  latest.current = answers;
  const inFlight = useRef(false);
  const handIn = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setAsking(false);
    setError("");
    try {
      const r = await send({
        data: { token, id, attemptId: paper.attemptId, answers: latest.current },
      });
      writeSaved(paper.attemptId, null);
      setMarked(r);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(`Chưa nộp được: ${message(e)}. Bài làm vẫn còn trên máy, em bấm Nộp bài lại nhé.`);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }, [send, token, id, paper.attemptId]);
  // time up: hand in once by itself; after a failure the student presses the button
  const timedOut = useRef(false);
  useEffect(() => {
    if (left === null || left > 0 || marked || timedOut.current) return;
    timedOut.current = true;
    void handIn();
  }, [left, marked, handIn]);

  if (marked)
    return (
      <div className="mx-auto grid w-full max-w-3xl gap-4">
        <section className="rounded-xl border bg-card p-5 text-center">
          <h2 className="font-semibold text-[color:var(--site-navy)]">{paper.title}</h2>
          <p className="mt-2 text-4xl font-bold text-primary">
            {formatPoints(marked.score)}
            <span className="text-xl font-normal text-muted-foreground">/10</span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Đúng hoàn toàn {marked.right}/{marked.total} câu
            {marked.seconds !== undefined && ` · làm trong ${lasted(marked.seconds)}`}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button disabled={busy} onClick={onAgain}>
              <RotateCcw />
              {busy ? "Đang mở đề…" : "Làm lại đề này"}
            </Button>
            <Button variant="outline" onClick={onExit}>
              Về danh sách đề
            </Button>
          </div>
          {outside && <p className="error-note mt-3">{outside}</p>}
        </section>
        <Review list={marked.review} />
      </div>
    );

  const over = left !== null && left <= 0;
  const q = paper.questions[index]!;
  const done = answers.filter((a) => answerComplete(a)).length;
  const labels = itemLabels(paper.questions.map((x) => x.kind));
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <header className="sticky top-[5.75rem] z-10 flex items-center gap-3 rounded-xl border bg-card px-4 py-3 shadow-sm md:top-14">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-[color:var(--site-navy)]">{paper.title}</p>
          <p className="text-xs text-muted-foreground">
            Đã làm {done}/{total} câu
          </p>
        </div>
        <span
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono font-semibold ${left !== null && left < 60_000 ? "border-red-200 bg-red-50 text-red-700" : "text-primary"}`}
          title={left === null ? "Thời gian đã làm" : "Thời gian còn lại"}
        >
          <Clock size={15} />
          {clock(left ?? used)}
        </span>
      </header>
      {over && !sending && error && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Đã hết giờ. Em bấm Nộp bài để gửi lại.
        </p>
      )}
      <nav aria-label="Các câu" className="flex flex-wrap gap-1.5">
        {paper.questions.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={labels[i]}
            aria-current={i === index}
            onClick={() => setIndex(i)}
            className={`exam-circle ${i === index ? "border-primary bg-primary text-primary-foreground" : answerComplete(answers[i]) ? "border-emerald-300 bg-emerald-50 text-emerald-800" : ""}`}
          >
            {i + 1}
          </button>
        ))}
      </nav>
      <section className="rounded-xl border bg-card p-4">
        <p className="mb-2 text-xs font-semibold text-orange-600">
          Câu {index + 1}/{total} · {PART[q.kind]}
        </p>
        <fieldset disabled={over || sending} className="min-w-0">
          <AnswerQuestion
            key={index}
            question={q}
            answer={answers[index] ?? emptyAnswer(q.kind)}
            onAnswer={(a) => {
              const next = answers.map((x, i) => (i === index ? a : x));
              setAnswers(next);
              writeSaved(paper.attemptId, next);
            }}
          />
        </fieldset>
      </section>
      {error && <p className="error-note">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={index === 0} onClick={() => setIndex(index - 1)}>
          <ArrowLeft />
          Câu trước
        </Button>
        <Button
          variant={index === total - 1 || over ? "default" : "outline"}
          className="ml-auto"
          disabled={sending}
          onClick={() => (over ? void handIn() : setAsking(true))}
        >
          <Send />
          {sending ? "Đang chấm…" : "Nộp bài"}
        </Button>
        {index < total - 1 && !over && (
          <Button onClick={() => setIndex(index + 1)}>
            Câu sau
            <ArrowRight />
          </Button>
        )}
      </div>
      <Button variant="ghost" size="sm" className="justify-self-start" onClick={onExit}>
        Thoát, làm tiếp sau
      </Button>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogTitle>Nộp bài?</DialogTitle>
          <DialogDescription>
            {done < total
              ? `Em còn ${total - done} câu chưa làm xong. Câu bỏ trống không có điểm.`
              : "Em đã làm hết các câu."}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAsking(false)}>
              Làm tiếp
            </Button>
            <Button onClick={() => void handIn()}>Nộp bài</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Review({ list }: { list: ReviewQuestion[] }) {
  const labels = itemLabels(list.map((q) => q.kind));
  return (
    <div className="grid gap-3">
      {list[0]?.hidden && (
        <p className="text-sm text-muted-foreground">
          Thầy cô không mở đáp án của đề này, em chỉ xem lại được bài mình đã làm.
        </p>
      )}
      {list.map((q, i) => (
        <ReviewQuestionCard key={i} label={labels[i]!} q={q} framed />
      ))}
    </div>
  );
}

function History({ token, exam, onClose }: { token: string; exam: MyPrep; onClose: () => void }) {
  const load = useServerFn(getMyTries);
  const open = useServerFn(getMyReview);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof getMyTries>> | null>(null);
  const [review, setReview] = useState<Marked | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { token, id: exam.id } })
      .then(setRows)
      .catch((e) => setError(message(e)));
  }, [load, token, exam.id]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogTitle>{exam.title}</DialogTitle>
        <DialogDescription>
          {review
            ? `Được ${formatPoints(review.score)}/10 điểm`
            : "Các lần em đã làm, mới nhất trước."}
        </DialogDescription>
        {error && <p className="error-note">{error}</p>}
        {review ? (
          <>
            <Button variant="outline" className="w-fit" onClick={() => setReview(null)}>
              <ArrowLeft />
              Các lần làm
            </Button>
            <Review list={review.review} />
          </>
        ) : !rows ? (
          !error && <p className="text-sm text-muted-foreground">Đang tải…</p>
        ) : (
          <ul className="grid gap-2">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"
              >
                <b className="w-14 text-lg text-primary">{formatPoints(r.score)}</b>
                <span className="min-w-0 flex-1 text-muted-foreground">
                  {new Date(r.at).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}{" "}
                  · đúng {r.right}/{r.total} câu · {lasted(r.seconds)}
                </span>
                {r.whole && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      open({ data: { token, id: exam.id, attemptId: r.id } })
                        .then(setReview)
                        .catch((e) => setError(message(e)))
                    }
                  >
                    Xem lại bài
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
