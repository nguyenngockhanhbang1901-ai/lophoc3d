// The sub-scores (điểm phụ) of one student's TX column: every mark with its name, editable and
// deletable one by one; how the column's mark is worked out (average or sum); one more sub-score
// column. Green 10s came from the bonus: they stay until deleted here, after a warning.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { saveSub, updateBook, type BookData } from "@/lib/gradebook/gradebook.functions";
import {
  MAX_SUBS,
  formatScore,
  netBonus,
  parseScore,
  scoreClass,
  withExtraSub,
  type BookColumn,
} from "@/lib/gradebook/scores";
import type { Student } from "./ScoreGrid";
import { errorText } from "./files";

export function SubScoresDialog({
  data,
  student,
  columnKey,
  onClose,
  onChanged,
}: {
  data: BookData;
  student: Student;
  columnKey: string;
  onClose: () => void;
  /** reload the book (the column's mark and the bonus are worked out on the server) */
  onChanged: () => Promise<void>;
}) {
  const save = useServerFn(saveSub);
  const update = useServerFn(updateBook);
  const col = data.book.columns.find((c) => c.key === columnKey)!;
  const subs = col.subs!;
  const cells = data.subs.filter((s) => s.studentId === student.id && s.key === columnKey);
  const mark = data.scores.find((s) => s.studentId === student.id && s.key === columnKey)?.num;
  const target = data.book.bonusTarget ?? data.book.columns.find((c) => c.kind === "tx")?.key;
  const bonus = data.bonus.find((b) => b.studentId === student.id);
  const left = columnKey === target ? netBonus(bonus) : 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await task();
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const saveColumns = (columns: BookColumn[]) =>
    update({ data: { bookId: data.book.id, columns } });

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogTitle>
          {col.label} · {student.fullName}
        </DialogTitle>
        <DialogDescription>
          Điểm {col.label}:{" "}
          <b className={scoreClass(mark)}>
            {mark === null || mark === undefined ? "—" : formatScore(mark)}
          </b>{" "}
          ({subs.mode === "sum" ? "tổng" : "trung bình"} {cells.length} điểm phụ
          {left ? `, ${left > 0 ? "cộng" : "trừ"} thêm ${formatScore(Math.abs(left))}` : ""}, làm
          tròn 1 chữ số, tối đa 10).
        </DialogDescription>
        <label className="flex items-center gap-2 text-sm">
          Cách tính điểm chính
          <select
            className="entry-select"
            value={subs.mode}
            disabled={busy}
            onChange={(e) =>
              void run(() =>
                saveColumns(
                  data.book.columns.map((c) =>
                    c.key === columnKey
                      ? { ...c, subs: { ...subs, mode: e.target.value as "avg" | "sum" } }
                      : c,
                  ),
                ),
              )
            }
          >
            <option value="avg">Tính trung bình</option>
            <option value="sum">Tính tổng</option>
          </select>
          <span className="text-xs text-muted-foreground">(cả cột {col.label})</span>
        </label>
        <div className="grid gap-1 text-sm">
          <div className="grid grid-cols-[5.5rem_5rem_1fr_auto] gap-2 px-1 text-xs text-muted-foreground">
            <span>Tên cột</span>
            <span>Điểm</span>
            <span />
            <span />
          </div>
          {subs.labels.map((name, slot) => {
            const cell = cells.find((c) => c.slot === slot);
            return (
              <SubRow
                key={`${slot}:${name}:${cell?.num ?? ""}:${cell?.green ?? ""}`}
                name={name}
                value={cell?.num ?? null}
                green={!!cell?.green}
                busy={busy}
                onRename={(n) =>
                  void run(() =>
                    saveColumns(
                      data.book.columns.map((c) =>
                        c.key === columnKey
                          ? {
                              ...c,
                              subs: {
                                ...subs,
                                labels: subs.labels.map((l, i) => (i === slot ? n : l)),
                              },
                            }
                          : c,
                      ),
                    ),
                  )
                }
                onSave={(num) =>
                  void run(() =>
                    save({
                      data: {
                        bookId: data.book.id,
                        studentId: student.id,
                        key: columnKey,
                        slot,
                        num,
                      },
                    }),
                  )
                }
              />
            );
          })}
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy || subs.labels.length >= MAX_SUBS}
            onClick={() => void run(() => saveColumns(withExtraSub(data.book.columns, columnKey)))}
          >
            <Plus /> Thêm cột điểm phụ ({subs.labels.length}/{MAX_SUBS})
          </Button>
          <Button onClick={onClose} disabled={busy}>
            Xong
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Ô xanh là điểm 10 đổi từ điểm cộng (khi điểm cộng trừ đi điểm trừ vượt quá 10); nhập điểm
          vào ô của nó thì điểm xanh tự chuyển sang ô kế tiếp.
        </p>
      </DialogContent>
    </Dialog>
  );
}

function SubRow({
  name,
  value,
  green,
  busy,
  onRename,
  onSave,
}: {
  name: string;
  value: number | null;
  green: boolean;
  busy: boolean;
  onRename: (name: string) => void;
  onSave: (num: number | null) => void;
}) {
  const [label, setLabel] = useState(name);
  const [text, setText] = useState(formatScore(value));
  const parsed = parseScore(text);
  const bad = parsed === "invalid";
  function commit() {
    if (bad || parsed === value) return;
    if (parsed === null && green && !confirmGreen()) {
      setText(formatScore(value));
      return;
    }
    onSave(parsed);
  }
  return (
    <div
      className={`grid grid-cols-[5.5rem_5rem_1fr_auto] items-center gap-2 rounded px-1 py-0.5 ${green ? "bg-emerald-50" : ""}`}
    >
      <Input
        aria-label={`Tên cột ${name}`}
        className="h-8"
        maxLength={12}
        value={label}
        disabled={busy}
        onChange={(e) => setLabel(e.target.value)}
        onBlur={() => label.trim() && label.trim() !== name && onRename(label.trim())}
      />
      <Input
        aria-label={`Điểm ${name}`}
        inputMode="decimal"
        className={`h-8 text-center ${bad ? "border-red-500" : ""} ${green ? "border-emerald-500 font-semibold text-emerald-700" : scoreClass(typeof parsed === "number" ? parsed : null)}`}
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      <span className="text-xs text-emerald-700">{green ? "Từ điểm cộng" : ""}</span>
      <button
        type="button"
        aria-label={`Xóa điểm ${name}`}
        className="rounded p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-30"
        disabled={busy || value === null}
        onClick={() => {
          if (green ? !confirmGreen() : !confirm(`Xóa điểm ${name}?`)) return;
          onSave(null);
        }}
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}

function confirmGreen(): boolean {
  return confirm(
    "Điểm 10 xanh này được đổi từ điểm cộng của học sinh. Xóa thì mất luôn 10 điểm này (không trả lại thành điểm cộng). Vẫn xóa?",
  );
}
