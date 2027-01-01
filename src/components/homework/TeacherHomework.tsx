// Bài tập về nhà — the teacher's page: hand out questions (from Word, essays included) to a class
// or chosen students with a closing time, then look at each student's answers and photos.
import { sameLinks } from "@/lib/homework/photo-links";
import { PhotoThumb } from "./PhotoThumb";
import { PhrasePicker } from "@/components/site/PhrasePicker";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileUp,
  Lock,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { deviceClasses } from "@/lib/exam/devices.functions";
import {
  closeHomeworkNow,
  deleteHomework,
  homeworkResults,
  homeworkRoster,
  homeworkWork,
  listHomework,
  markHomework,
  saveHomework,
  setHomeworkPenalty,
} from "@/lib/homework/homework.functions";
import type {
  HwQuestionWork,
  HwResultRow,
  HwSummary,
  RosterStudent,
} from "@/lib/homework/homework.server";
import {
  HW_STATE_LABEL,
  SHOW_KEY,
  SHOW_KEY_LABEL,
  kindSummary,
  type HwState,
  type ShowKey,
} from "@/lib/homework/homework";
import {
  QUESTION_KIND_LABEL,
  asExamBody,
  fromExamBody,
  fromImported,
  type GameQuestion,
} from "@/lib/slides/game";
import { OPTION_LETTERS, STATEMENT_LETTERS } from "@/lib/exam/questions";
import { ExamMath, QuestionMediaView } from "@/components/exam/ExamMath";
import { ImportWord } from "@/components/exam/ImportWord";
import { QuestionEditor } from "@/components/exam/QuestionEditor";
import { ReviewQuestionCard } from "@/components/exam/ExamReview";
import { VERDICT_LABEL } from "@/lib/homework/ai-mark";
import { AutoMarkTick, useAutoPicks } from "./AutoMarkTick";
import { PenaltyTick, usePenaltyPicks } from "./PenaltyTick";
import { PenaltyPanel } from "./PenaltyPanel";
import { fromLocalInput, toLocalInput } from "./local-time";

const HomeworkReport = lazy(() =>
  import("./HomeworkReport").then((m) => ({ default: m.HomeworkReport })),
);

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

const when = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});
const fmtWhen = (iso: string) => when.format(new Date(iso));
const fmtMark = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

const STATE_TONE: Record<HwState, string> = {
  upcoming: "bg-amber-100 text-amber-900",
  open: "bg-emerald-100 text-emerald-900",
  closed: "bg-slate-200 text-slate-700",
};

const newId = () => crypto.randomUUID().slice(0, 12);

interface Draft {
  id: string | null;
  classId: string;
  title: string;
  note: string;
  questions: GameQuestion[];
  opensAt: string;
  closesAt: string;
  targetAll: boolean;
  targetIds: string[];
  showKey: ShowKey;
}

function blankDraft(classId: string): Draft {
  const now = new Date();
  // closing: 21:00 two days later (Việt Nam time)
  const close = new Date(now.getTime() + 2 * 86_400_000 + 7 * 3600_000);
  close.setUTCHours(21 - 7, 0, 0, 0);
  return {
    id: null,
    classId,
    title: "",
    note: "",
    questions: [],
    opensAt: now.toISOString(),
    closesAt: close.toISOString(),
    targetAll: true,
    targetIds: [],
    showKey: "after_close",
  };
}

export function TeacherHomework({ userId }: { userId: string }) {
  const loadList = useServerFn(listHomework);
  const loadClasses = useServerFn(deviceClasses);
  const remove = useServerFn(deleteHomework);
  const closeNow = useServerFn(closeHomeworkNow);
  const [list, setList] = useState<HwSummary[] | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [results, setResults] = useState<HwSummary | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const picks = useAutoPicks();
  const penalty = usePenaltyPicks();
  // /bai-tap-ve-nha?bai=… (Tổng quan) opens what students sent
  const [link, setLink] = useState(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("bai"),
  );
  useEffect(() => {
    if (!link || !list) return;
    setLink(null);
    window.history.replaceState(null, "", window.location.pathname);
    setResults(list.find((h) => h.id === link) ?? null);
  }, [link, list]);

  const refresh = useCallback(async () => {
    try {
      setList(await loadList());
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }, [loadList]);
  useEffect(() => {
    void refresh();
    loadClasses()
      .then(setClasses)
      .catch(() => setClasses([]));
  }, [refresh, loadClasses]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">
          Giao câu hỏi từ file Word (có cả tự luận) cho cả lớp hoặc từng học sinh. Học sinh làm trắc
          nghiệm trên máy, câu tự luận thì chụp ảnh bài làm gửi lên từng câu, đến giờ đóng bài thì
          không gửi được nữa.
        </p>
        <Button className="ml-auto" onClick={() => setEditing(blankDraft(classes[0]?.id ?? ""))}>
          <Plus /> Giao bài tập mới
        </Button>
      </div>
      {(error || picks.error || penalty.error) && (
        <p className="text-sm text-destructive">{error || picks.error || penalty.error}</p>
      )}
      {!list ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : !list.length ? (
        <p className="rounded-lg border bg-card p-6 text-center text-muted-foreground">
          Chưa có bài tập về nhà nào.
        </p>
      ) : (
        <div className="grid gap-3">
          {list.map((h) => (
            <div key={h.id} className="rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-base">{h.title}</b>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${STATE_TONE[h.state]}`}>
                      {HW_STATE_LABEL[h.state]}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Lớp {h.className} · {h.targetAll ? "cả lớp" : `${h.targetIds.length} học sinh`}{" "}
                    · {h.questions.length} câu ({kindSummary(h.questions)})
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Mở {fmtWhen(h.opensAt)} · Đóng {fmtWhen(h.closesAt)} · Đã làm {h.started}/
                    {h.assigned}
                  </p>
                  {h.state === "closed" && (
                    <p className="text-sm">
                      <span className="text-emerald-700">Nộp đủ {h.finished}</span> ·{" "}
                      <span className="text-amber-700">thiếu {h.started - h.finished}</span> ·{" "}
                      <span className="text-red-700">
                        chưa nộp {Math.max(0, h.assigned - h.started)}
                      </span>
                    </p>
                  )}
                  {h.questions.some((q) => q.data.kind === "essay") && (
                    <AutoMarkTick id={h.id} picks={picks} className="mt-1" />
                  )}
                  <PenaltyTick
                    id={h.id}
                    picks={penalty}
                    onOpen={() => setResults(h)}
                    className="mt-1"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" onClick={() => setResults(h)}>
                    <BarChart3 /> Bài làm
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setReport(h.id)}>
                    <ClipboardCheck /> Báo cáo
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setEditing({
                        id: h.id,
                        classId: h.classId,
                        title: h.title,
                        note: h.note,
                        questions: h.questions,
                        opensAt: h.opensAt,
                        closesAt: h.closesAt,
                        targetAll: h.targetAll,
                        targetIds: h.targetIds,
                        showKey: h.showKey,
                      })
                    }
                  >
                    <Pencil /> Sửa
                  </Button>
                  {h.state === "open" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!window.confirm(`Đóng bài “${h.title}” ngay bây giờ?`)) return;
                        void closeNow({ data: { id: h.id } })
                          .then(refresh)
                          .catch((e) => setError(message(e)));
                      }}
                    >
                      <Lock /> Đóng bài
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    aria-label="Xóa"
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Xóa bài “${h.title}” cùng mọi câu trả lời và ảnh học sinh đã gửi? Không khôi phục được.`,
                        )
                      )
                        return;
                      void remove({ data: { id: h.id } })
                        .then(refresh)
                        .catch((e) => setError(message(e)));
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <HomeworkEditor
          userId={userId}
          classes={classes}
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
            penalty.reload();
          }}
        />
      )}
      {results && (
        <HomeworkResults
          homework={results}
          onClose={() => {
            setResults(null);
            penalty.reload();
          }}
        />
      )}
      {report && (
        <Suspense fallback={null}>
          <HomeworkReport
            id={report}
            onClose={() => {
              setReport(null);
              picks.reload();
            }}
            onMarked={() => void refresh()}
          />
        </Suspense>
      )}
    </div>
  );
}

// ---------- editor ----------

function QuestionPreview({ q }: { q: GameQuestion }) {
  const d = q.data;
  return (
    <div className="min-w-0 text-sm">
      <ExamMath text={q.stem} />
      <QuestionMediaView media={q.media} />
      {d.kind === "mcq" && (
        <div className="grid gap-x-4 sm:grid-cols-2">
          {d.options.map((o, i) => (
            <div key={i} className={d.correct === i ? "font-semibold text-emerald-700" : ""}>
              {OPTION_LETTERS[i]}. <ExamMath text={o} />
            </div>
          ))}
        </div>
      )}
      {d.kind === "tf" &&
        d.statements.map((s, i) => (
          <div key={i}>
            {STATEMENT_LETTERS[i]}) <ExamMath text={s} />{" "}
            <b className="text-emerald-700">
              {d.correct[i] === null ? "" : d.correct[i] ? "Đ" : "S"}
            </b>
          </div>
        ))}
      {d.kind === "short" && (
        <p className="text-emerald-700">
          Đáp án: {d.answers.filter(Boolean).join(" hoặc ") || "—"}
        </p>
      )}
    </div>
  );
}

function HomeworkEditor({
  userId,
  classes,
  initial,
  onClose,
  onSaved,
}: {
  userId: string;
  classes: { id: string; name: string }[];
  initial: Draft;
  onClose: () => void;
  onSaved: () => void;
}) {
  const save = useServerFn(saveHomework);
  const setPenalty = useServerFn(setHomeworkPenalty);
  const loadRoster = useServerFn(homeworkRoster);
  /** a new homework: "Tự trừ điểm không làm bài" ticked unless the teacher takes it off */
  const [penalty, setPenaltyOn] = useState(true);
  const [d, setD] = useState<Draft>(initial);
  const [roster, setRoster] = useState<RosterStudent[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<GameQuestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  useEffect(() => {
    if (!d.classId) return;
    setRoster(null);
    loadRoster({ data: { classId: d.classId } })
      .then(setRoster)
      .catch((e) => setError(message(e)));
  }, [d.classId, loadRoster]);

  const move = (i: number, by: number) =>
    setD((x) => {
      const q = [...x.questions];
      const j = i + by;
      if (j < 0 || j >= q.length) return x;
      [q[i], q[j]] = [q[j]!, q[i]!];
      return { ...x, questions: q };
    });

  async function submit() {
    setError("");
    if (!d.classId) return setError("Hãy chọn lớp");
    if (!d.title.trim()) return setError("Hãy đặt tên bài tập");
    if (!d.questions.length)
      return setError("Hãy thêm câu hỏi (nhập từ Word hoặc thêm câu tự luận)");
    if (!d.targetAll && !d.targetIds.length) return setError("Hãy chọn ít nhất một học sinh");
    setBusy(true);
    try {
      const { id } = await save({ data: d });
      if (!d.id && penalty) await setPenalty({ data: { id, on: true } }).catch(() => undefined);
      onSaved();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const picked = new Set(d.targetIds);
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        <DialogTitle>{d.id ? "Sửa bài tập về nhà" : "Giao bài tập về nhà"}</DialogTitle>
        <DialogDescription>
          Câu trắc nghiệm, đúng/sai, trả lời ngắn được chấm tự động; câu tự luận (không có đáp án)
          học sinh chụp ảnh bài làm gửi lên từng câu.
        </DialogDescription>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Tên bài tập
              <Input
                value={d.title}
                onChange={(e) => set({ title: e.target.value })}
                placeholder="Ví dụ: BTVN Bài 11 – Hai đường thẳng song song"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Lớp
              <select
                className="entry-select"
                aria-label="Lớp"
                value={d.classId}
                onChange={(e) => set({ classId: e.target.value, targetIds: [] })}
              >
                <option value="">— Chọn lớp —</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Mở bài lúc
              <Input
                type="datetime-local"
                value={toLocalInput(d.opensAt)}
                onChange={(e) => e.target.value && set({ opensAt: fromLocalInput(e.target.value) })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Đóng bài lúc (sau giờ này không gửi bài được nữa)
              <Input
                type="datetime-local"
                value={toLocalInput(d.closesAt)}
                onChange={(e) =>
                  e.target.value && set({ closesAt: fromLocalInput(e.target.value) })
                }
              />
            </label>
            <label className="grid gap-1 text-sm">
              Học sinh xem đáp án, lời giải
              <select
                className="entry-select"
                aria-label="Xem đáp án"
                value={d.showKey}
                onChange={(e) => set({ showKey: e.target.value as ShowKey })}
              >
                {SHOW_KEY.map((k) => (
                  <option key={k} value={k}>
                    {SHOW_KEY_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Lời nhắn cho học sinh (không bắt buộc)
              <Input value={d.note} onChange={(e) => set({ note: e.target.value })} />
            </label>
          </div>
          {!d.id && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={penalty}
                onChange={(e) => setPenaltyOn(e.target.checked)}
              />
              <span>
                Tự trừ điểm không làm bài: khi khóa bài, em làm dưới một nửa số câu hoặc không có
                bài làm sẽ chờ thầy cô xác nhận; đồng ý thì trừ vào mục Không làm bài tập của sổ
                điểm cá nhân.
              </span>
            </label>
          )}

          <fieldset className="rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Giao cho</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="giao-cho"
                  checked={d.targetAll}
                  onChange={() => set({ targetAll: true })}
                />
                Cả lớp
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="giao-cho"
                  checked={!d.targetAll}
                  onChange={() => set({ targetAll: false })}
                />
                Chọn từng học sinh
              </label>
            </div>
            {!d.targetAll && (
              <div className="mt-2">
                {!roster ? (
                  <p className="text-sm text-muted-foreground">
                    {d.classId ? "Đang tải danh sách…" : "Chọn lớp trước."}
                  </p>
                ) : (
                  <>
                    <div className="mb-1 flex items-center gap-2 text-sm">
                      <span>
                        Đã chọn {picked.size}/{roster.length}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          set({
                            targetIds: picked.size === roster.length ? [] : roster.map((s) => s.id),
                          })
                        }
                      >
                        {picked.size === roster.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                      </Button>
                    </div>
                    <div className="grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2 md:grid-cols-3">
                      {roster.map((s, i) => (
                        <label
                          key={s.id}
                          className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted"
                        >
                          <input
                            type="checkbox"
                            checked={picked.has(s.id)}
                            onChange={(e) =>
                              set({
                                targetIds: e.target.checked
                                  ? [...d.targetIds, s.id]
                                  : d.targetIds.filter((x) => x !== s.id),
                              })
                            }
                          />
                          <span className="w-6 text-right text-muted-foreground">{i + 1}.</span>
                          {s.fullName}
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </fieldset>

          <div className="rounded-lg border p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <b className="text-sm">Câu hỏi ({d.questions.length})</b>
              <Button
                size="sm"
                variant="outline"
                className="ml-auto"
                onClick={() => setImporting(true)}
              >
                <FileUp /> Nhập từ Word
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setEditing({
                    id: newId(),
                    stem: "",
                    media: null,
                    explanation: "",
                    data: { kind: "essay" },
                  })
                }
              >
                <Plus /> Câu tự luận
              </Button>
            </div>
            {!d.questions.length ? (
              <p className="text-sm text-muted-foreground">
                Nhập từ file Word như khi tạo đề thi: câu có A, B, C, D là trắc nghiệm, câu a), b),
                c), d) là đúng/sai, câu không có phương án và không có đáp án là câu tự luận.
              </p>
            ) : (
              <ol className="grid gap-2">
                {d.questions.map((q, i) => (
                  <li key={q.id} className="flex gap-2 rounded border p-2">
                    <b className="shrink-0 text-sm">Câu {i + 1}.</b>
                    <div className="min-w-0 flex-1">
                      <span className="mb-1 inline-block rounded bg-muted px-1.5 text-xs">
                        {QUESTION_KIND_LABEL[q.data.kind]}
                      </span>
                      <QuestionPreview q={q} />
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Lên"
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Xuống"
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Sửa câu"
                        onClick={() => setEditing(q)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Xóa câu"
                        className="text-destructive"
                        onClick={() => set({ questions: d.questions.filter((x) => x.id !== q.id) })}
                      >
                        <X />
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Hủy
            </Button>
            <Button onClick={() => void submit()} disabled={busy}>
              <Save /> {busy ? "Đang lưu…" : d.id ? "Lưu" : "Giao bài"}
            </Button>
          </div>
        </div>

        <Dialog open={importing} onOpenChange={(o) => !o && setImporting(false)}>
          <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
            <ImportWord
              userId={userId}
              bankTitle={d.title || "Bài tập về nhà"}
              defaultTopic=""
              busy={false}
              mode="slide"
              onClose={() => setImporting(false)}
              onSave={(list) => {
                const added = fromImported(
                  list.map((x) => x.body),
                  newId,
                );
                setD((x) => ({ ...x, questions: [...x.questions, ...added].slice(0, 60) }));
                setImporting(false);
              }}
            />
          </DialogContent>
        </Dialog>

        {editing && editing.data.kind === "essay" && (
          <EssayEditor
            question={editing}
            onCancel={() => setEditing(null)}
            onSave={(q) => {
              setD((x) => ({
                ...x,
                questions: x.questions.some((y) => y.id === q.id)
                  ? x.questions.map((y) => (y.id === q.id ? q : y))
                  : [...x.questions, q],
              }));
              setEditing(null);
            }}
          />
        )}
        <Dialog
          open={!!editing && editing.data.kind !== "essay"}
          onOpenChange={(o) => !o && setEditing(null)}
        >
          <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
            <DialogTitle>Sửa câu hỏi</DialogTitle>
            {editing && editing.data.kind !== "essay" ? (
              <QuestionEditor
                userId={userId}
                initial={{ level: "nb", topic: "", body: asExamBody(editing) }}
                busy={false}
                onCancel={() => setEditing(null)}
                onSave={(e) => {
                  const q = fromExamBody(editing.id, e.body, false);
                  setD((x) => ({
                    ...x,
                    questions: x.questions.map((y) => (y.id === q.id ? q : y)),
                  }));
                  setEditing(null);
                }}
              />
            ) : null}
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

function EssayEditor({
  question,
  onSave,
  onCancel,
}: {
  question: GameQuestion;
  onSave: (q: GameQuestion) => void;
  onCancel: () => void;
}) {
  const [stem, setStem] = useState(question.stem);
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>Câu tự luận</DialogTitle>
        <DialogDescription>
          Chỉ cần đề bài (không cần đáp án). Công thức viết giữa hai dấu $, ví dụ $\sqrt{"{2}"}$.
        </DialogDescription>
        <textarea
          className="min-h-32 w-full rounded-md border p-2 text-sm"
          aria-label="Đề bài tự luận"
          value={stem}
          onChange={(e) => setStem(e.target.value)}
        />
        {stem.trim() && (
          <div className="rounded border bg-muted/40 p-2 text-sm">
            <ExamMath text={stem} />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Hủy
          </Button>
          <Button
            disabled={!stem.trim()}
            onClick={() => onSave({ ...question, stem: stem.trim() })}
          >
            Lưu câu
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- results ----------

/** What the results screen needs to know: a homework, or "Sửa bài" of an exam. */
export type ResultsOf = Pick<HwSummary, "id" | "title" | "className" | "closesAt" | "questions"> & {
  correction?: boolean;
};

export function HomeworkResults({
  homework,
  onClose,
}: {
  homework: ResultsOf;
  onClose: () => void;
}) {
  const load = useServerFn(homeworkResults);
  const [rows, setRows] = useState<HwResultRow[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [report, setReport] = useState(false);
  const refresh = useCallback(async () => {
    try {
      setRows((await load({ data: { id: homework.id } })).rows);
    } catch (e) {
      setError(message(e));
    }
  }, [load, homework.id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const gradable = useMemo(
    () => homework.questions.some((q) => q.data.kind !== "essay"),
    [homework.questions],
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        <DialogTitle>Bài làm · {homework.title}</DialogTitle>
        <DialogDescription>
          Lớp {homework.className} · Đóng {fmtWhen(homework.closesAt)}. Bấm vào tên học sinh để xem
          từng câu, ảnh bài làm và cho điểm.
          {homework.correction &&
            " Mỗi em chỉ có những câu mình làm sai trong bài thi; điểm ở đây không đổi điểm bài thi."}
        </DialogDescription>
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setReport(true)}>
            <ClipboardCheck /> Báo cáo và chấm ảnh bằng AI
          </Button>
        </div>
        {report && (
          <Suspense fallback={null}>
            <HomeworkReport
              id={homework.id}
              onClose={() => setReport(false)}
              onMarked={() => void refresh()}
            />
          </Suspense>
        )}
        <PenaltyPanel
          id={homework.id}
          closed={new Date(homework.closesAt).getTime() <= Date.now()}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!rows ? (
          <p className="text-muted-foreground">Đang tải…</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs">
                  <th className="p-2">#</th>
                  <th className="p-2">Học sinh</th>
                  <th className="p-2">{homework.correction ? "Đã sửa" : "Đã làm"}</th>
                  <th className="p-2">Ảnh</th>
                  {gradable && <th className="p-2">Trắc nghiệm (máy chấm)</th>}
                  <th className="p-2">Điểm GV</th>
                  <th className="p-2">Gửi lần cuối</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr
                    key={r.studentId}
                    className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                    onClick={() => setOpen(i)}
                  >
                    <td className="p-2 text-muted-foreground">{i + 1}</td>
                    <td className="p-2 font-medium text-primary underline-offset-2 hover:underline">
                      {r.fullName}
                      {r.back && (
                        <span className="block text-xs font-normal text-emerald-700">
                          đã gửi kết quả: đúng {r.back.right}/{r.back.total} câu
                        </span>
                      )}
                    </td>
                    <td
                      className={`p-2 ${r.nothing ? "text-muted-foreground" : r.done === 0 ? "text-destructive" : r.done < r.total ? "text-amber-700" : "text-emerald-700"}`}
                    >
                      {r.nothing === "no_exam"
                        ? "Chưa có bài thi"
                        : r.nothing === "all_right"
                          ? "Đúng hết"
                          : `${r.done}/${r.total} câu`}
                    </td>
                    <td className="p-2">{r.photos}</td>
                    {gradable && <td className="p-2">{fmtMark(r.objectiveScore)}</td>}
                    <td className="p-2">{fmtMark(r.teacherScore)}</td>
                    <td className="p-2 text-muted-foreground">
                      {r.updatedAt ? fmtWhen(r.updatedAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows && open !== null && rows[open] && (
          <StudentWork
            homework={homework}
            row={rows[open]}
            position={`${open + 1}/${rows.length}`}
            onPrev={open > 0 ? () => setOpen(open - 1) : undefined}
            onNext={open < rows.length - 1 ? () => setOpen(open + 1) : undefined}
            onClose={() => setOpen(null)}
            onMarked={() => void refresh()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function answerText(q: GameQuestion, a: string | null): string {
  if (!a) return "Chưa làm";
  if (q.data.kind === "tf")
    return [...a]
      .map((c, i) => `${STATEMENT_LETTERS[i]}) ${c === "D" ? "Đ" : c === "S" ? "S" : "–"}`)
      .join("  ");
  return a;
}

function StudentWork({
  homework,
  row,
  position,
  onPrev,
  onNext,
  onClose,
  onMarked,
}: {
  homework: ResultsOf;
  row: HwResultRow;
  position: string;
  onPrev: (() => void) | undefined;
  onNext: (() => void) | undefined;
  onClose: () => void;
  onMarked: () => void;
}) {
  const load = useServerFn(homeworkWork);
  const mark = useServerFn(markHomework);
  const [items, setItems] = useState<HwQuestionWork[] | null>(null);
  const [score, setScore] = useState(
    row.teacherScore === null ? "" : String(row.teacherScore).replace(".", ","),
  );
  const [note, setNote] = useState(row.teacherNote);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);

  useEffect(() => {
    setItems(null);
    setScore(row.teacherScore === null ? "" : String(row.teacherScore).replace(".", ","));
    setNote(row.teacherNote);
    setSaved("");
    load({ data: { id: homework.id, studentId: row.studentId } })
      .then((w) => setItems(w.items.map((x) => ({ ...x, photos: sameLinks(x.photos) }))))
      .catch((e) => setError(message(e)));
  }, [load, homework.id, row]);

  async function saveMark() {
    const n = score.trim() ? Number(score.trim().replace(",", ".")) : null;
    if (n !== null && !(n >= 0 && n <= 10)) return setError("Điểm từ 0 đến 10");
    setError("");
    try {
      await mark({ data: { id: homework.id, studentId: row.studentId, score: n, note } });
      setSaved("Đã lưu");
      onMarked();
    } catch (e) {
      setError(message(e));
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        <div className="flex items-center gap-2">
          <DialogTitle className="flex-1">{row.fullName}</DialogTitle>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Học sinh trước"
            disabled={!onPrev}
            onClick={onPrev}
          >
            <ChevronLeft />
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">{position}</span>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Học sinh kế tiếp"
            disabled={!onNext}
            onClick={onNext}
          >
            <ChevronRight />
          </Button>
        </div>
        <DialogDescription>
          {row.nothing === "no_exam"
            ? "Học sinh chưa có bài thi được tính điểm nên không có câu cần sửa."
            : row.nothing === "all_right"
              ? "Học sinh làm đúng hết, không có câu cần sửa."
              : `${homework.correction ? "Đã sửa" : "Đã làm"} ${row.done}/${row.total} câu`}
          {row.objectiveScore !== null ? ` · Trắc nghiệm: ${fmtMark(row.objectiveScore)} điểm` : ""}
        </DialogDescription>
        {!items ? (
          <p className="text-muted-foreground">Đang tải…</p>
        ) : (
          <ol className="grid gap-3">
            {items.map((it, i) => {
              const q = it.question;
              const tone =
                it.share === null
                  ? "border-slate-200"
                  : it.share === 1
                    ? "border-emerald-400"
                    : it.share > 0
                      ? "border-amber-400"
                      : "border-red-400";
              return (
                <li key={q.id} className={`rounded-lg border-2 p-3 ${tone}`}>
                  {it.fix ? (
                    <>
                      <ReviewQuestionCard label={it.fix.label} q={it.fix.review} />
                      <p className="mt-2 text-sm font-semibold">Bài sửa của học sinh</p>
                    </>
                  ) : (
                    <div className="flex gap-1.5">
                      <b className="shrink-0">Câu {i + 1}.</b>
                      <div className="min-w-0 flex-1 text-sm">
                        <ExamMath text={q.stem} />
                      </div>
                    </div>
                  )}
                  {q.data.kind === "essay" ? (
                    it.photos.length ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {it.photos.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setZoom(p.url)}
                            className="overflow-hidden rounded border"
                          >
                            <PhotoThumb
                              photo={p}
                              alt="Ảnh bài làm"
                              className="h-40 w-auto object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1 text-sm text-destructive">Chưa gửi ảnh</p>
                    )
                  ) : (
                    <p className="mt-1 text-sm">
                      Học sinh: <b>{answerText(q, it.answer)}</b>
                      {it.key ? (
                        <span className="text-emerald-700"> · Đáp án: {it.key}</span>
                      ) : null}
                    </p>
                  )}
                  {it.ai && (
                    <div className="mt-2 rounded bg-muted/40 p-2 text-sm">
                      <b>
                        {it.ai.ok ? "Thầy cô" : "AI"}: {VERDICT_LABEL[it.ai.verdict]}
                      </b>
                      {(it.ai.note || it.ai.unclear) && (
                        <ExamMath text={[it.ai.note, it.ai.unclear].filter(Boolean).join("\n")} />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-[8rem_1fr_auto] sm:items-end">
          <label className="grid gap-1 text-sm">
            Điểm (0–10)
            <Input value={score} onChange={(e) => setScore(e.target.value)} inputMode="decimal" />
          </label>
          <label className="grid gap-1 text-sm">
            Nhận xét (học sinh xem được)
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <Button onClick={() => void saveMark()}>
            <Save /> Lưu
          </Button>
          <div className="sm:col-span-3">
            <PhrasePicker value={note} onChange={setNote} />
          </div>
          {(error || saved) && (
            <p
              className={`text-sm sm:col-span-3 ${error ? "text-destructive" : "text-emerald-700"}`}
            >
              {error || saved}
            </p>
          )}
        </div>
        {zoom && (
          <Dialog open onOpenChange={(o) => !o && setZoom(null)}>
            <DialogContent className="max-h-[96vh] max-w-5xl overflow-auto p-2">
              <DialogTitle className="sr-only">Ảnh bài làm</DialogTitle>
              <img src={zoom} alt="Ảnh bài làm" className="mx-auto max-h-[90vh] w-auto" />
              <a
                href={zoom}
                target="_blank"
                rel="noreferrer"
                className="text-center text-sm text-primary underline"
              >
                Mở ảnh gốc trong tab mới
              </a>
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  );
}
