// "Luyện lại câu sai" (student): one wrong question at a time, answered on screen, checked at once
// with the key and the solution. Which ones are now right is kept on this device only.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { answerComplete, type StudentQuestion } from "@/lib/exam/assignment";
import type { StudentAnswer } from "@/lib/exam/grading";
import { checkPractice, myPractice, openPractice } from "@/lib/exam/insights.functions";
import type { PracticeItem } from "@/lib/exam/practice.server";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import type { ReviewQuestion } from "@/lib/exam/review";
import { ExamMath, OptionMediaView, QuestionMediaView } from "./ExamMath";
import { ReviewQuestionCard } from "./ExamReview";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const storeKey = (student: string) => `luyen-lai:${student}`;
function readDone(student: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(storeKey(student)) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function writeDone(student: string, done: Set<string>) {
  try {
    localStorage.setItem(storeKey(student), JSON.stringify([...done].slice(-1000)));
  } catch {
    /* private mode: the list simply starts again next time */
  }
}

function emptyAnswer(kind: StudentQuestion["kind"]): StudentAnswer {
  return kind === "mcq"
    ? { kind, choice: null }
    : kind === "tf"
      ? { kind, choices: [null, null, null, null] }
      : { kind, text: "" };
}

export function PracticeWrong({ token, student }: { token: string; student: string }) {
  const load = useServerFn(myPractice);
  const open = useServerFn(openPractice);
  const check = useServerFn(checkPractice);
  const [items, setItems] = useState<PracticeItem[] | null>(null);
  const [done, setDone] = useState<Set<string>>(() => readDone(student));
  const [lesson, setLesson] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const [question, setQuestion] = useState<StudentQuestion | null>(null);
  const [answer, setAnswer] = useState<StudentAnswer | null>(null);
  const [result, setResult] = useState<{ right: boolean; review: ReviewQuestion } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { token } })
      .then((r) => setItems(r.items))
      .catch((e) => setError(message(e)));
  }, [load, token]);

  const lessons = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items ?? [])
      if (!done.has(i.questionId)) m.set(i.lesson, (m.get(i.lesson) ?? 0) + 1);
    return [...m].filter(([l]) => l).sort((a, b) => b[1] - a[1]);
  }, [items, done]);
  const left = (items ?? []).filter(
    (i) => !done.has(i.questionId) && (!lesson || i.lesson === lesson),
  );
  const learnt = (items ?? []).filter((i) => done.has(i.questionId)).length;

  async function start(questionId: string | undefined) {
    setResult(null);
    setQuestion(null);
    setAnswer(null);
    setError("");
    setCurrent(questionId ?? null);
    if (!questionId) return;
    setBusy(true);
    try {
      const r = await open({ data: { token, questionId } });
      setQuestion(r.question);
      setAnswer(emptyAnswer(r.question.kind));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!current || !answer) return;
    setBusy(true);
    setError("");
    try {
      const r = await check({ data: { token, questionId: current, answer } });
      setResult(r);
      if (r.right) {
        const next = new Set(done).add(current);
        setDone(next);
        writeDone(student, next);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  /** the question after this one, coming back to those still wrong at the end */
  const following = () => {
    const at = left.findIndex((i) => i.questionId === current);
    const others = left.filter((i) => i.questionId !== current);
    return (at >= 0 ? (left[at + 1] ?? others[0]) : others[0])?.questionId;
  };

  if (!items)
    return error ? (
      <p className="error-note">{error}</p>
    ) : (
      <p className="text-sm text-muted-foreground">Đang tải…</p>
    );
  if (!items.length)
    return (
      <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Chưa có câu nào để luyện lại. Câu em làm sai sẽ hiện ở đây sau khi thầy cô cho xem đáp án.
      </p>
    );

  if (current) {
    const item = items.find((i) => i.questionId === current)!;
    const next = following();
    return (
      <div className="mx-auto grid max-w-3xl gap-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">{item.lesson || item.title}</span>
          <span>Còn {left.length} câu</span>
          <Button size="sm" variant="ghost" onClick={() => void start(undefined)}>
            Dừng
          </Button>
        </div>
        {error && <p className="error-note">{error}</p>}
        {!question && !error && <p className="text-sm text-muted-foreground">Đang tải câu hỏi…</p>}
        {result ? (
          <>
            <p
              role="status"
              className={`rounded-lg border p-3 font-semibold ${result.right ? "border-green-300 bg-green-50 text-green-900" : "border-red-300 bg-red-50 text-red-900"}`}
            >
              {result.right
                ? "Đúng rồi. Câu này được bỏ khỏi danh sách."
                : "Chưa đúng. Em xem lời giải rồi làm lại sau nhé."}
            </p>
            <ReviewQuestionCard label="Đáp án" q={result.review} />
          </>
        ) : (
          question &&
          answer && (
            <section className="rounded-xl border bg-card p-4">
              <ExamMath text={question.stem} />
              <QuestionMediaView media={question.media} />
              {question.kind === "mcq" && answer.kind === "mcq" && (
                <div className="mt-3 grid gap-2">
                  {question.options.map((o, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={answer.choice === i}
                      onClick={() => setAnswer({ kind: "mcq", choice: i })}
                      className={`flex gap-2 rounded-lg border p-3 text-left ${answer.choice === i ? "border-primary bg-blue-50 ring-1 ring-primary" : "hover:bg-muted"}`}
                    >
                      <b>{OPTION_LETTERS[i]}.</b>
                      <span className="min-w-0 flex-1">
                        <ExamMath text={o} />
                        <OptionMediaView media={question.optionMedia?.[i]} />
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {question.kind === "tf" && answer.kind === "tf" && (
                <div className="mt-3 grid gap-2">
                  {question.statements.map((s, i) => (
                    <div key={i} className="flex flex-wrap items-start gap-2 rounded-lg border p-3">
                      <span className="flex min-w-0 flex-1 basis-52 gap-2">
                        <b>{STATEMENT_LETTERS[i]})</b>
                        <span className="min-w-0">
                          <ExamMath text={s} />
                          <OptionMediaView media={question.optionMedia?.[i]} />
                        </span>
                      </span>
                      <span className="flex gap-1">
                        {[true, false].map((v) => (
                          <Button
                            key={String(v)}
                            size="sm"
                            variant={answer.choices[i] === v ? "default" : "outline"}
                            aria-pressed={answer.choices[i] === v}
                            onClick={() =>
                              setAnswer({
                                kind: "tf",
                                choices: answer.choices.map((c, k) => (k === i ? v : c)),
                              } as StudentAnswer)
                            }
                          >
                            {v ? "Đúng" : "Sai"}
                          </Button>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {question.kind === "short" && answer.kind === "short" && (
                <Input
                  className="mt-3 h-11 max-w-60"
                  aria-label="Đáp số"
                  placeholder="Đáp số"
                  maxLength={50}
                  value={answer.text}
                  onChange={(e) => setAnswer({ kind: "short", text: e.target.value })}
                />
              )}
            </section>
          )
        )}
        <div className="flex justify-end gap-2">
          {result ? (
            next ? (
              <Button disabled={busy} onClick={() => void start(next)}>
                Câu tiếp
                <ArrowRight />
              </Button>
            ) : (
              <Button onClick={() => void start(undefined)}>Xong</Button>
            )
          ) : question ? (
            <Button disabled={busy || !answerComplete(answer)} onClick={() => void submit()}>
              {busy ? "Đang chấm…" : "Kiểm tra"}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Luyện lại câu sai</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Em làm lại những câu đã sai trong các bài thi, làm xong biết đúng sai ngay. Phần này không
          tính điểm.
        </p>
        <p className="mt-3 text-sm">
          Còn <b>{items.length - learnt}</b> câu
          {learnt > 0 && (
            <>
              , đã làm đúng <b>{learnt}</b> câu (ghi nhớ trên máy này)
            </>
          )}
          .
        </p>
        {lessons.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Chọn bài học">
            {[["", items.length - learnt] as const, ...lessons].map(([l, n]) => (
              <button
                key={l}
                type="button"
                aria-pressed={lesson === l}
                onClick={() => setLesson(l)}
                className={`rounded-full border px-3 py-1.5 text-left text-xs ${lesson === l ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
              >
                {l || "Tất cả"} ({n})
              </button>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {left.length > 0 && (
            <Button onClick={() => void start(left[0]!.questionId)}>
              Bắt đầu
              <ArrowRight />
            </Button>
          )}
          {learnt > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                setDone(new Set());
                writeDone(student, new Set());
              }}
            >
              <RotateCcw />
              Luyện lại từ đầu
            </Button>
          )}
        </div>
        {left.length === 0 && (
          <p className="mt-3 text-sm font-medium text-green-700">
            Em đã làm đúng hết các câu ở đây.
          </p>
        )}
      </section>
    </div>
  );
}
