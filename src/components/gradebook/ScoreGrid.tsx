// The score table of one book: type a score and press Enter (moves down) or Tab; each cell is
// saved on its own. Bonus/penalty columns open a dialog; the average follows Thông tư 22.
import { useEffect, useMemo, useRef, useState } from "react";
import { selectOnFocus, typedText } from "./score-typing";
import { ChevronDown, Plus } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { saveScores, type BookData } from "@/lib/gradebook/gradebook.functions";
import {
  bookItems,
  isGood,
  labelOf,
  effectiveValues,
  formatNumber,
  formatScore,
  isNumeric,
  isWholeMark,
  parseScore,
  scoreClass,
  termAverage,
  shownBonus,
  totalBonus,
  type BehaviorKind,
  type BonusItem,
  type SubCell,
  type BookColumn,
  type Values,
} from "@/lib/gradebook/scores";
import { byGivenName, isActive, STATUS_LABEL } from "@/lib/homeroom/profiles";
import { errorText } from "./files";
import { stripMarks } from "@/lib/exam/accounts";

export type Student = BookData["students"][number];

export function sortedStudents(data: BookData): Student[] {
  const list = data.students.slice().sort(byGivenName);
  return [...list.filter((s) => isActive(s.status)), ...list.filter((s) => !isActive(s.status))];
}

/** A name matches a search box: any part of it, without marks or capitals ("ngoc" finds Ngọc). */
export function matchesName(name: string, query: string): boolean {
  const q = stripMarks(query).toLowerCase().replace(/\s+/g, " ").trim();
  return !q || stripMarks(name).toLowerCase().replace(/\s+/g, " ").includes(q);
}

export function studentValues(data: BookData) {
  const raw = new Map<string, Values>();
  const txt = new Map<string, Record<string, string | null>>();
  for (const s of data.scores) {
    raw.set(s.studentId, { ...(raw.get(s.studentId) ?? {}), [s.key]: s.num });
    txt.set(s.studentId, { ...(txt.get(s.studentId) ?? {}), [s.key]: s.txt });
  }
  // manual + automatic bonus as one pair (columns with sub-scores already include it)
  const bonus = new Map(data.bonus.map((b) => [b.studentId, totalBonus(b)!]));
  const totals = new Map(data.bonus.map((b) => [b.studentId, b]));
  const subs = new Map<string, SubCell[]>();
  for (const x of data.subs) {
    const k = `${x.studentId}|${x.key}`;
    subs.set(k, [...(subs.get(k) ?? []), { slot: x.slot, num: x.num, green: x.green }]);
  }
  return { raw, txt, bonus, totals, subs };
}

function countsText(
  c: Partial<Record<BehaviorKind, number>> | undefined,
  items: BonusItem[],
): {
  good: number;
  bad: number;
  title: string;
} {
  let good = 0;
  let bad = 0;
  const parts: string[] = [];
  for (const [k, n] of Object.entries(c ?? {}) as [BehaviorKind, number][]) {
    if (isGood(k)) good += n;
    else bad += n;
    parts.push(`${labelOf(k, items)}: ${n}`);
  }
  return { good, bad, title: parts.join("\n") || "Chưa có ghi nhận" };
}

export function ScoreGrid({
  data,
  onChanged,
  onBonus,
  onSubs,
  query = "",
}: {
  data: BookData;
  /** only students whose name matches (the search box above the book) */
  query?: string;
  onChanged: (
    cells: { studentId: string; key: string; num: number | null; txt: string | null }[],
  ) => void;
  onBonus: (student: Student) => void;
  /** open the sub-scores of one student's column */
  onSubs: (student: Student, column: BookColumn) => void;
}) {
  const save = useServerFn(saveScores);
  const cols = data.book.columns;
  const students = useMemo(
    () => sortedStudents(data).filter((s) => matchesName(s.fullName, query)),
    [data, query],
  );
  const { raw, txt, bonus, totals, subs } = useMemo(() => studentValues(data), [data]);
  const items = useMemo(() => bookItems(data.book.bonusRule), [data.book.bonusRule]);
  const [error, setError] = useState("");
  const tableRef = useRef<HTMLTableElement>(null);

  async function commit(studentId: string, col: BookColumn, text: string) {
    let cell: { studentId: string; key: string; num: number | null; txt: string | null };
    if (isNumeric(col)) {
      const v = parseScore(text);
      if (v === "invalid") return false;
      if ((raw.get(studentId)?.[col.key] ?? null) === v) return true;
      cell = { studentId, key: col.key, num: v, txt: null };
    } else {
      const t = text.trim();
      if ((txt.get(studentId)?.[col.key] ?? "") === t) return true;
      cell = { studentId, key: col.key, num: null, txt: t || null };
    }
    try {
      await save({ data: { bookId: data.book.id, cells: [cell] } });
      onChanged([cell]);
      setError("");
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  }

  function focusCell(row: number, col: number) {
    const el = tableRef.current?.querySelector<HTMLInputElement | HTMLSelectElement>(
      `[data-cell="${row}:${col}"]`,
    );
    el?.focus();
    if (el instanceof HTMLInputElement) el.select();
  }

  const hasBonus =
    !!data.book.bonusTarget ||
    data.bonus.some((b) => b.plus || b.minus || b.autoPlus || b.autoMinus);
  const target = data.book.bonusTarget ?? cols.find((c) => c.kind === "tx")?.key ?? null;

  return (
    <div className="grid gap-2">
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="site-card overflow-x-auto">
        <table ref={tableRef} className="w-full min-w-[760px] border-collapse text-sm">
          <thead className="sticky top-0 bg-muted/60 text-xs">
            <tr>
              <th className="w-10 px-2 py-2 text-left">STT</th>
              <th className="min-w-[180px] px-2 py-2 text-left">Họ và tên</th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  className={`px-1 py-2 ${c.kind === "nx" ? "min-w-[200px] text-left" : "w-16 min-w-[3.75rem] text-center"} ${c.key === target && hasBonus ? "bg-amber-100" : ""}`}
                  title={c.key === target && hasBonus ? "Cột nhận điểm cộng/trừ" : undefined}
                >
                  {c.label}
                </th>
              ))}
              <th className="w-14 px-1 py-2 text-center text-emerald-700">Cộng</th>
              <th className="w-14 px-1 py-2 text-center text-red-700">Trừ</th>
              <th className="w-16 px-1 py-2 text-center">ĐTB</th>
              <th
                className="w-20 px-1 py-2 text-center"
                title="Ghi nhận trong học kỳ (tích cực / chưa tốt)"
              >
                Ghi nhận
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {students.map((s, ri) => {
              const values = raw.get(s.id) ?? {};
              const b = bonus.get(s.id);
              const eff = effectiveValues(cols, values, b, target);
              const t = totals.get(s.id);
              const avg = termAverage(cols, eff);
              const shown = avg.average ?? avg.provisional;
              const ct = countsText(data.counts[s.id], items);
              return (
                <tr
                  key={s.id}
                  className={isActive(s.status) ? "" : "text-muted-foreground opacity-70"}
                >
                  <td className="px-2 py-1">{ri + 1}</td>
                  <td className="px-2 py-1 font-medium">
                    {s.fullName}
                    {!isActive(s.status) ? (
                      <span className="ml-1 text-xs">({STATUS_LABEL[s.status]})</span>
                    ) : null}
                  </td>
                  {cols.map((c, ci) => (
                    <td
                      key={c.key}
                      className={`px-0.5 py-0.5 ${c.key === target && hasBonus ? "bg-amber-50" : ""}`}
                    >
                      {c.subs ? (
                        <SubsCell
                          id={`${ri}:${ci}`}
                          value={values[c.key] ?? null}
                          cells={subs.get(`${s.id}|${c.key}`) ?? []}
                          mode={c.subs.mode}
                          label={`${c.label} – ${s.fullName}`}
                          onOpen={() => onSubs(s, c)}
                        />
                      ) : (
                        <Cell
                          col={c}
                          id={`${ri}:${ci}`}
                          initial={
                            isNumeric(c)
                              ? formatScore(values[c.key])
                              : (txt.get(s.id)?.[c.key] ?? "")
                          }
                          effective={
                            c.key === target && eff[c.key] !== (values[c.key] ?? null)
                              ? eff[c.key]
                              : undefined
                          }
                          label={`${c.label} – ${s.fullName}`}
                          onCommit={(t) => commit(s.id, c, t)}
                          onMove={(dr, dc) => focusCell(ri + dr, ci + dc)}
                        />
                      )}
                    </td>
                  ))}
                  <td className="px-0.5 text-center">
                    <button
                      type="button"
                      className="w-full rounded px-1 py-1 text-emerald-700 hover:bg-emerald-50"
                      onClick={() => onBonus(s)}
                      aria-label={`Điểm cộng – ${s.fullName}`}
                    >
                      {t && shownBonus(t).plus ? (
                        `+${formatNumber(shownBonus(t).plus)}`
                      ) : (
                        <span className="text-muted-foreground">·</span>
                      )}
                    </button>
                  </td>
                  <td className="px-0.5 text-center">
                    <button
                      type="button"
                      className="w-full rounded px-1 py-1 text-red-700 hover:bg-red-50"
                      onClick={() => onBonus(s)}
                      aria-label={`Điểm trừ – ${s.fullName}`}
                    >
                      {t && shownBonus(t).minus ? (
                        `−${formatNumber(shownBonus(t).minus)}`
                      ) : (
                        <span className="text-muted-foreground">·</span>
                      )}
                    </button>
                  </td>
                  <td
                    className={`px-1 text-center font-semibold ${shown !== null && shown < 5 ? scoreClass(shown) : avg.complete ? "" : "text-muted-foreground"}`}
                    title={
                      shown !== null && !avg.complete
                        ? "Tạm tính theo các ô đã có điểm (TX hệ số 1, GK hệ số 2, CK hệ số 3) – SMAS chỉ tính khi đủ các cột"
                        : undefined
                    }
                  >
                    {shown === null ? "" : `${formatScore(shown)}${avg.complete ? "" : "*"}`}
                  </td>
                  <td className="px-1 text-center text-xs" title={ct.title}>
                    {ct.good || ct.bad ? (
                      <>
                        <span className="text-emerald-700">{ct.good}</span>
                        {" / "}
                        <span className="text-red-700">{ct.bad}</span>
                      </>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Gõ điểm rồi Enter để xuống dòng, Tab để sang cột. Điểm lưu ngay từng ô. ĐTB có dấu * là tạm
        tính (chưa đủ cột). Ô viền chấm có điểm phụ: bấm vào để xem, sửa.
        {hasBonus
          ? " Cột tô vàng nhận điểm cộng/trừ (số nhỏ bên dưới là điểm sau khi cộng/trừ)."
          : ""}
      </p>
    </div>
  );
}

function Cell({
  col,
  id,
  initial,
  effective,
  label,
  onCommit,
  onMove,
}: {
  col: BookColumn;
  id: string;
  initial: string;
  effective: number | null | undefined;
  label: string;
  onCommit: (text: string) => Promise<boolean>;
  onMove: (dr: number, dc: number) => void;
}) {
  const [text, setText] = useState(initial);
  const [bad, setBad] = useState(false);
  const [saving, setSaving] = useState(false);
  // the text being saved now: moving on after "53" blurs this box at once, and that blur must
  // not save a second time (it once saved the stale "5" after 5,3, leaving 5,0)
  const sending = useRef<string | null>(null);
  useEffect(() => setText(initial), [initial]);

  async function done(value = text) {
    if (value === initial || value === sending.current) return;
    sending.current = value;
    try {
      await save(value);
    } finally {
      if (sending.current === value) sending.current = null;
    }
  }

  async function save(value: string) {
    const v = isNumeric(col) ? parseScore(value) : null;
    if (v === "invalid") {
      setBad(true);
      return;
    }
    setSaving(true);
    const ok = await onCommit(value);
    setSaving(false);
    setBad(!ok);
    // "72" is shown as 7,2 and "6" as 6,0 once saved
    if (ok && isNumeric(col)) setText(formatScore(v));
  }

  const typed = isNumeric(col) ? parseScore(text) : null;
  const tone = typeof typed === "number" ? scoreClass(typed) : "";

  if (col.kind === "dg")
    return (
      <select
        data-cell={id}
        aria-label={label}
        className="h-8 w-full rounded border bg-background text-center"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          void onCommit(e.target.value);
        }}
      >
        <option value="" />
        <option value="Đ">Đ</option>
        <option value="CĐ">CĐ</option>
      </select>
    );

  return (
    <div className="relative">
      <input
        data-cell={id}
        aria-label={label}
        inputMode={isNumeric(col) ? "decimal" : "text"}
        maxLength={isNumeric(col) ? 5 : 255}
        className={`h-8 w-full rounded border px-1 ${isNumeric(col) ? "min-w-[3.5rem] text-center" : ""} ${bad ? "border-red-500 bg-red-50" : "border-transparent hover:border-border focus:border-primary"} ${bad ? "" : tone} ${saving ? "opacity-60" : ""}`}
        value={text}
        onFocus={isNumeric(col) ? selectOnFocus : undefined}
        onChange={(e) => {
          // the first keys in a box that has a mark replace it ("6,0" then 7 2 → 7,2)
          const t = isNumeric(col)
            ? typedText(e.currentTarget, text, e.target.value)
            : e.target.value;
          if (t !== e.target.value) e.target.value = t;
          setText(t);
          setBad(false);
          // two digits ("72" = 7,2, "10" = 10,0) or two decimals ("7,25") are a whole mark:
          // save it and go on to the next student
          if (isNumeric(col) && isWholeMark(t)) {
            void done(t);
            onMove(1, 0);
          }
        }}
        // read the box itself: the blur that a move fires comes before React has the new text
        onBlur={(e) => void done(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void done(e.currentTarget.value);
            onMove(e.shiftKey ? -1 : 1, 0);
          } else if (e.key === "Escape") {
            setText(initial);
            setBad(false);
          } else if (isNumeric(col) && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            void done(e.currentTarget.value);
            onMove(e.key === "ArrowDown" ? 1 : -1, 0);
          }
        }}
      />
      {effective !== undefined && effective !== null ? (
        <span className="pointer-events-none absolute -bottom-1 right-0.5 text-[10px] font-semibold text-amber-700">
          {formatScore(effective)}
        </span>
      ) : null}
    </div>
  );
}

/** A column made of sub-scores: shows its worked-out value; clicking opens the details. */
function SubsCell({
  id,
  value,
  cells,
  mode,
  label,
  onOpen,
}: {
  id: string;
  value: number | null;
  cells: SubCell[];
  mode: "avg" | "sum";
  label: string;
  onOpen: () => void;
}) {
  // only the column's mark; the sub-scores open on click
  return (
    <button
      type="button"
      data-cell={id}
      aria-label={`${label}: ${cells.length} điểm phụ`}
      title={`Điểm chính (${mode === "sum" ? "tính tổng" : "tính trung bình"} ${cells.length} điểm phụ) – bấm để xem chi tiết`}
      onClick={onOpen}
      className={`flex h-8 w-full items-center justify-center rounded border border-dashed border-primary/30 px-1 font-medium hover:border-primary hover:bg-primary/5 ${scoreClass(value)}`}
    >
      {value === null ? "" : formatScore(value)}
    </button>
  );
}
