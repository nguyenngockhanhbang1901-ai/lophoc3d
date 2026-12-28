// Dialogs of the personal gradebook: new book, SMAS import, book settings, bonus/penalty.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { History, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { ExamClassSummary } from "@/lib/exam/classes.functions";
import { addStudents, listClassStudents } from "@/lib/exam/classes.functions";
import {
  bonusHistory,
  studentBonus,
  createBook,
  deleteBook,
  importSmas,
  bulkScores,
  smasImportTarget,
  saveBonus,
  updateBook,
  type BookData,
} from "@/lib/gradebook/gradebook.functions";
import {
  bookItems,
  editItems,
  DEFAULT_RULE,
  defaultColumns,
  formatNumber,
  formatScore,
  shownBonus,
  parseScore,
  subLabels,
  type BehaviorKind,
  type ItemEdit,
  type BookColumn,
} from "@/lib/gradebook/scores";
import { bookColumnsFrom, type SmasTab } from "@/lib/gradebook/smas";
import {
  defaultWay,
  importColumnPlan,
  planImport,
  splitImport,
  type ClassStudent,
  type ImportColumnRow,
  type ImportWay,
} from "@/lib/gradebook/smas-plan";
import { bulkChoices } from "./BulkEntryDialog";
import { nameKey } from "@/lib/exam/accounts";
import type { BonusDetails } from "@/lib/gradebook/bonus-details";
import { BonusLines } from "./BonusLines";
import { vnToday } from "@/lib/homeroom/periods";
import { BonusItems, itemsProblem, newKind, rowOf } from "./BonusItems";
import { errorText, toBase64 } from "./files";
import type { Student } from "./ScoreGrid";

function currentSchoolYear(): string {
  const d = new Date();
  const y = d.getFullYear();
  return d.getMonth() >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

// ---------- new book ----------

export function NewBookDialog({
  classes,
  onClose,
  onCreated,
}: {
  classes: ExamClassSummary[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const create = useServerFn(createBook);
  const active = classes.filter((c) => !c.archived);
  const [classId, setClassId] = useState(active[0]?.id ?? "");
  const cls = active.find((c) => c.id === classId);
  const [subject, setSubject] = useState(cls?.subject || "Toán");
  const [semester, setSemester] = useState<1 | 2>(
    new Date().getMonth() >= 7 || new Date().getMonth() === 0 ? 1 : 2,
  );
  const [tx, setTx] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Sổ điểm mới</DialogTitle>
        <DialogDescription>
          Mỗi sổ là một lớp – một môn – một học kỳ. Nếu có file SMAS, dùng “Nhập từ SMAS” để tạo sổ
          đúng mẫu.
        </DialogDescription>
        <div className="grid gap-3">
          <div>
            <Label htmlFor="nb-class">Lớp</Label>
            <select
              id="nb-class"
              className="h-9 w-full rounded-md border bg-background px-2"
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                const c = active.find((x) => x.id === e.target.value);
                if (c?.subject) setSubject(c.subject);
              }}
            >
              {active.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.schoolYear ? ` · ${c.schoolYear}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <Label htmlFor="nb-subject">Môn</Label>
              <Input
                id="nb-subject"
                maxLength={60}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="nb-sem">Học kỳ</Label>
              <select
                id="nb-sem"
                className="h-9 w-full rounded-md border bg-background px-2"
                value={semester}
                onChange={(e) => setSemester(Number(e.target.value) as 1 | 2)}
              >
                <option value={1}>I</option>
                <option value={2}>II</option>
              </select>
            </div>
          </div>
          <div>
            <Label htmlFor="nb-tx">Số cột ĐĐG thường xuyên</Label>
            <Input
              id="nb-tx"
              type="number"
              min={1}
              max={8}
              value={tx}
              onChange={(e) => setTx(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button
              disabled={busy || !classId || !subject.trim()}
              onClick={() => {
                setBusy(true);
                void create({
                  data: {
                    classId,
                    subject: subject.trim(),
                    semester,
                    schoolYear: cls?.schoolYear || currentSchoolYear(),
                    columns: defaultColumns(tx),
                  },
                })
                  .then((r) => onCreated(r.id))
                  .catch((e) => {
                    setError(errorText(e));
                    setBusy(false);
                  });
              }}
            >
              Tạo sổ
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- SMAS import ----------

/** The line under a column's choice: what happens to the marks already there. */
function rowHint(r: ImportColumnRow, way: ImportWay): { text: string; warn: boolean } | null {
  if (!r.inFile) return null;
  const same =
    r.same > 0
      ? ` ${r.same}/${r.inFile} điểm trong file giống hệt điểm đang có trên sổ (có thể file được xuất từ web).`
      : "";
  if (r.state === "subs") {
    if (way === "skip")
      return {
        text: `Cột ${r.to} có điểm phụ trên web: điểm của cột do web tính.${same}`,
        warn: false,
      };
    return {
      text:
        (way.startsWith("slot:")
          ? "Điểm trong file thay điểm đang có ở cột phụ này (em không có điểm trong file giữ nguyên)."
          : "Điểm trong file thành một cột phụ mới; điểm phụ đã nhập giữ nguyên.") + same,
      warn: r.same > 0 || way.startsWith("slot:"),
    };
  }
  if (r.state === "marks") {
    if (way === "keep") return { text: `Sổ đang có ${r.has} điểm: giữ nguyên.`, warn: false };
    if (way === "over")
      return { text: `Sổ đang có ${r.has} điểm: em có điểm trong file sẽ bị thay.`, warn: true };
  }
  return null;
}

export function SmasImportDialog({
  tabs,
  bytes,
  classes,
  onClose,
  onDone,
}: {
  /** every tab of the file; the teacher picks the one to import when there are several */
  tabs: SmasTab[];
  bytes: Uint8Array;
  classes: ExamClassSummary[];
  onClose: () => void;
  onDone: (bookId: string, message: string) => void;
}) {
  const listStudents = useServerFn(listClassStudents);
  const add = useServerFn(addStudents);
  const run = useServerFn(importSmas);
  const bulk = useServerFn(bulkScores);
  const loadTarget = useServerFn(smasImportTarget);
  const active = classes.filter((c) => !c.archived);
  const readable = tabs.filter((t) => t.sheet);
  const [tabPath, setTabPath] = useState(
    (readable.find((t) => !t.hidden) ?? readable[0] ?? tabs[0])?.path ?? "",
  );
  const sheet = (tabs.find((t) => t.path === tabPath) ?? readable[0])!.sheet!;
  const guessFor = (sh: typeof sheet) =>
    (
      active.find(
        (c) =>
          nameKey(c.name) === nameKey(sh.className) &&
          (!sh.schoolYear || !c.schoolYear || c.schoolYear === sh.schoolYear),
      ) ?? active.find((c) => nameKey(c.name) === nameKey(sh.className))
    )?.id ?? (active.length === 1 ? active[0]!.id : "");
  const [classId, setClassId] = useState(() => guessFor(sheet));
  const [target, setTarget] = useState<Awaited<ReturnType<typeof smasImportTarget>> | undefined>(
    undefined,
  );
  const [students, setStudents] = useState<ClassStudent[] | null>(null);
  const [ways, setWays] = useState<Record<string, ImportWay>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async (id: string) => {
    setStudents(null);
    if (!id) return;
    try {
      const list = await listStudents({ data: { classId: id } });
      setStudents(
        list.map((s) => ({ id: s.id, fullName: s.fullName, studentCode: s.studentCode })),
      );
    } catch (e) {
      setError(errorText(e));
    }
  };
  useEffect(() => {
    void load(classId);
  }, [classId]); // eslint-disable-line react-hooks/exhaustive-deps
  // the book this tab goes into (same class, subject, term), to say where each column lands
  useEffect(() => {
    setTarget(undefined);
    if (!classId) return;
    let live = true;
    loadTarget({
      data: { classId, subject: sheet.subject || "Môn học", semester: sheet.semester },
    })
      .then((t) => live && setTarget(t))
      .catch(() => live && setTarget(null));
    return () => {
      live = false;
    };
  }, [classId, sheet, loadTarget]);

  const columns = useMemo(() => bookColumnsFrom(sheet), [sheet]);
  const plan = useMemo(
    () => (students ? planImport(sheet, columns, students) : null),
    [sheet, columns, students],
  );
  const where = useMemo(
    () => (target === undefined ? null : importColumnPlan(sheet, columns, target, plan?.cells)),
    [sheet, columns, target, plan],
  );
  // another tab or class: every column starts again from its safe default
  useEffect(() => setWays({}), [sheet, classId]);
  const wayOf = (r: ImportColumnRow) => ways[r.key] ?? defaultWay(r);
  /** what a column can do: plain columns fill / keep / replace / skip; a column made of
   * sub-scores takes the file's marks into one of its sub-score columns (as in "Vào điểm hàng
   * loạt") or nothing */
  const optionsOf = (r: ImportColumnRow) => {
    if (r.state === "subs") {
      const col = target?.columns.find((c) => c.key === r.key);
      return [
        { value: "skip", label: "Không nhập (giữ điểm web tính từ điểm phụ)" },
        ...(col && r.inFile
          ? bulkChoices(target!.columns, col).map((c) => ({
              value: c.value,
              label:
                c.target.kind === "slot"
                  ? `Vào ${c.label.replace(/^Cột /, "cột phụ ").replace(/^Online /, "cột online ")} (thay điểm đang có ở đó)`
                  : c.target.kind === "class"
                    ? "Điểm ở lớp: thêm một cột mới cho từng em"
                    : c.label,
            }))
          : []),
      ];
    }
    if (r.state === "marks")
      return [
        { value: "keep", label: "Giữ điểm đang có, chỉ điền ô trống" },
        { value: "over", label: "Ghi đè bằng điểm trong file" },
        { value: "skip", label: "Không nhập cột này" },
      ];
    return [
      { value: "fill", label: r.state === "new" ? "Nhập (cột mới)" : "Nhập" },
      { value: "skip", label: "Không nhập cột này" },
    ];
  };
  const missing = plan?.matches.filter((m) => !m.studentId) ?? [];

  async function addMissing() {
    setBusy(true);
    setError("");
    try {
      const list = missing.map((m) => ({
        fullName: m.fullName,
        birthDate: null,
        studentCode: m.code || null,
      }));
      for (let i = 0; i < list.length; i += 20)
        await add({ data: { classId, students: list.slice(i, i + 20) } });
      await load(classId);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!plan) return;
    const parts = splitImport(
      plan.cells,
      Object.fromEntries((where?.rows ?? []).map((r) => [r.key, wayOf(r)])),
    );
    setBusy(true);
    setError("");
    try {
      const r = await run({
        data: {
          classId,
          subject: sheet.subject || "Môn học",
          semester: sheet.semester,
          schoolYear: sheet.schoolYear,
          columns,
          template: toBase64(bytes),
          map: {
            sheetPath: sheet.sheetPath,
            columns: plan.columnMap,
            rows: plan.matches.map((m) => ({
              row: m.row,
              studentId: m.studentId,
              fullName: m.fullName,
            })),
          },
          cells: [...parts.fill, ...parts.over],
          overwrite: false,
          overwriteKeys: [...new Set(parts.over.map((c) => c.key))],
          setCodes: plan.setCodes,
        },
      });
      // marks for columns made of sub-scores go into the sub-score column the teacher chose
      const into: string[] = [];
      for (const part of parts.subs) {
        const row = where?.rows.find((x) => x.key === part.key);
        const col = target?.columns.find((c) => c.key === part.key);
        const choice = col
          ? bulkChoices(target!.columns, col).find((c) => c.value === part.way)
          : null;
        if (!choice || !part.cells.length) continue;
        const out = await bulk({
          data: {
            bookId: r.bookId,
            key: part.key,
            target: choice.target,
            cells: part.cells.map((c) => ({ ...c, txt: null })),
          },
        });
        into.push(
          `${part.cells.length} điểm vào ${row?.to ?? part.key}${out.label ? ` (${out.label})` : ""}`,
        );
      }
      onDone(
        r.bookId,
        `Đã nhập sổ điểm ${sheet.subject} lớp ${sheet.className}: ${r.saved} ô điểm` +
          (into.length ? `, ${into.join(", ")}` : "") +
          ".",
      );
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogTitle>Nhập sổ điểm từ SMAS</DialogTitle>
        <DialogDescription>
          Môn <b>{sheet.subject}</b> · lớp <b>{sheet.className}</b> · học kỳ{" "}
          {sheet.semester === 1 ? "I" : "II"}
          {sheet.schoolYear ? ` · ${sheet.schoolYear}` : ""} · {sheet.rows.length} học sinh
        </DialogDescription>
        <div className="grid gap-3 text-sm">
          {tabs.length > 1 ? (
            <div>
              <Label htmlFor="imp-tab">Trang tính (tab) trong file</Label>
              <select
                id="imp-tab"
                className="h-9 w-full rounded-md border bg-background px-2"
                value={tabPath}
                onChange={(e) => {
                  const next = tabs.find((t) => t.path === e.target.value);
                  if (!next?.sheet) return;
                  setTabPath(next.path);
                  setClassId(guessFor(next.sheet));
                }}
              >
                {tabs.map((t) => (
                  <option key={t.path} value={t.path} disabled={!t.sheet}>
                    {t.name}
                    {t.sheet
                      ? ` — ${t.sheet.subject || "Môn học"} ${t.sheet.className}, ${t.sheet.rows.length} HS`
                      : " — không phải sổ điểm SMAS"}
                    {t.hidden ? " (tab ẩn)" : ""}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                File có {tabs.length} tab, {readable.length} tab là sổ điểm SMAS. Mỗi lần nhập một
                tab; muốn nhập tab khác thì chọn lại file sau khi nhập xong.
              </p>
            </div>
          ) : null}
          <div>
            <Label htmlFor="imp-class">Lớp trên Lớp Học Số</Label>
            <select
              id="imp-class"
              className="h-9 w-full rounded-md border bg-background px-2"
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
            >
              <option value="">— Chọn lớp —</option>
              {active.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.schoolYear ? ` · ${c.schoolYear}` : ""} ({c.studentCount} HS)
                </option>
              ))}
            </select>
            {!active.length ? (
              <p className="mt-1 text-muted-foreground">
                Chưa có lớp. Tạo lớp ở trang Tài khoản học sinh trước.
              </p>
            ) : null}
          </div>
          {classId && !plan ? (
            <p className="text-muted-foreground">Đang so khớp học sinh…</p>
          ) : null}
          {plan ? (
            <div className="rounded-lg border p-3">
              <p>
                Khớp <b>{plan.matches.length - missing.length}</b>/{plan.matches.length} học sinh
                {plan.setCodes.length ? ` (${plan.setCodes.length} em sẽ được gán mã SMAS)` : ""}.
              </p>
              {missing.length ? (
                <div className="mt-2 rounded bg-amber-50 p-2">
                  <p>
                    {missing.length} em trong file chưa có trong lớp:{" "}
                    {missing
                      .slice(0, 6)
                      .map((m) => m.fullName)
                      .join(", ")}
                    {missing.length > 6 ? "…" : ""}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    disabled={busy}
                    onClick={() => void addMissing()}
                  >
                    Thêm {missing.length} em vào lớp (tạo tài khoản)
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          {where ? (
            <div className="rounded-lg border">
              <p className="border-b bg-muted/40 px-3 py-1.5 font-medium">
                {target ? "Điểm sẽ vào các cột của sổ đang có" : "Sổ mới sẽ có các cột"}
              </p>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="px-3 py-1 font-normal">Cột trong file</th>
                    <th className="px-2 py-1 font-normal">→ Cột trên sổ</th>
                    <th className="px-2 py-1 text-right font-normal">Số điểm</th>
                    <th className="px-3 py-1 font-normal">Cách nhập</th>
                  </tr>
                </thead>
                <tbody>
                  {where.rows.map((r) => {
                    const way = wayOf(r);
                    const hint = rowHint(r, way);
                    return (
                      <tr key={r.key} className="border-t align-top">
                        <td className="px-3 py-1.5">{r.from}</td>
                        <td className="px-2 py-1.5 font-semibold">{r.to}</td>
                        <td className="px-2 py-1.5 text-right">{r.inFile}</td>
                        <td className="px-3 py-1">
                          {r.inFile ? (
                            <select
                              aria-label={`Cách nhập cột ${r.to}`}
                              className="h-8 w-full rounded-md border bg-background px-1 text-xs"
                              value={way}
                              onChange={(e) => setWays((w) => ({ ...w, [r.key]: e.target.value }))}
                            >
                              {optionsOf(r).map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-muted-foreground">
                              File không có điểm{r.state === "subs" ? " (cột có điểm phụ)" : ""}
                            </span>
                          )}
                          {hint ? (
                            <span
                              className={`mt-0.5 block ${hint.warn ? "text-amber-700" : "text-muted-foreground"}`}
                            >
                              {hint.text}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {where.dropped.length ? (
                <p className="border-t px-3 py-1.5 text-xs text-amber-700">
                  Cột {where.dropped.join(", ")} của sổ không có trong tab này nên sẽ bỏ khỏi sổ.
                </p>
              ) : null}
            </div>
          ) : classId ? (
            <p className="text-muted-foreground">Đang xem sổ điểm của lớp…</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            File gốc được lưu cùng sổ. Khi nhập điểm xong, bấm “Xuất file SMAS” để lấy lại đúng file
            này đã điền điểm và tải lên SMAS.
          </p>
          {error ? <p className="text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Hủy
            </Button>
            <Button disabled={busy || !plan} onClick={() => void submit()}>
              {busy ? "Đang nhập…" : "Nhập vào sổ"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- book settings ----------

export function BookSettingsDialog({
  data,
  onClose,
  onSaved,
  onDeleted,
}: {
  data: BookData;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}) {
  const update = useServerFn(updateBook);
  const remove = useServerFn(deleteBook);
  const [columns, setColumns] = useState<BookColumn[]>(data.book.columns);
  const [target, setTarget] = useState<string>(data.book.bonusTarget ?? "");
  const before = useMemo(() => bookItems(data.book.bonusRule), [data.book.bonusRule]);
  const [rows, setRows] = useState<ItemEdit[]>(() =>
    before.filter((i) => !i.off).map((i) => rowOf(i)),
  );
  const [everywhere, setEverywhere] = useState(false);
  /** how often each thing was recorded this term */
  const used = useMemo(() => {
    const m = new Map<BehaviorKind, number>();
    for (const c of Object.values(data.counts))
      for (const [k, n] of Object.entries(c) as [BehaviorKind, number][])
        m.set(k, (m.get(k) ?? 0) + n);
    return m;
  }, [data.counts]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tx = columns.filter((c) => c.kind === "tx");

  function addTx() {
    const n = tx.length + 1;
    let key = `tx${n}`;
    while (columns.some((c) => c.key === key)) key = `${key}b`;
    const at = columns.map((c) => c.kind).lastIndexOf("tx") + 1;
    setColumns([
      ...columns.slice(0, at),
      { key, kind: "tx", label: `TX${n}` },
      ...columns.slice(at),
    ]);
  }

  const num = (v: string, min: number, max: number, fallback: number) => {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogTitle>
          Cài đặt sổ · {data.book.subject} {data.book.className} · HK{" "}
          {data.book.semester === 1 ? "I" : "II"}
        </DialogTitle>
        <DialogDescription>
          Cột lấy từ SMAS không xóa được, để còn xuất lại đúng mẫu.
        </DialogDescription>
        <div className="grid gap-4 text-sm">
          <section className="grid gap-2">
            <Label>Cột điểm</Label>
            <div className="flex flex-wrap gap-1">
              {columns.map((c) => (
                <span
                  key={c.key}
                  className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5"
                >
                  {c.label}
                  {!c.smasCode && c.kind === "tx" && tx.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Xóa cột ${c.label}`}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        setColumns(columns.filter((x) => x.key !== c.key));
                        if (target === c.key) setTarget("");
                      }}
                    >
                      ×
                    </button>
                  ) : null}
                </span>
              ))}
              {tx.length < 8 ? (
                <Button size="sm" variant="ghost" onClick={addTx}>
                  + Thêm cột TX
                </Button>
              ) : null}
            </div>
          </section>

          <section className="grid gap-2 rounded-lg border p-3">
            <span className="font-medium">Cột điểm phụ</span>
            <p className="text-xs text-muted-foreground">
              Cột TX có điểm phụ gồm nhiều điểm nhỏ; ô TX trên bảng điểm chỉ hiện điểm chính (trung
              bình hoặc tổng của chúng). Chọn thêm “2 bảng” để tách thành <b>Điểm ở lớp</b> (riêng
              từng học sinh, mỗi em số cột khác nhau) và <b>Điểm kiểm tra online</b> (chung cả lớp,
              nơi bài thi “Lấy điểm” đổ vào).
            </p>
            <div className="grid gap-1.5">
              {tx.map((c) => (
                <div key={c.key} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <label className="inline-flex min-w-[110px] items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={!!c.subs}
                      onChange={(e) => {
                        if (
                          !e.target.checked &&
                          !confirm(
                            `Bỏ điểm phụ của ${c.label}? Các điểm phụ sẽ bị xóa, ô ${c.label} giữ điểm đang hiện.`,
                          )
                        )
                          return;
                        setColumns(
                          columns.map((x) =>
                            x.key !== c.key
                              ? x
                              : e.target.checked
                                ? {
                                    ...x,
                                    subs: {
                                      labels: subLabels(columns, c.key, 1),
                                      mode: "avg" as const,
                                      split: false,
                                    },
                                  }
                                : {
                                    key: x.key,
                                    kind: x.kind,
                                    label: x.label,
                                    ...(x.smasCode ? { smasCode: x.smasCode } : {}),
                                  },
                          ),
                        );
                      }}
                    />
                    {c.label} có điểm phụ
                  </label>
                  {c.subs ? (
                    <label className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={!!c.subs.split}
                        onChange={(e) => {
                          if (
                            !e.target.checked &&
                            !confirm(
                              `Gộp 2 bảng của ${c.label} thành một bảng chung cả lớp? Điểm ở lớp của từng em xếp ở các cột đầu, các cột online xếp tiếp theo.`,
                            )
                          )
                            return;
                          setColumns(
                            columns.map((x) =>
                              x.key === c.key && x.subs
                                ? { ...x, subs: { ...x.subs, split: e.target.checked } }
                                : x,
                            ),
                          );
                        }}
                      />
                      2 bảng (Điểm ở lớp + Điểm kiểm tra online)
                    </label>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="grid gap-2 rounded-lg border p-3">
            <Label htmlFor="bs-target">Điểm cộng/trừ áp vào</Label>
            <select
              id="bs-target"
              className="h-9 rounded-md border bg-background px-2"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">Cột TX đầu tiên (mặc định)</option>
              {tx.map((c) => (
                <option key={c.key} value={c.key}>
                  Cột {c.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Điểm sau khi cộng/trừ luôn nằm trong 0–10 và là điểm được xuất sang SMAS.
            </p>
          </section>

          <section className="grid gap-2 rounded-lg border p-3">
            <span className="font-medium">Cộng/trừ tự động theo ghi nhận trong tiết</span>
            <p className="text-xs text-muted-foreground">
              Mỗi lần ghi nhận được cộng (hoặc trừ) ngay số điểm dưới đây vào ô Cộng/Trừ. Phần cộng
              trừ đi phần trừ vượt quá 10 thì tự thành một điểm phụ 10 (tô xanh) ở cột nhận điểm
              cộng.
            </p>
            <BonusItems
              before={before}
              rows={rows}
              used={(k) => used.get(k) ?? 0}
              onChange={setRows}
            />
            <label className="flex items-start gap-2 border-t pt-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={everywhere}
                onChange={(e) => setEverywhere(e.target.checked)}
              />
              <span>
                Dùng danh sách này cho tất cả sổ điểm của tôi
                <span className="block text-xs text-muted-foreground">
                  Tên mục và số điểm ở các sổ khác đổi theo. Lượt đã ghi trước đó vẫn được tính.
                </span>
              </span>
            </label>
          </section>

          {error ? <p className="text-destructive">{error}</p> : null}
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={busy}
              onClick={() => {
                if (!confirm("Xóa sổ điểm này cùng toàn bộ điểm đã nhập? Không thể hoàn tác."))
                  return;
                setBusy(true);
                void remove({ data: { bookId: data.book.id } })
                  .then(onDeleted)
                  .catch((e) => {
                    setError(errorText(e));
                    setBusy(false);
                  });
              }}
            >
              Xóa sổ
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={busy}>
                Hủy
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  const bad = itemsProblem(rows);
                  if (bad) return setError(bad);
                  setBusy(true);
                  const items = editItems(before, rows, (k) => (used.get(k) ?? 0) > 0, newKind);
                  void update({
                    data: {
                      bookId: data.book.id,
                      everywhere,
                      columns,
                      bonusTarget: target || null,
                      bonusRule: { ...(data.book.bonusRule ?? DEFAULT_RULE), items },
                    },
                  })
                    .then(onSaved)
                    .catch((e) => {
                      setError(errorText(e));
                      setBusy(false);
                    });
                }}
              >
                Lưu
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- bonus / penalty of one student ----------

export function BonusDialog({
  data,
  student,
  onClose,
  onSaved,
}: {
  data: BookData;
  student: Student;
  onClose: () => void;
  onSaved: () => void;
}) {
  const save = useServerFn(saveBonus);
  const history = useServerFn(bonusHistory);
  const current = data.bonus.find((b) => b.studentId === student.id);
  const shown = shownBonus(current);
  const [plus, setPlus] = useState(formatNumber(shown.plus || null));
  const [minus, setMinus] = useState(formatNumber(shown.minus || null));
  const [note, setNote] = useState(current?.note ?? "");
  /** the day the points added now were earned: today unless the teacher picks an earlier one */
  const [onDay, setOnDay] = useState(vnToday());
  const [log, setLog] = useState<Awaited<ReturnType<typeof history>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const loadDetails = useServerFn(studentBonus);
  const [details, setDetails] = useState<BonusDetails | null>(null);
  const bookId = data.book.id;
  useEffect(() => {
    loadDetails({ data: { bookId, studentId: student.id } })
      .then(setDetails)
      .catch((e) => setError(errorText(e)));
  }, [loadDetails, bookId, student.id]);
  const targetLabel = data.book.columns.find((c) => c.key === data.book.bonusTarget)?.label;

  function submit() {
    const p = parseBonus(plus);
    const m = parseBonus(minus);
    if (p === "invalid" || m === "invalid") {
      setError("Điểm cộng/trừ là số từ 0 đến 99, tối đa 2 chữ số thập phân");
      return;
    }
    setBusy(true);
    const b = { plus: p ?? 0, minus: m ?? 0, note: note.trim(), day: onDay || undefined };
    void save({ data: { bookId: data.book.id, studentId: student.id, ...b } })
      .then(() => onSaved())
      .catch((e) => {
        setError(errorText(e));
        setBusy(false);
      });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogTitle>Điểm cộng / trừ · {student.fullName}</DialogTitle>
        <DialogDescription>
          {targetLabel ? `Áp vào cột ${targetLabel}.` : "Sổ chưa có cột TX để nhận điểm cộng."} Hai
          ô là tổng điểm cộng/trừ hiện có, tính từ Ghi nhận trong tiết. Sửa số ở đây thì Ghi nhận
          trong tiết được sửa theo (thêm Phát biểu / Không làm BT vào ngày chọn bên dưới, hoặc bỏ
          các lượt mới nhất).
        </DialogDescription>
        <div className="grid gap-3 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="bn-plus" className="text-emerald-700">
                Điểm cộng
              </Label>
              <Input
                id="bn-plus"
                inputMode="decimal"
                value={plus}
                onChange={(e) => setPlus(e.target.value)}
                placeholder="0"
              />
            </div>
            <div>
              <Label htmlFor="bn-minus" className="text-red-700">
                Điểm trừ
              </Label>
              <Input
                id="bn-minus"
                inputMode="decimal"
                value={minus}
                onChange={(e) => setMinus(e.target.value)}
                placeholder="0"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="bn-day">Ngày được cộng/trừ</Label>
            <Input
              id="bn-day"
              type="date"
              className="w-auto"
              value={onDay}
              max={vnToday()}
              onChange={(e) => setOnDay(e.target.value)}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Phần cộng/trừ thêm lần này được ghi vào ngày này (nhập bù cho tiết trước thì chọn đúng
              ngày của tiết đó).
            </p>
          </div>
          <div>
            <Label htmlFor="bn-note">Lý do</Label>
            <Input
              id="bn-note"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Tích cực phát biểu, …"
            />
          </div>
          <div className="grid gap-1">
            <p className="font-medium">Chi tiết từng lần cộng, trừ</p>
            {details ? (
              <div className="max-h-64 overflow-y-auto">
                <BonusLines details={details} />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Đang tải…</p>
            )}
          </div>
          {log ? (
            <ul className="max-h-40 overflow-y-auto text-xs">
              {log.length ? (
                log.map((h, i) => (
                  <li key={i} className="border-b py-1">
                    {new Date(h.at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}: cộng{" "}
                    {formatNumber(h.plusOld) || 0} → {formatNumber(h.plusNew) || 0}, trừ{" "}
                    {formatNumber(h.minusOld) || 0} → {formatNumber(h.minusNew) || 0}
                    {h.note ? ` · ${h.note}` : ""}
                  </li>
                ))
              ) : (
                <li className="text-muted-foreground">Chưa có lần sửa nào.</li>
              )}
            </ul>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="justify-start"
              onClick={() =>
                void history({ data: { bookId: data.book.id, studentId: student.id } }).then(
                  setLog,
                  (e) => setError(errorText(e)),
                )
              }
            >
              <History /> Xem lịch sử sửa
            </Button>
          )}
          {error ? <p className="text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Hủy
            </Button>
            <Button onClick={submit} disabled={busy}>
              Lưu
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A manual bonus: 0–99, comma or dot, at most two decimals (no cap of 10 any more). */
function parseBonus(text: string): number | null | "invalid" {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return "invalid";
  return Number(t);
}
