// "Tạo đề luyện": pick the weak lessons and how many questions; the exam is made from the
// teacher's own questions and opens ready to be given to this class or student.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createPracticeExam, getPracticePool } from "@/lib/exam/insights.functions";
import type { PracticePool } from "@/lib/exam/practice-exam.server";
import { OUTSIDE } from "@/lib/exam/lessons11";
import type { QuestionKind } from "@/lib/exam/questions";
import { RateBar } from "./RateBar";

const KINDS: [QuestionKind, string, number][] = [
  ["mcq", "Trắc nghiệm", 40],
  ["tf", "Đúng/sai", 20],
  ["short", "Trả lời ngắn", 20],
];
/** Below this share of the marks a lesson is proposed. */
const WEAK = 0.65;
const ENOUGH = 12;
const NONE = { mcq: 0, tf: 0, short: 0, unseen: 0 };
const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

export function PracticeExamDialog({
  classId,
  studentId = null,
  name,
  lessons,
  onClose,
}: {
  classId: string;
  studentId?: string | null;
  /** the class ("Lớp 11A1") or the student */
  name: string;
  /** weakest first */
  lessons: { lesson: string; answers: number; rate: number }[];
  onClose: () => void;
}) {
  const load = useServerFn(getPracticePool);
  const create = useServerFn(createPracticeExam);
  const [pool, setPool] = useState<PracticePool | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(`Đề luyện – ${name}`.slice(0, 150));
  const [picked, setPicked] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<QuestionKind, string>>({
    mcq: "8",
    tf: "2",
    short: "0",
  });
  const [first, setFirst] = useState<"new" | "wrong">("new");
  const rows = useMemo(() => lessons.filter((l) => l.lesson !== OUTSIDE), [lessons]);
  const have = (lesson: string) => pool?.lessons[lesson] ?? NONE;
  const size = (lesson: string) => have(lesson).mcq + have(lesson).tf + have(lesson).short;
  useEffect(() => {
    load({ data: { classId, studentId } })
      .then((p) => {
        setPool(p);
        const usable = rows.filter((l) => p.lessons[l.lesson]);
        // the weakest lessons, as many as it takes to fill an exam
        const list: string[] = [];
        let n = 0;
        for (const l of usable) {
          if (list.length && (l.rate >= WEAK || n >= ENOUGH)) break;
          const c = p.lessons[l.lesson]!;
          list.push(l.lesson);
          n += c.mcq + c.tf;
        }
        setPicked(list);
      })
      .catch((e) => setError(message(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, classId, studentId]);
  const available = (k: QuestionKind) => picked.reduce((n, l) => n + have(l)[k], 0);
  const wanted = (k: QuestionKind, max: number) =>
    Math.min(max, Math.max(0, Math.floor(Number(counts[k]) || 0)));
  const total = KINDS.reduce((n, [k, , max]) => n + Math.min(wanted(k, max), available(k)), 0);

  async function make() {
    setBusy(true);
    setError("");
    try {
      const r = await create({
        data: {
          classId,
          studentId,
          title: title.trim(),
          // weakest first: it gets the first questions
          lessons: rows.map((l) => l.lesson).filter((l) => picked.includes(l)),
          counts: {
            mcq: wanted("mcq", 40),
            tf: wanted("tf", 20),
            short: wanted("short", 20),
          },
          first,
        },
      });
      const q = new URLSearchParams({ taoDe: r.matrixId, lop: classId });
      if (studentId) q.set("hs", studentId);
      window.location.assign(`/giao-bai?${q}`);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogTitle>Tạo đề luyện cho {name}</DialogTitle>
        <DialogDescription>
          Web lấy câu có sẵn của bạn ở các bài được chọn, bài yếu hơn được lấy trước. Tạo xong sẽ mở
          sẵn phần giao bài.
        </DialogDescription>
        {!pool && !error && (
          <p className="text-sm text-muted-foreground">Đang đọc ngân hàng đề và kết quả thi…</p>
        )}
        {pool && (
          <div className="grid gap-4 text-sm">
            <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
              {rows.map((l) => {
                const n = size(l.lesson);
                return (
                  <li key={l.lesson}>
                    <label
                      className={`grid grid-cols-[auto_1fr] items-center gap-x-3 p-2 sm:grid-cols-[auto_1fr_180px] ${n ? "cursor-pointer hover:bg-muted" : "opacity-55"}`}
                    >
                      <input
                        type="checkbox"
                        checked={picked.includes(l.lesson)}
                        disabled={!n}
                        onChange={(e) =>
                          setPicked((p) =>
                            e.target.checked ? [...p, l.lesson] : p.filter((x) => x !== l.lesson),
                          )
                        }
                      />
                      <span>
                        {l.lesson}
                        <span className="block text-xs text-muted-foreground">
                          {n
                            ? `Có ${n} câu, ${have(l.lesson).unseen} câu chưa làm`
                            : "Chưa có câu nào dùng được"}
                        </span>
                      </span>
                      <span className="col-start-2 sm:col-start-3">
                        <RateBar rate={l.rate} answers={l.answers} />
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-4">
              {KINDS.map(([k, label, max]) => (
                <label key={k} className="grid gap-1">
                  {label}
                  <Input
                    inputMode="numeric"
                    className="h-9 w-24"
                    aria-label={`Số câu ${label}`}
                    value={counts[k]}
                    onChange={(e) =>
                      setCounts((c) => ({ ...c, [k]: e.target.value.replace(/\D/g, "") }))
                    }
                  />
                  <span
                    className={`text-xs ${wanted(k, max) > available(k) ? "text-red-700" : "text-muted-foreground"}`}
                  >
                    có {available(k)} câu
                  </span>
                </label>
              ))}
              <label className="grid content-start gap-1">
                Ưu tiên
                <select
                  className="entry-select !w-auto"
                  value={first}
                  onChange={(e) => setFirst(e.target.value as "new" | "wrong")}
                >
                  <option value="new">Câu chưa làm lần nào</option>
                  <option value="wrong">Câu từng làm sai nhiều</option>
                </select>
              </label>
            </div>
            {pool.held > 0 && (
              <p className="text-xs text-muted-foreground">
                Đã chừa ra {pool.held} câu nằm trong đề chưa giao hoặc chưa đóng, để không lộ đề.
              </p>
            )}
            <label className="grid gap-1">
              Tên đề
              <Input value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
            </label>
          </div>
        )}
        {error && <p className="error-note">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button disabled={!pool || !total || !title.trim() || busy} onClick={() => void make()}>
            {busy ? "Đang tạo đề…" : `Tạo đề ${total} câu`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
