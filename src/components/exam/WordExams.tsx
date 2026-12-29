// "Đề từ file Word": exams made straight from a teacher's Word file — read, reviewed until every
// question is complete, given points and shuffle options, then assigned like any matrix exam.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Eye, FileText, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  KIND_ORDER,
  drawExam,
  round2,
  formatPoints,
  seededRandom,
  randomSeed,
  withOptionOrder,
  type DrawnExam,
} from "@/lib/exam/matrix";
import { stripMarks } from "@/lib/exam/accounts";
import type { MatrixRow } from "@/lib/exam/matrix-store";
import {
  KIND_LABEL,
  STATEMENT_LETTERS,
  type QuestionBody,
  type QuestionKind,
  type QuestionLevel,
} from "@/lib/exam/questions";
import {
  initialPartTotals,
  parsePoints,
  partTotal,
  pinnedSlots,
  planFromParts,
  planScores,
  planTotal,
  setPartTotal,
  setQuestionPoints,
  setStatementPoints,
  showPoints,
  type PointsPlan,
  type QuestionScore,
} from "@/lib/exam/word-points";
import {
  createExamFromWord,
  fixWordExamQuestion,
  getWordExamQuestions,
  removeWordExam,
} from "@/lib/exam/word-exam.functions";
import type { ImportedForSave } from "./ImportWord";
import { PointsEditor } from "./PointsEditor";
import type { Editing } from "./QuestionEditor";
import { ownPart } from "@/lib/lazy-part";
import {
  MAX_ESSAYS,
  essayPointsFromFile,
  essayQuestionsFrom,
  type WordEssay,
} from "@/lib/exam/word-essay";

const ImportWord = ownPart(
  () => import("./ImportWord"),
  (m) => m.ImportWord,
);
const QuestionEditor = ownPart(
  () => import("./QuestionEditor"),
  (m) => m.QuestionEditor,
);
const QuestionView = ownPart(
  () => import("./ExamMath"),
  (m) => m.QuestionView,
);
const ExamMathText = ownPart(
  () => import("./ExamMath"),
  (m) => m.ExamMath,
);
const MediaView = ownPart(
  () => import("./ExamMath"),
  (m) => m.QuestionMediaView,
);

/** The written questions of a Word exam: shown for the teacher, printed on paper exams. */
function EssayList({ questions }: { questions: WordEssay["questions"] }) {
  return (
    <ol className="grid gap-2">
      {questions.map((q, i) => (
        <li key={i} className="rounded border p-2 text-sm">
          <div className="mb-1 text-xs text-muted-foreground">Tự luận · câu {i + 1}</div>
          <ExamMathText text={q.stem} />
          <MediaView media={q.media} />
          {q.solution.trim() && (
            <details className="mt-1 text-xs">
              <summary className="cursor-pointer text-muted-foreground">Hướng dẫn giải</summary>
              <ExamMathText text={q.solution} />
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

/** Exams listed before "Xem thêm": the page is mostly used for what was given already. */
const FEW = 4;
const plain = (t: string) =>
  stripMarks(t)
    .toLowerCase()
    .replace(/[_\s]+/g, " ");

export function WordExams({
  userId,
  exams,
  onChanged,
  onAssign,
}: {
  userId: string;
  /** matrices with purpose word_exam */
  exams: MatrixRow[];
  onChanged: () => Promise<void> | void;
  onAssign: (matrixId: string) => void;
}) {
  const [step, setStep] = useState<"closed" | "file" | "settings">("closed");
  const [picked, setPicked] = useState<{ questions: ImportedForSave[]; fileName: string } | null>(
    null,
  );
  const [viewing, setViewing] = useState<MatrixRow | null>(null);
  const [deleting, setDeleting] = useState<MatrixRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  const [find, setFind] = useState("");
  const words = plain(find.trim());
  // the newest first: that is the one about to be given
  const newest = useMemo(() => [...exams].reverse(), [exams]);
  const shown = words
    ? newest.filter((m) => plain(`${m.title} ${m.source_file}`).includes(words))
    : newest.slice(0, all ? undefined : FEW);
  const remove = useServerFn(removeWordExam);
  const create = useServerFn(createExamFromWord);

  return (
    <section
      id="de-thi-word"
      className="grid min-w-0 scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border bg-card p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileText size={18} />
          Đề từ file Word
        </h2>
        {!exams.length && (
          <span className="text-sm text-muted-foreground">
            Gửi file Word là có ngay đề để giao, không cần ngân hàng và ma trận.
          </span>
        )}
        <Button className="ml-auto" size="sm" onClick={() => setStep("file")}>
          <Plus />
          Tạo đề
        </Button>
      </div>
      {error && <p className="error-note">{error}</p>}
      {exams.length > FEW && (
        <Input
          type="search"
          className="h-9"
          placeholder={`Tìm trong ${exams.length} đề…`}
          aria-label="Tìm đề"
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
      )}
      {exams.length > 0 && (
        <ul className="divide-y rounded-md border" aria-label="Các đề từ file Word">
          {shown.map((m) => {
            const count = (k: QuestionKind) => m.slots.filter((s) => s.kind === k).length;
            const total = m.slots.reduce((t, s) => t + s.points, 0);
            const kinds = [
              [count("mcq"), "TN"],
              [count("tf"), "Đ/S"],
              [count("short"), "TLN"],
            ]
              .filter(([n]) => n)
              .map(([n, k]) => `${n} ${k}`)
              .join(", ");
            const mixed = [
              m.shuffle_order && "câu",
              m.shuffle_options && "phương án",
              m.shuffle_statements && "ý a–d",
            ].filter(Boolean);
            return (
              <li key={m.id} className="flex items-center gap-1 py-1 pl-3 pr-1 text-sm">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  title={[
                    m.title,
                    m.source_file && `File: ${m.source_file}`,
                    mixed.length > 0 && `Đảo ${mixed.join(", ")}`,
                    "Bấm để xem / sửa",
                  ]
                    .filter(Boolean)
                    .join("\n")}
                  onClick={() => setViewing(m)}
                >
                  <span className="block truncate font-medium">{m.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {m.slots.length} câu ({kinds}) · {round2(total)} điểm
                  </span>
                </button>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => onAssign(m.id)}
                >
                  <Send />
                  Giao
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8 shrink-0 text-muted-foreground"
                  title="Xóa đề"
                  aria-label={`Xóa đề ${m.title}`}
                  onClick={() => setDeleting(m)}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
          {!shown.length && <li className="p-3 text-sm text-muted-foreground">Không có đề này.</li>}
        </ul>
      )}
      {!find.trim() && exams.length > FEW && (
        <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>
          {all ? "Thu gọn" : `Xem thêm ${exams.length - FEW} đề`}
        </Button>
      )}

      <Dialog open={step === "file"} onOpenChange={(o) => !o && setStep("closed")}>
        <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
          {step === "file" && (
            <ImportWord
              mode="exam"
              userId={userId}
              bankTitle=""
              defaultTopic=""
              busy={false}
              onClose={() => setStep("closed")}
              onSave={(questions, fileName) => {
                setPicked({ questions, fileName });
                setStep("settings");
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={step === "settings"} onOpenChange={(o) => !o && !busy && setStep("closed")}>
        <DialogContent className="max-h-[94vh] max-w-3xl overflow-y-auto">
          {step === "settings" && picked && (
            <ExamSettings
              picked={picked}
              busy={busy}
              onBack={() => setStep("file")}
              onCreate={async (v) => {
                setBusy(true);
                try {
                  const r = await create({ data: v });
                  setStep("closed");
                  setPicked(null);
                  await onChanged();
                  onAssign(r.id);
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
          {viewing && <ExamQuestions userId={userId} exam={viewing} onChanged={onChanged} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(o) => !o && !busy && setDeleting(null)}>
        <DialogContent>
          <DialogTitle>Xóa đề “{deleting?.title}”?</DialogTitle>
          <DialogDescription>
            Các câu hỏi của đề cũng bị xóa. Đề đang được dùng ở bài giao thì phải xóa bài giao
            trước.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                if (!deleting) return;
                setBusy(true);
                setError("");
                remove({ data: { id: deleting.id } })
                  .then(async () => {
                    setDeleting(null);
                    await onChanged();
                  })
                  .catch((e) => {
                    setDeleting(null);
                    setError(message(e));
                  })
                  .finally(() => setBusy(false));
              }}
            >
              Xóa
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

interface CreateValues {
  title: string;
  sourceFile: string;
  questions: {
    level: QuestionLevel;
    body: QuestionBody;
    points: number;
    statementPoints: number[] | null;
  }[];
  shuffleOptions: boolean;
  shuffleOrder: boolean;
  shuffleStatements: boolean;
  essay: WordEssay | null;
}

export function ExamSettings({
  picked,
  busy,
  onBack,
  onCreate,
}: {
  picked: { questions: ImportedForSave[]; fileName: string };
  busy: boolean;
  onBack: () => void;
  onCreate: (v: CreateValues) => Promise<void>;
}) {
  // tự luận questions are not answered on screen: they wait with the exam for a paper exam
  const objective = useMemo(() => picked.questions.filter((q) => !q.essay), [picked]);
  const essays = useMemo(() => picked.questions.filter((q) => q.essay), [picked]);
  const kinds = useMemo(() => objective.map((q) => q.body.data.kind), [objective]);
  const [essayPoints, setEssayPoints] = useState(() => essayPointsFromFile(essays));
  const [title, setTitle] = useState(picked.fileName.replace(/\.docx$/i, "").slice(0, 150));
  const kindsUsed = KIND_ORDER.filter((k) => kinds.includes(k));
  const [plan, setPlan] = useState<PointsPlan>(() =>
    planFromParts(kinds, initialPartTotals(kinds)),
  );
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [shuffleOrder, setShuffleOrder] = useState(true);
  const [shuffleStatements, setShuffleStatements] = useState(true);
  const [error, setError] = useState("");
  const total = planTotal(plan);
  const totalProblem =
    total <= 0
      ? "Tổng điểm của đề phải lớn hơn 0"
      : total > 100.000001
        ? "Tổng điểm của đề không quá 100"
        : "";
  const scores = useMemo(() => planScores(plan), [plan]);
  const essayProblem = !essays.length
    ? ""
    : essays.length > MAX_ESSAYS
      ? `Phần tự luận nhiều nhất ${MAX_ESSAYS} câu: hãy bỏ chọn bớt câu tự luận`
      : !(essayPoints >= 0.25 && essayPoints <= 99)
        ? "Điểm phần tự luận từ 0,25 đến 99"
        : "";
  const problem = !objective.length
    ? "Đề cần ít nhất một câu trắc nghiệm, đúng/sai hoặc trả lời ngắn để làm trên máy hay tô phiếu"
    : totalProblem || essayProblem;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        if (problem) return setError(problem);
        onCreate({
          title,
          sourceFile: picked.fileName,
          essay: essays.length
            ? { points: essayPoints, questions: essayQuestionsFrom(essays) }
            : null,
          questions: objective.map((q, i) => ({
            level: q.level,
            body: q.body,
            points: scores[i]!.points,
            statementPoints: scores[i]!.statementPoints,
          })),
          shuffleOptions,
          shuffleOrder,
          shuffleStatements,
        }).catch((err) => setError(message(err)));
      }}
    >
      <DialogTitle>Cài đặt đề</DialogTitle>
      <DialogDescription>
        {picked.questions.length} câu từ file {picked.fileName}
        {essays.length
          ? ` (${objective.length} câu làm trên máy hoặc tô phiếu, ${essays.length} câu tự luận)`
          : ""}
        . Tạo xong, màn hình giao bài mở ra để chọn lớp, giờ và các luật làm bài như mọi bài giao
        khác.
      </DialogDescription>
      <label className="grid gap-1 text-sm">
        Tên đề
        <Input required maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="grid gap-3 rounded-md border p-3 text-sm">
        <p className="text-muted-foreground">
          Nhập tổng điểm từng phần: điểm được chia đều cho các câu (câu đúng/sai chia đều cho 4 ý).
          Muốn khác thì sửa trực tiếp ô điểm của từng câu, từng ý.
        </p>
        <PointsEditor kinds={kinds} plan={plan} onChange={setPlan} />
        {totalProblem ? (
          <p className="text-destructive">{totalProblem}</p>
        ) : (
          <p className="text-green-800">
            Tổng điểm bài (đúng hết): <b>{showPoints(total)}</b> điểm.
          </p>
        )}
      </div>
      {essays.length > 0 && (
        <div className="grid gap-2 rounded-md border p-3 text-sm">
          <span className="font-medium">Phần tự luận ({essays.length} câu)</span>
          <label className="flex flex-wrap items-center gap-2">
            Điểm phần tự luận
            <Input
              className="h-8 w-24"
              inputMode="decimal"
              aria-label="Điểm phần tự luận"
              defaultValue={showPoints(essayPoints)}
              onChange={(e) => setEssayPoints(parsePoints(e.target.value) ?? NaN)}
            />
            <span className="text-muted-foreground">
              (lấy theo điểm ghi trong file, câu không ghi điểm tính 1 điểm)
            </span>
          </label>
          <p className="text-muted-foreground">
            Giao bài <b>thi trên giấy</b>: các câu này in sau phần trắc nghiệm, AI lập đáp án và
            chấm từ ảnh bài viết, thầy cô duyệt rồi mới cộng điểm. Giao bài <b>thi online</b>: học
            sinh chỉ làm phần trắc nghiệm trên máy.
          </p>
          {essayProblem && <p className="text-destructive">{essayProblem}</p>}
          <details>
            <summary className="cursor-pointer text-muted-foreground">Xem các câu tự luận</summary>
            <EssayList questions={essayQuestionsFrom(essays)} />
          </details>
        </div>
      )}
      <div className="grid gap-1 rounded-md border p-3 text-sm">
        <span className="font-medium">Đảo đề cho từng học sinh</span>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={shuffleOrder}
            onChange={(e) => setShuffleOrder(e.target.checked)}
          />
          Đảo thứ tự câu trong từng phần (Phần I, II, III vẫn giữ thứ tự)
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={shuffleOptions}
            onChange={(e) => setShuffleOptions(e.target.checked)}
          />
          Đảo phương án A–D (trắc nghiệm)
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={shuffleStatements}
            onChange={(e) => setShuffleStatements(e.target.checked)}
          />
          Đảo thứ tự 4 ý a–d (đúng/sai)
        </label>
      </div>
      <Preview
        questions={objective}
        scores={scores}
        shuffle={{ shuffleOptions, shuffleOrder, shuffleStatements }}
      />
      {error && <p className="error-note">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          Quay lại duyệt câu
        </Button>
        <Button disabled={busy || !title.trim() || !!problem}>
          {busy ? "Đang tạo đề…" : "Tạo đề và giao bài"}
        </Button>
      </div>
    </form>
  );
}

/** What one student might receive, with the same drawing code the server uses. */
function Preview({
  questions,
  scores,
  shuffle,
}: {
  questions: ImportedForSave[];
  scores: QuestionScore[];
  shuffle: { shuffleOptions: boolean; shuffleOrder: boolean; shuffleStatements: boolean };
}) {
  const [seed, setSeed] = useState<number | null>(null);
  const exam: DrawnExam | null = useMemo(() => {
    if (seed === null) return null;
    const ids = questions.map((_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const slots = pinnedSlots(
      ids[0]!,
      questions.map((q, i) => ({
        id: ids[i]!,
        kind: q.body.data.kind,
        level: q.level,
        position: i,
      })),
      scores,
    );
    const pool = questions.map((q, i) => ({
      id: ids[i]!,
      bankId: ids[0]!,
      kind: q.body.data.kind,
      level: q.level,
      position: i,
    }));
    return drawExam(slots, pool, seededRandom(seed), shuffle);
  }, [seed, questions, scores, shuffle]);
  const index = (id: string) => Number(id.slice(-12));
  return (
    <div className="grid gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => setSeed(randomSeed())}
      >
        <Eye />
        {exam ? "Xem thử đề của một học sinh khác" : "Xem thử đề của một học sinh"}
      </Button>
      {exam && (
        <ol className="grid max-h-[45vh] gap-2 overflow-y-auto rounded-md border p-2">
          {exam.items.map((it, n) => {
            const body = questions[index(it.questionId)]!.body;
            return (
              <li key={it.questionId} className="rounded border p-2">
                <div className="mb-1 text-xs text-muted-foreground">
                  Câu {n + 1} · {KIND_LABEL[it.kind]} · {showPoints(it.points)} điểm
                  {it.statementPoints &&
                    ` (${it.statementPoints.map((p) => showPoints(p)).join(" · ")} theo thứ tự gốc a–d)`}{" "}
                  · mã đề {exam.code}
                </div>
                <QuestionView
                  body={withOptionOrder(body, it.optionOrder, it.statementOrder)}
                  showAnswer
                />
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function ExamQuestions({
  userId,
  exam,
  onChanged,
}: {
  userId: string;
  exam: MatrixRow;
  onChanged: () => Promise<void> | void;
}) {
  const load = useServerFn(getWordExamQuestions);
  const fix = useServerFn(fixWordExamQuestion);
  const [data, setData] = useState<{
    locked: boolean;
    essay: WordEssay | null;
    questions: {
      id: string;
      points: number;
      statementPoints: number[] | null;
      level: QuestionLevel;
      body: QuestionBody | null;
    }[];
  } | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = () =>
    load({ data: { id: exam.id } })
      .then((r) => setData(r as typeof data))
      .catch((e) => setError(message(e)));
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam.id]);
  const current = editing === null ? null : data?.questions[editing];
  return (
    <div className="grid gap-3">
      <DialogTitle>{exam.title}</DialogTitle>
      <DialogDescription>
        {data?.locked
          ? "Đã có học sinh làm đề này nên chỉ xem được, không sửa câu hỏi nữa."
          : "Sửa được từng câu cho đến khi có học sinh bắt đầu làm."}
      </DialogDescription>
      {error && <p className="error-note">{error}</p>}
      {!data ? (
        <p>Đang tải…</p>
      ) : (
        <ol className="grid gap-2">
          {data.questions.map((q, i) => (
            <li key={q.id} className="rounded-md border p-2">
              <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">Câu {i + 1}</span>
                {q.body && KIND_LABEL[q.body.data.kind]} · {round2(q.points)} điểm
                {q.statementPoints
                  ? ` (${q.statementPoints.map((p, j) => `${STATEMENT_LETTERS[j]}) ${showPoints(p)}`).join(", ")})`
                  : q.body?.data.kind === "tf"
                    ? " (tính theo THPT)"
                    : ""}
                {!data.locked && q.body && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="ml-auto h-7"
                    onClick={() => setEditing(i)}
                  >
                    <Pencil />
                    Sửa
                  </Button>
                )}
              </div>
              {q.body ? <QuestionView body={q.body} showAnswer /> : <p>(Câu hỏi đã bị xóa)</p>}
            </li>
          ))}
        </ol>
      )}
      {data?.essay && (
        <div className="grid gap-2">
          <h3 className="font-semibold">
            Phần tự luận: {data.essay.questions.length} câu, {showPoints(data.essay.points)} điểm
          </h3>
          <p className="text-sm text-muted-foreground">
            Dùng khi giao bài thi trên giấy có tự luận: in sau phần trắc nghiệm và để AI lập đáp án.
            Sửa câu tự luận ở mục “Tự luận” của bài đã giao.
          </p>
          <EssayList questions={data.essay.questions} />
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && !busy && setEditing(null)}>
        <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
          {current?.body && (
            <QuestionEditor
              userId={userId}
              initial={{ level: current.level, topic: "", body: current.body }}
              busy={busy}
              onCancel={() => setEditing(null)}
              onSave={(e: Editing) => {
                setBusy(true);
                setError("");
                fix({ data: { id: exam.id, questionId: current.id, level: e.level, body: e.body } })
                  .then(async () => {
                    setEditing(null);
                    await refresh();
                    await onChanged();
                  })
                  .catch((err) => setError(message(err)))
                  .finally(() => setBusy(false));
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
