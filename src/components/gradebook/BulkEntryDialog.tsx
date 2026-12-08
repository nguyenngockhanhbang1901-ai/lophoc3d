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
    ? [{ value: "class", label: "Thêm một điểm ở lớp", target: { kind: "class" } }, ...named]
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
}: {
  data: BookData;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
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
  const [texts, setTexts] = useState<Record<string, string>>({});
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
    setTexts({});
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
          <ListChecks size={18} /> {mode === "clear" ? "Xóa điểm nhiều cột" : "Vào điểm hàng loạt"}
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
                Mỗi học sinh có điểm được thêm một điểm ở lớp mới; ô để trống giữ nguyên.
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
                      onChange={(e) => {
                        const v = e.target.value;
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

/** marks of one column for the whole class: how many cells and how many students have one */
export function columnMarks(data: BookData, col: BookColumn): { marks: number; students: number } {
  if (col.subs) {
    const cells = data.subs.filter((s) => s.key === col.key && !s.green);
    return { marks: cells.length, students: new Set(cells.map((c) => c.studentId)).size };
  }
  const cells = data.scores.filter(
    (s) => s.key === col.key && (s.num !== null || (s.txt ?? "").trim() !== ""),
  );
  return { marks: cells.length, students: cells.length };
}

/** "Xóa điểm nhiều cột": tick columns, then every mark in them goes, after a red warning. */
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
  const counts = useMemo(
    () => new Map(cols.map((c) => [c.key, columnMarks(data, c)])),
    [cols, data],
  );
  const filled = cols.filter((c) => counts.get(c.key)!.marks > 0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = cols.filter((c) => picked.has(c.key));
  const total = chosen.reduce((n, c) => n + counts.get(c.key)!.marks, 0);
  const greens = data.subs.filter((s) => s.green && picked.has(s.key)).length;
  const names = chosen.map((c) => c.label).join(", ");

  function toggle(key: string) {
    setConfirm(false);
    setPicked((p) => {
      const out = new Set(p);
      if (out.has(key)) out.delete(key);
      else out.add(key);
      return out;
    });
  }

  async function run() {
    setBusy(true);
    setError("");
    try {
      await clear({ data: { bookId: data.book.id, keys: chosen.map((c) => c.key) } });
      await onDone(`Đã xóa ${total} điểm của ${chosen.length} cột: ${names}.`);
    } catch (e) {
      setError(errorText(e));
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogDescription>
        Chọn các cột cần xóa hết điểm của lớp {data.book.className}. Tên cột và cột phụ vẫn giữ để
        vào điểm lại.
      </DialogDescription>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          {filled.length ? `${filled.length} cột đang có điểm` : "Sổ chưa có điểm nào"}
        </span>
        {filled.length ? (
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => {
              setConfirm(false);
              setPicked(
                picked.size === filled.length ? new Set() : new Set(filled.map((c) => c.key)),
              );
            }}
          >
            {picked.size === filled.length ? "Bỏ chọn tất cả" : "Chọn tất cả cột có điểm"}
          </button>
        ) : null}
      </div>
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        <ul className="divide-y text-sm">
          {cols.map((c) => {
            const n = counts.get(c.key)!;
            return (
              <li key={c.key}>
                <label
                  className={`flex items-center gap-3 py-2 ${n.marks ? "cursor-pointer" : "text-muted-foreground"}`}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={picked.has(c.key)}
                    disabled={!n.marks || busy}
                    onChange={() => toggle(c.key)}
                    aria-label={`Xóa điểm cột ${c.label}`}
                  />
                  <span className="flex-1 font-medium">
                    {c.label}
                    {c.subs ? (
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        (có điểm phụ)
                      </span>
                    ) : null}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {n.marks
                      ? c.subs
                        ? `${n.marks} điểm phụ · ${n.students} HS`
                        : `${n.students} HS có điểm`
                      : "trống"}
                  </span>
                </label>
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
            Xóa toàn bộ điểm của {chosen.length} cột: {names}?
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
            disabled={!chosen.length || busy}
            onClick={() => setConfirm(true)}
          >
            <Trash2 /> Xóa điểm {chosen.length ? `${chosen.length} cột` : ""}
          </Button>
        </div>
      )}
    </>
  );
}
