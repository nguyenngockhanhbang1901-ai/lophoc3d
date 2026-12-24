// The teacher's side of "Phúc khảo": who asked what, on the paper itself, with the answer and the
// mark in one place.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircleQuestion, PenLine } from "lucide-react";
import { PhrasePicker } from "@/components/site/PhrasePicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AskView } from "@/lib/appeals/appeals";
import { answerAppeal, setAppealRule } from "@/lib/appeals/appeals.functions";
import type { TestAppeals } from "@/lib/appeals/appeals.server";
import { formatScore, parseScore } from "@/lib/gradebook/scores";
import { PaperPages } from "./PaperPages";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const VN = "Asia/Ho_Chi_Minh";
const dayOf = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: VN }).format(new Date(iso));
const timeText = new Intl.DateTimeFormat("vi-VN", {
  timeZone: VN,
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});

export interface AppealPaper {
  studentId: string;
  fullName: string;
  score: number | null;
  url: string | null;
}

export function TeacherAppeals({
  testId,
  data,
  papers,
  open,
  onOpen: setOpen,
  onChanged,
  onMark,
}: {
  testId: string;
  data: TestAppeals;
  papers: readonly AppealPaper[];
  /** the student whose questions are on screen; kept by the page while the paper is corrected */
  open: string | null;
  onOpen: (studentId: string | null) => void;
  /** something was answered or the last day changed; a changed mark is told */
  onChanged: (mark?: { name: string; from: number | null; to: number | null }) => Promise<void>;
  /** "Sửa trên bài" for this student */
  onMark: (studentId: string) => void;
}) {
  const rule = useServerFn(setAppealRule);
  const [error, setError] = useState("");
  const rows = data.list
    .map((l) => ({
      ...l,
      paper: papers.find((p) => p.studentId === l.studentId),
      waiting: l.asks.filter((a) => !a.answer).length,
    }))
    .filter((r) => r.paper)
    .sort((a, b) => Number(!a.waiting) - Number(!b.waiting) || a.asks[0]!.at - b.asks[0]!.at);
  const waiting = rows.filter((r) => r.waiting).length;
  const shown = rows.find((r) => r.studentId === open);
  const change = (until: string | null) =>
    rule({ data: { testId, until } })
      .then(() => onChanged())
      .catch((e) => setError(message(e)));
  return (
    <section className="grid gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto flex items-center gap-2 font-semibold">
          <MessageCircleQuestion className="size-5 text-primary" /> Phúc khảo
          {waiting > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
              {waiting} em chờ trả lời
            </span>
          )}
        </h3>
        <label className="flex items-center gap-2 text-sm">
          {data.open ? "Nhận đến hết ngày" : "Đang đóng. Mở đến hết ngày"}
          <Input
            type="date"
            className="h-8 w-40"
            value={data.until ? dayOf(data.until) : ""}
            onChange={(e) => e.target.value && void change(`${e.target.value}T23:59:00+07:00`)}
          />
        </label>
        {data.open && (
          <Button size="sm" variant="outline" onClick={() => void change(null)}>
            Đóng phúc khảo
          </Button>
        )}
      </div>
      {error && <p className="error-note">{error}</p>}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {data.open
            ? "Chưa em nào hỏi. Học sinh mở bài trong “Kết quả học tập”, chạm vào chỗ thắc mắc rồi viết câu hỏi."
            : "Chưa em nào hỏi."}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rows.map((r) => (
            <li key={r.studentId}>
              <button
                type="button"
                className="flex w-full items-center gap-3 p-2 text-left text-sm hover:bg-muted/50"
                onClick={() => setOpen(r.studentId)}
              >
                <img
                  src={(r.asks.find((a) => !a.answer) ?? r.asks[0]!).cut}
                  alt=""
                  className="h-12 w-28 shrink-0 rounded border object-cover"
                />
                <span className="min-w-0 flex-1">
                  <b className="block">{r.paper!.fullName}</b>
                  <span className="block truncate text-muted-foreground">
                    {(r.asks.find((a) => !a.answer) ?? r.asks[0]!).text}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-xs font-semibold ${r.waiting ? "text-amber-800" : "text-emerald-700"}`}
                >
                  {r.waiting ? `${r.waiting} câu chờ` : "Đã trả lời"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="flex max-h-[96dvh] max-w-6xl flex-col gap-3 overflow-y-auto lg:overflow-hidden">
            <DialogTitle>Phúc khảo: {shown.paper!.fullName}</DialogTitle>
            <DialogDescription className="sr-only">Câu hỏi của học sinh trên bài</DialogDescription>
            <Answers
              key={shown.studentId}
              testId={testId}
              paper={shown.paper!}
              asks={shown.asks}
              onChanged={onChanged}
              onMark={() => onMark(shown.studentId)}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

function Answers({
  testId,
  paper,
  asks,
  onChanged,
  onMark,
}: {
  testId: string;
  paper: AppealPaper;
  asks: AskView[];
  onChanged: (mark?: { name: string; from: number | null; to: number | null }) => Promise<void>;
  onMark: () => void;
}) {
  const [active, setActive] = useState<string | null>(
    (asks.find((a) => !a.answer) ?? asks[0])?.id ?? null,
  );
  return (
    <div className="grid min-h-0 gap-4 lg:grid-cols-[1.35fr_1fr]">
      <div className="min-h-0 lg:overflow-y-auto">
        {paper.url ? (
          <PaperPages
            url={paper.url}
            active={active}
            onPin={setActive}
            pins={asks.map((a, i) => ({ ...a, key: a.id, label: String(i + 1), done: !!a.answer }))}
          />
        ) : (
          <p className="text-sm text-muted-foreground">File bài làm đã xóa trên web.</p>
        )}
      </div>
      <div className="grid min-h-0 content-start gap-3 lg:overflow-y-auto lg:pr-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="flex-1">
            Điểm hiện tại:{" "}
            <b className="text-lg">{paper.score === null ? "chưa có" : formatScore(paper.score)}</b>
          </span>
          {paper.url && (
            <Button
              size="sm"
              variant="outline"
              title="Viết, che dấu cũ, sửa điểm từng câu; file của học sinh được cập nhật"
              onClick={onMark}
            >
              <PenLine /> Sửa trên bài
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Đổi điểm ở đây thì học sinh thấy điểm mới ngay. Con số ghi trên file bài chỉ đổi khi bấm
          Sửa trên bài.
        </p>
        {asks.map((a, i) => (
          <One
            key={a.id}
            testId={testId}
            paper={paper}
            a={a}
            n={i + 1}
            on={active === a.id}
            onActive={() => setActive(a.id)}
            onChanged={onChanged}
          />
        ))}
      </div>
    </div>
  );
}

function One({
  testId,
  paper,
  a,
  n,
  on,
  onActive,
  onChanged,
}: {
  testId: string;
  paper: AppealPaper;
  a: AskView;
  n: number;
  on: boolean;
  onActive: () => void;
  onChanged: (mark?: { name: string; from: number | null; to: number | null }) => Promise<void>;
}) {
  const reply = useServerFn(answerAppeal);
  const [text, setText] = useState(a.answer?.text ?? "");
  const [score, setScore] = useState("");
  const [editing, setEditing] = useState(!a.answer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send() {
    const v = score.trim() ? parseScore(score) : undefined;
    if (v === "invalid") return setError("Điểm phải từ 0 đến 10.");
    setBusy(true);
    setError("");
    try {
      await reply({
        data: { testId, studentId: paper.studentId, id: a.id, text: text.trim(), score: v },
      });
      setEditing(false);
      setScore("");
      await onChanged(
        v !== undefined && v !== paper.score
          ? { name: paper.fullName, from: paper.score, to: v }
          : undefined,
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article
      className={`grid gap-2 rounded-lg border p-3 text-sm ${on ? "border-primary ring-1 ring-primary" : ""}`}
      onClick={onActive}
    >
      <div className="flex items-start gap-2">
        <span
          className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${a.answer ? "bg-emerald-600" : "bg-blue-700"}`}
        >
          {n}
        </span>
        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words font-medium">{a.text}</p>
        <span className="shrink-0 text-xs text-muted-foreground">{timeText.format(a.at)}</span>
      </div>
      <img src={a.cut} alt="Chỗ học sinh hỏi" className="w-full max-w-sm rounded border" />
      {editing ? (
        <>
          <Textarea
            rows={3}
            maxLength={1000}
            aria-label={`Trả lời câu ${n}`}
            placeholder="Trả lời học sinh"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <PhrasePicker value={text} maxLength={1000} onChange={setText} />
            <label className="ml-auto flex items-center gap-2">
              Điểm bài mới
              <Input
                className="h-8 w-20"
                inputMode="decimal"
                placeholder={paper.score === null ? "" : formatScore(paper.score)}
                value={score}
                onChange={(e) => setScore(e.target.value)}
              />
            </label>
            <Button size="sm" disabled={busy || !text.trim()} onClick={() => void send()}>
              {busy ? "Đang gửi…" : "Trả lời"}
            </Button>
          </div>
        </>
      ) : (
        <div className="rounded-md bg-emerald-50 p-2 text-emerald-950">
          <p className="whitespace-pre-wrap break-words">{a.answer?.text ?? text}</p>
          <div className="mt-1 flex items-center text-xs">
            <span className="flex-1">
              {a.answer &&
                a.answer.score !== a.score &&
                a.answer.score !== null &&
                `Điểm ${a.score === null ? "trống" : formatScore(a.score)} → ${formatScore(a.answer.score)}`}
            </span>
            <button type="button" className="underline" onClick={() => setEditing(true)}>
              Sửa trả lời
            </button>
          </div>
        </div>
      )}
      {error && <p className="error-note">{error}</p>}
    </article>
  );
}
