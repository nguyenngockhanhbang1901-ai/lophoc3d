// "Sinh đề bằng AI": ask for an exam (request, sample exam, questions students got wrong), let the
// free Gemini models write and check it at the pace they allow, read it, then use it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  Dumbbell,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { AiKeyField, useHomeroomAi } from "@/components/homeroom/AiDraft";
import { ExamMath, QuestionView } from "@/components/exam/ExamMath";
import { QuestionEditor } from "@/components/exam/QuestionEditor";
import { pictureOf } from "@/components/exam/SimilarQuestions";
import { SettingsForm } from "@/components/prep/TeacherPrep";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { freeGemini, QuotaError, quotaReset, StoppedError } from "@/lib/ai/gemini-free";
import { listExamClasses } from "@/lib/exam/classes.functions";
import { KIND_LABEL, LEVEL_LABEL } from "@/lib/exam/questions";
import { createExamFromWord } from "@/lib/exam/word-exam.functions";
import { initialPartTotals, planFromParts } from "@/lib/exam/word-points";
import { requestsFor, summaryOf, type Item, type Job, type JobSummary } from "@/lib/gen/gen";
import { dropGenJob, getGenJobs, keepGenJob, openGenJob } from "@/lib/gen/gen.functions";
import { runJob } from "@/lib/gen/run";
import { addPrep, makeOtherDrafts } from "@/lib/prep/prep.functions";
import { ModelPick } from "./ModelPick";
import { NewJob } from "./NewJob";
import { downloadExamDocx } from "./word-file";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

export function ExamMaker({ userId }: { userId: string }) {
  const load = useServerFn(getGenJobs);
  const open = useServerFn(openGenJob);
  const keep = useServerFn(keepGenJob);
  const drop = useServerFn(dropGenJob);
  const [jobs, setJobs] = useState<JobSummary[] | null>(null);
  const [at, setAt] = useState<{ id: string; job: Job; start: boolean } | null>(null);
  const [asking, setAsking] = useState<JobSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    load()
      .then(setJobs)
      .catch((e) => setError(message(e)));
  }, [load]);
  useEffect(refresh, [refresh]);

  if (at)
    return (
      <JobRoom
        key={at.id}
        id={at.id}
        first={at.job}
        start={at.start}
        userId={userId}
        onBack={(job) => {
          setAt(null);
          setJobs((l) => [
            summaryOf(at.id, job, new Date().toISOString()),
            ...(l ?? []).filter((j) => j.id !== at.id),
          ]);
        }}
      />
    );
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <div>
        <h1 className="text-2xl font-bold text-[color:var(--site-navy)]">Sinh đề bằng AI</h1>
        <p className="text-sm text-muted-foreground">
          AI soạn câu, bản AI khác giải lại đáp án, đọc lại lời giải và đối chiếu dạng với câu mẫu,
          thầy cô duyệt rồi mới dùng.
        </p>
      </div>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {!!jobs?.length && (
        <section className="grid gap-2 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Đề đã sinh</h2>
          <ul className="divide-y rounded-lg border">
            {jobs.map((j) => (
              <li key={j.id} className="flex items-center gap-2 p-2 text-sm">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      setAt({ id: j.id, job: await open({ data: { id: j.id } }), start: false });
                    } catch (e) {
                      setError(message(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <span className="block truncate font-medium">{j.title}</span>
                  <span className="text-xs text-muted-foreground">
                    Khối {j.grade} ·{" "}
                    {j.made < j.total ? `đang dở, có ${j.made}/${j.total} câu` : `${j.total} câu`}
                  </span>
                </button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Xóa ${j.title}`}
                  onClick={() => setAsking(j)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <NewJob
        userId={userId}
        onCreate={async (job) => {
          const id = crypto.randomUUID();
          await keep({ data: { id, job } });
          setAt({ id, job, start: true });
        }}
      />
      <Dialog open={!!asking} onOpenChange={(o) => !o && !busy && setAsking(null)}>
        <DialogContent>
          <DialogTitle>Xóa “{asking?.title}”?</DialogTitle>
          <DialogDescription>
            Chỉ xóa bản sinh này. Đề thi, đề luyện hay câu nháp đã tạo từ nó vẫn còn.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setAsking(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await drop({ data: { id: asking!.id } });
                  setJobs((l) => (l ?? []).filter((x) => x.id !== asking!.id));
                } catch (e) {
                  setError(message(e));
                } finally {
                  setBusy(false);
                  setAsking(null);
                }
              }}
            >
              Xóa
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function JobRoom({
  id,
  first,
  start,
  userId,
  onBack,
}: {
  id: string;
  first: Job;
  start: boolean;
  userId: string;
  onBack: (job: Job) => void;
}) {
  const ai = useHomeroomAi();
  const keep = useServerFn(keepGenJob);
  const [job, setJob] = useState(first);
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [using, setUsing] = useState<"exam" | "prep" | "bank" | null>(null);
  const stop = useRef(false);
  const now = useRef(job);

  // one save at a time, always of the newest state
  const saving = useRef<Promise<void> | null>(null);
  const dirty = useRef(false);
  const save = useCallback((): Promise<void> => {
    dirty.current = true;
    saving.current ??= (async () => {
      try {
        while (dirty.current) {
          dirty.current = false;
          await keep({ data: { id, job: now.current } });
        }
        setSaveError("");
      } catch {
        setSaveError("Chưa lưu được lên web, các câu vẫn còn trên trang này. Đừng đóng trang.");
      } finally {
        saving.current = null;
      }
    })();
    return saving.current;
  }, [keep, id]);
  const change = useCallback(
    (fn: (items: Item[]) => Item[]) => {
      now.current = { ...now.current, items: fn(now.current.items) };
      setJob(now.current);
      return save();
    },
    [save],
  );

  const setModels = (patch: Partial<Pick<Job, "writer" | "checker" | "fallback">>) => {
    now.current = { ...now.current, ...patch };
    setJob(now.current);
    void save();
  };

  const gemini = useMemo(() => freeGemini(ai.apiKey), [ai.apiKey]);
  const run = async () => {
    if (running) return;
    if (!ai.apiKey.trim()) return setError("Hãy nhập API key Gemini rồi bấm Bắt đầu.");
    stop.current = false;
    setRunning(true);
    setError("");
    try {
      await runJob(now.current, {
        ask: gemini.ask,
        picture: async (i) =>
          i.spec.sample ? ((await pictureOf(i.spec.sample))[0] ?? null) : null,
        // what the teacher ticked or corrected meanwhile stays
        onItems: (items) => {
          const next = new Map(items.map((i) => [i.spec.id, i]));
          void change((l) =>
            l.map((i) => {
              const n = next.get(i.spec.id);
              if (!n || i.made?.edited) return i;
              return i.made &&
                n.made &&
                i.made.check.kind === n.made.check.kind &&
                !i.made.review === !n.made.review
                ? { ...n, keep: i.keep }
                : n;
            }),
          );
        },
        onStatus: setStatus,
        stopped: () => stop.current,
      });
      const left = now.current.items.filter((i) => !i.made).length;
      if (left) setError(`Còn ${left} câu AI chưa soạn được, thầy cô bấm Làm tiếp để thử lại.`);
    } catch (e) {
      if (e instanceof QuotaError)
        setError(
          `${e.message} Các câu đã có được lưu lại; thầy cô mở đề này sau giờ đó và bấm Làm tiếp.`,
        );
      else if (!(e instanceof StoppedError)) setError(message(e));
    } finally {
      setRunning(false);
      setStatus("");
    }
  };
  const latest = useRef(run);
  latest.current = run;
  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current) return;
    started.current = true;
    void latest.current();
  }, [start]);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  const items = job.items;
  const made = items.filter((i) => i.made);
  const kept = made.filter((i) => i.keep);
  const unsure = made.filter(
    (i) => !i.made!.edited && (i.made!.check.kind === "differs" || !!i.made!.review?.offType),
  );
  const pending = items.filter(
    (i) =>
      !i.made ||
      (!i.made.edited &&
        (i.made.check.kind === "unchecked" || (i.made.by !== null && !i.made.review))),
  );
  const need = requestsFor(items.filter((i) => !i.made).map((i) => i.spec));
  /** Written again from nothing: what is there now goes. */
  const again = async (ids: Set<string>) => {
    void change((l) => l.map((i) => (ids.has(i.spec.id) ? { ...i, made: null, keep: false } : i)));
    await run();
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            stop.current = true;
            await saving.current;
            onBack(now.current);
          }}
        >
          <ArrowLeft />
          Các đề
        </Button>
        <h1 className="min-w-0 flex-1 text-xl font-bold text-[color:var(--site-navy)]">
          {job.title}
        </h1>
      </div>

      <section className="grid gap-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm">
            Đã soạn <b>{made.length}</b>/{items.length} câu, khớp đáp án khi giải lại{" "}
            <b>{made.filter((i) => i.made!.check.kind === "same").length}</b> câu.
          </p>
          {running ? (
            <Button
              variant="outline"
              onClick={() => {
                stop.current = true;
                setStatus("Đang dừng sau yêu cầu này…");
              }}
            >
              <Pause />
              Tạm dừng
            </Button>
          ) : (
            pending.length > 0 && (
              <Button onClick={() => void run()}>
                <Play />
                {made.length ? "Làm tiếp" : "Bắt đầu"}
              </Button>
            )
          )}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${Math.round((made.length / items.length) * 100)}%` }}
          />
        </div>
        {status && (
          <p role="status" className="text-sm text-muted-foreground">
            {status}
          </p>
        )}
        {running && (
          <p className="text-xs text-muted-foreground">
            Giữ trang này mở. Có thể duyệt các câu đã xong ở dưới trong lúc chờ.
          </p>
        )}
        {error && (
          <p className="error-note" role="alert">
            {error}
          </p>
        )}
        {saveError && <p className="error-note">{saveError}</p>}
        <AiKeyField ai={ai} />
        {pending.length > 0 && (
          <div className="flex flex-wrap items-end gap-4">
            <ModelPick
              label="Bản AI soạn câu"
              value={job.writer}
              disabled={running}
              onChange={(writer) => setModels({ writer })}
            />
            <ModelPick
              label="Bản AI giải lại"
              value={job.checker}
              disabled={running}
              onChange={(checker) => setModels({ checker })}
            />
            {(job.writer || job.checker) && (
              <label className="flex items-center gap-2 pb-2 text-sm">
                <input
                  type="checkbox"
                  checked={job.fallback}
                  disabled={running}
                  onChange={(e) => setModels({ fallback: e.target.checked })}
                />
                Hết lượt thì chuyển bản khác
              </label>
            )}
          </div>
        )}
        {!running && need.write > 0 && (
          <p className="text-xs text-muted-foreground">
            Còn cần khoảng {need.write} lượt soạn và {Math.max(1, need.check)} lượt giải lại.
          </p>
        )}
        <Usage usage={gemini.usage()} />
      </section>

      {unsure.length > 0 && !running && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <TriangleAlert className="h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">
            {unsure.length} câu giải lại ra đáp án khác hoặc chưa đúng dạng câu mẫu. Thầy cô xem và
            sửa từng câu, hoặc để AI soạn câu khác thay vào.
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void again(new Set(unsure.map((i) => i.spec.id)))}
          >
            <RefreshCw />
            Soạn lại {unsure.length} câu này
          </Button>
        </div>
      )}

      <ol className="grid gap-3">
        {items.map((i, n) => (
          <li
            key={i.spec.id}
            className={`rounded-xl border bg-card p-4 ${i.keep ? "border-primary/50" : ""}`}
          >
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  disabled={!i.made}
                  checked={i.keep}
                  onChange={(e) => {
                    const on = e.target.checked;
                    void change((l) =>
                      l.map((x) => (x.spec.id === i.spec.id ? { ...x, keep: on } : x)),
                    );
                  }}
                />
                Câu {n + 1}
              </label>
              <span className="text-xs text-muted-foreground">
                {KIND_LABEL[i.spec.kind]} · {LEVEL_LABEL[i.spec.level]}
                {i.spec.lesson && ` · ${i.spec.lesson}`}
              </span>
              {i.made && (
                <span className="ml-auto flex gap-1">
                  <Button size="sm" variant="outline" className="h-7" onClick={() => setEditing(i)}>
                    <Pencil />
                    Sửa
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    disabled={running}
                    onClick={() => void again(new Set([i.spec.id]))}
                  >
                    <RefreshCw />
                    Soạn lại
                  </Button>
                </span>
              )}
            </div>
            {!i.made ? (
              <p className="text-sm text-muted-foreground">
                {running ? "Đang chờ AI soạn…" : "Chưa soạn"}
              </p>
            ) : (
              <>
                <CheckLine item={i} />
                <QuestionView body={i.made.body} showAnswer />
                {i.spec.sample && (
                  <details className="mt-3 rounded-lg border p-2 text-sm">
                    <summary className="cursor-pointer text-muted-foreground">Câu mẫu</summary>
                    <div className="mt-2">
                      <QuestionView body={i.spec.sample} showAnswer />
                    </div>
                  </details>
                )}
              </>
            )}
          </li>
        ))}
      </ol>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-background py-3">
        <span className="mr-auto text-sm text-muted-foreground">
          Dùng {kept.length} câu đã tích. AI vẫn có thể sai, thầy cô đọc lại đáp án trước khi dùng.
        </span>
        {([true, false] as const).map((key) => (
          <Button
            key={String(key)}
            variant="outline"
            disabled={!kept.length}
            onClick={() => {
              downloadExamDocx(
                job.title,
                kept.map((i) => i.made!.body),
                key,
              ).catch((e) => setError(message(e)));
            }}
          >
            <Download />
            {key ? "Word có đáp án" : "Word đề"}
          </Button>
        ))}
        <Button
          variant="outline"
          disabled={!kept.length || running}
          onClick={() => setUsing("bank")}
        >
          <Database />
          Nháp vào ngân hàng
        </Button>
        <Button
          variant="outline"
          disabled={!kept.length || running}
          onClick={() => setUsing("prep")}
        >
          <Dumbbell />
          Đề luyện thi
        </Button>
        <Button disabled={!kept.length || running} onClick={() => setUsing("exam")}>
          <Send />
          Đề thi để giao
        </Button>
      </div>

      {using && <UseDialog how={using} job={job} kept={kept} onClose={() => setUsing(null)} />}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
          <DialogTitle>Sửa câu hỏi</DialogTitle>
          <DialogDescription>Câu thầy cô đã sửa sẽ không bị AI ghi đè.</DialogDescription>
          {editing?.made && (
            <QuestionEditor
              userId={userId}
              initial={{ level: editing.spec.level, topic: "", body: editing.made.body }}
              busy={false}
              onCancel={() => setEditing(null)}
              onSave={(e) => {
                void change((l) =>
                  l.map((x) =>
                    x.spec.id === editing.spec.id && x.made
                      ? {
                          spec: { ...x.spec, level: e.level, kind: e.body.data.kind },
                          made: { ...x.made, body: e.body, edited: true },
                          keep: true,
                        }
                      : x,
                  ),
                );
                setEditing(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CheckLine({ item }: { item: Item }) {
  const m = item.made!;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {m.edited ? (
        <span className="text-emerald-700">Thầy cô đã sửa</span>
      ) : m.check.kind === "same" ? (
        <span className="inline-flex items-center gap-1 text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> Giải lại ra cùng đáp án
        </span>
      ) : m.check.kind === "differs" ? (
        <span className="inline-flex items-center gap-1 text-red-700">
          <TriangleAlert className="h-4 w-4 shrink-0" />
          Giải lại ra “{m.check.answer}”, khác đáp án. {m.check.note}
        </span>
      ) : (
        <span className="text-amber-800">Chưa giải lại để kiểm tra</span>
      )}
      {m.lite && !m.edited && (
        <span className="text-amber-800">Soạn bằng bản Flash-Lite, cần đọc kỹ hơn</span>
      )}
      {!m.edited && m.review?.offType ? (
        <span className="inline-flex items-center gap-1 text-red-700">
          <TriangleAlert className="h-4 w-4 shrink-0" />
          <ExamMath text={`Khác dạng câu mẫu: ${m.review.offType}`} />
        </span>
      ) : (
        !m.edited &&
        m.review &&
        item.spec.sample && (
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Cùng dạng câu mẫu
          </span>
        )
      )}
      {!m.edited && m.review?.solution === "fixed" && (
        <span className="text-amber-800">Lời giải có chỗ sai, AI đã viết lại, cần đọc kỹ</span>
      )}
      {m.figure && <span className="text-muted-foreground">Dùng hình của câu mẫu</span>}
      {m.type && (
        <span className="w-full text-muted-foreground">
          <ExamMath text={`Dạng: ${m.type}`} />
        </span>
      )}
    </div>
  );
}

function Usage({ usage }: { usage: ReturnType<ReturnType<typeof freeGemini>["usage"]> }) {
  const reset = new Date(quotaReset(Date.now())).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer">
        Lượt Gemini hôm nay trên máy này (mở lại lúc {reset})
      </summary>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2">
        {usage.map((u) => (
          <li key={u.model}>
            {u.name}: {u.out ? <b className="text-amber-800">hết lượt</b> : `đã gửi ${u.used}`}, mức
            miễn phí khoảng {u.limit}/ngày
          </li>
        ))}
      </ul>
      <p className="mt-2">
        Mức này do Google đặt cho mỗi dự án và có thể thay đổi. Hết lượt model này, web tự chuyển
        model khác. Web không gửi tên học sinh cho Gemini.
      </p>
    </details>
  );
}

function UseDialog({
  how,
  job,
  kept,
  onClose,
}: {
  how: "exam" | "prep" | "bank";
  job: Job;
  kept: Item[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const exam = useServerFn(createExamFromWord);
  const prep = useServerFn(addPrep);
  const bank = useServerFn(makeOtherDrafts);
  const loadClasses = useServerFn(listExamClasses);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (how !== "prep") return;
    loadClasses()
      .then((l) =>
        setClasses(
          l
            .filter((c) => !c.archived)
            .map((c) => ({ id: c.id, name: c.name }))
            .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true })),
        ),
      )
      .catch((e) => setError(message(e)));
  }, [how, loadClasses]);
  const questions = kept.map((i) => ({ level: i.spec.level, body: i.made!.body }));
  const unsure = kept.filter((i) => !i.made!.edited && i.made!.check.kind !== "same").length;
  async function go() {
    setBusy(true);
    setError("");
    try {
      if (how === "bank") {
        await bank({
          data: {
            title: job.title,
            grade: job.grade,
            questions: kept.map((i) => ({
              level: i.spec.level,
              body: i.made!.body,
              bankId: i.spec.bankId,
            })),
          },
        });
        window.location.assign("/luyen-thi?nhap=1");
        return;
      }
      const kinds = questions.map((q) => q.body.data.kind);
      const scores = planFromParts(kinds, initialPartTotals(kinds)).scores;
      const r = await exam({
        data: {
          title: job.title,
          sourceFile: "Sinh đề bằng AI",
          questions: questions.map((q, i) => ({ ...q, ...scores[i]! })),
          shuffleOptions: true,
          shuffleOrder: true,
          shuffleStatements: true,
        },
      });
      window.location.assign(`/giao-bai?taoDe=${r.id}`);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogTitle>
          {how === "exam"
            ? "Tạo đề thi để giao"
            : how === "prep"
              ? "Đưa vào Luyện thi"
              : "Lưu nháp vào ngân hàng đề"}
        </DialogTitle>
        <DialogDescription>
          {kept.length} câu đã tích.
          {how === "exam" &&
            " Tạo xong, màn hình giao bài mở ra để chọn lớp, giờ và điểm từng câu như đề từ file Word."}
          {how === "bank" &&
            " Câu nằm ở mục Câu nháp, thầy cô xác nhận dạng rồi mới vào ngân hàng."}
        </DialogDescription>
        {unsure > 0 && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Có {unsure} câu chưa khớp đáp án khi giải lại. Thầy cô kiểm tra các câu này trước khi
            dùng.
          </p>
        )}
        {error && <p className="error-note">{error}</p>}
        {how === "prep" ? (
          <SettingsForm
            initial={{
              title: job.title,
              grade: job.grade,
              // 90 minutes for the 22 questions of the national exam
              minutes: Math.max(5, Math.round((kept.length * 90) / 22 / 5) * 5),
              show: "key",
              shuffle: true,
              published: true,
              audience: { all: false, classes: [], students: [] },
            }}
            classes={classes}
            action="Đưa đề lên"
            onSave={async (settings) => {
              await prep({ data: { settings, source: "Sinh đề bằng AI", questions } });
              await navigate({ to: "/luyen-thi" });
            }}
          />
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Hủy
            </Button>
            <Button disabled={busy} onClick={() => void go()}>
              <Sparkles />
              {busy ? "Đang tạo…" : how === "exam" ? "Tạo đề và giao bài" : "Lưu nháp"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
