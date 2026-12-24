// "Luyện thi" (teacher): put up exams from Word files by khối, say who sees them, look at who
// practises, and pick questions for the bank ("Câu nháp", confirmed in DraftsPanel).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3, Database, Eye, EyeOff, FileUp, Pencil, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { QuestionView } from "@/components/exam/ExamMath";
import { ImportWord } from "@/components/exam/ImportWord";
import { QuestionEditor } from "@/components/exam/QuestionEditor";
import { StudentPicker } from "@/components/exam/StudentPicker";
import { compareByGivenName } from "@/lib/exam/accounts";
import { listExamClasses } from "@/lib/exam/classes.functions";
import { formatPoints } from "@/lib/exam/matrix";
import { KIND_LABEL, LEVEL_LABEL } from "@/lib/exam/questions";
import {
  audienceProblem,
  GRADES,
  gradeOf,
  type Batch,
  type Grade,
  type PrepMeta,
  type PrepQuestion,
  type PrepSettings,
} from "@/lib/prep/prep";
import {
  addPrep,
  changePrep,
  deletePrep,
  fixPrep,
  getDrafts,
  getPrepList,
  getPrepResults,
  makeDrafts,
  readPrep,
} from "@/lib/prep/prep.functions";
import { DraftsPanel } from "./DraftsPanel";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
type ClassRef = { id: string; name: string };

const settingsOf = (m: PrepMeta): PrepSettings => ({
  title: m.title,
  grade: m.grade,
  minutes: m.minutes,
  show: m.show,
  shuffle: m.shuffle,
  published: m.published,
  audience: m.audience,
});

export function audienceText(m: Pick<PrepMeta, "audience">, classes: ClassRef[]): string {
  const a = m.audience;
  if (a.all) return "Tất cả học sinh";
  const names = classes.filter((c) => a.classes.includes(c.id)).map((c) => c.name);
  return (
    [
      names.length ? `Lớp ${names.join(", ")}` : "",
      a.students.length ? `${a.students.length} học sinh chọn riêng` : "",
    ]
      .filter(Boolean)
      .join(" và ") || "Chưa chọn ai"
  );
}

export function TeacherPrep({ userId }: { userId: string }) {
  const load = useServerFn(getPrepList);
  const loadClasses = useServerFn(listExamClasses);
  const loadDrafts = useServerFn(getDrafts);
  const remove = useServerFn(deletePrep);
  const change = useServerFn(changePrep);
  const [exams, setExams] = useState<PrepMeta[] | null>(null);
  const [classes, setClasses] = useState<ClassRef[]>([]);
  const [drafts, setDrafts] = useState<Batch[] | null>(null);
  const [grade, setGrade] = useState<Grade>("11");
  const [view, setView] = useState<"exams" | "drafts">(() =>
    // "Sinh đề bằng AI" opens the drafts it made: /luyen-thi?nhap=1
    new URLSearchParams(window.location.search).has("nhap") ? "drafts" : "exams",
  );
  const [adding, setAdding] = useState(false);
  const [dialog, setDialog] = useState<{
    kind: "settings" | "questions" | "results" | "delete";
    exam: PrepMeta;
  } | null>(null);
  /** the batch to sort as soon as Câu nháp opens */
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(() => {
    load()
      .then((l) => {
        setExams(l);
        setError("");
      })
      .catch((e) => setError(message(e)));
  }, [load]);
  const refreshDrafts = useCallback(
    () =>
      loadDrafts()
        .then(setDrafts)
        .catch((e) => setError(message(e))),
    [loadDrafts],
  );
  useEffect(() => {
    refresh();
    void refreshDrafts();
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
  }, [refresh, refreshDrafts, loadClasses]);

  const put = (m: PrepMeta) => setExams((l) => (l ?? []).map((e) => (e.id === m.id ? m : e)));
  const waiting = (drafts ?? []).reduce((n, b) => n + b.items.length, 0);
  const shown = (exams ?? []).filter((e) => e.grade === grade);

  async function toggle(m: PrepMeta) {
    const settings = { ...settingsOf(m), published: !m.published };
    if (audienceProblem(settings))
      return setDialog({ kind: "settings", exam: { ...m, published: true } });
    setBusy(true);
    try {
      put(await change({ data: { id: m.id, settings } }));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-[color:var(--site-navy)]">Luyện thi</h1>
          <p className="text-sm text-muted-foreground">
            Học sinh làm mỗi đề bao nhiêu lần cũng được. Điểm không vào sổ điểm.
          </p>
        </div>
        <Button variant="outline" asChild>
          <a href="/sinh-de">Sinh đề bằng AI</a>
        </Button>
        <Button onClick={() => setAdding(true)}>
          <FileUp />
          Đưa đề lên
        </Button>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Khối và câu nháp">
        {GRADES.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={view === "exams" && g === grade}
            onClick={() => {
              setView("exams");
              setGrade(g);
            }}
            className={`rounded-full border px-4 py-2 text-sm font-medium ${view === "exams" && g === grade ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
          >
            Khối {g} ({(exams ?? []).filter((e) => e.grade === g).length})
          </button>
        ))}
        <button
          type="button"
          aria-pressed={view === "drafts"}
          onClick={() => setView("drafts")}
          className={`rounded-full border px-4 py-2 text-sm font-medium sm:ml-auto ${view === "drafts" ? "border-primary bg-primary text-primary-foreground" : waiting ? "border-orange-300 bg-orange-50 text-orange-900" : "bg-card hover:bg-muted"}`}
        >
          Câu nháp chờ xác nhận ({waiting})
        </button>
      </div>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}

      {view === "drafts" ? (
        <DraftsPanel
          batches={drafts}
          autoSort={fresh}
          onSorted={() => setFresh(null)}
          onChange={refreshDrafts}
        />
      ) : !exams ? (
        !error && <p className="text-muted-foreground">Đang tải…</p>
      ) : !shown.length ? (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          Chưa có đề luyện thi khối {grade}. Bấm “Đưa đề lên” và chọn file Word.
        </p>
      ) : (
        <ul className="grid gap-3">
          {shown.map((e) => (
            <li key={e.id} className="grid gap-3 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold">{e.title}</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {e.counts.mcq} trắc nghiệm, {e.counts.tf} đúng/sai, {e.counts.short} trả lời
                    ngắn · {e.minutes ? `${e.minutes} phút` : "không giới hạn thời gian"} ·{" "}
                    {e.show === "key" ? "nộp xong xem đáp án" : "nộp xong chỉ xem điểm"}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${e.published ? "bg-emerald-100 text-emerald-900" : "bg-muted text-muted-foreground"}`}
                >
                  {e.published ? `Công khai: ${audienceText(e, classes)}` : "Chưa công khai"}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={e.published ? "outline" : "default"}
                  disabled={busy}
                  onClick={() => void toggle(e)}
                >
                  {e.published ? <EyeOff /> : <Eye />}
                  {e.published ? "Ẩn đề" : "Công khai"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDialog({ kind: "settings", exam: e })}
                >
                  <Settings2 />
                  Cài đặt
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDialog({ kind: "questions", exam: e })}
                >
                  <Database />
                  Xem đề, lấy câu vào ngân hàng
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDialog({ kind: "results", exam: e })}
                >
                  <BarChart3 />
                  Kết quả
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive sm:ml-auto"
                  onClick={() => setDialog({ kind: "delete", exam: e })}
                >
                  <Trash2 />
                  Xóa
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {adding && (
        <AddDialog
          userId={userId}
          grade={grade}
          classes={classes}
          onClose={() => setAdding(false)}
          onDone={(m) => {
            setExams((l) => [m, ...(l ?? [])]);
            setGrade(m.grade);
            setView("exams");
            setAdding(false);
          }}
        />
      )}
      {dialog?.kind === "settings" && (
        <Dialog open onOpenChange={(o) => !o && setDialog(null)}>
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
            <DialogTitle>Cài đặt đề</DialogTitle>
            <DialogDescription>{dialog.exam.title}</DialogDescription>
            <SettingsForm
              initial={settingsOf(dialog.exam)}
              classes={classes}
              action="Lưu"
              onSave={async (settings) => {
                put(await change({ data: { id: dialog.exam.id, settings } }));
                setGrade(settings.grade);
                setDialog(null);
              }}
            />
          </DialogContent>
        </Dialog>
      )}
      {dialog?.kind === "questions" && (
        <QuestionsDialog
          userId={userId}
          exam={dialog.exam}
          onClose={() => setDialog(null)}
          onFixed={put}
          onDrafted={(batch) => {
            setDialog(null);
            setFresh(batch);
            void refreshDrafts().then(() => setView("drafts"));
          }}
        />
      )}
      {dialog?.kind === "results" && (
        <ResultsDialog exam={dialog.exam} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "delete" && (
        <Dialog open onOpenChange={(o) => !o && !busy && setDialog(null)}>
          <DialogContent>
            <DialogTitle>Xóa đề luyện thi?</DialogTitle>
            <DialogDescription>
              Xóa “{dialog.exam.title}” cùng tất cả lượt làm của học sinh, không lấy lại được. Câu
              đã lấy vào ngân hàng hoặc đang nháp vẫn còn. Nếu chỉ muốn học sinh không thấy đề nữa,
              thầy cô bấm “Ẩn đề”.
            </DialogDescription>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={busy} onClick={() => setDialog(null)}>
                Hủy
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await remove({ data: { id: dialog.exam.id } });
                    setExams((l) => (l ?? []).filter((e) => e.id !== dialog.exam.id));
                  } catch (e) {
                    setError(message(e));
                  } finally {
                    setBusy(false);
                    setDialog(null);
                  }
                }}
              >
                {busy ? "Đang xóa…" : "Xóa đề"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function AddDialog({
  userId,
  grade,
  classes,
  onClose,
  onDone,
}: {
  userId: string;
  grade: Grade;
  classes: ClassRef[];
  onClose: () => void;
  onDone: (m: PrepMeta) => void;
}) {
  const add = useServerFn(addPrep);
  const [file, setFile] = useState<{ name: string; list: Omit<PrepQuestion, "id">[] } | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
        {!file ? (
          <ImportWord
            userId={userId}
            bankTitle=""
            defaultTopic=""
            mode="exam"
            busy={false}
            onClose={onClose}
            onSave={(list, name) =>
              setFile({ name, list: list.map(({ level, body }) => ({ level, body })) })
            }
          />
        ) : (
          <>
            <DialogTitle>Đưa đề luyện thi lên</DialogTitle>
            <DialogDescription>
              {file.list.length} câu từ file {file.name}.
            </DialogDescription>
            <SettingsForm
              initial={{
                title: file.name.replace(/\.docx$/i, "").slice(0, 150),
                grade,
                minutes: 90,
                show: "key",
                shuffle: true,
                published: true,
                audience: { all: false, classes: [], students: [] },
              }}
              classes={classes}
              action="Đưa đề lên"
              onSave={async (settings) =>
                onDone(await add({ data: { settings, source: file.name, questions: file.list } }))
              }
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function SettingsForm({
  initial,
  classes,
  action,
  onSave,
}: {
  initial: PrepSettings;
  classes: ClassRef[];
  action: string;
  onSave: (s: PrepSettings) => Promise<void>;
}) {
  const [s, setS] = useState(initial);
  const [minutes, setMinutes] = useState(initial.minutes ? String(initial.minutes) : "");
  const [some, setSome] = useState(initial.audience.students.length > 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<PrepSettings>) => setS((x) => ({ ...x, ...patch }));
  const a = s.audience;
  const audience = (patch: Partial<PrepSettings["audience"]>) =>
    set({ audience: { ...a, ...patch } });
  // the classes of this khối first, the rest after them
  const ordered = useMemo(
    () => [
      ...classes.filter((c) => gradeOf(c.name) === s.grade),
      ...classes.filter((c) => gradeOf(c.name) !== s.grade),
    ],
    [classes, s.grade],
  );

  async function save() {
    const settings: PrepSettings = {
      ...s,
      title: s.title.trim(),
      minutes: Math.max(0, Math.min(300, Math.round(Number(minutes)) || 0)),
      audience: a.all
        ? { all: true, classes: [], students: [] }
        : { ...a, students: some ? a.students : [] },
    };
    const problem = settings.title ? audienceProblem(settings) : "Hãy đặt tên đề";
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    try {
      await onSave(settings);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <label className="grid gap-1 text-sm">
        Tên đề
        <Input maxLength={150} value={s.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="grid gap-1 text-sm">
          Khối
          <select
            className="entry-select"
            value={s.grade}
            onChange={(e) => set({ grade: e.target.value as Grade })}
          >
            {GRADES.map((g) => (
              <option key={g} value={g}>
                Khối {g}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Thời gian (phút, bỏ trống = không giới hạn)
          <Input
            className="w-32"
            type="number"
            inputMode="numeric"
            min={0}
            max={300}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          Nộp bài xong
          <select
            className="entry-select"
            value={s.show}
            onChange={(e) => set({ show: e.target.value as PrepSettings["show"] })}
          >
            <option value="key">Xem điểm, đáp án và lời giải</option>
            <option value="score">Chỉ xem điểm và bài mình làm</option>
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={s.shuffle}
          onChange={(e) => set({ shuffle: e.target.checked })}
        />
        Mỗi lần làm đảo thứ tự câu và phương án
      </label>
      <fieldset className="grid gap-3 rounded-lg border p-3">
        <legend className="px-1 text-sm font-semibold">Công khai</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={s.published}
            onChange={(e) => set({ published: e.target.checked })}
          />
          Cho học sinh thấy đề này
        </label>
        {s.published && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={a.all}
                onChange={(e) => audience({ all: e.target.checked })}
              />
              Tất cả học sinh của tôi (mọi lớp, mọi khối)
            </label>
            {!a.all && (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Các lớp">
                  {ordered.map((c) => {
                    const on = a.classes.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          audience({
                            classes: on
                              ? a.classes.filter((x) => x !== c.id)
                              : [...a.classes, c.id],
                          })
                        }
                        className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                  {!classes.length && (
                    <span className="text-sm text-muted-foreground">Chưa có lớp nào.</span>
                  )}
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={some}
                    onChange={(e) => setSome(e.target.checked)}
                  />
                  Chọn riêng từng học sinh
                </label>
                {some && classes.length > 0 && (
                  <StudentPicker
                    classes={ordered}
                    picked={a.students}
                    onChange={(students) => audience({ students })}
                    note={null}
                  />
                )}
              </>
            )}
          </>
        )}
      </fieldset>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      <Button className="justify-self-end" disabled={busy} onClick={() => void save()}>
        {busy ? "Đang lưu…" : action}
      </Button>
    </div>
  );
}

function QuestionsDialog({
  userId,
  exam,
  onClose,
  onFixed,
  onDrafted,
}: {
  userId: string;
  exam: PrepMeta;
  onClose: () => void;
  onFixed: (m: PrepMeta) => void;
  onDrafted: (batch: string) => void;
}) {
  const load = useServerFn(readPrep);
  const fix = useServerFn(fixPrep);
  const draft = useServerFn(makeDrafts);
  const [list, setList] = useState<PrepQuestion[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<PrepQuestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { id: exam.id } })
      .then(setList)
      .catch((e) => setError(message(e)));
  }, [load, exam.id]);
  const all = !!list?.length && picked.size === list.length;
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        <DialogTitle>{exam.title}</DialogTitle>
        <DialogDescription>
          Tích các câu muốn đưa vào ngân hàng đề. Câu được lưu nháp và AI xếp dạng trước, thầy cô
          xác nhận rồi mới vào ngân hàng.
        </DialogDescription>
        {error && <p className="error-note">{error}</p>}
        {!list ? (
          !error && <p className="text-sm text-muted-foreground">Đang tải…</p>
        ) : (
          <>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={all}
                onChange={() => setPicked(all ? new Set() : new Set(list.map((q) => q.id)))}
              />
              Chọn toàn bộ {list.length} câu
            </label>
            <ol className="grid gap-3">
              {list.map((q, i) => (
                <li
                  key={q.id}
                  className={`rounded-xl border p-3 ${picked.has(q.id) ? "border-primary ring-1 ring-primary" : ""}`}
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                    <label className="flex items-center gap-2 text-sm font-semibold">
                      <input
                        type="checkbox"
                        checked={picked.has(q.id)}
                        onChange={(e) => {
                          const next = new Set(picked);
                          if (e.target.checked) next.add(q.id);
                          else next.delete(q.id);
                          setPicked(next);
                        }}
                      />
                      Câu {i + 1}
                    </label>
                    <span className="text-muted-foreground">
                      {KIND_LABEL[q.body.data.kind]} · {LEVEL_LABEL[q.level]}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="ml-auto h-7"
                      onClick={() => setEditing(q)}
                    >
                      <Pencil />
                      Sửa
                    </Button>
                  </div>
                  <QuestionView body={q.body} showAnswer />
                </li>
              ))}
            </ol>
            <div className="sticky -bottom-6 -mb-6 flex items-center justify-end gap-3 border-t bg-background py-3">
              <span className="text-sm text-muted-foreground">Đã chọn {picked.size} câu</span>
              <Button
                disabled={busy || !picked.size}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    const r = await draft({ data: { id: exam.id, questions: [...picked] } });
                    onDrafted(r.id);
                  } catch (e) {
                    setError(message(e));
                    setBusy(false);
                  }
                }}
              >
                <Database />
                {busy ? "Đang lưu…" : "Lưu nháp vào ngân hàng"}
              </Button>
            </div>
          </>
        )}
        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
            <DialogTitle>Sửa câu hỏi</DialogTitle>
            <DialogDescription>
              Lượt làm sau và phần xem lại bài dùng nội dung mới.
            </DialogDescription>
            {error && <p className="error-note">{error}</p>}
            {editing && (
              <QuestionEditor
                userId={userId}
                initial={{ level: editing.level, topic: "", body: editing.body }}
                busy={busy}
                onCancel={() => setEditing(null)}
                onSave={async (e) => {
                  const question = { id: editing.id, level: e.level, body: e.body };
                  setBusy(true);
                  setError("");
                  try {
                    onFixed(await fix({ data: { id: exam.id, question } }));
                    setList((l) => (l ?? []).map((q) => (q.id === question.id ? question : q)));
                    setEditing(null);
                  } catch (err) {
                    setError(message(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            )}
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

function ResultsDialog({ exam, onClose }: { exam: PrepMeta; onClose: () => void }) {
  const load = useServerFn(getPrepResults);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof getPrepResults>> | null>(null);
  const [cls, setCls] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { id: exam.id } })
      .then((l) =>
        setRows(
          [...l].sort(
            (a, b) =>
              a.className.localeCompare(b.className, "vi", { numeric: true }) ||
              compareByGivenName(a.fullName, b.fullName),
          ),
        ),
      )
      .catch((e) => setError(message(e)));
  }, [load, exam.id]);
  const names = [...new Set((rows ?? []).map((r) => r.className))];
  const shown = (rows ?? []).filter((r) => !cls || r.className === cls);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogTitle>Kết quả luyện thi</DialogTitle>
        <DialogDescription>{exam.title}</DialogDescription>
        {error && <p className="error-note">{error}</p>}
        {!rows ? (
          !error && <p className="text-sm text-muted-foreground">Đang tải…</p>
        ) : !rows.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Chưa có em nào nộp bài.</p>
        ) : (
          <>
            {names.length > 1 && (
              <label className="flex items-center gap-2 text-sm">
                Lớp
                <select
                  className="entry-select"
                  value={cls}
                  onChange={(e) => setCls(e.target.value)}
                >
                  <option value="">Tất cả</option>
                  {names.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="p-2">Học sinh</th>
                    <th className="p-2">Lớp</th>
                    <th className="p-2 text-right">Số lần</th>
                    <th className="p-2 text-right">Cao nhất</th>
                    <th className="p-2 text-right">Gần nhất</th>
                    <th className="p-2">Lúc</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.studentId} className="border-b">
                      <td className="p-2 font-medium">{r.fullName}</td>
                      <td className="p-2">{r.className}</td>
                      <td className="p-2 text-right">{r.count}</td>
                      <td className="p-2 text-right font-semibold">{formatPoints(r.best ?? 0)}</td>
                      <td className="p-2 text-right">{formatPoints(r.last ?? 0)}</td>
                      <td className="whitespace-nowrap p-2 text-muted-foreground">
                        {r.lastAt &&
                          new Date(r.lastAt).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
