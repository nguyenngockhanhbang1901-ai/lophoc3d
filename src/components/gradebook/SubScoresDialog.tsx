// The sub-scores (điểm phụ) of one student's TX column, laid out as a small score sheet: how the
// column's mark is worked out, the student's bonus/penalty (when this column takes the bonus; the
// boxes and "Ghi nhận trong tiết" are kept in step on the server), the sub-score table(s) and the
// mark with its level (Tốt / Khá / Đạt / Chưa đạt). One table is shared by the class; a split
// column has "Điểm ở lớp" (this student only: adding/removing columns touches no one else) and
// "Điểm kiểm tra online" (the class's columns, where exams write). Changes stay a draft until
// Lưu; Hoàn tác drops them. Green 10s came from the bonus: removing one asks first.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  BarChart3,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Info,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  deleteSubColumn,
  saveBonus,
  saveClassSubs,
  saveSub,
  updateBook,
  type BookData,
} from "@/lib/gradebook/gradebook.functions";
import {
  MAX_SUBS,
  ONLINE_BASE,
  RANK_LABEL,
  classCells,
  formatNumber,
  formatScore,
  markRank,
  isWholeMark,
  parseScore,
  shownBonus,
  subLabels,
  subSlot,
  subValue,
  type Rank,
  type SubCell,
} from "@/lib/gradebook/scores";
import type { Student } from "./ScoreGrid";
import { errorText } from "./files";
import { selectOnFocus, typedText } from "./score-typing";

const RANK_STYLE: Record<Rank, string> = {
  tot: "border-emerald-300 bg-emerald-50 text-emerald-700",
  kha: "border-sky-300 bg-sky-50 text-sky-700",
  dat: "border-amber-300 bg-amber-50 text-amber-700",
  chua_dat: "border-red-300 bg-red-50 text-red-700",
};
const MARK_STYLE: Record<Rank, string> = {
  tot: "bg-emerald-600",
  kha: "bg-sky-600",
  dat: "bg-amber-500",
  chua_dat: "bg-red-600",
};

interface Draft {
  /** names of the class-wide columns (the online table of a split column) */
  labels: string[];
  mode: "avg" | "sum";
  /** typed text per class-wide column ("" = no mark) */
  texts: string[];
  /** split column: this student's "Điểm ở lớp", with the slot each one was saved in */
  mine: { text: string; from: number | null }[];
  plus: string;
  minus: string;
}

export function SubScoresDialog({
  data,
  student,
  columnKey,
  onClose,
  onChanged,
  onPrev,
  onNext,
  position,
}: {
  data: BookData;
  student: Student;
  columnKey: string;
  onClose: () => void;
  /** open the same column of the student before / after in the table (saves changes first) */
  onPrev?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  /** "3/40": where this student is in the table */
  position?: string | undefined;
  /** reload the book (marks and the bonus are worked out on the server) */
  onChanged: () => Promise<void>;
}) {
  const save = useServerFn(saveSub);
  const saveMine = useServerFn(saveClassSubs);
  const update = useServerFn(updateBook);
  const bonusFn = useServerFn(saveBonus);
  const removeFn = useServerFn(deleteSubColumn);
  const col = data.book.columns.find((c) => c.key === columnKey)!;
  const subs = col.subs!;
  const split = !!subs.split;
  const cells: SubCell[] = data.subs
    .filter((s) => s.studentId === student.id && s.key === columnKey)
    .map((s) => ({ slot: s.slot, num: s.num, green: s.green }));
  const target = data.book.bonusTarget ?? data.book.columns.find((c) => c.kind === "tx")?.key;
  const takesBonus = columnKey === target;
  const bonus = data.bonus.find((b) => b.studentId === student.id);
  const shown = shownBonus(bonus);
  const txNo =
    data.book.columns.filter((c) => c.kind === "tx").findIndex((c) => c.key === columnKey) + 1;

  const initial = useMemo<Draft>(
    () => ({
      labels: subs.labels,
      mode: subs.mode,
      texts: subs.labels.map((_, i) =>
        formatScore(cells.find((c) => c.slot === subSlot(col, i))?.num ?? null),
      ),
      mine: split ? classCells(cells).map((c) => ({ text: formatScore(c.num), from: c.slot })) : [],
      plus: formatNumber(shown.plus || null),
      minus: formatNumber(shown.minus || null),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, student.id],
  );
  const [draft, setDraft] = useState<Draft>(initial);
  // the book was reloaded (a column removed, …): start again from what is saved
  useEffect(() => setDraft(initial), [initial]);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // another student opened with ‹ ›: nothing half-typed carries over
  useEffect(() => {
    setEditing(null);
    setError("");
  }, [student.id]);

  const parsed = draft.texts.map((t) => parseScore(t));
  const parsedMine = draft.mine.map((m) => parseScore(m.text));
  const bad = [...parsed, ...parsedMine].some((p) => p === "invalid");
  const plus = parseBonus(draft.plus);
  const minus = parseBonus(draft.minus);
  const greenAt = (slot: number | null, p: number | null | "invalid") =>
    slot !== null && p === 10 && cells.some((c) => c.slot === slot && c.green);
  const preview = useMemo(() => {
    if (bad || plus === "invalid" || minus === "invalid") return null;
    const draftCells: SubCell[] = [
      ...parsed.flatMap((p, i) => {
        const slot = subSlot(col, i);
        return typeof p === "number" ? [{ slot, num: p, green: greenAt(slot, p) }] : [];
      }),
      ...parsedMine.flatMap((p, i) =>
        typeof p === "number" ? [{ slot: i, num: p, green: greenAt(draft.mine[i]!.from, p) }] : [],
      ),
    ];
    const net = takesBonus ? (plus ?? 0) - (minus ?? 0) : 0;
    return subValue(draftCells, draft.mode, net);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  /** to another student: changes are saved first, and an error keeps the dialog here */
  function go(to: (() => void) | undefined) {
    if (!to || busy) return;
    if (dirty) void commit(to);
    else to();
  }

  /**
   * ← → on the keyboard do what ‹ › do. Inside a score box they still move the caret, and
   * only go to the next / previous student from the end / start of what is typed.
   */
  function onArrow(e: React.KeyboardEvent) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const to = e.key === "ArrowRight" ? onNext : onPrev;
    if (!to) return;
    const t = e.target as HTMLElement;
    if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable)
      return;
    if (t instanceof HTMLInputElement) {
      if (t.getAttribute("aria-label")?.startsWith("Tên cột")) return;
      const { selectionStart: from, selectionEnd: end, value } = t;
      if (from === null || from !== end) return;
      if (e.key === "ArrowRight" ? from !== value.length : from !== 0) return;
    }
    e.preventDefault();
    go(to);
  }

  async function commit(after: () => void = onClose) {
    if (bad || plus === "invalid" || minus === "invalid") {
      setError("Điểm là số từ 0 đến 10; điểm cộng/trừ từ 0 đến 99, tối đa 2 chữ số thập phân");
      return;
    }
    const keptGreen = new Set<number>();
    parsed.forEach((p, i) => greenAt(subSlot(col, i), p) && keptGreen.add(subSlot(col, i)));
    draft.mine.forEach((m, i) => greenAt(m.from, parsedMine[i]!) && keptGreen.add(m.from!));
    const removedGreen = cells.some((c) => c.green && !keptGreen.has(c.slot));
    if (
      removedGreen &&
      !confirm(
        "Bạn đang xóa (hoặc sửa) điểm 10 xanh đổi từ điểm cộng của học sinh. Xóa thì mất luôn 10 điểm này, không trả lại thành điểm cộng. Vẫn lưu?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (
        draft.mode !== subs.mode ||
        draft.labels.length !== subs.labels.length ||
        draft.labels.some((l, i) => l !== subs.labels[i])
      )
        await update({
          data: {
            bookId: data.book.id,
            columns: data.book.columns.map((c) =>
              c.key === columnKey
                ? { ...c, subs: { ...subs, labels: draft.labels, mode: draft.mode } }
                : c,
            ),
          },
        });
      if (split) {
        const before = classCells(cells);
        const items = draft.mine.flatMap((m, i) => {
          const p = parsedMine[i];
          return typeof p === "number" ? [{ num: p, from: m.from }] : [];
        });
        const same =
          items.length === before.length &&
          items.every((it, i) => it.num === before[i]!.num && it.from === before[i]!.slot);
        if (!same)
          await saveMine({
            data: { bookId: data.book.id, studentId: student.id, key: columnKey, items },
          });
      }
      for (let i = 0; i < parsed.length; i++) {
        const slot = subSlot(col, i);
        const p = parsed[i] as number | null;
        const was = cells.find((c) => c.slot === slot)?.num ?? null;
        if (p === was) continue;
        await save({
          data: { bookId: data.book.id, studentId: student.id, key: columnKey, slot, num: p },
        });
      }
      if (takesBonus && ((plus ?? 0) !== shown.plus || (minus ?? 0) !== shown.minus))
        await bonusFn({
          data: {
            bookId: data.book.id,
            studentId: student.id,
            plus: plus ?? 0,
            minus: minus ?? 0,
            note: bonus?.note ?? "",
          },
        });
      await onChanged();
      after();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  /** A class-wide column: a new one not saved yet just goes; a saved one for the whole class. */
  async function removeColumn(i: number) {
    if (i >= subs.labels.length) {
      set({
        labels: draft.labels.filter((_, j) => j !== i),
        texts: draft.texts.filter((_, j) => j !== i),
      });
      return;
    }
    if (!split && draft.labels.length <= 1) {
      setError("Phải còn ít nhất một cột điểm phụ (muốn bỏ hẳn thì tắt trong Cài đặt sổ).");
      return;
    }
    const slot = subSlot(col, i);
    const marks = data.subs.filter((s) => s.key === columnKey && s.slot === slot).length;
    const ok = confirm(
      `Xóa cột ${subs.labels[i]} của cả lớp?` +
        (marks ? ` ${marks} điểm trong cột này sẽ bị xóa.` : "") +
        " Các cột sau nó lùi lên một chỗ." +
        (dirty ? " Các thay đổi chưa lưu trong cửa sổ này sẽ bị bỏ." : ""),
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await removeFn({ data: { bookId: data.book.id, key: columnKey, slot } });
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const rank = preview === null ? null : markRank(preview);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const addShared = () => {
    const next = split
      ? `O${draft.labels.length + 1}`
      : subLabels(data.book.columns, columnKey, draft.labels.length + 1).pop()!;
    set({ labels: [...draft.labels, next], texts: [...draft.texts, ""] });
  };

  const sharedTable = (
    <SheetTable
      labels={draft.labels}
      texts={draft.texts}
      parsed={parsed}
      green={(i) => greenAt(subSlot(col, i), parsed[i]!)}
      busy={busy}
      editing={editing}
      onEdit={setEditing}
      onRename={(i, n) => set({ labels: draft.labels.map((l, j) => (j === i ? n : l)) })}
      onText={(i, t) => set({ texts: draft.texts.map((x, j) => (j === i ? t : x)) })}
      onRemove={(i) => void removeColumn(i)}
      removeTitle={(name) => `Xóa cột ${name} của cả lớp`}
      onAdd={addShared}
      canAdd={draft.labels.length < MAX_SUBS}
      empty={split ? "Chưa có cột online. Bài thi “Lấy điểm” vào đây sẽ tự thêm cột." : undefined}
    />
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        className="max-h-[92vh] gap-0 overflow-y-auto p-0 sm:max-w-2xl [&>button]:hidden"
        onKeyDown={onArrow}
        // open with the dialog itself focused, so ← → work at once
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <header className="flex items-center gap-3 rounded-t-lg bg-blue-50/70 px-5 py-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-blue-600 text-white shadow">
            <CalendarCheck size={26} aria-hidden />
          </span>
          <DialogTitle className="flex-1 text-xl font-bold text-slate-900 sm:text-2xl">
            {col.label} - {student.fullName}
          </DialogTitle>
          {onPrev || onNext ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Học sinh trước"
                title="Học sinh trước (lưu thay đổi trước khi chuyển)"
                disabled={!onPrev || busy}
                onClick={() => go(onPrev)}
                className="grid size-9 place-items-center rounded-full text-blue-600 hover:bg-blue-100 disabled:opacity-30"
              >
                <ChevronLeft size={24} />
              </button>
              {position ? (
                <span className="min-w-10 text-center text-sm tabular-nums text-slate-600">
                  {position}
                </span>
              ) : null}
              <button
                type="button"
                aria-label="Học sinh kế tiếp"
                title="Học sinh kế tiếp (lưu thay đổi trước khi chuyển)"
                disabled={!onNext || busy}
                onClick={() => go(onNext)}
                className="grid size-9 place-items-center rounded-full text-blue-600 hover:bg-blue-100 disabled:opacity-30"
              >
                <ChevronRight size={24} />
              </button>
            </div>
          ) : null}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Cách tính điểm"
                className="grid size-9 place-items-center rounded-full text-blue-600 hover:bg-blue-100"
              >
                <Info size={22} />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 text-sm leading-relaxed">
              <p>
                Điểm {col.label} = {draft.mode === "sum" ? "tổng" : "trung bình"} các điểm phụ đã có
                {split ? " (cả Điểm ở lớp và Điểm kiểm tra online)" : ""}
                {takesBonus ? ", cộng thêm (điểm cộng − điểm trừ) trước khi chia" : ""}; làm tròn 1
                chữ số, trong khoảng 0–10.
              </p>
              {takesBonus ? (
                <p className="mt-2">
                  Điểm cộng/trừ lấy từ Ghi nhận trong tiết. Sửa số ở đây rồi Lưu thì Ghi nhận trong
                  tiết được sửa theo: tăng thì thêm Phát biểu / Không làm BT hôm nay, giảm thì bỏ
                  các lượt mới nhất.
                </p>
              ) : null}
              <p className="mt-2">
                Xếp loại theo ngưỡng của Thông tư 22/2021: Tốt từ 8,0 · Khá từ 6,5 · Đạt từ 5,0 ·
                dưới 5,0 là Chưa đạt.
              </p>
              <p className="mt-2">
                Ô xanh là điểm 10 đổi từ điểm cộng (khi điểm cộng trừ đi điểm trừ vượt quá 10); nhập
                điểm vào ô đó thì điểm xanh tự chuyển sang ô kế tiếp.
                {split
                  ? " Bảng Điểm ở lớp là riêng của em này: thêm, xóa cột không ảnh hưởng bạn khác. Bảng online là chung cả lớp."
                  : " Bấm tên cột để đổi tên."}
              </p>
            </PopoverContent>
          </Popover>
        </header>
        <DialogDescription className="sr-only">
          Điểm phụ của {col.label}, điểm cộng, điểm trừ và điểm trung bình của {student.fullName}
        </DialogDescription>

        <div className="grid gap-4 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2 shadow-sm">
              <BarChart3 size={20} className="shrink-0 text-blue-600" aria-hidden />
              <select
                aria-label="Cách tính điểm chính"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                value={draft.mode}
                disabled={busy}
                onChange={(e) => set({ mode: e.target.value as "avg" | "sum" })}
              >
                <option value="avg">Tính trung bình</option>
                <option value="sum">Tính tổng</option>
              </select>
            </label>
            {takesBonus ? (
              <>
                <BonusBox
                  tone="plus"
                  label="Điểm cộng"
                  value={draft.plus}
                  disabled={busy}
                  onChange={(v) => set({ plus: v })}
                />
                <BonusBox
                  tone="minus"
                  label="Điểm trừ"
                  value={draft.minus}
                  disabled={busy}
                  onChange={(v) => set({ minus: v })}
                />
              </>
            ) : (
              <p className="self-center text-xs text-muted-foreground sm:col-span-2">
                Điểm cộng/trừ của sổ này tính vào cột{" "}
                {data.book.columns.find((c) => c.key === target)?.label ?? "TX đầu tiên"}.
              </p>
            )}
          </div>

          {split ? (
            <>
              <section className="grid gap-1.5">
                <h3 className="font-bold text-slate-800">Điểm ở lớp</h3>
                <SheetTable
                  labels={draft.mine.map((_, i) => `${txNo || 1}.${i + 1}`)}
                  texts={draft.mine.map((m) => m.text)}
                  parsed={parsedMine}
                  green={(i) => greenAt(draft.mine[i]!.from, parsedMine[i]!)}
                  busy={busy}
                  onText={(i, t) =>
                    set({ mine: draft.mine.map((m, j) => (j === i ? { ...m, text: t } : m)) })
                  }
                  onRemove={(i) => set({ mine: draft.mine.filter((_, j) => j !== i) })}
                  removeTitle={(name) => `Xóa cột ${name} của ${student.fullName}`}
                  onAdd={() => set({ mine: [...draft.mine, { text: "", from: null }] })}
                  canAdd={draft.mine.length < ONLINE_BASE}
                  empty="Chưa có điểm ở lớp. Bấm Thêm cột để nhập."
                />
              </section>
              <section className="grid gap-1.5">
                <h3 className="font-bold text-slate-800">Điểm kiểm tra online</h3>
                {sharedTable}
              </section>
            </>
          ) : (
            sharedTable
          )}

          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-1 items-center gap-3 rounded-xl bg-emerald-50/70 px-4 py-3">
              <span className="font-bold text-slate-800">Điểm TB</span>
              <span
                className={`min-w-[84px] rounded-lg px-4 py-1.5 text-center text-2xl font-bold text-white ${rank ? MARK_STYLE[rank] : "bg-slate-300"}`}
              >
                {preview === null ? "—" : formatScore(preview)}
              </span>
              <span className="h-8 w-px bg-slate-300" aria-hidden />
              <span className="text-slate-700">Xếp loại:</span>
              <span
                className={`rounded-lg border px-3 py-1 font-bold ${rank ? RANK_STYLE[rank] : "border-slate-200 text-slate-400"}`}
              >
                {rank ? RANK_LABEL[rank] : "—"}
              </span>
            </div>
            <Button
              variant="outline"
              className="h-12 rounded-xl px-5"
              disabled={busy || !dirty}
              onClick={() => {
                setDraft(initial);
                setError("");
              }}
            >
              <RotateCcw /> Hoàn tác
            </Button>
            <Button
              className="h-12 rounded-xl px-6 text-base"
              disabled={busy}
              onClick={() => (dirty ? void commit() : onClose())}
            >
              <Save /> {busy ? "Đang lưu…" : "Lưu"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** One row of named columns with a mark under each, a delete icon per column and "Thêm cột". */
function SheetTable({
  labels,
  texts,
  parsed,
  green,
  busy,
  editing,
  onEdit,
  onRename,
  onText,
  onRemove,
  removeTitle,
  onAdd,
  canAdd,
  empty,
}: {
  labels: string[];
  texts: string[];
  parsed: (number | null | "invalid")[];
  green: (i: number) => boolean;
  busy: boolean;
  /** renaming (class-wide columns only) */
  editing?: number | null;
  onEdit?: (i: number | null) => void;
  onRename?: (i: number, name: string) => void;
  onText: (i: number, text: string) => void;
  onRemove: (i: number) => void;
  removeTitle: (name: string) => string;
  onAdd: () => void;
  canAdd: boolean;
  empty?: string | undefined;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-sky-100">
            <th className="sticky left-0 w-24 border-r border-sky-200 bg-sky-100 px-3 py-3 text-left font-bold">
              Tên cột
            </th>
            {labels.map((name, i) => (
              <th
                key={i}
                className="group relative min-w-[92px] border-r border-sky-200 px-2 py-2 pr-6 font-bold text-sky-900"
              >
                {onRename && editing === i ? (
                  <input
                    autoFocus
                    aria-label={`Tên cột ${name}`}
                    maxLength={12}
                    defaultValue={name}
                    className="w-20 rounded border px-1 py-0.5 text-center"
                    onBlur={(e) => {
                      const n = e.target.value.trim();
                      if (n) onRename(i, n);
                      onEdit?.(null);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  />
                ) : onRename ? (
                  <button
                    type="button"
                    className="rounded px-1 hover:bg-blue-100"
                    title="Bấm để đổi tên cột"
                    onClick={() => onEdit?.(i)}
                  >
                    {name}
                  </button>
                ) : (
                  <span className="px-1">{name}</span>
                )}
                <button
                  type="button"
                  aria-label={removeTitle(name)}
                  title={removeTitle(name)}
                  disabled={busy}
                  onClick={() => onRemove(i)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1 text-red-500 opacity-60 hover:bg-red-50 hover:opacity-100 focus:opacity-100 disabled:opacity-30"
                >
                  <Trash2 size={14} />
                </button>
              </th>
            ))}
            {!labels.length && empty ? (
              <th className="px-3 py-2 text-left text-xs font-normal text-muted-foreground">
                {empty}
              </th>
            ) : null}
            <th className="min-w-[120px] bg-white px-2 py-2">
              <button
                type="button"
                disabled={busy || !canAdd}
                onClick={onAdd}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-dashed border-blue-300 px-2 py-2 font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40"
              >
                <span className="grid size-6 place-items-center rounded-full bg-blue-600 text-white">
                  <Plus size={15} />
                </span>
                Thêm cột
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th className="sticky left-0 border-r bg-white px-3 py-3 text-left font-bold">Điểm</th>
            {texts.map((t, i) => {
              const g = green(i);
              const p = parsed[i];
              return (
                <td key={i} className="border-r px-2 py-2">
                  <input
                    aria-label={`Điểm ${labels[i]}`}
                    inputMode="decimal"
                    value={t}
                    disabled={busy}
                    title={g ? "Điểm 10 đổi từ điểm cộng" : undefined}
                    data-score-cell={i}
                    onFocus={selectOnFocus}
                    onChange={(e) => {
                      // the first keys in a box that has a mark replace it
                      const v = typedText(e.currentTarget, t, e.target.value);
                      if (v !== e.target.value) e.target.value = v;
                      // a whole mark ("20" = 2,0; "72" = 7,2; "7,25") is put in shape and the
                      // next box of this table gets the cursor, as in the main grid
                      if (!isWholeMark(v)) return onText(i, v);
                      onText(i, formatScore(parseScore(v) as number));
                      const next = e.currentTarget
                        .closest("tr")
                        ?.querySelector<HTMLInputElement>(`[data-score-cell="${i + 1}"]`);
                      next?.focus();
                      next?.select();
                    }}
                    onBlur={(e) => {
                      const n = parseScore(e.currentTarget.value);
                      if (typeof n === "number" && formatScore(n) !== e.currentTarget.value)
                        onText(i, formatScore(n));
                    }}
                    className={`h-10 w-full rounded-lg border px-2 text-center text-base shadow-sm outline-none focus:border-blue-500 ${
                      p === "invalid"
                        ? "border-red-500"
                        : g
                          ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-700"
                          : "bg-white"
                    }`}
                  />
                </td>
              );
            })}
            {!labels.length && empty ? <td /> : null}
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function BonusBox({
  tone,
  label,
  value,
  disabled,
  onChange,
}: {
  tone: "plus" | "minus";
  label: string;
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  const plus = tone === "plus";
  return (
    <label
      className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${plus ? "border-emerald-200 bg-emerald-50/70" : "border-red-200 bg-red-50/70"}`}
      title="Tổng hiện có theo Ghi nhận trong tiết; sửa số rồi Lưu thì ghi nhận được sửa theo"
    >
      <span
        className={`grid size-7 shrink-0 place-items-center rounded-full text-white ${plus ? "bg-emerald-600" : "bg-red-500"}`}
      >
        {plus ? <Plus size={16} /> : <Minus size={16} />}
      </span>
      <span className={`text-sm ${plus ? "text-emerald-800" : "text-red-800"}`}>{label}</span>
      <input
        aria-label={label}
        inputMode="decimal"
        placeholder="0"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-16 min-w-0 flex-1 rounded-lg border bg-white px-2 text-base outline-none focus:border-blue-500"
      />
    </label>
  );
}

/** A manual bonus: 0–99, comma or dot, at most two decimals; empty = 0. */
function parseBonus(text: string): number | null | "invalid" {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return "invalid";
  return Number(t);
}
