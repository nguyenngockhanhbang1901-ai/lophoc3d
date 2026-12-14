// "Vào điểm hàng loạt": the whole class in one list, one column (or one sub-score column) at a
// time. Pick the column, then (for a column with sub-scores) which sub-score column, or a new
// one. Type down the list (Enter goes to the next student) or paste a column copied from Excel.
// Saving into a column that already has marks replaces all of them, after a warning.
import { useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ListChecks, Save, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { bulkScores, clearScoreColumns, type BookData } from "@/lib/gradebook/gradebook.functions";
import {
  MAX_SUBS,
  ONLINE_BASE,
  firstFreeSlot,
  formatScore,
  isNumeric,
  isWholeMark,
  onlineLabels,
  parseScore,
  subLabels,
  subSlot,
  type BookColumn,
  type BulkTarget,
} from "@/lib/gradebook/scores";
import { isActive, STATUS_LABEL } from "@/lib/homeroom/profiles";
import { sortedStudents } from "./ScoreGrid";
import { selectOnFocus, typedText } from "./score-typing";
import { errorText } from "./files";

interface Choice {
  value: string;
  label: string;
  target: BulkTarget;
}

/** What a column can take: its own mark, each named sub-score column, or a new one. */
export function bulkChoices(columns: BookColumn[], col: BookColumn): Choice[] {
  const subs = col.subs;
  if (!subs) {
    const own: Choice = {
      value: "column",
      label: col.kind === "tx" ? `${col.label} (cả cột, không chia điểm phụ)` : col.label,
      target: { kind: "column" },
    };
    if (col.kind !== "tx") return [own];
    const [first, second] = subLabels(columns, col.key, 2);
    return [
      own,
      {
        value: "new",
        label: `Thêm cột phụ mới ${second} (điểm đang có thành cột ${first})`,
        target: { kind: "new" },
      },
    ];
  }
  const named = subs.labels.map((l, i) => ({
    value: `slot:${subSlot(col, i)}`,
    label: subs.split ? `Online ${l}` : `Cột ${l}`,
    target: { kind: "slot", slot: subSlot(col, i) } as BulkTarget,
  }));
  const out: Choice[] = subs.split
    ? [
        {
          value: "class",
          label: "Điểm ở lớp: tự thêm cột mới cho từng em",
          target: { kind: "class" },
        },
        ...named,
      ]
    : named;
  if (subs.labels.length < MAX_SUBS) {
    const next = subs.split
      ? onlineLabels(subs.labels.length + 1).at(-1)
      : subLabels(columns, col.key, subs.labels.length + 1).at(-1);
    out.push({
      value: "new",
      label: subs.split ? `Thêm cột online mới ${next}` : `Thêm cột phụ mới ${next}`,
      target: { kind: "new" },
    });
  }
  return out;
}

export function BulkEntryDialog({
  data,
  onClose,
  onSaved,
  initialTexts,
  title,
}: {
  data: BookData;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
  /** marks already typed elsewhere (Chấm điểm & trả bài), by student id */
  initialTexts?: Record<string, string> | undefined;
  /** heading instead of "Vào điểm hàng loạt" */
  title?: string | undefined;
}) {
  const save = useServerFn(bulkScores);
  const cols = data.book.columns;
  const students = useMemo(() => sortedStudents(data), [data]);
  const [key, setKey] = useState(() => cols.find((c) => isNumeric(c))?.key ?? cols[0]?.key ?? "");
  const col = cols.find((c) => c.key === key) ?? cols[0]!;
  const choices = useMemo(() => bulkChoices(cols, col), [cols, col]);
  const [pick, setPick] = useState(() => choices[0]?.value ?? "column");
  const choice = choices.find((c) => c.value === pick) ?? choices[0]!;
  const numeric = isNumeric(col);
  const [texts, setTexts] = useState<Record<string, string>>(() => ({ ...initialTexts }));
  /** the warning shown before a change that removes marks */
  /** typing marks, or the "Xóa điểm nhiều cột" panel */
  const [mode, setMode] = useState<"enter" | "clear">("enter");
  const [confirm, setConfirm] = useState<null | "replace">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  /** the mark each student has now where this entry goes (none for a new column) */
  const current = useMemo(() => {
    const out = new Map<string, string>();
    const t = choice.target;
    if (t.kind === "column") {
      for (const s of data.scores)
        if (s.key === col.key) {
          const v = numeric ? formatScore(s.num) : (s.txt ?? "");
          if (v) out.set(s.studentId, v);
        }
    } else if (t.kind === "slot") {
      for (const s of data.subs)
        if (s.key === col.key && s.slot === t.slot && !s.green)
          out.set(s.studentId, formatScore(s.num));
    }
    return out;
  }, [data, col, numeric, choice]);

  /** "Điểm ở lớp: tự thêm cột": the class column each student's mark goes to (1.3 after 1.1, 1.2) */
  const nextClass = useMemo(() => {
    const out = new Map<string, string>();
    if (choice.target.kind !== "class") return out;
    const n = cols.filter((c) => c.kind === "tx").findIndex((c) => c.key === col.key) + 1 || 1;
    for (const st of students) {
      const cells = data.subs.filter(
        (x) => x.key === col.key && x.studentId === st.id && x.slot < ONLINE_BASE,
      );
      const slot = firstFreeSlot(cells.map((x) => ({ slot: x.slot, num: x.num, green: x.green })));
      out.set(st.id, slot < ONLINE_BASE ? `${n}.${slot + 1}` : "đủ 30");
    }
    return out;
  }, [choice, cols, col, students, data.subs]);

  const parsed = students.map((s) => {
    const text = texts[s.id] ?? "";
    if (!numeric) return { s, text, num: null, txt: text.trim() || null, bad: false };
    const v = parseScore(text);
    return { s, text, num: v === "invalid" ? null : v, txt: null, bad: v === "invalid" };
  });
  const bad = parsed.filter((p) => p.bad).length;
  const typed = parsed.filter((p) => p.num !== null || p.txt).length;
  const adds = choice.target.kind === "new" || choice.target.kind === "class";
  const replaced = adds ? 0 : current.size;
  const cleared = adds
    ? 0
    : parsed.filter((p) => current.has(p.s.id) && p.num === null && !p.txt).length;
  const where =
    choice.target.kind === "column"
      ? col.label
      : `${col.label} – ${choice.label.replace(/^Cột /, "")}`;

  const hasMarks = (t: BulkTarget) =>
    t.kind === "slot" && data.subs.some((s) => s.key === col.key && s.slot === t.slot && !s.green);

  function changeColumn(next: string) {
    setKey(next);
    const c = cols.find((x) => x.key === next);
    setPick(c ? (bulkChoices(cols, c)[0]?.value ?? "column") : "column");
    setTexts({ ...initialTexts });
    setError("");
  }

  function focusRow(i: number) {
    const el = listRef.current?.querySelector<HTMLInputElement>(`[data-row="${i}"]`);
    el?.focus();
    el?.select();
  }

  /** a column pasted from Excel fills down from the row it lands in */
  function paste(i: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (!/[\r\n]/.test(text.trim())) return;
    e.preventDefault();
    const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
    setTexts((t) => {
      const out = { ...t };
      lines.forEach((l, k) => {
        const s = students[i + k];
        if (s) out[s.id] = l.split("\t")[0]!.trim();
      });
      return out;
    });
  }

  async function run() {
    setConfirm(null);
    setBusy(true);
    setError("");
    try {
      const r = await save({
        data: {
          bookId: data.book.id,
          key: col.key,
          target: choice.target,
          cells: parsed.map((p) => ({ studentId: p.s.id, num: p.num, txt: p.txt })),
        },
      });
      const name =
        choice.target.kind === "class"
          ? `${col.label} – Điểm ở lớp`
          : r.label && r.label !== col.label
            ? `${col.label} – cột ${r.label}`
            : col.label;
      await onSaved(`Đã vào ${typed} điểm vào ${name}.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (bad) {
      setError(`Có ${bad} ô không phải điểm 0–10. Hãy sửa các ô viền đỏ.`);
      return;
    }
    if (!typed && (adds || !current.size)) {
      setError("Chưa nhập điểm nào.");
      return;
    }
    if (replaced) setConfirm("replace");
    else void run();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-lg flex-col gap-3">
        <DialogTitle className="flex items-center gap-2">
          <ListChecks size={18} />{" "}
          {mode === "clear" ? "Xóa điểm nhiều cột" : (title ?? "Vào điểm hàng loạt")}
        </DialogTitle>
        {mode === "clear" ? (
          <ClearColumns data={data} onBack={() => setMode("enter")} onDone={onSaved} />
        ) : (
          <>
            <DialogDescription>
              Chọn cột điểm, nhập lần lượt cho cả lớp (Enter để xuống học sinh kế tiếp) hoặc dán
              nguyên một cột điểm từ Excel. Gõ “72” được 7,2; “10” được 10.
            </DialogDescription>

            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                <span className="font-medium">Cột điểm</span>
                <select
                  value={col.key}
                  onChange={(e) => changeColumn(e.target.value)}
                  className="h-9 rounded-md border bg-background px-2"
                  aria-label="Cột điểm"
                >
                  {cols.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                      {c.subs ? ` (có điểm phụ)` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">
                  {col.subs || choices.length > 1 ? "Cột phụ" : "Vào"}
                </span>
                <select
                  value={choice.value}
                  onChange={(e) => {
                    setPick(e.target.value);
                    setError("");
                  }}
                  disabled={choices.length < 2}
                  className="h-9 rounded-md border bg-background px-2 disabled:opacity-70"
                  aria-label="Cột phụ"
                >
                  {choices.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                      {hasMarks(c.target) ? " · đã có điểm" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {replaced ? (
              <p className="flex items-start gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900">
                <TriangleAlert size={14} className="mt-0.5 shrink-0" />
                {where} đang có điểm của {replaced} học sinh (hiện mờ bên phải). Lưu sẽ thay thế
                toàn bộ cột này.
              </p>
            ) : choice.target.kind === "class" ? (
              <p className="text-xs text-muted-foreground">
                Mỗi em có điểm được tự thêm một cột Điểm ở lớp mới, nối tiếp các cột em đã có (ví dụ
                em đã có 1.1 và 1.2 thì điểm vào 1.3; em mới có 1.1 thì vào 1.2). Cột mỗi em sẽ nhận
                hiện ở bên phải tên. Ô để trống giữ nguyên.
              </p>
            ) : null}

            <div ref={listRef} className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
              <ol className="divide-y text-sm">
                {parsed.map((p, i) => (
                  <li
                    key={p.s.id}
                    className={`flex items-center gap-2 py-1 ${isActive(p.s.status) ? "" : "text-muted-foreground"}`}
                  >
                    <span className="w-6 shrink-0 text-right text-xs text-muted-foreground">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {p.s.fullName}
                      {!isActive(p.s.status) ? (
                        <span className="ml-1 text-xs">({STATUS_LABEL[p.s.status]})</span>
                      ) : null}
                    </span>
                    {current.has(p.s.id) ? (
                      <span
                        className="w-12 shrink-0 text-right text-xs text-muted-foreground line-through decoration-muted-foreground/40"
                        title="Điểm đang có (sẽ bị thay)"
                      >
                        {current.get(p.s.id)}
                      </span>
                    ) : nextClass.has(p.s.id) ? (
                      <span
                        className="w-12 shrink-0 text-right text-xs text-muted-foreground"
                        title="Cột Điểm ở lớp sẽ thêm cho em này"
                      >
                        → {nextClass.get(p.s.id)}
                      </span>
                    ) : (
                      <span className="w-12 shrink-0" />
                    )}
                    <input
                      data-row={i}
                      value={p.text}
                      inputMode={numeric ? "decimal" : "text"}
                      enterKeyHint="next"
                      autoComplete="off"
                      aria-label={`Điểm của ${p.s.fullName}`}
                      aria-invalid={p.bad || undefined}
                      onFocus={numeric ? selectOnFocus : undefined}
                      onChange={(e) => {
                        // the first keys in a box that has a mark replace it
                        const v = numeric
                          ? typedText(e.currentTarget, p.text, e.target.value)
                          : e.target.value;
                        if (v !== e.target.value) e.target.value = v;
                        // a whole mark ("20" = 2,0; "72" = 7,2; "7,25") goes on to the next student
                        const whole = numeric && isWholeMark(v);
                        setTexts((t) => ({
                          ...t,
                          [p.s.id]: whole ? formatScore(parseScore(v) as number) : v,
                        }));
                        if (whole) focusRow(i + 1);
                      }}
                      onPaste={(e) => paste(i, e)}
                      onBlur={(e) => {
                        // read the box itself: a move made while typing leaves this render's text behind
                        const v = parseScore(e.currentTarget.value);
                        if (numeric && typeof v === "number")
                          setTexts((t) => ({ ...t, [p.s.id]: formatScore(v) }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "ArrowDown") {
                          e.preventDefault();
                          focusRow(i + 1);
                        } else if (e.key === "ArrowUp") {
                          e.preventDefault();
                          focusRow(i - 1);
                        }
                      }}
                      className={`h-8 shrink-0 rounded-md border bg-background px-2 text-center ${numeric ? "w-16" : "w-40 text-left"} ${p.bad ? "border-destructive ring-1 ring-destructive" : ""}`}
                    />
                  </li>
                ))}
              </ol>
            </div>

            {error ? <p className="text-sm text-destructive">{error}</p> : null}

            {confirm === "replace" ? (
              <div
                role="alertdialog"
                aria-label="Xác nhận thay thế điểm"
                className="grid gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
              >
                <p className="flex items-start gap-2 font-medium">
                  <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                  Thay thế toàn bộ điểm của {where}?
                </p>
                <p>
                  Cột này đang có điểm của {replaced} học sinh. Điểm mới sẽ thay điểm cũ
                  {cleared ? (
                    <>
                      ; <b>{cleared} học sinh để trống sẽ bị xóa điểm cũ</b>
                    </>
                  ) : null}
                  . Không hoàn tác được.
                </p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setConfirm(null)}>
                    Quay lại
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => void run()}>
                    Thay thế
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Đã nhập {typed}/{students.length}
                  {choice.target.kind === "slot" && col.subs?.split
                    ? ` · cột online từ ô ${ONLINE_BASE + 1}`
                    : ""}
                </span>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
                    onClick={() => {
                      setError("");
                      setMode("clear");
                    }}
                    disabled={busy}
                  >
                    <Trash2 /> Xóa điểm nhiều cột
                  </Button>
                  <Button variant="outline" onClick={onClose} disabled={busy}>
                    Đóng
                  </Button>
                  <Button onClick={submit} disabled={busy}>
                    <Save /> {busy ? "Đang lưu…" : "Lưu"}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** One part of a column that "Xóa điểm nhiều cột" can empty on its own. */
export interface ClearPart {
  /** "all" for a plain column, "class" for a split column's "Điểm ở lớp", else the slot */
  id: string;
  label: string;
  /** sub-score slots it covers (none for a plain column) */
  slots: number[];
  marks: number;
  students: number;
}

/**
 * The parts of a column for "Xóa điểm nhiều cột": a plain column is one part; a column with
 * sub-scores has one part per named sub-score column (4.1, 4.2… or O1, O2…), and a split column
 * also its "Điểm ở lớp" (slots 0–29). Green 10s from the bonus are never counted (never cleared).
 */
export function clearParts(data: BookData, col: BookColumn): ClearPart[] {
  const count = (cells: { studentId: string }[]) => ({
    marks: cells.length,
    students: new Set(cells.map((c) => c.studentId)).size,
  });
  if (!col.subs) {
    const cells = data.scores.filter(
      (s) => s.key === col.key && (s.num !== null || (s.txt ?? "").trim() !== ""),
    );
    return [{ id: "all", label: col.label, slots: [], ...count(cells) }];
  }
  const typed = data.subs.filter((s) => s.key === col.key && !s.green);
  const parts: ClearPart[] = [];
  if (col.subs.split) {
    const slots = Array.from({ length: ONLINE_BASE }, (_, i) => i);
    parts.push({
      id: "class",
      label: "Điểm ở lớp",
      slots,
      ...count(typed.filter((s) => s.slot < ONLINE_BASE)),
    });
  }
  col.subs.labels.forEach((l, i) => {
    const slot = subSlot(col, i);
    parts.push({
      id: String(slot),
      label: col.subs!.split ? `Online ${l}` : `Cột ${l}`,
      slots: [slot],
      ...count(typed.filter((s) => s.slot === slot)),
    });
  });
  return parts;
}

/** marks of one column for the whole class: how many cells and how many students have one */
export function columnMarks(data: BookData, col: BookColumn): { marks: number; students: number } {
  if (col.subs) {
    const cells = data.subs.filter((s) => s.key === col.key && !s.green);
    return { marks: cells.length, students: new Set(cells.map((c) => c.studentId)).size };
  }
  return clearParts(data, col)[0]!;
}

/**
 * "Xóa điểm nhiều cột": tick whole columns, or single sub-score columns inside a column, then
 * every mark in them goes, after a red warning.
 */
function ClearColumns({
  data,
  onBack,
  onDone,
}: {
  data: BookData;
  onBack: () => void;
  onDone: (message: string) => void | Promise<void>;
}) {
  const clear = useServerFn(clearScoreColumns);
  const cols = data.book.columns;
  const parts = useMemo(() => new Map(cols.map((c) => [c.key, clearParts(data, c)])), [cols, data]);
  /** the parts of a column that have marks (only those can be ticked) */
  const live = (key: string) => (parts.get(key) ?? []).filter((p) => p.marks > 0);
  const filled = cols.filter((c) => live(c.key).length > 0);
  /** ticked parts, as "key|part id" */
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = (key: string, part: string) => `${key}|${part}`;
  const pickedOf = (key: string) => live(key).filter((p) => picked.has(id(key, p.id)));

  /** what will be cleared, column by column */
  const plan = filled.flatMap((c) => {
    const chosen = pickedOf(c.key);
    if (!chosen.length) return [];
    const whole = chosen.length === live(c.key).length;
    return [
      {
        col: c,
        chosen,
        whole,
        target:
          whole || !c.subs ? { key: c.key } : { key: c.key, slots: chosen.flatMap((p) => p.slots) },
        marks: chosen.reduce((n, p) => n + p.marks, 0),
        name:
          !c.subs || whole
            ? c.subs && live(c.key).length > 1
              ? `${c.label} (tất cả cột phụ)`
              : c.label
            : `${c.label} (${chosen.map((p) => p.label.replace(/^Cột /, "")).join(", ")})`,
      },
    ];
  });
  const total = plan.reduce((n, p) => n + p.marks, 0);
  const greens = data.subs.filter(
    (s) => s.green && plan.some((p) => p.col.key === s.key && p.whole),
  ).length;
  const names = plan.map((p) => p.name).join(", ");

  function set(keys: string[], on: boolean) {
    setConfirm(false);
    setPicked((p) => {
      const out = new Set(p);
      for (const k of keys) {
        if (on) out.add(k);
        else out.delete(k);
      }
      return out;
    });
  }

  async function run() {
    setBusy(true);
    setError("");
    try {
      await clear({ data: { bookId: data.book.id, targets: plan.map((p) => p.target) } });
      await onDone(`Đã xóa ${total} điểm: ${names}.`);
    } catch (e) {
      setError(errorText(e));
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }

  const allIds = filled.flatMap((c) => live(c.key).map((p) => id(c.key, p.id)));
  const allPicked = allIds.length > 0 && allIds.every((k) => picked.has(k));

  return (
    <>
      <DialogDescription>
        Chọn cột cần xóa hết điểm của lớp {data.book.className}. Cột có điểm phụ: bấm “Chọn cột phụ”
        để chỉ xóa một vài cột phụ. Tên cột và cột phụ vẫn giữ để vào điểm lại.
      </DialogDescription>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          {filled.length ? `${filled.length} cột đang có điểm` : "Sổ chưa có điểm nào"}
        </span>
        {filled.length ? (
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => set(allIds, !allPicked)}
          >
            {allPicked ? "Bỏ chọn tất cả" : "Chọn tất cả cột có điểm"}
          </button>
        ) : null}
      </div>
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        <ul className="divide-y text-sm">
          {cols.map((c) => {
            const mine = live(c.key);
            const ids = mine.map((p) => id(c.key, p.id));
            const n = pickedOf(c.key).length;
            const all = mine.length > 0 && n === mine.length;
            const subs = c.subs ? (parts.get(c.key) ?? []) : [];
            const expanded = open.has(c.key);
            const marks = mine.reduce((k, p) => k + p.marks, 0);
            return (
              <li key={c.key} className="py-1.5">
                <div
                  className={`flex items-center gap-3 ${mine.length ? "" : "text-muted-foreground"}`}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={all}
                    ref={(el) => {
                      if (el) el.indeterminate = n > 0 && !all;
                    }}
                    disabled={!mine.length || busy}
                    onChange={() => set(ids, !all)}
                    aria-label={`Xóa điểm cột ${c.label}`}
                  />
                  <span className="flex-1 font-medium">
                    {c.label}
                    {c.subs && n > 0 && !all ? (
                      <span className="ml-1 text-xs font-normal text-red-700">
                        ({n}/{mine.length} cột phụ)
                      </span>
                    ) : null}
                  </span>
                  {subs.length > 1 && mine.length ? (
                    <button
                      type="button"
                      className="text-xs text-primary hover:underline"
                      onClick={() =>
                        setOpen((o) => {
                          const out = new Set(o);
                          if (out.has(c.key)) out.delete(c.key);
                          else out.add(c.key);
                          return out;
                        })
                      }
                      aria-expanded={expanded}
                    >
                      {expanded ? "Thu gọn" : `Chọn cột phụ (${subs.length})`}
                    </button>
                  ) : null}
                  <span className="w-24 text-right text-xs text-muted-foreground">
                    {marks ? (c.subs ? `${marks} điểm phụ` : `${marks} HS có điểm`) : "trống"}
                  </span>
                </div>
                {expanded ? (
                  <ul className="ml-7 mt-1 grid gap-0.5 border-l pl-3">
                    {subs.map((p) => (
                      <li key={p.id}>
                        <label
                          className={`flex items-center gap-3 py-0.5 ${p.marks ? "cursor-pointer" : "text-muted-foreground"}`}
                        >
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            checked={picked.has(id(c.key, p.id))}
                            disabled={!p.marks || busy}
                            onChange={(e) => set([id(c.key, p.id)], e.target.checked)}
                            aria-label={`Xóa điểm ${c.label} ${p.label}`}
                          />
                          <span className="flex-1">{p.label}</span>
                          <span className="text-xs text-muted-foreground">
                            {p.marks ? `${p.students} HS có điểm` : "trống"}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {confirm ? (
        <div
          role="alertdialog"
          aria-label="Xác nhận xóa điểm"
          className="grid gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900"
        >
          <p className="flex items-start gap-2 font-medium">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" />
            Xóa toàn bộ điểm của: {names}?
          </p>
          <p>
            Sẽ xóa <b>{total} điểm</b> của lớp {data.book.className}
            {greens ? `; ${greens} điểm 10 xanh từ điểm cộng được giữ lại` : ""}. Không hoàn tác
            được.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirm(false)} disabled={busy}>
              Quay lại
            </Button>
            <Button variant="destructive" size="sm" onClick={() => void run()} disabled={busy}>
              <Trash2 /> {busy ? "Đang xóa…" : "Xóa điểm"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onBack} disabled={busy}>
            Quay lại vào điểm
          </Button>
          <Button
            variant="destructive"
            disabled={!plan.length || busy}
            onClick={() => setConfirm(true)}
          >
            <Trash2 /> Xóa điểm {plan.length ? `(${total})` : ""}
          </Button>
        </div>
      )}
    </>
  );
}
