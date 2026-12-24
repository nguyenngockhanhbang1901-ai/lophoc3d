// Sổ điểm cá nhân: books (class + subject + term) of the signed-in teacher, SMAS import/export,
// the score table and the in-class records.
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Download,
  FileUp,
  ListChecks,
  TrendingUp,
  NotebookPen,
  Plus,
  Search,
  Settings2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listExamClasses, type ExamClassSummary } from "@/lib/exam/classes.functions";
import {
  bookData,
  listBooks,
  updateBook,
  smasTemplate,
  type BookData,
  type BookSummary,
  type SmasMap,
} from "@/lib/gradebook/gradebook.functions";
import {
  fillSmasSheet,
  readSmasWorkbook,
  smasTabsOrError,
  type SmasTab,
} from "@/lib/gradebook/smas";
import {
  bestGroups,
  defaultPick,
  exportFills,
  exportSlots,
  needsExportChoice,
  pickedMap,
  type ExportPick,
  type ExportSlot,
} from "@/lib/gradebook/smas-plan";
import { SmasExportDialog } from "./SmasExportDialog";
import {
  bookItems,
  effectiveValues,
  isNumeric,
  termAverage,
  totalBonus,
} from "@/lib/gradebook/scores";
import { downloadTable, fileSafe } from "@/components/homeroom/sheets";
import { BonusDialog, BookSettingsDialog, NewBookDialog, SmasImportDialog } from "./BookDialogs";
import { BehaviorPanel } from "./BehaviorPanel";
import { SubScoresDialog } from "./SubScoresDialog";
import { isActive } from "@/lib/homeroom/profiles";
import { BulkEntryDialog } from "./BulkEntryDialog";
import { ForecastDialog } from "./ForecastDialog";
import { ScoreGrid, matchesName, sortedStudents, studentValues, type Student } from "./ScoreGrid";
import { downloadBytes, errorText, fromBase64 } from "./files";

const PICK_KEY = "lhs-so-diem";

type Dialog =
  | { kind: "new" }
  | { kind: "import"; tabs: SmasTab[]; bytes: Uint8Array }
  | { kind: "settings" }
  | { kind: "bonus"; student: Student }
  | { kind: "subs"; student: Student; key: string }
  | { kind: "bulk" }
  | { kind: "forecast" }
  | {
      kind: "export";
      template: { template: string; map: SmasMap };
      slots: ExportSlot[];
      pick: ExportPick;
      skip: string[];
    }
  | null;

/** the teacher's last choice of columns for the SMAS file, per book */
const EXPORT_PICK_KEY = "so-diem.xuat-smas.";
/** the columns left out of "highest marks" then, per book */
const EXPORT_SKIP_KEY = "so-diem.xuat-smas-bo.";

const term = (n: 1 | 2) => (n === 1 ? "HK I" : "HK II");

export function GradebookPage() {
  const books = useServerFn(listBooks);
  const classesFn = useServerFn(listExamClasses);
  const loadBook = useServerFn(bookData);
  const template = useServerFn(smasTemplate);
  const update = useServerFn(updateBook);
  const [list, setList] = useState<BookSummary[] | null>(null);
  const [classes, setClasses] = useState<ExamClassSummary[]>([]);
  const [bookId, setBookId] = useState("");
  const [data, setData] = useState<BookData | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  /** the search box above the book: shows only matching students */
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshList = useCallback(
    async (pick?: string) => {
      try {
        const [b, c] = await Promise.all([books(), classesFn()]);
        setList(b);
        setClasses(c);
        let remembered = "";
        try {
          remembered = localStorage.getItem(PICK_KEY) ?? "";
        } catch {
          /* private mode */
        }
        const want = pick ?? remembered;
        setBookId(b.some((x) => x.id === want) ? want : (b[0]?.id ?? ""));
      } catch (e) {
        setList([]);
        setError(errorText(e));
      }
    },
    [books, classesFn],
  );

  // books already opened in this visit: switching back shows them at once, then refreshes
  const cache = useRef(new Map<string, BookData>());
  const shownId = useRef(bookId);
  shownId.current = bookId;
  const refreshBook = useCallback(async () => {
    if (!bookId) {
      setData(null);
      return;
    }
    try {
      const fresh = await loadBook({ data: { bookId } });
      cache.current.set(bookId, fresh);
      // a slower answer for a book the teacher already left must not replace the one shown
      if (shownId.current === bookId) setData(fresh);
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [bookId, loadBook]);

  // after the first book shows, the other books are fetched quietly one by one
  const warmed = useRef(false);
  useEffect(() => {
    if (warmed.current || !data || !list?.length) return;
    warmed.current = true;
    void (async () => {
      for (const b of list) {
        if (cache.current.has(b.id)) continue;
        try {
          cache.current.set(b.id, await loadBook({ data: { bookId: b.id } }));
        } catch {
          /* fetched again when opened */
        }
      }
    })();
  }, [data, list, loadBook]);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);
  useEffect(() => {
    setData(cache.current.get(bookId) ?? null);
    void refreshBook();
    try {
      if (bookId) localStorage.setItem(PICK_KEY, bookId);
    } catch {
      /* private mode */
    }
  }, [bookId, refreshBook]);

  async function pickSmasFile(f: File) {
    setError("");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      setDialog({ kind: "import", tabs: smasTabsOrError(readSmasWorkbook(bytes)), bytes });
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function exportSmas() {
    if (!data) return;
    try {
      const t = await template({ data: { bookId: data.book.id } });
      const slots = exportSlots(data.book.columns, t.map.columns);
      if (!needsExportChoice(data.book.columns, slots)) {
        writeSmas(t, null);
        return;
      }
      let saved: ExportPick | null = null;
      let skip: string[] = [];
      try {
        const left = JSON.parse(localStorage.getItem(EXPORT_SKIP_KEY + data.book.id) ?? "[]");
        if (Array.isArray(left)) skip = left.filter((k) => typeof k === "string");
        saved = JSON.parse(localStorage.getItem(EXPORT_PICK_KEY + data.book.id) ?? "null");
      } catch {
        /* nothing remembered */
      }
      setDialog({
        kind: "export",
        template: t,
        slots,
        pick: defaultPick(data.book.columns, slots, saved),
        skip,
      });
    } catch (e) {
      setError(errorText(e));
    }
  }

  /** Fill the SMAS file (with the teacher's choice of columns, if any) and download it. */
  function writeSmas(
    t: { template: string; map: SmasMap },
    pick: ExportPick | null,
    skip: string[] = [],
  ) {
    if (!data) return;
    try {
      const bytes = fromBase64(t.template);
      const chosen = pick
        ? {
            ...pickedMap(pick),
            best: bestGroups(
              data.book.columns,
              exportSlots(data.book.columns, t.map.columns),
              pick,
              skip,
            ),
          }
        : { columns: t.map.columns, blank: [] };
      const out = fillSmasSheet(
        bytes,
        t.map.sheetPath,
        exportFills(
          {
            columns: data.book.columns,
            bonusTarget: data.book.bonusTarget,
            scores: data.scores,
            bonus: data.bonus.map((b) => ({ studentId: b.studentId, ...totalBonus(b)! })),
          },
          { rows: t.map.rows, ...chosen },
        ),
      );
      downloadBytes(
        out,
        `SDGHS_${fileSafe(data.book.className)}_${data.book.schoolYear || "nam-hoc"}_${data.book.semester}.xlsx`,
      );
      if (pick)
        try {
          localStorage.setItem(EXPORT_PICK_KEY + data.book.id, JSON.stringify(pick));
          localStorage.setItem(EXPORT_SKIP_KEY + data.book.id, JSON.stringify(skip));
        } catch {
          /* private mode */
        }
      const unmatched = t.map.rows.filter((r) => !r.studentId).length;
      setNotice(
        `Đã tạo file SMAS. Vào SMAS → Sổ điểm → Nhập từ Excel và chọn file vừa tải.${unmatched ? ` ${unmatched} dòng trong file không khớp học sinh nên giữ nguyên.` : ""}`,
      );
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function exportPlain() {
    if (!data) return;
    const cols = data.book.columns;
    const { raw, txt, bonus, totals } = studentValues(data);
    const head = [
      "STT",
      "Họ và tên",
      "Mã học sinh",
      ...cols.map((c) => c.label),
      "Cộng",
      "Trừ",
      "ĐTB",
    ];
    const rows = sortedStudents(data).map((s, i) => {
      const b = bonus.get(s.id);
      const eff = effectiveValues(cols, raw.get(s.id) ?? {}, b, data.book.bonusTarget);
      const t = termAverage(cols, eff);
      const avg = t.average ?? t.provisional;
      const tb = totals.get(s.id);
      return [
        i + 1,
        s.fullName,
        s.studentCode ?? "",
        ...cols.map((c) => (isNumeric(c) ? (eff[c.key] ?? "") : (txt.get(s.id)?.[c.key] ?? ""))),
        tb ? tb.plus + tb.autoPlus || "" : "",
        tb ? tb.minus + tb.autoMinus || "" : "",
        avg ?? "",
      ];
    });
    await downloadTable(
      `so-diem-${fileSafe(data.book.subject)}-${fileSafe(data.book.className)}-hk${data.book.semester}.xlsx`,
      "Sổ điểm",
      head,
      rows,
    );
  }

  const current = list?.find((b) => b.id === bookId);

  return (
    <div className="grid gap-4">
      <section className="site-card flex flex-wrap items-center gap-2 p-4">
        {list?.length ? (
          <select
            className="h-9 rounded-md border bg-background px-3 font-semibold"
            value={bookId}
            onChange={(e) => setBookId(e.target.value)}
            aria-label="Chọn sổ điểm"
          >
            {list.map((b) => (
              <option key={b.id} value={b.id}>
                {b.subject} · {b.className} · {term(b.semester)} {b.schoolYear}
              </option>
            ))}
          </select>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <FileUp /> Nhập từ SMAS
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog({ kind: "new" })}
            disabled={!classes.length}
          >
            <Plus /> Sổ mới
          </Button>
          {data ? (
            <>
              {current?.hasSmas ? (
                <Button size="sm" onClick={() => void exportSmas()}>
                  <Upload /> Xuất file SMAS
                </Button>
              ) : null}
              <Button variant="outline" size="sm" onClick={() => void exportPlain()}>
                <Download /> Excel
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setDialog({ kind: "settings" })}>
                <Settings2 /> Cài đặt sổ
              </Button>
            </>
          ) : null}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void pickSmasFile(f);
          }}
        />
      </section>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {notice ? (
        <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>
      ) : null}

      {list === null ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : !list.length ? (
        <div className="site-card mx-auto grid max-w-xl gap-3 p-6 text-center">
          <NotebookPen className="mx-auto h-10 w-10 text-primary" />
          <h2 className="site-section-title justify-center">Chưa có sổ điểm</h2>
          <p className="text-sm text-muted-foreground">
            Cách nhanh nhất: trên SMAS vào Sổ điểm, chọn lớp – môn – học kỳ, bấm Xuất Excel, rồi
            “Nhập từ SMAS” ở đây. Lớp Học Số đọc đúng các cột điểm, ghép học sinh theo mã và giữ lại
            file để xuất ngược lên SMAS.
          </p>
          <div className="flex justify-center gap-2">
            <Button onClick={() => fileRef.current?.click()}>
              <FileUp /> Nhập từ SMAS
            </Button>
            <Button
              variant="outline"
              onClick={() => setDialog({ kind: "new" })}
              disabled={!classes.length}
            >
              <Plus /> Tạo sổ trống
            </Button>
          </div>
        </div>
      ) : !data ? (
        <p className="text-muted-foreground">Đang mở sổ…</p>
      ) : (
        <Tabs defaultValue="diem">
          <div className="flex flex-wrap items-center gap-2">
            <TabsList>
              <TabsTrigger value="diem">Bảng điểm</TabsTrigger>
              <TabsTrigger value="ghi-nhan">Ghi nhận trong tiết</TabsTrigger>
            </TabsList>
            <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "bulk" })}>
              <ListChecks /> Vào điểm hàng loạt
            </Button>
            <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "forecast" })}>
              <TrendingUp /> Dự báo điểm
            </Button>
            <div className="relative w-full max-w-xs">
              <Search
                size={16}
                aria-hidden
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setQuery("")}
                placeholder="Tìm tên học sinh…"
                aria-label="Tìm tên học sinh"
                className="h-9 pl-8 pr-8"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
          </div>
          <TabsContent value="diem">
            <ScoreGrid
              data={data}
              query={query}
              onChanged={(cells) =>
                setData((d) => {
                  if (!d) return d;
                  const rest = d.scores.filter(
                    (s) => !cells.some((c) => c.studentId === s.studentId && c.key === s.key),
                  );
                  return {
                    ...d,
                    scores: [...rest, ...cells.filter((c) => c.num !== null || c.txt)],
                  };
                })
              }
              onBonus={(student) => setDialog({ kind: "bonus", student })}
              onSubs={(student, c) => setDialog({ kind: "subs", student, key: c.key })}
            />
          </TabsContent>
          <TabsContent value="ghi-nhan">
            <BehaviorPanel
              classId={data.book.classId}
              subject={data.book.subject}
              roster={data.students}
              query={query}
              note="Chạm một lần = một lần ghi nhận. Ghi nhận cũng hiện ở trang thi đua của giáo viên chủ nhiệm."
              onRecorded={() => void refreshBook()}
              items={bookItems(data.book.bonusRule)}
            />
          </TabsContent>
        </Tabs>
      )}

      {dialog?.kind === "forecast" && data ? (
        <ForecastDialog
          bookId={data.book.id}
          title={`${data.book.subject} ${data.book.className}, ${term(data.book.semester)}`}
          rows={(() => {
            const { raw, bonus } = studentValues(data);
            const { columns, bonusTarget } = data.book;
            return sortedStudents(data)
              .filter((s) => isActive(s.status))
              .map((s) => {
                const v = effectiveValues(
                  columns,
                  raw.get(s.id) ?? {},
                  bonus.get(s.id),
                  bonusTarget,
                );
                return {
                  id: s.id,
                  fullName: s.fullName,
                  marks: columns.map((c) => ({
                    label: c.label,
                    kind: c.kind,
                    value: v[c.key] ?? null,
                  })),
                };
              });
          })()}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "new" ? (
        <NewBookDialog
          classes={classes}
          onClose={() => setDialog(null)}
          onCreated={(id) => {
            setDialog(null);
            void refreshList(id);
          }}
        />
      ) : null}
      {dialog?.kind === "import" ? (
        <SmasImportDialog
          tabs={dialog.tabs}
          bytes={dialog.bytes}
          classes={classes}
          onClose={() => setDialog(null)}
          onDone={(id, message) => {
            setDialog(null);
            setNotice(message);
            if (id === bookId) void refreshBook();
            void refreshList(id);
          }}
        />
      ) : null}
      {dialog?.kind === "settings" && data ? (
        <BookSettingsDialog
          data={data}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            void refreshBook();
          }}
          onDeleted={() => {
            setDialog(null);
            void refreshList("");
          }}
        />
      ) : null}
      {dialog?.kind === "bonus" && data ? (
        <BonusDialog
          data={data}
          student={dialog.student}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            void refreshBook();
          }}
        />
      ) : null}
      {dialog?.kind === "bulk" && data ? (
        <BulkEntryDialog
          data={data}
          onClose={() => setDialog(null)}
          onSaved={async (message) => {
            setDialog(null);
            setNotice(message);
            await refreshBook();
          }}
        />
      ) : null}
      {dialog?.kind === "export" && data ? (
        <SmasExportDialog
          columns={data.book.columns}
          slots={dialog.slots}
          filled={data.scores.reduce<Record<string, number>>((n, x) => {
            if (x.num !== null || x.txt) n[x.key] = (n[x.key] ?? 0) + 1;
            return n;
          }, {})}
          initial={dialog.pick}
          initialSkip={dialog.skip}
          students={(() => {
            const { raw, bonus } = studentValues(data);
            const { columns, bonusTarget } = data.book;
            return sortedStudents(data).map((s) => ({
              id: s.id,
              name: s.fullName,
              values: effectiveValues(columns, raw.get(s.id) ?? {}, bonus.get(s.id), bonusTarget),
            }));
          })()}
          onClose={() => setDialog(null)}
          onExport={(pick, skip) => {
            const t = dialog.template;
            setDialog(null);
            writeSmas(t, pick, skip);
          }}
        />
      ) : null}
      {dialog?.kind === "subs" && data
        ? (() => {
            // ‹ › move through the students in the order of the table (search included)
            const order = sortedStudents(data).filter((s) => matchesName(s.fullName, query));
            const at = order.findIndex((s) => s.id === dialog.student.id);
            const goTo = (s: Student | undefined) =>
              s ? () => setDialog({ kind: "subs", student: s, key: dialog.key }) : undefined;
            return (
              <SubScoresDialog
                data={data}
                student={dialog.student}
                columnKey={dialog.key}
                onClose={() => setDialog(null)}
                onChanged={refreshBook}
                onPrev={at > 0 ? goTo(order[at - 1]) : undefined}
                onNext={at >= 0 ? goTo(order[at + 1]) : undefined}
                position={at >= 0 ? `${at + 1}/${order.length}` : undefined}
              />
            );
          })()
        : null}
    </div>
  );
}
