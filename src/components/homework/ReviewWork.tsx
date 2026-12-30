// The teacher goes through what the AI judged: what it found wrong waits here until the teacher
// agrees or decides otherwise, and everything else can be looked at again. One work at a time, the
// photo beside what the AI made of it.
import { useMemo, useRef, useState } from "react";
import { InkInline } from "@/components/ink/InkInline";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { ExamMath } from "@/components/exam/ExamMath";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  reportAnswer,
  VERDICT_LABEL,
  type AiData,
  type Record_,
  type Report,
  type Verdict,
} from "@/lib/homework/ai-mark";
import { SHORT, TONE } from "./verdicts";

export type Filter = "review" | "wrong" | "partly" | "right" | "unclear" | "waiting" | "all";
const FILTERS: [Filter, string][] = [
  ["review", "Chờ duyệt"],
  ["wrong", "Sai"],
  ["partly", "Một phần"],
  ["right", "Đúng"],
  ["unclear", "Chưa rõ"],
  ["waiting", "AI chưa chấm"],
  ["all", "Tất cả"],
];
export interface Decision {
  verdict: Verdict;
  share: number;
  note: string;
}
const CHOICES: [Verdict, string][] = [
  ["right", "Đúng"],
  ["partly", "Đúng một phần"],
  ["wrong", "Sai"],
  ["unclear", "Yêu cầu gửi lại"],
];

export function ReviewWork({
  d,
  r,
  rep,
  start,
  onClose,
  onDecide,
}: {
  d: AiData;
  r: Record_;
  rep: Report;
  start: { filter: Filter; at?: { studentId: string; questionId: string } };
  onClose: () => void;
  onDecide: (studentId: string, questionId: string, what: Decision) => void;
}) {
  const [filter, setFilter] = useState<Filter>(start.filter);
  const [by, setBy] = useState<"question" | "student">("question");
  const [at, setAt] = useState<string | null>(
    start.at ? `${start.at.studentId} ${start.at.questionId}` : null,
  );
  /** where the one just decided stood, to go on from there */
  const [place, setPlace] = useState(0);

  const all = useMemo(() => {
    const sent = new Set(d.photos.map((p) => `${p.studentId} ${p.questionId}`));
    const list = rep.lines.flatMap((l) =>
      l.marks
        .filter((m) => sent.has(`${l.id} ${m.questionId}`))
        .map((m) => ({ key: `${l.id} ${m.questionId}`, student: l, m })),
    );
    // the same question again and again is judged faster and more evenly
    return by === "student"
      ? list
      : list.sort((a, b) => a.m.label.localeCompare(b.m.label, "vi", { numeric: true }));
  }, [d.photos, rep.lines, by]);
  const fits = (x: (typeof all)[number], f: Filter) =>
    f === "all"
      ? true
      : f === "review"
        ? x.m.review
        : f === "unclear"
          ? x.m.verdict === "unclear" || x.m.verdict === "other"
          : x.m.verdict === f;
  const list = all.filter((x) => fits(x, filter));
  const found = at ? list.findIndex((x) => x.key === at) : -1;
  const index = found >= 0 ? found : Math.min(place, Math.max(0, list.length - 1));
  const now = list[index];
  const go = (i: number) => {
    setPlace(i);
    setAt(list[i]?.key ?? null);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[96vh] max-w-5xl content-start gap-3 overflow-y-auto">
        <DialogTitle>Xem lại bài AI đã chấm</DialogTitle>
        <DialogDescription className="sr-only">
          Ảnh bài làm, nhận xét của AI và kết luận của thầy cô
        </DialogDescription>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc bài">
          {FILTERS.map(([f, label]) => {
            const n = all.filter((x) => fits(x, f)).length;
            if (!n && f !== "review" && f !== "all") return null;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => {
                  setFilter(f);
                  setAt(null);
                  setPlace(0);
                }}
                className={`rounded-full border px-3 py-1.5 text-sm ${filter === f ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {label} ({n})
              </button>
            );
          })}
          <select
            className="entry-select ml-auto w-auto"
            aria-label="Thứ tự xem"
            value={by}
            onChange={(e) => {
              setBy(e.target.value as typeof by);
              setAt(null);
              setPlace(0);
            }}
          >
            <option value="question">Lần lượt theo câu</option>
            <option value="student">Lần lượt theo học sinh</option>
          </select>
        </div>
        {!now ? (
          <p className="rounded-lg border p-6 text-center text-muted-foreground">
            {filter === "review" ? "Không còn câu nào chờ duyệt." : "Không có bài nào ở mục này."}
          </p>
        ) : (
          <Work
            key={now.key}
            d={d}
            r={r}
            studentId={now.student.id}
            name={now.student.name}
            m={now.m}
            position={`${index + 1}/${list.length}`}
            onPrev={index > 0 ? () => go(index - 1) : undefined}
            onNext={index < list.length - 1 ? () => go(index + 1) : undefined}
            onDecide={(what) => {
              onDecide(now.student.id, now.m.questionId, what);
              setPlace(index);
              // waiting for a decision: this one leaves the list and the next takes its place
              setAt(filter === "review" ? (list[index + 1]?.key ?? null) : now.key);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Work({
  d,
  r,
  studentId,
  name,
  m,
  position,
  onPrev,
  onNext,
  onDecide,
}: {
  d: AiData;
  r: Record_;
  studentId: string;
  name: string;
  m: Report["lines"][number]["marks"][number];
  position: string;
  onPrev: (() => void) | undefined;
  onNext: (() => void) | undefined;
  onDecide: (d: Decision) => void;
}) {
  const q = d.questions[m.ref];
  const j = m.verdict === "waiting" ? undefined : r.judged[studentId]?.[m.questionId];
  const a = reportAnswer(d, r, m.ref);
  const photos = d.photos
    .filter((p) => p.studentId === studentId && p.questionId === m.questionId)
    .sort((x, y) => Number(!!x.old) - Number(!!y.old));
  const [note, setNote] = useState(j?.note ?? "");
  const [share, setShare] = useState(
    j?.verdict === "partly" ? Math.min(0.75, Math.max(0.25, Math.round(j.share * 4) / 4)) : 0.5,
  );
  /** the lines of handwriting as the teacher left them, kept before the conclusion approves them */
  const saveLines = useRef<(() => Promise<void>) | null>(null);
  const [busy, setBusy] = useState(false);
  const [inkError, setInkError] = useState("");
  const decide = async (verdict: Verdict) => {
    // the AI's reason for "wrong" does not go with "right" or "send it again"
    const stale = (verdict === "right" || verdict === "unclear") && verdict !== j?.verdict;
    setBusy(true);
    setInkError("");
    try {
      await saveLines.current?.();
    } catch (e) {
      setInkError(`Chưa lưu được chữ đã sửa: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
      return;
    }
    setBusy(false);
    onDecide({ verdict, share, note: stale && note === (j?.note ?? "") ? "" : note.trim() });
  };
  const mine = j && j.verdict !== "other" ? j.verdict : undefined;
  return (
    <>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1">
          <b>{name}</b> · {m.label}
        </p>
        <Button
          size="icon"
          variant="outline"
          aria-label="Bài trước"
          disabled={!onPrev}
          onClick={onPrev}
        >
          <ChevronLeft />
        </Button>
        <span className="text-sm tabular-nums text-muted-foreground">{position}</span>
        <Button
          size="icon"
          variant="outline"
          aria-label="Bài sau"
          disabled={!onNext}
          onClick={onNext}
        >
          <ChevronRight />
        </Button>
      </div>
      <details className="rounded-lg border p-2 text-sm">
        <summary className="cursor-pointer font-semibold">Đề và đáp án chuẩn</summary>
        <div className="mt-2 grid gap-2">
          <ExamMath text={q?.text ?? ""} />
          {q?.image && <img src={q.image} alt="Hình của đề" className="max-h-56 w-auto" />}
          <p>
            <b>Đáp án:</b> <ExamMath text={a?.answer || "chưa có"} />
          </p>
          {a?.solution && <ExamMath text={a.solution} className="text-muted-foreground" />}
          {a?.by === "ai" && !a.sure && (
            <p className="text-red-700">
              Đáp án này do AI giải và chưa chắc đúng. Thầy cô xem ở mục “Đáp án dùng để chấm”.
            </p>
          )}
        </div>
      </details>
      {j && j.verdict !== "right" && (
        <section
          aria-label="Lý do"
          className={`grid gap-1 rounded-lg border p-3 text-sm ${TONE[j.verdict]}`}
        >
          <b>
            {j.ok ? "Thầy cô" : "AI"}: {VERDICT_LABEL[j.verdict]}. Lý do:
          </b>
          <ExamMath
            text={note.trim() || j.unclear || "Chưa ghi lý do."}
            className="whitespace-pre-line"
          />
          {note.trim() && j.unclear && (
            <div>
              <b>Chưa rõ:</b> <ExamMath text={j.unclear} />
            </div>
          )}
        </section>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="grid content-start gap-2">
          {photos.map((p) => (
            <figure key={p.id}>
              <a href={p.url} target="_blank" rel="noreferrer">
                <img
                  src={p.url}
                  alt={`Bài làm của ${name}`}
                  className={`w-full rounded border bg-white ${p.old ? "opacity-60" : ""}`}
                />
              </a>
              {p.old && (
                <figcaption className="text-xs text-muted-foreground">
                  Ảnh cũ, em đã gửi lại bài khác
                </figcaption>
              )}
            </figure>
          ))}
        </div>
        <div className="grid content-start gap-3 text-sm">
          {j ? (
            <>
              <p className="flex flex-wrap items-center gap-2">
                <span className={`rounded border px-2 py-1 font-semibold ${TONE[j.verdict]}`}>
                  {j.ok ? "Thầy cô: " : "AI: "}
                  {VERDICT_LABEL[j.verdict]}
                </span>
                {j.ok && (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <Check className="h-4 w-4" /> đã duyệt
                  </span>
                )}
              </p>
              <InkInline
                photos={photos.filter((p) => !p.old).map((p) => ({ id: p.id, url: p.url }))}
                read={j.read}
                saver={saveLines}
              />
            </>
          ) : (
            <p className="text-muted-foreground">
              AI chưa chấm câu này. Thầy cô kết luận luôn thì AI bỏ qua.
            </p>
          )}
          <label className="grid gap-1">
            <b>Lý do gửi học sinh</b>
            <Textarea
              rows={4}
              value={note}
              maxLength={1000}
              placeholder="Sai ở bước nào, vì sao (công thức đặt giữa hai dấu $)"
              onChange={(e) => setNote(e.target.value)}
            />
            <span className="text-xs text-muted-foreground">
              Thầy cô sửa được. Bấm kết luận bên dưới là duyệt luôn lý do này; học sinh thấy khi
              thầy cô gửi kết quả.
            </span>
          </label>
          <div className="grid gap-2">
            <b>Thầy cô kết luận</b>
            <div className="grid grid-cols-2 gap-2">
              {CHOICES.map(([v, label]) => (
                <Button
                  key={v}
                  variant={mine === v ? "default" : "outline"}
                  disabled={busy}
                  onClick={() => void decide(v)}
                >
                  {mine === v && !j?.ok ? `Đồng ý: ${SHORT[v]}` : label}
                </Button>
              ))}
            </div>
            {inkError && <p className="text-destructive">{inkError}</p>}
            <label className="flex items-center gap-2 text-muted-foreground">
              Đúng một phần thì tính
              <select
                className="entry-select w-auto"
                value={share}
                onChange={(e) => setShare(Number(e.target.value))}
              >
                {[0.25, 0.5, 0.75].map((n) => (
                  <option key={n} value={n}>
                    {n * 100}% điểm của câu
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
    </>
  );
}
