// The sub-scores (điểm phụ) of one student's TX column, laid out as a small score sheet: how the
// column's mark is worked out, the student's manual bonus (when this column takes the bonus), a
// row of sub-score columns (rename by clicking a name, one more with "Thêm cột"), and the mark
// with its level (Tốt / Khá / Đạt / Chưa đạt). Changes stay a draft until Lưu; Hoàn tác drops
// them. Green 10s came from the bonus: removing one asks first.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3, CalendarCheck, Info, Minus, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  deleteSubColumn,
  saveBonus,
  saveSub,
  updateBook,
  type BookData,
} from "@/lib/gradebook/gradebook.functions";
import {
  MAX_SUBS,
  RANK_LABEL,
  formatScore,
  markRank,
  netBonus,
  parseScore,
  subLabels,
  subValue,
  type Rank,
  type SubCell,
} from "@/lib/gradebook/scores";
import type { Student } from "./ScoreGrid";
import { errorText } from "./files";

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
  labels: string[];
  mode: "avg" | "sum";
  /** typed text per slot ("" = no mark) */
  texts: string[];
  plus: string;
  minus: string;
}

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
  /** reload the book (marks and the bonus are worked out on the server) */
  onChanged: () => Promise<void>;
}) {
  const save = useServerFn(saveSub);
  const update = useServerFn(updateBook);
  const bonusFn = useServerFn(saveBonus);
  const removeFn = useServerFn(deleteSubColumn);
  const col = data.book.columns.find((c) => c.key === columnKey)!;
  const subs = col.subs!;
  const cells: SubCell[] = data.subs
    .filter((s) => s.studentId === student.id && s.key === columnKey)
    .map((s) => ({ slot: s.slot, num: s.num, green: s.green }));
  const target = data.book.bonusTarget ?? data.book.columns.find((c) => c.kind === "tx")?.key;
  const takesBonus = columnKey === target;
  const bonus = data.bonus.find((b) => b.studentId === student.id);

  const initial = useMemo<Draft>(
    () => ({
      labels: subs.labels,
      mode: subs.mode,
      texts: subs.labels.map((_, i) => formatScore(cells.find((c) => c.slot === i)?.num ?? null)),
      plus: formatScore(bonus?.plus || null),
      minus: formatScore(bonus?.minus || null),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  );
  const [draft, setDraft] = useState<Draft>(initial);
  // the book was reloaded (a column removed, …): start again from what is saved
  useEffect(() => setDraft(initial), [initial]);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const parsed = draft.texts.map((t) => parseScore(t));
  const bad = parsed.some((p) => p === "invalid");
  const plus = parseBonus(draft.plus);
  const minus = parseBonus(draft.minus);
  const preview = useMemo(() => {
    if (bad || plus === "invalid" || minus === "invalid") return null;
    const draftCells: SubCell[] = parsed.flatMap((p, slot) =>
      typeof p === "number"
        ? [{ slot, num: p, green: !!cells.find((c) => c.slot === slot && c.green && c.num === p) }]
        : [],
    );
    const net = takesBonus
      ? netBonus({
          plus: plus ?? 0,
          minus: minus ?? 0,
          autoPlus: bonus?.autoPlus ?? 0,
          autoMinus: bonus?.autoMinus ?? 0,
          converted: bonus?.converted ?? 0,
        })
      : 0;
    return subValue(draftCells, draft.mode, net);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  async function commit() {
    if (bad || plus === "invalid" || minus === "invalid") {
      setError("Điểm là số từ 0 đến 10; điểm cộng/trừ từ 0 đến 99, tối đa 2 chữ số thập phân");
      return;
    }
    const removedGreen = cells.some((c) => c.green && parsed[c.slot] === null);
    if (
      removedGreen &&
      !confirm(
        "Bạn đang xóa điểm 10 xanh (đổi từ điểm cộng của học sinh). Xóa thì mất luôn 10 điểm này, không trả lại thành điểm cộng. Vẫn lưu?",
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
              c.key === columnKey ? { ...c, subs: { labels: draft.labels, mode: draft.mode } } : c,
            ),
          },
        });
      for (let slot = 0; slot < parsed.length; slot++) {
        const p = parsed[slot] as number | null;
        const was = cells.find((c) => c.slot === slot)?.num ?? null;
        if (p === was) continue;
        await save({
          data: { bookId: data.book.id, studentId: student.id, key: columnKey, slot, num: p },
        });
      }
      if (
        takesBonus &&
        ((plus ?? 0) !== (bonus?.plus ?? 0) || (minus ?? 0) !== (bonus?.minus ?? 0))
      )
        await bonusFn({
          data: {
            bookId: data.book.id,
            studentId: student.id,
            plus: plus ?? 0,
            minus: minus ?? 0,
            note: "",
          },
        });
      await onChanged();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  /** Remove a sub-score column: a new one not saved yet just goes; a saved one for the whole class. */
  async function removeColumn(i: number) {
    if (i >= subs.labels.length) {
      set({
        labels: draft.labels.filter((_, j) => j !== i),
        texts: draft.texts.filter((_, j) => j !== i),
      });
      return;
    }
    if (draft.labels.length <= 1) {
      setError("Phải còn ít nhất một cột điểm phụ (muốn bỏ hẳn thì tắt trong Cài đặt sổ).");
      return;
    }
    const marks = data.subs.filter((s) => s.key === columnKey && s.slot === i).length;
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
      await removeFn({ data: { bookId: data.book.id, key: columnKey, slot: i } });
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const rank = preview === null ? null : markRank(preview);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] gap-0 overflow-y-auto p-0 sm:max-w-2xl [&>button]:hidden">
        <header className="flex items-center gap-3 rounded-t-lg bg-blue-50/70 px-5 py-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-blue-600 text-white shadow">
            <CalendarCheck size={26} aria-hidden />
          </span>
          <DialogTitle className="flex-1 text-xl font-bold text-slate-900 sm:text-2xl">
            {col.label} - {student.fullName}
          </DialogTitle>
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
                {takesBonus ? ", cộng thêm (điểm cộng − điểm trừ) trước khi chia" : ""}; làm tròn 1
                chữ số, trong khoảng 0–10.
              </p>
              <p className="mt-2">
                Xếp loại theo ngưỡng của Thông tư 22/2021: Tốt từ 8,0 · Khá từ 6,5 · Đạt từ 5,0 ·
                dưới 5,0 là Chưa đạt.
              </p>
              <p className="mt-2">
                Ô xanh là điểm 10 đổi từ điểm cộng (khi điểm cộng trừ đi điểm trừ vượt quá 10); nhập
                điểm vào ô đó thì điểm xanh tự chuyển sang ô kế tiếp. Bấm tên cột để đổi tên.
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
                  auto={bonus?.autoPlus ?? 0}
                  disabled={busy}
                  onChange={(v) => set({ plus: v })}
                />
                <BonusBox
                  tone="minus"
                  label="Điểm trừ"
                  value={draft.minus}
                  auto={bonus?.autoMinus ?? 0}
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

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-sky-100">
                  <th className="sticky left-0 w-24 border-r border-sky-200 bg-sky-100 px-3 py-3 text-left font-bold">
                    Tên cột
                  </th>
                  {draft.labels.map((name, i) => (
                    <th
                      key={i}
                      className="group relative min-w-[92px] border-r border-sky-200 px-2 py-2 pr-6 font-bold text-sky-900"
                    >
                      {editing === i ? (
                        <input
                          autoFocus
                          aria-label={`Tên cột ${name}`}
                          maxLength={12}
                          defaultValue={name}
                          className="w-20 rounded border px-1 py-0.5 text-center"
                          onBlur={(e) => {
                            const n = e.target.value.trim();
                            if (n) set({ labels: draft.labels.map((l, j) => (j === i ? n : l)) });
                            setEditing(null);
                          }}
                          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                        />
                      ) : (
                        <button
                          type="button"
                          className="rounded px-1 hover:bg-blue-100"
                          title="Bấm để đổi tên cột"
                          onClick={() => setEditing(i)}
                        >
                          {name}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Xóa cột ${name}`}
                        title={`Xóa cột ${name}`}
                        disabled={busy}
                        onClick={() => void removeColumn(i)}
                        className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1 text-red-500 opacity-60 hover:bg-red-50 hover:opacity-100 focus:opacity-100 disabled:opacity-30"
                      >
                        <Trash2 size={14} />
                      </button>
                    </th>
                  ))}
                  <th className="min-w-[120px] bg-white px-2 py-2">
                    <button
                      type="button"
                      disabled={busy || draft.labels.length >= MAX_SUBS}
                      onClick={() => {
                        const next = subLabels(
                          data.book.columns,
                          columnKey,
                          draft.labels.length + 1,
                        ).pop()!;
                        set({ labels: [...draft.labels, next], texts: [...draft.texts, ""] });
                      }}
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
                  <th className="sticky left-0 border-r bg-white px-3 py-3 text-left font-bold">
                    Điểm
                  </th>
                  {draft.texts.map((t, i) => {
                    const green = cells.some((c) => c.slot === i && c.green) && parsed[i] === 10;
                    const p = parsed[i];
                    return (
                      <td key={i} className="border-r px-2 py-2">
                        <input
                          aria-label={`Điểm ${draft.labels[i]}`}
                          inputMode="decimal"
                          value={t}
                          disabled={busy}
                          title={green ? "Điểm 10 đổi từ điểm cộng" : undefined}
                          onChange={(e) =>
                            set({
                              texts: draft.texts.map((x, j) => (j === i ? e.target.value : x)),
                            })
                          }
                          className={`h-10 w-full rounded-lg border px-2 text-center text-base shadow-sm outline-none focus:border-blue-500 ${
                            p === "invalid"
                              ? "border-red-500"
                              : green
                                ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-700"
                                : "bg-white"
                          }`}
                        />
                      </td>
                    );
                  })}
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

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

function BonusBox({
  tone,
  label,
  value,
  auto,
  disabled,
  onChange,
}: {
  tone: "plus" | "minus";
  label: string;
  value: string;
  auto: number;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  const plus = tone === "plus";
  return (
    <label
      className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${plus ? "border-emerald-200 bg-emerald-50/70" : "border-red-200 bg-red-50/70"}`}
      title={`Nhập tay; tự động theo ghi nhận: ${plus ? "+" : "−"}${formatScore(auto) || 0}`}
    >
      <span
        className={`grid size-7 shrink-0 place-items-center rounded-full text-white ${plus ? "bg-emerald-600" : "bg-red-500"}`}
      >
        {plus ? <Plus size={16} /> : <Minus size={16} />}
      </span>
      <span className={`text-sm ${plus ? "text-emerald-800" : "text-red-800"}`}>
        {label}
        {auto ? (
          <span className="block text-[11px] leading-tight opacity-80">
            + tự động {formatScore(auto)}
          </span>
        ) : null}
      </span>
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
