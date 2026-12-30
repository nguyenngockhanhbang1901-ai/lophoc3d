import { remindExam } from "@/lib/push/push.functions";
import { partText } from "@/lib/exam/openings";
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  BarChart3,
  BellRing,
  Download,
  KeyRound,
  ListChecks,
  Lock,
  PlayCircle,
  Printer,
  ImageDown,
  ScanLine,
  Trophy,
  PenLine,
  Pencil,
  Plus,
  RefreshCw,
  Repeat2,
  Trash2,
  Undo2,
} from "lucide-react";
import { PointsEditor } from "./PointsEditor";
import { NumberInput } from "./NumberInput";
import { BonusTiersEditor, defaultTiers, editableTiers, tiersProblem } from "./BonusTiersEditor";
import { getSlotQuestions, getWordExamEssay } from "@/lib/exam/word-exam.functions";
import type { QuestionBody } from "@/lib/exam/questions";
import { stationTotalSeconds } from "@/lib/exam/station";
import {
  planFromSlots,
  planScores,
  planTotal,
  samePlan,
  showPoints,
  type PointsPlan,
  type QuestionScore,
} from "@/lib/exam/word-points";
import { WordExams } from "./WordExams";
import { StudentPicker, type PickedStudent } from "./StudentPicker";
import { listClassStudents } from "@/lib/exam/classes.functions";
import { deleteHomework, saveCorrection } from "@/lib/homework/homework.functions";
import { AutoMarkTick, useAutoPicks } from "@/components/homework/AutoMarkTick";
import { PenaltyTick, usePenaltyPicks } from "@/components/homework/PenaltyTick";
// the print view and the camera scanner (QR reader) load only when a paper exam needs them
const HomeworkResults = lazy(() =>
  import("@/components/homework/TeacherHomework").then((m) => ({ default: m.HomeworkResults })),
);
const MarkingRoom = lazy(() =>
  import("@/components/marking/MarkingRoom").then((m) => ({ default: m.MarkingRoom })),
);
const PaperPrint = lazy(() => import("./PaperExam").then((m) => ({ default: m.PaperPrint })));
const ScanPhotos = lazy(() => import("./ScanPhotos").then((m) => ({ default: m.ScanPhotos })));
const PaperScanner = lazy(() => import("./PaperExam").then((m) => ({ default: m.PaperScanner })));

/** Per-question statistics open once the whole class has handed in or the assignment closed. */
function analysisReady(a: AssignmentSummary): boolean {
  return (
    a.state === "closed" ||
    (a.studentCount > 0 && a.finishedCount >= a.studentCount && a.startedCount <= a.finishedCount)
  );
}
import type { AttemptDetail } from "@/lib/exam/review.server";
import { paperScanPhoto } from "@/lib/exam/paper.functions";
import {
  paperResult,
  paperSummary,
  type MissedQuestion,
  type ReviewQuestion,
} from "@/lib/exam/review";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { listExamClasses, type ExamClassSummary } from "@/lib/exam/classes.functions";
import {
  assignmentReport,
  assignmentResults,
  setCancelledScore,
  attemptDetail,
  deleteAssignment,
  closeNow,
  grantRetake,
  openNow,
  revokeRetake,
  listAssignments,
  saveAssignment,
  setGradebookLink,
  gradebookTargets,
  type AssignmentSummary,
  type StudentResult,
} from "@/lib/exam/assignments.functions";
import { listMatrices, type MatrixRow } from "@/lib/exam/matrix-store";
import {
  ATTEMPT_LABEL,
  DEFAULT_SETTINGS,
  WINDOW_LABEL,
  tiersText,
  type AssignmentSettings,
  type BonusTier,
  type GradebookMode,
} from "@/lib/exam/assignment";
import { essayStates } from "@/lib/exam/essay.functions";
import { hasEssay, objectiveScale, scaleWith, type EssayState } from "@/lib/exam/essay";
import { essayWords } from "./EssayResult";
import { formatPoints, suggestedScale } from "@/lib/exam/matrix";
import { ownPart } from "@/lib/lazy-part";

// fetched when opened: the page itself stays light
const ReviewQuestionCard = ownPart(
  () => import("./ExamReview"),
  (m) => m.ReviewQuestionCard,
);
const StationEditor = ownPart(
  () => import("./StationEditor"),
  (m) => m.StationEditor,
);
const CorrectionDialog = ownPart(
  () => import("@/components/homework/CorrectionDialog"),
  (m) => m.CorrectionDialog,
);
const ExamRace = ownPart(
  () => import("./ExamRace"),
  (m) => m.ExamRace,
);
const QuestionStats = ownPart(
  () => import("./QuestionStats"),
  (m) => m.QuestionStats,
);
const PaperAnswerFix = ownPart(
  () => import("./PaperAnswerEditor"),
  (m) => m.PaperAnswerFix,
);

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

const TZ = "Asia/Ho_Chi_Minh";

function formatTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** <input type="datetime-local"> value in Việt Nam time, and back (always GMT+7, whatever the computer's zone). */
function toLocalInput(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  return d.toISOString().slice(0, 16);
}
function fromLocalInput(value: string): string {
  return new Date(`${value}:00+07:00`).toISOString();
}

function minutesBetween(a: string, b: string | null): string {
  if (!b) return "—";
  const m = (new Date(b).getTime() - new Date(a).getTime()) / 60_000;
  return `${Math.max(0, Math.round(m * 10) / 10)}`.replace(".", ",");
}

const STATE_CLASS: Record<AssignmentSummary["state"], string> = {
  scheduled: "bg-amber-100 text-amber-900",
  open: "bg-green-100 text-green-900",
  closed: "bg-muted text-muted-foreground",
};

export function ExamAssignments({ userId }: { userId: string }) {
  const list = useServerFn(listAssignments);
  const save = useServerFn(saveAssignment);
  const remove = useServerFn(deleteAssignment);
  const classesFn = useServerFn(listExamClasses);
  const [assignments, setAssignments] = useState<AssignmentSummary[] | null>(null);
  const [classes, setClasses] = useState<ExamClassSummary[]>([]);
  const [matrices, setMatrices] = useState<MatrixRow[]>([]);
  const [editing, setEditing] = useState<AssignmentSummary | "new" | null>(null);
  /** "Giao lại": a new assignment that starts from this one */
  const [again, setAgain] = useState<AssignmentSummary | null>(null);
  /** exam to preselect in a new assignment (after making one from a Word file) */
  const [preset, setPreset] = useState<string | null>(null);
  /** a practice exam made for one class or student (?lop=…&hs=…) */
  const [presetFor, setPresetFor] = useState<PresetFor | null>(null);
  const [results, setResults] = useState<AssignmentSummary | null>(null);
  const [racing, setRacing] = useState<AssignmentSummary | null>(null);
  const [opening, setOpening] = useState<AssignmentSummary | null>(null);
  const [closing, setClosing] = useState<AssignmentSummary | null>(null);
  const [analysing, setAnalysing] = useState<AssignmentSummary | null>(null);
  const remindFn = useServerFn(remindExam);
  const closeNowFn = useServerFn(closeNow);
  const openNowFn = useServerFn(openNow);
  const [deleting, setDeleting] = useState<AssignmentSummary | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState<AssignmentSummary | null>(null);
  /** Thi trên giấy: the print view or the scanner of this assignment */
  const [paper, setPaper] = useState<{
    a: AssignmentSummary;
    mode: "print" | "scan" | "photos";
  } | null>(null);
  const linkFn = useServerFn(setGradebookLink);
  /** "Sửa bài tập": the deadline dialog, or what students sent */
  const [correcting, setCorrecting] = useState<AssignmentSummary | null>(null);
  const [corrections, setCorrections] = useState<AssignmentSummary | null>(null);
  /** the exam whose written part is open */
  const [essayOf, setEssayOf] = useState<string | null>(null);
  const [essays, setEssays] = useState<Record<string, EssayState>>({});
  const essayStatesFn = useServerFn(essayStates);
  const [essayLook, setEssayLook] = useState(0);
  const withEssay = (assignments ?? [])
    .filter((a) => hasEssay(a.settings))
    .map((a) => a.id)
    .join();
  useEffect(() => {
    if (!withEssay || essayOf) return;
    let gone = false;
    essayStatesFn({ data: { ids: withEssay.split(",") } })
      .then((r) => !gone && setEssays(r))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [withEssay, essayOf, essayStatesFn, essayLook]);
  // while the AI marks, the list follows without being opened anew
  const essaysGoOn = Object.values(essays).some((e) => e.going);
  useEffect(() => {
    if (!essaysGoOn || essayOf) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") setEssayLook((n) => n + 1);
    }, 45_000);
    return () => window.clearInterval(t);
  }, [essaysGoOn, essayOf]);
  const correctFn = useServerFn(saveCorrection);
  const correctOff = useServerFn(deleteHomework);
  const picks = useAutoPicks();
  const penalty = usePenaltyPicks();

  const load = useCallback(async () => {
    try {
      const [a, c, m] = await Promise.all([list(), classesFn(), listMatrices()]);
      setAssignments(a.assignments);
      setClasses(c.filter((x) => !x.archived));
      setMatrices(m);
    } catch (e) {
      setAssignments([]);
      setError(message(e));
    }
  }, [list, classesFn]);
  useEffect(() => {
    void load();
    const t = window.setInterval(
      () =>
        void list()
          .then((a) => setAssignments(a.assignments))
          .catch(() => undefined),
      30_000,
    );
    return () => window.clearInterval(t);
  }, [load, list]);

  // "Tạo đề thi" on a matrix lands here with ?taoDe=<matrix>: open a new assignment of it
  const [fromMatrix, setFromMatrix] = useState(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("taoDe"),
  );
  useEffect(() => {
    if (!fromMatrix || assignments === null) return;
    setFromMatrix(null);
    const p = new URLSearchParams(window.location.search);
    const classId = p.get("lop");
    window.history.replaceState(null, "", window.location.pathname);
    if (!matrices.some((m) => m.id === fromMatrix)) return;
    if (!classes.length) {
      setError("Hãy tạo lớp trước (thẻ Lớp và tài khoản) rồi bấm Tạo đề thi ở ma trận.");
      return;
    }
    setPreset(fromMatrix);
    setPresetFor(classId ? { classId, studentId: p.get("hs") } : null);
    setEditing("new");
  }, [fromMatrix, assignments, matrices, classes]);

  // /giao-bai?bai=… opens an exam's results, ?sua=… the corrections students sent
  const [link, setLink] = useState(() => {
    const p = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    return { results: p.get("bai"), corrections: p.get("sua") };
  });
  useEffect(() => {
    if (assignments === null || (!link.results && !link.corrections)) return;
    setLink({ results: null, corrections: null });
    window.history.replaceState(null, "", window.location.pathname);
    const shown = assignments.find((a) => a.id === link.results);
    if (shown) setResults(shown);
    const fixes = assignments.find((a) => a.id === link.corrections && a.correction);
    if (fixes) setCorrections(fixes);
    if (!shown && !fixes) setError("Không tìm thấy bài này, có thể bài đã bị xóa.");
  }, [assignments, link]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  if (assignments === null) return <p className="text-muted-foreground">Đang tải…</p>;
  if (essayOf)
    return (
      <Suspense fallback={<p className="text-muted-foreground">Đang mở…</p>}>
        <MarkingRoom
          key={essayOf}
          id={essayOf}
          exam
          onBack={() => {
            setEssayOf(null);
            void run(load);
          }}
        />
      </Suspense>
    );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={!classes.length || !matrices.length}
          onClick={() => {
            setPreset(null);
            setPresetFor(null);
            setAgain(null);
            setEditing("new");
          }}
        >
          <Plus />
          Giao bài mới
        </Button>
        <Button variant="ghost" onClick={() => run(load)}>
          <RefreshCw />
          Làm mới
        </Button>
        {!classes.length && (
          <span className="text-sm text-muted-foreground">
            Hãy tạo lớp trước (thẻ Lớp và tài khoản).
          </span>
        )}
        {classes.length > 0 && !matrices.length && (
          <span className="text-sm text-muted-foreground">
            Hãy tạo ma trận đề (thẻ Ma trận đề) hoặc tạo đề từ file Word bên dưới.
          </span>
        )}
      </div>
      {(error || picks.error) && (
        <p className="error-note" role="alert">
          {error || picks.error}
        </p>
      )}
      {notice && (
        <p className="rounded-md border border-green-300 bg-green-50 p-2 text-sm text-green-900">
          {notice}
        </p>
      )}
      <WordExams
        userId={userId}
        exams={matrices.filter((m) => m.purpose === "word_exam")}
        onChanged={load}
        onAssign={(id) => {
          if (!classes.length) {
            setError("Hãy tạo lớp trước (thẻ Lớp và tài khoản) rồi bấm Giao bài ở đề này.");
            return;
          }
          setPreset(id);
          setPresetFor(null);
          setAgain(null);
          setEditing("new");
        }}
      />
      {assignments.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          Chưa giao bài nào.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="p-2">Bài</th>
                <th className="p-2">Lớp</th>
                <th className="p-2">Mở</th>
                <th className="p-2">Đóng</th>
                <th className="p-2 whitespace-nowrap">Thời lượng</th>
                <th className="p-2 whitespace-nowrap">Trạng thái</th>
                <th className="p-2 whitespace-nowrap">Học sinh</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {assignments.map((a) => (
                <tr key={a.id} className="border-b last:border-0">
                  <td className="min-w-[11rem] p-2 font-medium [overflow-wrap:anywhere]">
                    {a.title}
                    <div className="text-xs font-normal text-muted-foreground">
                      {a.settings.paper
                        ? `${a.questionCount} câu · thi trên giấy${a.settings.essay ? " · có tự luận" : ""}`
                        : `${a.questionCount} câu · ${a.maxAttempts} lần làm`}
                    </div>
                    <label
                      className="mt-1 flex w-fit cursor-pointer flex-wrap items-center gap-x-1.5 text-xs font-normal"
                      title="Điểm của học sinh tự động cập nhật vào sổ điểm cá nhân, đúng tên, đúng lớp"
                    >
                      <input
                        type="checkbox"
                        checked={!!a.settings.gradebook || !!a.settings.bonus}
                        disabled={busy}
                        onChange={(e) => {
                          if (e.target.checked) setLinking(a);
                          else
                            void run(async () => {
                              await linkFn({ data: { id: a.id, target: null } });
                              setNotice(
                                a.settings.bonus
                                  ? `Đã tắt lấy điểm bài “${a.title}”. Điểm cộng/trừ của bài này đã được gỡ khỏi sổ.`
                                  : `Đã tắt lấy điểm bài “${a.title}”. Điểm đã ghi trong sổ vẫn giữ nguyên.`,
                              );
                              await load();
                            });
                        }}
                      />
                      Lấy điểm vào sổ điểm
                      {(a.settings.gradebook || a.settings.bonus) && (
                        <GradebookTargetLabel assignment={a} />
                      )}
                    </label>
                    {a.settings.bonus && (
                      <button
                        type="button"
                        className="text-xs font-normal text-primary underline"
                        disabled={busy}
                        onClick={() => setLinking(a)}
                      >
                        Sửa mức cộng/trừ
                      </button>
                    )}
                    <label
                      className="mt-1 flex w-fit cursor-pointer items-center gap-x-1.5 text-xs font-normal"
                      title="Học sinh làm lại những câu mình sai ra vở rồi chụp ảnh gửi lên"
                    >
                      <input
                        type="checkbox"
                        checked={!!a.correction}
                        disabled={busy}
                        onChange={() => {
                          if (!a.correction) {
                            setError("");
                            setCorrecting(a);
                          } else if (
                            window.confirm(
                              `Tắt sửa bài tập của “${a.title}”?${a.correction.sent ? ` Ảnh bài sửa của ${a.correction.sent} em và điểm, nhận xét phần sửa bài sẽ bị xóa, không khôi phục được.` : ""} Bài thi và điểm thi giữ nguyên.`,
                            )
                          )
                            void run(async () => {
                              await correctOff({ data: { id: a.id } });
                              setNotice(`Đã tắt sửa bài tập của “${a.title}”.`);
                              await load();
                            });
                        }}
                      />
                      Sửa bài tập
                    </label>
                    {a.correction && (
                      <div className="flex flex-wrap items-center gap-x-2 text-xs font-normal">
                        <span className="text-muted-foreground">
                          hạn {formatTime(a.correction.closesAt)},{" "}
                          {a.correction.keyNow ? "đang hiện đáp án" : "không hiện đáp án khi sửa"}
                        </span>
                        <button
                          type="button"
                          className="text-primary underline"
                          onClick={() => setCorrections(a)}
                        >
                          Xem bài sửa ({a.correction.sent} em đã gửi)
                        </button>
                        <button
                          type="button"
                          className="text-primary underline"
                          disabled={busy}
                          onClick={() => {
                            setError("");
                            setCorrecting(a);
                          }}
                        >
                          Đổi hạn, đáp án
                        </button>
                      </div>
                    )}
                    {a.correction && <AutoMarkTick id={a.id} picks={picks} />}
                    {a.correction && (
                      <PenaltyTick id={a.id} picks={penalty} onOpen={() => setCorrections(a)} />
                    )}
                  </td>
                  <td className="p-2">
                    {a.className}
                    {a.settings.students && (
                      <span className="ml-1 whitespace-nowrap rounded bg-blue-50 px-1.5 text-xs text-blue-800">
                        {a.settings.students.length} HS chọn riêng
                      </span>
                    )}
                  </td>
                  <td className="p-2">{formatTime(a.opensAt)}</td>
                  <td className="p-2">{formatTime(a.closesAt)}</td>
                  <td className="p-2 whitespace-nowrap">{a.durationMinutes} phút</td>
                  <td className="p-2 whitespace-nowrap">
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-semibold ${STATE_CLASS[a.state]}`}
                    >
                      {WINDOW_LABEL[a.state]}
                    </span>
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    <div className="font-medium">
                      Đã nộp {a.finishedCount}/{a.studentCount} em
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {[
                        a.workingCount > 0 && `${a.workingCount} em đang làm`,
                        a.startedCount - a.finishedCount - a.workingCount > 0 &&
                          `${a.startedCount - a.finishedCount - a.workingCount} em bị hủy bài`,
                        a.studentCount > a.startedCount &&
                          a.state !== "scheduled" &&
                          `${a.studentCount - a.startedCount} em chưa vào làm`,
                      ]
                        .filter(Boolean)
                        .map((t) => (
                          <div key={String(t)}>{t}</div>
                        ))}
                      {a.settings.essay && (
                        <EssayLine state={essays[a.id]} students={a.studentCount} />
                      )}
                    </div>
                  </td>
                  <td className="p-2">
                    <div className="flex w-[15rem] flex-wrap justify-end gap-1">
                      {a.state === "scheduled" && (
                        <Button
                          size="sm"

                          title="Mở bài cho cả lớp ngay bây giờ; giờ đóng giữ nguyên"
                          onClick={() => setOpening(a)}
                        >
                          <PlayCircle />
                          Giao bài ngay
                        </Button>
                      )}
                      {a.settings.paper && (
                        <>
                          <Button
                            size="sm"

                            title="Bốc đề riêng cho từng học sinh và in (hoặc lưu PDF), mỗi đề có phiếu tô đáp án"
                            onClick={() => setPaper({ a, mode: "print" })}
                          >
                            <Printer />
                            In đề
                          </Button>
                          <Button
                            size="sm"

                            title="Quét phiếu tô đáp án bằng camera điện thoại để chấm"
                            onClick={() => setPaper({ a, mode: "scan" })}
                          >
                            <ScanLine />
                            Quét bài
                          </Button>
                          {a.settings.essay && (
                            <Button
                              size="sm"
                              title="Đề, đáp án, bài viết tay của từng em; duyệt bài AI chấm"
                              onClick={() => setEssayOf(a.id)}
                            >
                              <PenLine />
                              Tự luận
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"

                            title="Tải ảnh các phiếu đã quét về máy, rồi xóa ảnh khỏi máy chủ (không xóa bài làm)"
                            onClick={() => setPaper({ a, mode: "photos" })}
                          >
                            <ImageDown />
                            Ảnh phiếu
                          </Button>
                        </>
                      )}
                      <Button size="sm" variant="outline" onClick={() => setResults(a)}>
                        <BarChart3 />
                        Kết quả
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"

                        title="Bảng xếp hạng trực tiếp (chỉ giáo viên thấy)"
                        onClick={() => setRacing(a)}
                      >
                        <Trophy />
                        Xếp hạng
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"

                        disabled={!analysisReady(a)}
                        title={
                          analysisReady(a)
                            ? "Xem từng câu: số em trả lời, tỉ lệ đúng/sai, em nào đúng, em nào sai"
                            : "Mở được khi cả lớp đã nộp bài hoặc khi bài đã đóng"
                        }
                        onClick={() => setAnalysing(a)}
                      >
                        <ListChecks />
                        Thống kê từng câu
                      </Button>
                      {a.state === "open" && !a.settings.paper && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          title="Gửi thông báo tới điện thoại các em chưa vào làm"
                          onClick={() =>
                            run(async () => {
                              const r = await remindFn({ data: { assignmentId: a.id } });
                              setNotice(
                                !r.students
                                  ? "Tất cả các em đã vào làm bài."
                                  : `${r.students} em chưa làm bài, đã gửi tới điện thoại của ${r.reached} em${r.withPhone < r.students ? ` (${r.students - r.withPhone} em chưa bật thông báo)` : ""}.`,
                              );
                            })
                          }
                        >
                          <BellRing />
                          Nhắc em chưa làm
                        </Button>
                      )}
                      {a.state === "open" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          title="Đóng bài ngay; bài đang làm dở được thu và chấm"
                          onClick={() => setClosing(a)}
                        >
                          <Lock />
                          Đóng bài
                        </Button>
                      )}
                      {a.matrixId && matrices.some((m) => m.id === a.matrixId) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Giao lại đề này cho lớp khác, giữ nguyên cài đặt và thang điểm"
                          onClick={() => {
                            setAgain(a);
                            setEditing("new");
                          }}
                        >
                          <Repeat2 />
                          Giao lại
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" title="Sửa" onClick={() => setEditing(a)}>
                        <Pencil />
                      </Button>
                      <Button size="sm" variant="ghost" title="Xóa" onClick={() => setDeleting(a)}>
                        <Trash2 />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={linking !== null} onOpenChange={(o) => !o && !busy && setLinking(null)}>
        <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
          {linking && (
            <GradebookLinkForm
              assignment={linking}
              busy={busy}
              outerError={error}
              onCancel={() => setLinking(null)}
              onLink={(target, bonus) =>
                run(async () => {
                  const r = await linkFn({
                    data: { id: linking.id, target, ...(bonus ? { bonus } : {}) },
                  });
                  setNotice(
                    bonus
                      ? `Đã bật cộng/trừ điểm theo bài “${linking.title}”: ${tiersText(bonus.tiers, linking.settings.scale)}. Đã tính cho ${r.written} em có điểm; bài nộp sau và mỗi lần chấm lại sẽ tự cập nhật.${r.withdrawn.cells ? ` Đã gỡ ${r.withdrawn.cells} điểm của bài này khỏi cột ${r.withdrawn.columns.join(", ")} để không tính hai lần.` : ""}`
                      : `Đã bật lấy điểm bài “${linking.title}” vào cột ${r.column ?? ""}${r.addedColumn ? " (cột mới vừa thêm vào sổ)" : ""}: ghi ${r.written} điểm. Bài nộp sau và mỗi lần chấm lại sẽ tự cập nhật.`,
                  );
                  setLinking(null);
                  await load();
                })
              }
            />
          )}
        </DialogContent>
      </Dialog>

      {correcting && (
        <CorrectionDialog
          assignment={correcting}
          busy={busy}
          error={error}
          onClose={() => setCorrecting(null)}
          onSave={(v) =>
            void run(async () => {
              const { penalty: penaltyOn, ...rest } = v;
              await correctFn({ data: { assignmentId: correcting.id, ...rest } });
              // turned on now: "Tự trừ điểm không làm bài" as the teacher left the tick
              if (!correcting.correction && penaltyOn) await penalty.set(correcting.id, true);
              setNotice(
                `Đã ${correcting.correction ? "lưu" : "bật"} sửa bài tập của “${correcting.title}”, hạn nộp ${formatTime(v.closesAt)}.`,
              );
              setCorrecting(null);
              await load();
            })
          }
        />
      )}

      <Suspense fallback={null}>
        {corrections?.correction && (
          <HomeworkResults
            homework={{
              id: corrections.id,
              title: `Sửa bài: ${corrections.title}`,
              className: corrections.className,
              closesAt: corrections.correction.closesAt,
              questions: [],
              correction: true,
            }}
            onClose={() => {
              setCorrections(null);
              picks.reload();
              penalty.reload();
              void load();
            }}
          />
        )}
        {paper?.mode === "print" && (
          <PaperPrint assignmentId={paper.a.id} onClose={() => setPaper(null)} />
        )}
        {paper?.mode === "photos" && (
          <ScanPhotos
            assignmentId={paper.a.id}
            title={paper.a.title}
            onClose={() => setPaper(null)}
          />
        )}
        {paper?.mode === "scan" && (
          <PaperScanner
            assignmentId={paper.a.id}
            onClose={() => {
              setPaper(null);
              void load();
            }}
          />
        )}
      </Suspense>

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => {
          if (o || busy) return;
          setEditing(null);
          setAgain(null);
        }}
      >
        <DialogContent className="max-h-[94vh] max-w-2xl overflow-y-auto">
          {editing && (
            <AssignmentForm
              initial={editing === "new" ? null : editing}
              again={editing === "new" ? again : null}
              givenTo={assignments
                .filter((a) => again?.matrixId && a.matrixId === again.matrixId)
                .map((a) => a.classId)}
              preset={editing === "new" ? preset : null}
              presetFor={editing === "new" && !again ? presetFor : null}
              classes={classes}
              matrices={matrices}
              busy={busy}
              error={error}
              onSubmit={(v) =>
                run(async () => {
                  const { groups, ...values } = v;
                  const targets = groups ?? [{ classId: v.classId, students: null }];
                  let regraded = 0;
                  // a pick across classes: the same exam given once per class, each to its own
                  // students, so scores go to each student's own class and gradebook
                  for (const t of editing === "new" ? targets : targets.slice(0, 1)) {
                    const r = await save({
                      data: {
                        ...values,
                        classId: t.classId,
                        settings: { ...values.settings, students: t.students },
                        ...(editing !== "new" ? { id: editing.id } : {}),
                      },
                    });
                    if ("regraded" in r && r.regraded) regraded += r.regraded;
                  }
                  setNotice(
                    regraded
                      ? `Đã lưu và chấm lại ${regraded} bài làm theo cách tính điểm mới.`
                      : targets.length > 1 && editing === "new"
                        ? `Đã giao ${targets.length} bài (mỗi lớp một bài) cho ${targets.reduce((n, t) => n + (t.students?.length ?? 0), 0)} học sinh đã chọn.`
                        : "",
                  );
                  setEditing(null);
                  setAgain(null);
                  await load();
                })
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={racing !== null} onOpenChange={(o) => !o && setRacing(null)}>
        <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
          <DialogTitle className="sr-only">Bảng xếp hạng trực tiếp</DialogTitle>
          <DialogDescription className="sr-only">
            Mười lăm học sinh đứng đầu, cập nhật mỗi 3 giây
          </DialogDescription>
          {racing && <ExamRace assignmentId={racing.id} title={racing.title} />}
        </DialogContent>
      </Dialog>

      <Dialog open={analysing !== null} onOpenChange={(o) => !o && setAnalysing(null)}>
        <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
          <DialogTitle>Thống kê từng câu · {analysing?.title}</DialogTitle>
          <DialogDescription>
            Lớp {analysing?.className}. Bấm vào một câu để xem đề, đáp án và em nào đúng, em nào
            sai.
          </DialogDescription>
          {analysing && <QuestionStats assignmentId={analysing.id} />}
        </DialogContent>
      </Dialog>

      <Dialog open={closing !== null} onOpenChange={(o) => !o && !busy && setClosing(null)}>
        <DialogContent>
          <DialogTitle>Đóng bài “{closing?.title}” ngay?</DialogTitle>
          <DialogDescription>
            Học sinh không vào làm được nữa. Em nào đang làm dở sẽ bị thu bài ngay và chấm theo các
            câu đã trả lời. Sau đó vẫn cấp quyền thi lại cho từng em được.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setClosing(null)}>
              Không đóng
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (!closing) return;
                  await closeNowFn({ data: { assignmentId: closing.id } });
                  const done = closing;
                  setClosing(null);
                  await load();
                  setAnalysing(done);
                })
              }
            >
              <Lock />
              Đóng bài
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={opening !== null} onOpenChange={(o) => !o && !busy && setOpening(null)}>
        <DialogContent>
          <DialogTitle>Giao bài “{opening?.title}” ngay?</DialogTitle>
          <DialogDescription>
            Bài đang hẹn mở lúc {opening ? formatTime(opening.opensAt) : ""}. Bấm Giao bài ngay thì
            cả lớp {opening?.className} vào làm được từ bây giờ; giờ đóng vẫn là{" "}
            {opening ? formatTime(opening.closesAt) : ""}. Mỗi em vẫn có đủ{" "}
            {opening?.durationMinutes} phút tính từ lúc em bắt đầu làm. Không bấm gì thì bài tự mở
            đúng giờ hẹn.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpening(null)}>
              Để đúng giờ hẹn
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (!opening) return;
                  await openNowFn({ data: { assignmentId: opening.id } });
                  setOpening(null);
                  await load();
                })
              }
            >
              <PlayCircle />
              Giao bài ngay
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={results !== null} onOpenChange={(o) => !o && setResults(null)}>
        <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
          {results && <Results assignment={results} />}
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && !busy && setDeleting(null)}>
        <DialogContent>
          <DialogTitle>Xóa bài giao “{deleting?.title}”?</DialogTitle>
          <DialogDescription>
            {deleting?.startedCount
              ? `Đã có ${deleting.startedCount} học sinh làm bài; toàn bộ bài làm và điểm của bài này sẽ bị xóa.`
              : "Học sinh sẽ không còn thấy bài này."}
            {deleting?.settings.bonus &&
              " Điểm cộng/trừ mà bài này cho học sinh cũng bị gỡ khỏi sổ điểm."}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (deleting) await remove({ data: { id: deleting.id } });
                  setDeleting(null);
                  await load();
                })
              }
            >
              Xóa
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface FormValues {
  /** new points per question (only when changed on an assignment already given) */
  slotPoints?: QuestionScore[];
  classId: string;
  matrixId: string;
  title: string;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  maxAttempts: number;
  settings: AssignmentSettings;
  /** "Giao cho một số học sinh": one assignment per class, each with its own students */
  groups?: { classId: string; students: string[] }[];
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <span className="flex items-center gap-1">
        <NumberInput
          className="w-24"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={onChange}
        />
        {suffix && <span className="text-muted-foreground">{suffix}</span>}
      </span>
    </label>
  );
}

/** Settings that carry over to another class: not who gets it, nor what is tied to one class. */
function settingsAgain(s: AssignmentSettings): AssignmentSettings {
  return {
    ...s,
    students: null,
    gradebook: null,
    bonus: null,
    cancelledScore: { ...s.cancelledScore, picks: {} },
  };
}

interface PresetFor {
  classId: string;
  studentId: string | null;
}

function AssignmentForm({
  initial,
  again,
  givenTo,
  preset,
  presetFor,
  classes,
  matrices,
  busy,
  error,
  onSubmit,
}: {
  initial: AssignmentSummary | null;
  /** "Giao lại": copy this assignment's settings into a new one */
  again: AssignmentSummary | null;
  /** classes that already had it: the first other class is proposed */
  givenTo: string[];
  preset: string | null;
  presetFor: PresetFor | null;
  classes: ExamClassSummary[];
  matrices: MatrixRow[];
  busy: boolean;
  error: string;
  onSubmit: (v: FormValues) => void;
}) {
  const now = Date.now();
  const roundedNow = new Date(Math.ceil(now / 300_000) * 300_000).toISOString();
  const first = matrices.find((m) => m.id === (again?.matrixId ?? preset)) ?? matrices[0];
  const [v, setV] = useState<FormValues>(() => ({
    classId:
      initial?.classId ??
      (again ? classes.find((c) => !givenTo.includes(c.id))?.id : undefined) ??
      classes.find((c) => c.id === presetFor?.classId)?.id ??
      classes[0]?.id ??
      "",
    matrixId: initial?.matrixId ?? first?.id ?? "",
    title: initial?.title ?? again?.title ?? first?.title ?? "",
    opensAt: initial?.opensAt ?? roundedNow,
    closesAt:
      initial?.closesAt ?? new Date(new Date(roundedNow).getTime() + 60 * 60_000).toISOString(),
    durationMinutes: initial?.durationMinutes ?? again?.durationMinutes ?? 15,
    maxAttempts: initial?.maxAttempts ?? again?.maxAttempts ?? 1,
    // a new assignment's scale starts at the exam's own total (10 unless the teacher chose another)
    settings:
      initial?.settings ??
      (again
        ? settingsAgain(again.settings)
        : {
            ...DEFAULT_SETTINGS,
            // the whole paper goes to the device first, unless the teacher turns it off
            offline: true,
            scale: first ? suggestedScale(first.slots) : DEFAULT_SETTINGS.scale,
          }),
  }));
  const set = (patch: Partial<FormValues>) => setV((x) => ({ ...x, ...patch }));
  // who gets it: the whole class, or students picked from one class or several
  const [target, setTarget] = useState<"class" | "students">(
    initial?.settings.students || presetFor?.studentId ? "students" : "class",
  );
  const [picked, setPicked] = useState<PickedStudent[]>([]);
  // the class list may arrive after the form opened
  useEffect(() => {
    if (!v.classId && classes[0]) set({ classId: classes[0].id });
  }, [classes, v.classId]);
  const [pickError, setPickError] = useState("");
  const loadStudents = useServerFn(listClassStudents);
  useEffect(() => {
    const ids = initial?.settings.students ?? (presetFor?.studentId ? [presetFor.studentId] : null);
    const from = initial?.classId ?? presetFor?.classId;
    if (!ids || !from) return;
    const cls = classes.find((c) => c.id === from);
    loadStudents({ data: { classId: from } })
      .then((rows) =>
        setPicked(
          rows
            .filter((r) => ids.includes(r.id))
            .map((r) => ({
              id: r.id,
              fullName: r.fullName,
              classId: from,
              className: cls?.name ?? "",
            })),
        ),
      )
      .catch(() => undefined);
  }, [initial, presetFor, classes, loadStudents]);
  const setS = (patch: Partial<AssignmentSettings>) =>
    setV((x) => ({ ...x, settings: { ...x.settings, ...patch } }));
  const locked = initial?.locked ?? false;
  const s = v.settings;
  // points of the exam: as given (editable even after papers were handed in, which are then
  // graded again), or for a new assignment the chosen matrix's own points
  const sourceSlots = useMemo(
    () =>
      initial && v.matrixId === initial.matrixId
        ? initial.slots
        : (matrices.find((m) => m.id === v.matrixId)?.slots ?? []),
    [initial, v.matrixId, matrices],
  );
  const kinds = useMemo(() => sourceSlots.map((x) => x.kind), [sourceSlots]);
  // the question behind each position, shown where the teacher sets each question's time
  const loadSlotQuestions = useServerFn(getSlotQuestions);
  const [slotBodies, setSlotBodies] = useState<{ id: string; bodies: (QuestionBody | null)[] }>();
  useEffect(() => {
    if (!s.station.enabled || !v.matrixId || slotBodies?.id === v.matrixId) return;
    let live = true;
    loadSlotQuestions({ data: { matrixId: v.matrixId } })
      .then((rows) => live && setSlotBodies({ id: v.matrixId, bodies: rows.map((r) => r.body) }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [s.station.enabled, v.matrixId, slotBodies?.id, loadSlotQuestions]);
  const givenPlan = useMemo(() => planFromSlots(sourceSlots), [sourceSlots]);
  const [plan, setPlan] = useState<PointsPlan>(givenPlan);
  // a Word exam may carry tự luận questions: they become the written part of a paper exam
  const loadWordEssay = useServerFn(getWordExamEssay);
  const isWordExam = matrices.find((m) => m.id === v.matrixId)?.purpose === "word_exam";
  const [wordEssay, setWordEssay] = useState<{
    id: string;
    info: { points: number; count: number } | null;
  }>();
  useEffect(() => {
    if (!isWordExam || wordEssay?.id === v.matrixId) return;
    let live = true;
    loadWordEssay({ data: { matrixId: v.matrixId } })
      .then((info) => live && setWordEssay({ id: v.matrixId, info }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [isWordExam, v.matrixId, wordEssay?.id, loadWordEssay]);
  const fileEssay = isWordExam && wordEssay?.id === v.matrixId ? wordEssay.info : null;
  const presetEssay = useRef<string | null>(null);
  useEffect(() => {
    // given again: the points it had, as long as the exam still has the same questions
    const same =
      again &&
      v.matrixId === again.matrixId &&
      again.slots.length === sourceSlots.length &&
      again.slots.every((x, i) => x.kind === sourceSlots[i]!.kind);
    setPlan(same ? planFromSlots(again.slots) : givenPlan);
  }, [givenPlan, again, v.matrixId, sourceSlots]);
  const pointsEditable = kinds.length > 0;
  const pointsChanged = pointsEditable && !samePlan(plan, givenPlan);
  const planSum = planTotal(plan);
  // "chạy trạm": the length of the exam is the sum of the questions' times
  const stationMinutes = s.station.enabled
    ? Math.min(
        300,
        Math.max(
          1,
          Math.ceil(
            stationTotalSeconds(
              s.station,
              kinds.map((kind) => ({ kind })),
            ) / 60,
          ),
        ),
      )
    : null;
  useEffect(() => {
    if (stationMinutes !== null && !locked && stationMinutes !== v.durationMinutes)
      set({ durationMinutes: stationMinutes });
  }, [stationMinutes, locked, v.durationMinutes]);
  // a new assignment of a Word exam with tự luận starts as a paper exam with that written part
  // (the teacher may still pick "online": then only the questions answered on screen are given)
  useEffect(() => {
    if (initial || again || !fileEssay || presetEssay.current === v.matrixId) return;
    presetEssay.current = v.matrixId;
    setS({
      paper: true,
      essay: { points: fileEssay.points },
      scale: scaleWith(planSum || suggestedScale(sourceSlots), fileEssay.points),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, again, fileEssay, v.matrixId]);
  return (
    <>
      <DialogTitle>
        {initial ? "Sửa bài giao" : again ? "Giao lại đề này" : "Giao bài mới"}
      </DialogTitle>
      <DialogDescription>
        Mọi mốc giờ tính theo giờ Việt Nam (GMT+7) trên máy chủ. Mỗi học sinh nhận một đề rút ngẫu
        nhiên theo ma trận, hoặc với đề từ file Word: cùng các câu nhưng thứ tự đảo riêng.
      </DialogDescription>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const base = pointsChanged ? { ...v, slotPoints: planScores(plan) } : v;
          if (target === "class")
            return onSubmit({ ...base, settings: { ...base.settings, students: null } });
          // editing keeps the assignment's own class; a new one makes one assignment per class
          const mine = initial ? picked.filter((p) => p.classId === v.classId) : picked;
          if (!mine.length) return setPickError("Hãy chọn ít nhất một học sinh.");
          setPickError("");
          const groups = [...new Set(mine.map((p) => p.classId))].map((classId) => ({
            classId,
            students: mine.filter((p) => p.classId === classId).map((p) => p.id),
          }));
          onSubmit({ ...base, classId: groups[0]!.classId, groups });
        }}
      >
        <label className="grid gap-1 text-sm">
          Hình thức
          <select
            className="entry-select"
            disabled={locked}
            aria-label="Hình thức"
            value={s.paper ? "paper" : "online"}
            onChange={(e) =>
              setS(
                e.target.value === "paper"
                  ? { paper: true }
                  : {
                      paper: false,
                      essay: null,
                      // the written part's points leave the scale with it
                      ...(s.essay ? { scale: planSum || suggestedScale(sourceSlots) } : {}),
                    },
              )
            }
          >
            <option value="online">Thi online trên máy</option>
            <option value="paper">
              Thi trên giấy (in đề riêng từng em, quét phiếu tô bằng điện thoại)
            </option>
          </select>
        </label>
        {fileEssay && !s.paper && (
          <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">
            Đề này có {fileEssay.count} câu tự luận ({showPoints(fileEssay.points)} điểm). Thi
            online học sinh chỉ làm phần trắc nghiệm trên máy; chọn “Thi trên giấy” để có cả phần tự
            luận.
          </p>
        )}
        {s.paper && (
          <p className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-900">
            Học sinh không thấy bài này trên máy. Sau khi lưu, bấm “In đề” để bốc đề riêng cho từng
            em và in (mỗi đề có phiếu tô ở đầu trang), rồi “Quét bài” để chấm bằng camera. Quét xong
            bài làm mới hiện trong trang của học sinh. Các mục chống gian lận online không áp dụng.
          </p>
        )}
        {s.paper && (
          <fieldset className="grid gap-2 rounded-md border p-3 text-sm">
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                className="size-4"
                checked={!!s.essay}
                onChange={(e) => {
                  const essay = e.target.checked ? { points: fileEssay?.points ?? 3 } : null;
                  setS({
                    essay,
                    scale: scaleWith(planSum || suggestedScale(sourceSlots), essay?.points ?? null),
                  });
                }}
              />
              Có thêm phần tự luận
            </label>
            {s.essay && (
              <>
                <div className="flex flex-wrap items-end gap-4">
                  <NumberField
                    label="Điểm tự luận"
                    value={s.essay.points}
                    min={0.25}
                    max={99}
                    step={0.25}
                    onChange={(points) =>
                      setS({
                        essay: { points },
                        scale: scaleWith(planSum || suggestedScale(sourceSlots), points),
                      })
                    }
                  />
                  <p className="pb-2">
                    Trắc nghiệm <b>{showPoints(objectiveScale(s))}</b> + tự luận{" "}
                    <b>{showPoints(s.essay.points)}</b> = thang điểm <b>{showPoints(s.scale)}</b>
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {fileEssay
                    ? `${fileEssay.count} câu tự luận lấy sẵn từ file Word, in sau phần trắc nghiệm. Phiếu tô quét như cũ. Sau khi lưu, bấm “Tự luận” ở bài này để xem lại đề, lập đáp án`
                    : "Phiếu tô quét như cũ. Sau khi lưu, bấm “Tự luận” ở bài này để nhập đề, lập đáp án"}{" "}
                  và chụp bài viết của từng em. Xem ảnh đã đúng chiều rồi bấm Bắt đầu chấm thì AI
                  mới chấm, thầy cô duyệt thì điểm mới cộng vào bài thi. Khi chưa duyệt, bài thi
                  chưa có điểm.
                </p>
              </>
            )}
          </fieldset>
        )}
        <label className="grid gap-1 text-sm">
          Giao cho
          <select
            className="entry-select"
            aria-label="Giao cho"
            value={target}
            onChange={(e) => setTarget(e.target.value as "class" | "students")}
          >
            <option value="class">Cả lớp</option>
            <option value="students">Một số học sinh do tôi chọn (có thể chọn ở nhiều lớp)</option>
          </select>
        </label>
        {target === "students" && (
          <>
            <StudentPicker
              classes={classes}
              onlyClass={initial ? v.classId : undefined}
              picked={initial ? picked.filter((p) => p.classId === v.classId) : picked}
              onChange={setPicked}
            />
            {pickError && <p className="text-sm text-destructive">{pickError}</p>}
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label
            className={`grid gap-1 text-sm ${target === "students" && !initial ? "hidden" : ""}`}
          >
            Lớp
            <select
              className="entry-select"
              disabled={locked}
              value={v.classId}
              onChange={(e) => set({ classId: e.target.value })}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.studentCount} học sinh)
                </option>
              ))}
            </select>
            {again && givenTo.includes(v.classId) && (
              <span className="text-xs text-amber-800">
                Lớp này đã được giao đề này. Vẫn giao lại được nếu thầy cô muốn.
              </span>
            )}
          </label>
          <label className="grid gap-1 text-sm">
            Đề (ma trận hoặc đề từ file Word)
            <select
              className="entry-select"
              disabled={locked}
              value={v.matrixId}
              onChange={(e) => {
                const m = matrices.find((x) => x.id === e.target.value);
                set({
                  matrixId: e.target.value,
                  ...(m && !initial
                    ? {
                        settings: {
                          ...v.settings,
                          scale: scaleWith(
                            suggestedScale(m.slots),
                            v.settings.paper ? (v.settings.essay?.points ?? null) : null,
                          ),
                        },
                      }
                    : {}),
                  ...(m && (!v.title || matrices.some((x) => x.title === v.title))
                    ? { title: m.title }
                    : {}),
                });
              }}
            >
              {(["bank", "word_exam"] as const).map((purpose) => {
                const group = matrices.filter((m) => (m.purpose ?? "bank") === purpose);
                return group.length ? (
                  <optgroup
                    key={purpose}
                    label={purpose === "bank" ? "Ma trận đề" : "Đề từ file Word"}
                  >
                    {group.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({m.slots.length} câu)
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          </label>
        </div>
        {locked && (
          <p className="text-xs text-amber-800">
            Đã có học sinh làm bài nên không đổi được lớp, ma trận và thời lượng.
          </p>
        )}
        <label className="grid gap-1 text-sm">
          Tên bài
          <Input
            required
            maxLength={150}
            value={v.title}
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            Giờ mở (đến giờ tự mở)
            <Input
              type="datetime-local"
              required
              value={toLocalInput(v.opensAt)}
              onChange={(e) => e.target.value && set({ opensAt: fromLocalInput(e.target.value) })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Giờ đóng (sau giờ này không ai vào mới được)
            <Input
              type="datetime-local"
              required
              value={toLocalInput(v.closesAt)}
              onChange={(e) => e.target.value && set({ closesAt: fromLocalInput(e.target.value) })}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-4">
          <NumberField
            label={stationMinutes !== null ? "Thời lượng (theo chạy trạm)" : "Thời lượng mỗi em"}
            value={v.durationMinutes}
            min={1}
            max={300}
            suffix="phút"
            onChange={(n) => !locked && stationMinutes === null && set({ durationMinutes: n })}
          />
          <NumberField
            label="Số lần làm"
            value={v.maxAttempts}
            min={1}
            max={20}
            onChange={(n) => set({ maxAttempts: n })}
          />
          <NumberField
            label="Thang điểm"
            value={s.scale}
            min={1}
            max={100}
            onChange={(n) => setS({ scale: n })}
          />
          <label className="grid gap-1 text-sm">
            Điểm tính vào bảng
            <select
              className="entry-select"
              value={s.scoreRule}
              onChange={(e) =>
                setS({ scoreRule: e.target.value as AssignmentSettings["scoreRule"] })
              }
            >
              <option value="latest">Lượt mới nhất</option>
              <option value="highest">Lượt cao nhất</option>
              <option value="first">Lượt đầu tiên</option>
            </select>
          </label>
        </div>
        {!s.paper && kinds.length > 0 && (
          <StationEditor
            kinds={kinds}
            questions={slotBodies?.id === v.matrixId ? slotBodies.bodies : undefined}
            station={s.station}
            locked={locked}
            onChange={(station) => setS({ station })}
          />
        )}
        {!s.paper && (
          <label className="flex items-start gap-2 rounded-md border p-3 text-sm font-medium">
            <input
              type="checkbox"
              className="mt-1"
              checked={s.offline}
              onChange={(e) => setS({ offline: e.target.checked })}
            />
            <span>
              Kiểm tra không cần mạng
              <span className="block text-xs font-normal text-muted-foreground">
                Đề được đưa sẵn vào máy học sinh và khóa đến giờ mở (học sinh chỉ thấy “Đang trộn
                đề, chọn câu hỏi…”). Lúc bắt đầu cần có mạng; sau đó mất mạng vẫn làm bình thường,
                đủ quy chế, không bị hủy bài. Có mạng lúc nào thì đáp án tự gửi về lúc đó. Chỉ giáo
                viên thấy tùy chọn này. Câu có mô hình 3D vẫn cần mạng.
              </span>
            </span>
          </label>
        )}
        {!s.paper && !s.offline && (
          <label className="grid gap-1 text-sm">
            Bài bị hủy do mất mạng
            <select
              className="entry-select"
              aria-label="Bài bị hủy do mất mạng"
              value={s.cancelledScore.mode}
              onChange={(e) =>
                setS({
                  cancelledScore: {
                    ...s.cancelledScore,
                    mode: e.target.value as AssignmentSettings["cancelledScore"]["mode"],
                  },
                })
              }
            >
              <option value="keep">
                Vẫn tính điểm phần đã làm (lấy điểm cao hơn nếu có lượt khác), có ghi chú
              </option>
              <option value="drop">Không tính điểm (chỉ ghi chú)</option>
            </select>
            <span className="text-xs text-muted-foreground">
              Trong bảng kết quả, từng bài bị hủy có nút chọn lấy điểm hoặc không.
            </span>
          </label>
        )}
        <div className="flex flex-wrap gap-4">
          {s.paper && (
            <label className="grid gap-1 text-sm">
              Học sinh xem kết quả (sau khi chấm xong và đóng bài)
              <select
                className="entry-select"
                value={paperResult(s)}
                onChange={(e) =>
                  setS({ result: e.target.value as NonNullable<AssignmentSettings["result"]> })
                }
              >
                <option value="marks">Điểm từng câu và bài đã chấm, không hiện đáp án</option>
                <option value="key">Điểm từng câu, bài đã chấm và đáp án</option>
                <option value="off">Chỉ thấy điểm</option>
              </select>
            </label>
          )}
          <label className={s.paper ? "hidden" : "grid gap-1 text-sm"}>
            Xem lại sau khi nộp
            <select
              className="entry-select"
              value={s.review}
              onChange={(e) => setS({ review: e.target.value as AssignmentSettings["review"] })}
            >
              <option value="none">Không xem lại (chỉ thấy điểm)</option>
              <option value="paper">Xem lại bài làm, không hiện đáp án/đúng sai</option>
              <option value="paper_then_key">Xem lại bài làm ngay, đóng bài mới hiện đáp án</option>
              <option value="after_close">Xem lại sau khi đóng đề</option>
              <option value="immediate">Xem lại ngay</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Thiết bị cho phép
            <select
              className="entry-select"
              value={s.devices}
              onChange={(e) => setS({ devices: e.target.value as AssignmentSettings["devices"] })}
            >
              <option value="any">Mọi thiết bị</option>
              <option value="computer">Chỉ máy tính</option>
              <option value="phone">Chỉ điện thoại</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Chống sao chép
            <select
              className="entry-select"
              value={s.antiCopy}
              onChange={(e) => setS({ antiCopy: e.target.value as AssignmentSettings["antiCopy"] })}
            >
              <option value="normal">Thường</option>
              <option value="high">Cao (đề dạng ảnh)</option>
            </select>
          </label>
        </div>
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Cảnh báo vi phạm, mất mạng, luật sửa đáp án
          </summary>
          <div className="mt-3 grid gap-3">
            <div className="flex flex-wrap gap-4">
              <NumberField
                label="Số lần cảnh báo tối đa"
                value={s.maxWarnings}
                min={1}
                max={50}
                onChange={(n) => setS({ maxWarnings: n })}
              />
              <NumberField
                label="Tự động làm lại tối đa"
                value={s.autoRetakes}
                min={0}
                max={10}
                suffix="lần"
                onChange={(n) => setS({ autoRetakes: n })}
              />
            </div>
            <div className="flex flex-wrap gap-4">
              <NumberField
                label="Mất mạng ngắn dưới"
                value={s.network.shortMinutes}
                min={0.25}
                max={60}
                step={0.25}
                suffix="phút"
                onChange={(n) => setS({ network: { ...s.network, shortMinutes: n } })}
              />
              <NumberField
                label="Mất mạng dài trên"
                value={s.network.longMinutes}
                min={0.25}
                max={120}
                step={0.25}
                suffix="phút"
                onChange={(n) => setS({ network: { ...s.network, longMinutes: n } })}
              />
              <NumberField
                label="Số lần mất mạng ngắn được làm tiếp"
                value={s.network.freeDrops}
                min={0}
                max={50}
                onChange={(n) => setS({ network: { ...s.network, freeDrops: n } })}
              />
              <NumberField
                label="Quá số lần này thì tính lượt"
                value={s.network.uncountedDrops}
                min={0}
                max={50}
                onChange={(n) => setS({ network: { ...s.network, uncountedDrops: n } })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={s.editRule.enabled}
                onChange={(e) => setS({ editRule: { ...s.editRule, enabled: e.target.checked } })}
              />
              Bật luật sửa đáp án sau khi làm xong
            </label>
            {s.editRule.enabled && (
              <div className="flex flex-wrap gap-4">
                <NumberField
                  label="Làm quá nhanh: dưới"
                  value={Math.round(s.editRule.fastShare * 100)}
                  min={1}
                  max={100}
                  suffix="% thời lượng"
                  onChange={(n) => setS({ editRule: { ...s.editRule, fastShare: n / 100 } })}
                />
                <NumberField
                  label="Làm nhanh: sửa quá"
                  value={Math.round(s.editRule.fastLimit * 100)}
                  min={1}
                  max={100}
                  suffix="% số câu"
                  onChange={(n) => setS({ editRule: { ...s.editRule, fastLimit: n / 100 } })}
                />
                <NumberField
                  label="Làm bình thường: sửa quá"
                  value={Math.round(s.editRule.slowLimit * 100)}
                  min={1}
                  max={100}
                  suffix="% số câu"
                  onChange={(n) => setS({ editRule: { ...s.editRule, slowLimit: n / 100 } })}
                />
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Các cài đặt này được ghi nhận ngay và áp dụng khi phần chống gian lận (giai đoạn 7)
              hoàn thành.
            </p>
          </div>
        </details>
        {pointsEditable && (
          <details className="rounded-md border p-3" open={locked || !initial}>
            <summary className="cursor-pointer text-sm font-medium">
              Cách tính điểm từng câu{pointsChanged ? " (đã sửa)" : ""}
            </summary>
            <div className="mt-2 grid gap-3 text-sm">
              {locked && (
                <p className="rounded bg-amber-50 p-2 text-amber-900">
                  Đã có học sinh làm bài: bấm Lưu thì mọi bài đã nộp được chấm lại theo cách tính
                  điểm mới (và cập nhật vào sổ điểm nếu bài đang “Lấy điểm”).
                </p>
              )}
              <PointsEditor
                kinds={kinds}
                plan={plan}
                onChange={(update) =>
                  setPlan((p) => {
                    const next = update(p);
                    // the scale follows the exam's new total, so a full paper scores it
                    const total = planTotal(next);
                    if (total >= 1 && total <= 100)
                      setS({
                        scale: scaleWith(
                          Math.round(total * 100) / 100,
                          s.paper ? (s.essay?.points ?? null) : null,
                        ),
                      });
                    return next;
                  })
                }
              />
              <p className={planSum > 0 ? "text-green-800" : "text-destructive"}>
                Tổng điểm các câu: <b>{showPoints(planSum)}</b> · thang điểm bài:{" "}
                <b>{showPoints(s.scale)}</b>
              </p>
            </div>
          </details>
        )}
        {error && (
          <p className="error-note" role="alert">
            {error}
          </p>
        )}
        <Button
          disabled={
            busy ||
            (!v.classId && !(target === "students" && !initial)) ||
            !v.matrixId ||
            (pointsChanged && planSum <= 0)
          }
        >
          {busy ? "Đang lưu…" : initial ? "Lưu" : "Giao bài"}
        </Button>
      </form>
    </>
  );
}

function Results({ assignment }: { assignment: AssignmentSummary }) {
  const load = useServerFn(assignmentResults);
  const [rows, setRows] = useState<StudentResult[] | null>(null);
  const paper = !!assignment.settings.paper;
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    load({ data: { assignmentId: assignment.id } })
      .then((r) => setRows(r.students))
      .catch((e) => setError(message(e)));
  }, [load, assignment.id]);
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 15_000);
    return () => window.clearInterval(t);
  }, [refresh]);
  const grantFn = useServerFn(grantRetake);
  const revokeFn = useServerFn(revokeRetake);
  const pickFn = useServerFn(setCancelledScore);
  const [picking, setPicking] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [granting, setGranting] = useState(false);
  const [detailOf, setDetailOf] = useState<{
    student: StudentResult;
    tab: "timeline" | "questions";
  } | null>(null);
  const reportFn = useServerFn(assignmentReport);
  const [exporting, setExporting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(t);
  }, []);
  const toggle = (id: string) =>
    setSelected((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const waiting = (rows ?? []).filter((r) => r.waiting && !r.grant);
  const scale = assignment.settings.scale;
  const done = (rows ?? []).filter((r) => r.score !== null);
  const avg = done.length ? done.reduce((s, r) => s + (r.score ?? 0), 0) / done.length : null;
  return (
    <>
      <DialogTitle>Kết quả · {assignment.title}</DialogTitle>
      <DialogDescription>
        Lớp {assignment.className} · tự cập nhật mỗi 15 giây.
        {avg !== null &&
          ` Đã có điểm: ${done.length} em · trung bình ${formatPoints(Math.round(avg * 100) / 100)} / ${scale}.`}
      </DialogDescription>
      {error && <p className="error-note">{error}</p>}
      {rows !== null && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={exporting}
            onClick={() => {
              setExporting(true);
              reportFn({ data: { assignmentId: assignment.id } })
                .then(async (r) => {
                  const { downloadAssignmentReport } = await import("@/lib/exam/files");
                  await downloadAssignmentReport(r);
                })
                .catch((e) => setError(message(e)))
                .finally(() => setExporting(false));
            }}
          >
            <Download />
            {exporting ? "Đang xuất…" : "Xuất Excel"}
          </Button>
          <Button
            size="sm"
            disabled={!selected.size}
            onClick={() => setGranting(true)}
            title="Cho các em đã chọn làm thêm một lượt với đề mới"
          >
            <KeyRound />
            Cấp quyền thi lại{selected.size ? ` (${selected.size})` : ""}
          </Button>
          {waiting.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSelected(new Set(waiting.map((r) => r.studentId)))}
            >
              Chọn {waiting.length} em cần cho thi lại
            </Button>
          )}
          {selected.size > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Bỏ chọn
            </Button>
          )}
        </div>
      )}
      {rows === null ? (
        <p>Đang tải…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="p-2">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả"
                    checked={!!rows.length && selected.size === rows.length}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked ? new Set(rows.map((r) => r.studentId)) : new Set(),
                      )
                    }
                  />
                </th>
                <th className="p-2">STT</th>
                <th className="p-2">Họ và tên</th>
                <th className="p-2">Trạng thái</th>
                <th className="p-2">Mã đề</th>
                <th className="p-2">Bắt đầu</th>
                <th className="p-2">Nộp</th>
                <th className="p-2">Thời gian (phút)</th>
                <th className="p-2">Số câu đúng</th>
                <th className="p-2" title="Tổng số lần thoát toàn màn hình / chuyển tab, mọi lượt">
                  Vi phạm
                </th>
                <th className="p-2" title="Tổng số lần mất kết nối, mọi lượt">
                  Mất mạng
                </th>
                <th className="p-2" title="Số câu đã sửa sau khi làm hết một lượt (lượt gần nhất)">
                  Sửa đáp án
                </th>
                <th className="p-2">Điểm</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const last = r.attempts[r.attempts.length - 1];
                const lostPapers = r.attempts.filter((x) => x.status === "cancelled_network");
                return (
                  <Fragment key={r.studentId}>
                    <tr className={`${lostPapers.length ? "" : "border-b last:border-0"}`}>
                      <td className="p-2">
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${r.fullName}`}
                          checked={selected.has(r.studentId)}
                          onChange={() => toggle(r.studentId)}
                        />
                      </td>
                      <td className="p-2">{i + 1}</td>
                      <td className="p-2 font-medium">
                        {r.attempts.length ? (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <button
                              type="button"
                              className="text-left underline-offset-2 hover:underline"
                              title="Xem chi tiết quá trình làm bài"
                              onClick={() => setDetailOf({ student: r, tab: "timeline" })}
                            >
                              {r.fullName}
                            </button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-xs"
                              onClick={() => setDetailOf({ student: r, tab: "questions" })}
                            >
                              Xem bài
                            </Button>
                          </div>
                        ) : (
                          r.fullName
                        )}
                        {r.attempts.length > 1 && (
                          <div className="text-xs font-normal text-muted-foreground">
                            {r.attempts.length} lượt
                            {r.attempts.some((x) => x.status.startsWith("cancelled")) &&
                              ` (${r.attempts.filter((x) => x.status.startsWith("cancelled")).length} bị hủy)`}
                          </div>
                        )}
                      </td>
                      <td className="p-2">
                        {last?.status === "in_progress" ? (
                          <LiveCell attempt={last} now={now} />
                        ) : last ? (
                          <>
                            {ATTEMPT_LABEL[last.status]}
                            {sentLate(last) > 0 && (
                              <div className="text-xs text-amber-700">
                                Gửi về muộn {sentLate(last)} phút (mất mạng)
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-muted-foreground">Chưa vào làm</span>
                        )}
                        {r.grant ? (
                          <div className="text-xs text-green-700">
                            Được thi lại
                            {r.grant.expiresAt ? ` đến ${formatTime(r.grant.expiresAt)}` : ""}
                            <button
                              type="button"
                              className="ml-1 inline-flex items-center gap-0.5 underline"
                              onClick={() =>
                                revokeFn({ data: { grantId: r.grant!.id } })
                                  .then(refresh)
                                  .catch((e) => setError(message(e)))
                              }
                            >
                              <Undo2 size={12} />
                              Thu hồi
                            </button>
                          </div>
                        ) : (
                          r.waiting && <div className="text-xs text-amber-700">{r.waiting}</div>
                        )}
                      </td>
                      <td className="p-2 font-mono text-xs">{last?.code ?? ""}</td>
                      <td className="p-2 whitespace-nowrap text-xs">
                        {last ? formatTime(last.startedAt) : ""}
                      </td>
                      <td className="p-2 whitespace-nowrap text-xs">
                        {last?.finishedAt ? formatTime(last.finishedAt) : ""}
                      </td>
                      <td className="p-2">
                        {last
                          ? paper
                            ? "Bài giấy"
                            : minutesBetween(last.startedAt, last.finishedAt)
                          : ""}
                      </td>
                      <td className="p-2">
                        {last?.correctCount !== null && last?.correctCount !== undefined
                          ? `${last.correctCount}/${last.questionCount}`
                          : ""}
                      </td>
                      <td className="p-2">{sum(r.attempts, "violationCount") || ""}</td>
                      <td className="p-2">{sum(r.attempts, "disconnectCount") || ""}</td>
                      <td className="p-2">
                        {last?.editCount ? `${last.editCount}/${last.questionCount}` : ""}
                      </td>
                      <td className="p-2 font-semibold">
                        {r.score !== null ? formatPoints(r.score) : ""}
                        {last?.objective !== null && last?.objective !== undefined && (
                          <div className="whitespace-nowrap text-xs font-normal text-muted-foreground">
                            TN {formatPoints(last.objective)}
                            {last.score === null
                              ? ", chờ duyệt tự luận"
                              : ` + TL ${formatPoints(Math.round((last.score - last.objective) * 100) / 100)}`}
                          </div>
                        )}
                        {r.countedAttemptId &&
                          lostPapers.some((x) => x.id === r.countedAttemptId) && (
                            <div
                              className="text-xs font-normal text-amber-700"
                              title="Điểm lấy từ bài bị hủy do mất mạng"
                            >
                              từ bài bị hủy
                            </div>
                          )}
                      </td>
                    </tr>
                    {lostPapers.length > 0 && (
                      <tr className="border-b last:border-0">
                        <td />
                        <td colSpan={12} className="px-2 pb-2">
                          <div className="grid gap-1">
                            {lostPapers.map((x) => (
                              <div
                                key={x.id}
                                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900"
                              >
                                <span className="min-w-0 flex-1">
                                  <b>Lưu ý · lượt {x.attemptNo}:</b> bài bị hủy do rớt mạng
                                  {x.drop
                                    ? ` lúc ${formatTime(x.drop.at)}, mất kết nối ${lostFor(x.drop.durationMs)} (lần mất mạng thứ ${x.drop.dropNumber})`
                                    : ""}
                                  . Đã làm {x.answeredCount}/{x.questionCount} câu
                                  {x.score !== null
                                    ? `, điểm phần đã làm ${formatPoints(x.score)}/${scale}${x.correctCount !== null ? ` (đúng hoàn toàn ${x.correctCount} câu)` : ""}`
                                    : ", chưa có điểm (bài hủy trước khi có cập nhật này: bấm Lưu ở Sửa bài giao để chấm lại)"}
                                  .
                                  {x.scoreCounts && x.score !== null
                                    ? r.countedAttemptId === x.id
                                      ? " Đang lấy điểm này (cao hơn các lượt khác)."
                                      : " Có tính, nhưng lượt khác cao hơn nên lấy lượt khác."
                                    : " Không lấy điểm lượt này."}
                                </span>
                                {x.score !== null && (
                                  <label className="flex items-center gap-1 font-medium">
                                    <input
                                      type="checkbox"
                                      disabled={picking === x.id}
                                      checked={x.scoreCounts}
                                      onChange={(e) => {
                                        setPicking(x.id);
                                        pickFn({
                                          data: {
                                            assignmentId: assignment.id,
                                            attemptId: x.id,
                                            counts: e.target.checked,
                                          },
                                        })
                                          .then(refresh)
                                          .catch((err) => setError(message(err)))
                                          .finally(() => setPicking(null));
                                      }}
                                    />
                                    Lấy điểm lượt này
                                  </label>
                                )}
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={!!detailOf} onOpenChange={(o) => !o && setDetailOf(null)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          {detailOf && (
            <AttemptDetailView
              key={`${detailOf.student.studentId}:${detailOf.tab}`}
              student={detailOf.student}
              initialTab={detailOf.tab}
              paper={paper}
              onChanged={refresh}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={granting} onOpenChange={setGranting}>
        <DialogContent>
          <GrantForm
            count={selected.size}
            onCancel={() => setGranting(false)}
            onGrant={async (reason, expiresAt) => {
              await grantFn({
                data: {
                  assignmentId: assignment.id,
                  studentIds: [...selected],
                  reason,
                  expiresAt,
                },
              });
              setGranting(false);
              setSelected(new Set());
              refresh();
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function lostFor(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút ${s % 60} giây`;
}

/** How far the written part of a paper exam is, under the number of papers. */
function EssayLine({ state, students }: { state: EssayState | undefined; students: number }) {
  if (!state) return null;
  return (
    <div className="mt-1 max-w-[13rem] whitespace-normal">
      Tự luận: {state.papers} bài đã chụp, {state.approved}/{students} em có điểm
      {!state.key && ", chưa có đáp án"}
      {state.approved < students && state.text && (
        <div className="text-amber-800">{state.text}</div>
      )}
    </div>
  );
}

/** Minutes between the end of a paper done without a network and its arrival, past half an hour. */
function sentLate(a: StudentResult["attempts"][number]): number {
  if (!a.local || !a.finishedAt || !a.lastSeenAt) return 0;
  const minutes = (new Date(a.lastSeenAt).getTime() - new Date(a.finishedAt).getTime()) / 60_000;
  return minutes > 30 ? Math.round(minutes) : 0;
}

function LiveCell({ attempt, now }: { attempt: StudentResult["attempts"][number]; now: number }) {
  const left = Math.max(0, new Date(attempt.deadlineAt).getTime() - now);
  const seen = attempt.lastSeenAt ? now - new Date(attempt.lastSeenAt).getTime() : Infinity;
  const online = seen < (attempt.local ? 40_000 : 20_000);
  if (attempt.local && left === 0)
    return (
      <div className="grid gap-0.5">
        <span className="font-medium text-amber-800">Chờ gửi bài</span>
        <span className="text-xs text-muted-foreground">
          Máy của em chưa có mạng để gửi. Đã nhận đến câu{" "}
          {Math.min(attempt.reachedIndex + 1, attempt.questionCount)}/{attempt.questionCount}; có
          mạng sẽ tự gửi tiếp (chờ tối đa 24 giờ).
        </span>
      </div>
    );
  return (
    <div className="grid gap-0.5">
      <span className="font-medium text-amber-800">
        Đang làm · câu {Math.min(attempt.reachedIndex + 1, attempt.questionCount)}/
        {attempt.questionCount}
      </span>
      <span className="text-xs text-muted-foreground">
        còn {Math.ceil(left / 60_000)} phút ·{" "}
        <span className={online ? "text-green-700" : "text-destructive"}>
          ● {online ? "đang kết nối" : attempt.local ? "mất mạng, vẫn làm được" : "mất kết nối"}
        </span>
      </span>
    </div>
  );
}

const TIMELINE_TONE: Record<AttemptDetail["timeline"][number]["kind"], string> = {
  start: "bg-blue-500",
  open: "border border-blue-400 bg-transparent",
  blank: "bg-orange-500",
  answer: "bg-muted-foreground/40",
  edit: "bg-amber-500",
  completed: "bg-blue-500",
  violation: "bg-destructive",
  drop: "bg-destructive",
  finish: "bg-green-600",
};
const CLOCK = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** The questions left without an answer, and when each was in front of the student. */
function BlankList({ blanks, labels }: { blanks: AttemptDetail["blanks"]; labels: string[] }) {
  if (!blanks.length) return null;
  const when = (at: string | null) => (at ? CLOCK.format(new Date(at)) : "");
  return (
    <div className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-950">
      <p className="mb-1 font-semibold">Câu bỏ trống, không có đáp án</p>
      <ul className="grid gap-0.5">
        {blanks.map((b, i) => (
          <li key={i}>
            <b>
              {labels[b.index] ?? `Câu ${b.index + 1}`}
              {partText(b.statements)}
            </b>
            {": "}
            {b.why === "unseen"
              ? "bài kết thúc trước khi mở tới câu này"
              : b.why === "unknown"
                ? "không chọn đáp án (bài làm trước khi có ghi giờ mở câu)"
                : `mở lúc ${when(b.openedAt)}, ${b.why === "time" ? "hết giờ" : "bài kết thúc"} lúc ${when(b.closedAt)}, không chọn đáp án`}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AttemptDetailView({
  student,
  initialTab = "timeline",
  paper = false,
  onChanged,
}: {
  student: StudentResult;
  initialTab?: "timeline" | "questions";
  /** a scanned paper: its times are the scan's, not working time */
  paper?: boolean;
  /** a scanned answer was corrected (the results table shows the new score) */
  onChanged?: () => void;
}) {
  const load = useServerFn(attemptDetail);
  const [version, setVersion] = useState(0);
  const [attemptId, setAttemptId] = useState(student.attempts[student.attempts.length - 1]!.id);
  const [detail, setDetail] = useState<AttemptDetail | null>(null);
  const [tab, setTab] = useState<"timeline" | "questions">(initialTab);
  const [error, setError] = useState("");
  // another attempt starts blank; a corrected answer keeps the page (and its scroll) while the
  // paper is read again
  const shown = useRef(attemptId);
  useEffect(() => {
    if (shown.current !== attemptId) setDetail(null);
    shown.current = attemptId;
    load({ data: { attemptId } })
      .then(setDetail)
      .catch((e) => setError(message(e)));
  }, [load, attemptId, version]);
  // a scanned paper: the photo of the student's answer card, above everything else
  const loadPhoto = useServerFn(paperScanPhoto);
  const [photo, setPhoto] = useState<{ attemptId: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!paper) return;
    let live = true;
    loadPhoto({ data: { attemptId } })
      .then((r) => live && setPhoto({ attemptId, url: r.url }))
      .catch(() => live && setPhoto({ attemptId, url: null }));
    return () => {
      live = false;
    };
  }, [paper, loadPhoto, attemptId]);
  return (
    <div className="grid gap-3">
      <DialogTitle>{student.fullName}</DialogTitle>
      <DialogDescription>Quá trình làm bài, từng lượt (kể cả lượt bị hủy).</DialogDescription>
      <div className="flex flex-wrap gap-1">
        {student.attempts.map((a) => (
          <Button
            key={a.id}
            size="sm"
            variant={a.id === attemptId ? "default" : "outline"}
            onClick={() => setAttemptId(a.id)}
          >
            Lượt {a.attemptNo}: {ATTEMPT_LABEL[a.status]}
          </Button>
        ))}
      </div>
      {paper && (
        <figure className="grid gap-1">
          {photo?.attemptId !== attemptId ? (
            <p className="text-sm text-muted-foreground">Đang tải ảnh phiếu…</p>
          ) : photo.url ? (
            <a href={photo.url} target="_blank" rel="noreferrer" title="Mở ảnh cỡ lớn">
              <img
                src={photo.url}
                alt={`Ảnh phiếu tô của ${student.fullName}`}
                className="w-full rounded-lg border bg-white"
              />
            </a>
          ) : (
            <p className="text-sm text-muted-foreground">
              Không có ảnh phiếu (bài quét trước khi có tính năng lưu ảnh).
            </p>
          )}
          {photo?.url && photo.attemptId === attemptId && (
            <figcaption className="text-xs text-muted-foreground">
              Ảnh phiếu tô khi quét · bấm vào ảnh để xem cỡ lớn
            </figcaption>
          )}
        </figure>
      )}
      {error && <p className="error-note">{error}</p>}
      {!detail ? (
        <p>Đang tải…</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border p-3 text-sm sm:grid-cols-4">
            <dt className="text-muted-foreground">Mã đề</dt>
            <dd className="font-mono">{detail.code}</dd>
            <dt className="text-muted-foreground">Điểm</dt>
            <dd className="font-semibold">
              {detail.score === null ? "—" : `${formatPoints(detail.score)}/${detail.scale}`}
              {detail.essay && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {essayWords(detail.essay)}
                </span>
              )}
            </dd>
            <dt className="text-muted-foreground">{paper ? "Quét lúc" : "Bắt đầu"}</dt>
            <dd>
              {formatTime(paper ? (detail.finishedAt ?? detail.startedAt) : detail.startedAt)}
            </dd>
            {!paper && (
              <>
                <dt className="text-muted-foreground">Kết thúc</dt>
                <dd>{formatTime(detail.finishedAt)}</dd>
                <dt className="text-muted-foreground">Làm xong lượt đầu</dt>
                <dd>
                  {detail.completedAllAt
                    ? `sau ${minutesBetween(detail.startedAt, detail.completedAllAt)} phút`
                    : "—"}
                </dd>
              </>
            )}
            <dt className="text-muted-foreground">Câu đã sửa</dt>
            <dd>
              {detail.editCount}/{detail.questions.length}
            </dd>
            <dt className="text-muted-foreground">Vi phạm</dt>
            <dd>{detail.violationCount}</dd>
            <dt className="text-muted-foreground">Mất mạng</dt>
            <dd>{detail.disconnectCount}</dd>
          </dl>
          {detail.userAgent && (
            <p className="truncate text-xs text-muted-foreground" title={detail.userAgent}>
              Thiết bị: {detail.userAgent}
            </p>
          )}
          <div className="flex gap-1">
            <Button
              size="sm"
              variant={tab === "timeline" ? "secondary" : "ghost"}
              onClick={() => setTab("timeline")}
            >
              Dòng thời gian
            </Button>
            <Button
              size="sm"
              variant={tab === "questions" ? "secondary" : "ghost"}
              onClick={() => setTab("questions")}
            >
              Bài làm từng câu
            </Button>
          </div>
          {tab === "timeline" ? (
            <div className="grid gap-3">
              {!paper && <BlankList blanks={detail.blanks} labels={detail.labels} />}
              <ol className="grid gap-1 text-sm">
                {detail.timeline.map((e, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 size-2 shrink-0 rounded-full ${TIMELINE_TONE[e.kind]}`}
                    />
                    <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">
                      {CLOCK.format(new Date(e.at))}
                    </span>
                    <span
                      className={
                        e.kind === "blank"
                          ? "font-medium text-orange-700"
                          : e.kind === "open"
                            ? "text-muted-foreground"
                            : e.kind === "edit" || e.kind === "violation"
                              ? "font-medium"
                              : ""
                      }
                    >
                      {e.text}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <div className="grid gap-2">
              <PaperSummaryView questions={detail.questions} labels={detail.labels} />
              {detail.questions.map((q, i) => (
                <div key={i} className="grid gap-1">
                  <ReviewQuestionCard
                    id={`paper-q-${i}`}
                    framed
                    label={detail.labels[i] ?? `Câu ${i + 1}`}
                    q={q}
                  />
                  {paper && (
                    <PaperAnswerFix
                      key={`${attemptId}:${i}:${JSON.stringify(q.answer)}`}
                      attemptId={attemptId}
                      index={i}
                      label={detail.labels[i] ?? `Câu ${i + 1}`}
                      kind={q.kind}
                      answer={q.answer}
                      onSaved={() => {
                        setVersion((v) => v + 1);
                        onChanged?.();
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const MISSED_TONE: Record<MissedQuestion["kind"], string> = {
  wrong: "border-red-400 bg-red-50 text-red-800",
  partial: "border-amber-400 bg-amber-50 text-amber-800",
  blank: "border-gray-300 bg-muted text-muted-foreground",
};

/** Right and wrong counts for one paper, and the wrong questions as links to their cards. */
function PaperSummaryView({
  questions,
  labels,
}: {
  questions: ReviewQuestion[];
  labels: string[];
}) {
  const { correct, missed } = paperSummary(questions, labels);
  const partial = missed.filter((m) => m.kind === "partial").length;
  const blank = missed.filter((m) => m.kind === "blank").length;
  return (
    <section className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <span className="rounded-md border-2 border-green-600 bg-green-50 px-2 py-1 font-semibold text-green-800">
          Đúng: {correct}/{questions.length}
        </span>
        <span className="rounded-md border-2 border-red-500 bg-red-50 px-2 py-1 font-semibold text-red-800">
          Sai: {missed.length}/{questions.length}
        </span>
        {(partial > 0 || blank > 0) && (
          <span className="self-center text-xs text-muted-foreground">
            (trong đó{" "}
            {[
              partial > 0 && `${partial} câu đúng một phần`,
              blank > 0 && `${blank} câu không trả lời`,
            ]
              .filter(Boolean)
              .join(", ")}
            )
          </span>
        )}
      </div>
      {missed.length > 0 ? (
        <div>
          <p className="mb-1 font-medium">Các câu sai (bấm để xem):</p>
          <div className="flex flex-wrap gap-1">
            {missed.map((m) => (
              <button
                key={m.index}
                type="button"
                className={`rounded border px-2 py-0.5 text-xs font-medium hover:opacity-80 ${MISSED_TONE[m.kind]}`}
                onClick={() =>
                  document
                    .getElementById(`paper-q-${m.index}`)
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="font-medium text-green-800">Em làm đúng tất cả các câu.</p>
      )}
    </section>
  );
}

type Target = {
  id: string;
  label: string;
  columns: { key: string; label: string; subs: string[] | null; subBase: number }[];
};

/** Which gradebook and column an assignment's scores go to, e.g. "→ Toán · HKI · TX2". */
function GradebookTargetLabel({ assignment }: { assignment: AssignmentSummary }) {
  const load = useServerFn(gradebookTargets);
  const [text, setText] = useState("");
  const g = assignment.settings.gradebook;
  const bonus = assignment.settings.bonus;
  useEffect(() => {
    if (!g && !bonus) return;
    load({ data: { classId: assignment.classId } })
      .then((books) => {
        if (bonus) {
          const b = books.find((x) => x.id === bonus.bookId);
          setText(
            b
              ? `→ ${b.label} · cộng/trừ (${tiersText(bonus.tiers, assignment.settings.scale)})`
              : "→ (sổ không còn)",
          );
          return;
        }
        if (!g) return;
        const b = books.find((x) => x.id === g.bookId);
        const c = b?.columns.find((x) => x.key === g.column);
        const how =
          g.mode === "max" ? " (lấy điểm cao hơn)" : g.mode === "avg" ? " (trung bình)" : "";
        const sub =
          c?.subs && g.slot !== null
            ? ` · ô ${c.subs[g.slot - c.subBase] ?? g.slot - c.subBase + 1}`
            : "";
        setText(b && c ? `→ ${b.label} · ${c.label}${sub}${how}` : "→ (sổ hoặc cột không còn)");
      })
      .catch(() => setText(""));
  }, [load, assignment.classId, g, bonus]);
  return <span className="text-green-800">{text}</span>;
}

function GradebookLinkForm({
  assignment,
  busy,
  outerError,
  onCancel,
  onLink,
}: {
  assignment: AssignmentSummary;
  busy: boolean;
  outerError: string;
  onCancel: () => void;
  onLink: (
    target: {
      bookId: string;
      column: string;
      mode: GradebookMode;
      slot: number | "new" | null;
    } | null,
    bonus: { bookId: string; tiers: BonusTier[] } | null,
  ) => void;
}) {
  const given = assignment.settings.bonus;
  /** write the score into a column, or turn it into a bonus / penalty */
  const [way, setWay] = useState<"mark" | "bonus">(given ? "bonus" : "mark");
  const [tiers, setTiers] = useState<BonusTier[]>(
    given
      ? [...given.tiers].sort((a, b) => b.from - a.from)
      : defaultTiers(assignment.settings.scale),
  );
  const { scale } = assignment.settings;
  const load = useServerFn(gradebookTargets);
  const [books, setBooks] = useState<Target[] | null>(null);
  const [bookId, setBookId] = useState("");
  const [column, setColumn] = useState("");
  const [mode, setMode] = useState<GradebookMode>("replace");
  const [slot, setSlot] = useState<number | "new">("new");
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { classId: assignment.classId } })
      .then((b) => {
        setBooks(b);
        setBookId(b.find((x) => x.id === given?.bookId)?.id ?? b[0]?.id ?? "");
        setColumn("auto");
      })
      .catch((e) => setError(message(e)));
  }, [load, assignment.classId]);
  const book = books?.find((b) => b.id === bookId);
  const subNames = book?.columns.find((c) => c.key === column)?.subs ?? null;
  const online = book?.columns.find((c) => c.key === column)?.subBase === 30;
  return (
    <form
      className="grid min-w-0 grid-cols-1 gap-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (way === "bonus") {
          if (bookId && !tiersProblem(tiers, scale)) onLink(null, { bookId, tiers });
        } else if (bookId && column)
          onLink(
            {
              bookId,
              column,
              mode: column === "auto" || (subNames && slot === "new") ? "replace" : mode,
              slot: subNames ? slot : null,
            },
            null,
          );
      }}
    >
      <DialogTitle>Lấy điểm vào sổ điểm</DialogTitle>
      <DialogDescription>
        {way === "bonus" ? (
          <>
            Bài “{assignment.title}” của lớp {assignment.className} không ghi thành một cột điểm mà
            cộng hoặc trừ vào điểm cộng/trừ của từng học sinh trong sổ, theo điểm em đạt được. Bài
            nộp sau và mỗi lần chấm lại đều tự cập nhật.
          </>
        ) : (
          <>
            Điểm bài “{assignment.title}” của lớp {assignment.className} (giữ nguyên điểm của bài,
            ví dụ bài 7 điểm thì tối đa 7; bài thang điểm trên 10 mới được quy về thang 10; theo
            cách tính điểm lần làm của bài) được ghi vào sổ điểm cá nhân, đúng từng học sinh. Bài
            nộp sau và mỗi lần chấm lại đều tự cập nhật.
          </>
        )}
      </DialogDescription>
      {(error || outerError) && <p className="error-note">{error || outerError}</p>}
      {!books ? (
        <p>Đang tải…</p>
      ) : !books.length ? (
        <p className="text-amber-800">
          Lớp {assignment.className} chưa có sổ điểm. Hãy tạo sổ điểm của lớp ở mục Sổ điểm trước.
        </p>
      ) : (
        <>
          <div className="grid gap-1.5" role="radiogroup" aria-label="Cách lấy điểm">
            {(
              [
                ["mark", "Ghi điểm bài thi vào một cột điểm"],
                ["bonus", "Đổi thành điểm cộng / trừ theo mức điểm"],
              ] as const
            ).map(([v, label]) => (
              <label key={v} className="flex items-center gap-2 font-medium">
                <input type="radio" name="gb-way" checked={way === v} onChange={() => setWay(v)} />
                {label}
              </label>
            ))}
          </div>
          <label className="grid gap-1">
            Sổ điểm
            <select
              className="entry-select"
              value={bookId}
              onChange={(e) => {
                setBookId(e.target.value);
                setColumn("auto");
              }}
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
          {way === "bonus" ? (
            <>
              <BonusTiersEditor tiers={tiers} scale={scale} onChange={setTiers} />
              <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
                Bài thi chỉ tính một lần: nếu điểm bài này đã ghi vào một cột trong sổ, khi lưu web
                sẽ gỡ các điểm đó ra, chỉ còn điểm cộng/trừ. Điểm thầy cô tự sửa tay vẫn giữ nguyên.
              </p>
              <p className="text-xs text-muted-foreground">
                Em chưa làm bài, hoặc có điểm nằm ngoài các khoảng trên, giữ nguyên. Điểm này cộng
                chung với Ghi nhận trong tiết và áp vào cột nhận điểm cộng của sổ; tắt “Lấy điểm”
                thì được gỡ ra.
              </p>
            </>
          ) : (
            <>
              <label className="grid gap-1">
                Cột điểm
                <select
                  className="entry-select"
                  value={column}
                  onChange={(e) => {
                    setColumn(e.target.value);
                    setSlot("new");
                  }}
                >
                  <option value="auto">
                    Tự động: cột TX còn trống đầu tiên (hết thì thêm cột TX mới)
                  </option>
                  {book?.columns.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                      {c.subs ? ` (có ${c.subs.length} điểm phụ)` : ""}
                    </option>
                  ))}
                </select>
              </label>
              {subNames && (
                <label className="grid gap-1">
                  {online ? "Cột trong bảng Điểm kiểm tra online" : "Ô điểm phụ"}
                  <select
                    className="entry-select"
                    value={String(slot)}
                    onChange={(e) =>
                      setSlot(e.target.value === "new" ? "new" : Number(e.target.value))
                    }
                  >
                    <option value="new">
                      {online ? "Cột online mới" : "Ô phụ mới"} (
                      {subNames.length >= 30
                        ? "đã đủ 30"
                        : subNames.length
                          ? `thêm cột mới sau ${subNames.at(-1)}`
                          : "cột đầu tiên"}
                      )
                    </option>
                    {subNames.map((n, i) => (
                      <option key={i} value={i}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {column !== "auto" && !(subNames && slot === "new") && (
                <fieldset className="grid gap-1.5 rounded-md border p-2">
                  <legend className="px-1 font-medium">Nếu ô đã có điểm</legend>
                  {(
                    [
                      ["replace", "Thay thế hoàn toàn bằng điểm bài thi"],
                      ["max", "Chỉ lấy điểm cao hơn (ví dụ có sẵn 8, bài thi 9 → 9)"],
                      ["avg", "Lấy trung bình hai điểm (8 và 9 → 8,5)"],
                    ] as [GradebookMode, string][]
                  ).map(([v, label]) => (
                    <label key={v} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="gb-mode"
                        checked={mode === v}
                        onChange={() => setMode(v)}
                      />
                      {label}
                    </label>
                  ))}
                  <span className="text-xs text-muted-foreground">
                    Luôn so với điểm có trong ô lúc bấm “Lấy điểm”; em chưa có điểm thì ghi điểm bài
                    thi.
                  </span>
                </fieldset>
              )}
              {column === "auto" ? (
                <p className="text-xs text-muted-foreground">
                  Ví dụ sổ có TX1, TX2: TX1 chưa em nào có điểm thì ghi vào TX1; TX1 đã có điểm thì
                  ghi vào TX2; cả hai đã có điểm thì tự thêm cột TX3.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Em chưa làm bài giữ nguyên ô.</p>
              )}
            </>
          )}
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Hủy
        </Button>
        <Button
          disabled={busy || !bookId || (way === "bonus" ? !!tiersProblem(tiers, scale) : !column)}
        >
          {busy ? "Đang ghi…" : way === "bonus" ? "Lưu cộng/trừ" : "Lấy điểm"}
        </Button>
      </div>
    </form>
  );
}

const GRANT_REASONS = [
  "Lỗi kỹ thuật",
  "Vắng có phép",
  "Bị thu bài do vi phạm",
  "Mất mạng nhiều lần",
];

function GrantForm({
  count,
  onCancel,
  onGrant,
}: {
  count: number;
  onCancel: () => void;
  onGrant: (reason: string, expiresAt: string | null) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [limit, setLimit] = useState(true);
  // default: 22:00 tonight (Việt Nam time), or tomorrow 22:00 if that has passed
  const [until, setUntil] = useState(() => {
    const day = toLocalInput(new Date().toISOString()).slice(0, 10);
    const tonight = fromLocalInput(`${day}T22:00`);
    return toLocalInput(
      new Date(tonight).getTime() > Date.now() + 15 * 60_000
        ? tonight
        : new Date(new Date(tonight).getTime() + 24 * 3600_000).toISOString(),
    );
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        onGrant(reason, limit ? fromLocalInput(until) : null)
          .catch((err) => setError(message(err)))
          .finally(() => setBusy(false));
      }}
    >
      <DialogTitle>Cấp quyền thi lại cho {count} học sinh</DialogTitle>
      <DialogDescription>
        Mỗi em được làm thêm một lượt với đề mới, đủ thời gian, kể cả khi bài đã đóng hoặc đã hết
        lượt. Học sinh nhận thông báo trong trang của mình.
      </DialogDescription>
      <label>
        Lý do (học sinh thấy được)
        <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-1">
        {GRANT_REASONS.map((r) => (
          <Button key={r} type="button" size="sm" variant="outline" onClick={() => setReason(r)}>
            {r}
          </Button>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={limit} onChange={(e) => setLimit(e.target.checked)} />
        Có hạn dùng
      </label>
      {limit && (
        <label>
          Dùng được đến (giờ Việt Nam)
          <Input
            type="datetime-local"
            required
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>
      )}
      {error && <p className="error-note">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Hủy
        </Button>
        <Button disabled={busy || !count}>{busy ? "Đang cấp…" : "Cấp quyền"}</Button>
      </div>
    </form>
  );
}

function sum<T>(list: T[], key: { [K in keyof T]: T[K] extends number ? K : never }[keyof T]) {
  return list.reduce((n, x) => n + (x[key] as number), 0);
}
