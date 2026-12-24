// "Kết quả học tập" → Sổ điểm: the student's own marks from the teacher's gradebooks, read only.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BookOpenCheck } from "lucide-react";
import { BonusLines } from "@/components/gradebook/BonusLines";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { BonusDetails } from "@/lib/gradebook/bonus-details";
import { averageIf, averageNow, comingExams, needed, TARGETS } from "@/lib/gradebook/forecast";
import { myBonus, myGrades } from "@/lib/gradebook/student.functions";
import { yearAverages, type StudentBook } from "@/lib/gradebook/student-view";
import {
  formatNumber,
  formatScore,
  parseScore,
  RANK_LABEL,
  scoreClass,
  type Rank,
} from "@/lib/gradebook/scores";

const RANK_CLASS: Record<Rank, string> = {
  tot: "border-emerald-300 bg-emerald-50 text-emerald-700",
  kha: "border-sky-300 bg-sky-50 text-sky-700",
  dat: "border-amber-300 bg-amber-50 text-amber-700",
  chua_dat: "border-red-300 bg-red-50 text-red-700",
};
const TERM = { 1: "Học kỳ I", 2: "Học kỳ II" } as const;

export function GradesList({ token }: { token: string }) {
  const load = useServerFn(myGrades);
  const [books, setBooks] = useState<StudentBook[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { token } })
      .then((r) => setBooks(r.books))
      .catch((e) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại"));
  }, [load, token]);
  if (error) return <p className="error-note">{error}</p>;
  if (!books) return <p className="text-sm text-muted-foreground">Đang tải…</p>;
  if (!books.length)
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        Giáo viên chưa nhập điểm cho lớp em.
      </p>
    );
  const years = yearAverages(books);
  return (
    <div className="space-y-4">
      {books.map((b) => (
        <BookCard key={b.id} book={b} token={token} />
      ))}
      {years.length > 0 && (
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 text-sm font-semibold">Điểm trung bình cả năm</p>
          <ul className="space-y-1 text-sm">
            {years.map((y) => (
              <li key={`${y.subject}-${y.schoolYear}`} className="flex justify-between">
                <span>
                  {y.subject} · {y.schoolYear}
                </span>
                <b className={scoreClass(y.value)}>{formatScore(y.value)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Điểm do giáo viên nhập, em chỉ xem được. Dấu * là điểm trung bình tạm tính khi chưa đủ các
        cột điểm. Ô điểm phụ màu xanh là điểm 10 được đổi từ điểm cộng.
      </p>
    </div>
  );
}

function BookCard({ book, token }: { book: StudentBook; token: string }) {
  const [side, setSide] = useState<"plus" | "minus" | null>(null);
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <header className="flex flex-wrap items-center gap-2 border-b bg-sky-50 px-4 py-3">
        <BookOpenCheck className="h-5 w-5 text-sky-600" />
        <h3 className="font-semibold text-sky-900">{book.subject}</h3>
        <span className="text-sm text-muted-foreground">
          {TERM[book.semester]} · {book.schoolYear}
        </span>
      </header>
      <div className="grid grid-cols-3 gap-2 p-4 sm:grid-cols-4 md:grid-cols-6">
        {book.marks.map((m) => (
          <div key={m.key} className="rounded-lg border bg-background p-2 text-center">
            <p className="text-xs font-medium text-muted-foreground">{m.label}</p>
            <p className={`text-lg font-bold ${scoreClass(m.value)}`}>
              {m.kind === "dg" ? (m.text ?? "—") : m.value === null ? "—" : formatScore(m.value)}
            </p>
            {m.subs && m.subs.some((s) => s.num !== null) && (
              <div className="mt-1 grid gap-1">
                {(m.subs.some((s) => s.part) ? (["lop", "onl"] as const) : [undefined]).map(
                  (part) => {
                    const list = m.subs!.filter((s) => s.part === part);
                    if (!list.length) return null;
                    return (
                      <div key={part ?? "all"}>
                        {part ? (
                          <p className="text-[10px] text-muted-foreground">
                            {part === "lop" ? "Ở lớp" : "Online"}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap justify-center gap-1">
                          {list.map((s, i) => (
                            <span
                              key={i}
                              title={s.label}
                              className={`rounded px-1 text-[11px] ${
                                s.green
                                  ? "bg-emerald-500 text-white"
                                  : s.num === null
                                    ? "bg-muted text-muted-foreground"
                                    : part === "onl"
                                      ? "bg-violet-100 text-violet-900"
                                      : "bg-sky-100 text-sky-900"
                              }`}
                            >
                              {s.num === null ? "·" : formatScore(s.num)}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setSide("plus")}
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-center hover:border-emerald-400"
          title={book.bonus.column ? `Tính vào cột ${book.bonus.column}` : undefined}
        >
          <p className="text-xs font-medium text-emerald-800">Điểm cộng</p>
          <p className="text-lg font-bold text-emerald-700">
            {book.bonus.plus ? `+${formatNumber(book.bonus.plus)}` : "—"}
          </p>
          <p className="text-[11px] text-emerald-800 underline">Xem chi tiết</p>
        </button>
        <button
          type="button"
          onClick={() => setSide("minus")}
          className={`rounded-lg border p-2 text-center ${book.bonus.minus ? "border-red-200 bg-red-50" : "bg-background"}`}
          title={book.bonus.column ? `Tính vào cột ${book.bonus.column}` : undefined}
        >
          <p
            className={`text-xs font-medium ${book.bonus.minus ? "text-red-800" : "text-muted-foreground"}`}
          >
            Điểm trừ
          </p>
          <p
            className={`text-lg font-bold ${book.bonus.minus ? "text-red-700" : "text-muted-foreground"}`}
          >
            {book.bonus.minus ? `−${formatNumber(book.bonus.minus)}` : "—"}
          </p>
          <p
            className={`text-[11px] underline ${book.bonus.minus ? "text-red-800" : "text-muted-foreground"}`}
          >
            Xem chi tiết
          </p>
        </button>
      </div>
      {side && <BonusDialog book={book} token={token} side={side} onClose={() => setSide(null)} />}
      <footer className="flex flex-wrap items-center gap-3 border-t bg-emerald-50/40 px-4 py-3">
        <span className="text-sm font-semibold">Điểm TB môn</span>
        <span
          className={`rounded-md px-3 py-1 text-lg font-bold ${
            book.average === null ? "bg-muted text-muted-foreground" : "bg-emerald-600 text-white"
          }`}
        >
          {book.average === null ? "—" : formatScore(book.average)}
          {book.provisional && "*"}
        </span>
        {book.rank && (
          <span
            className={`rounded-md border px-2 py-0.5 text-sm font-semibold ${RANK_CLASS[book.rank]}`}
          >
            {RANK_LABEL[book.rank]}
          </span>
        )}
      </footer>
      <Forecast book={book} />
    </section>
  );
}

/** What the exams still to come must bring, and what a guessed mark would make of the average. */
function Forecast({ book }: { book: StudentBook }) {
  const [guess, setGuess] = useState("");
  const coming = comingExams(book.marks);
  if (!coming.length || averageNow(book.marks) === null) return null;
  const mark = parseScore(guess);
  const then = typeof mark === "number" ? averageIf(book.marks, mark) : null;
  const exams = coming.join(" và ");
  return (
    <div className="grid gap-3 border-t px-4 py-3 text-sm">
      <p className="font-semibold">Dự báo điểm trung bình môn</p>
      <ul className="grid grid-cols-3 gap-2 text-center">
        {TARGETS.map((t) => {
          const n = needed(book.marks, t);
          return (
            <li key={t} className="rounded-lg border p-2">
              <p className="text-xs text-muted-foreground">Để đạt {formatScore(t)}</p>
              <p className="font-bold">
                {n.kind === "mark"
                  ? `${exams} từ ${formatScore(n.mark)}`
                  : n.kind === "sure"
                    ? "Chắc chắn đạt"
                    : "Không kịp"}
              </p>
            </li>
          );
        })}
      </ul>
      <label className="flex flex-wrap items-center gap-2">
        Nếu {exams} được
        <Input
          className="h-9 w-20"
          inputMode="decimal"
          placeholder="7,0"
          value={guess}
          onChange={(e) => setGuess(e.target.value)}
        />
        điểm thì trung bình môn là
        <b className={scoreClass(then)}>{then === null ? "…" : formatScore(then)}</b>
      </label>
    </div>
  );
}

/** What the student was given or lost: what for, which day, why. */
function BonusDialog({
  book,
  token,
  side,
  onClose,
}: {
  book: StudentBook;
  token: string;
  side: "plus" | "minus";
  onClose: () => void;
}) {
  const load = useServerFn(myBonus);
  const [details, setDetails] = useState<BonusDetails | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { token, bookId: book.id } })
      .then(setDetails)
      .catch((e) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại"));
  }, [load, token, book.id]);
  const total = book.bonus[side];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto">
        <DialogTitle>
          {side === "plus" ? "Điểm cộng" : "Điểm trừ"} môn {book.subject}
          {total ? `: ${side === "plus" ? "+" : "−"}${formatNumber(total)}` : ""}
        </DialogTitle>
        <DialogDescription>
          {TERM[book.semester]}
          {book.bonus.column ? ` · tính vào cột ${book.bonus.column}` : ""}
        </DialogDescription>
        {error ? (
          <p className="error-note">{error}</p>
        ) : details ? (
          <BonusLines details={details} side={side} />
        ) : (
          <p className="text-sm text-muted-foreground">Đang tải…</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
