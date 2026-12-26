// A "Sổ chủ nhiệm" (or its template) open for writing, section by section, and its files.
import { useMemo, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Check,
  CloudUpload,
  Download,
  Eye,
  FileDown,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  addLines,
  addPairs,
  AGE_COLUMNS,
  AGES,
  agesFrom,
  emptyWeek,
  firstTemplate,
  LEVEL_NAMES,
  lookedAt,
  MARKS,
  MOMENTS,
  monthBefore,
  percent,
  qualityFrom,
  TEMPLATE_ID,
  templateFrom,
  type BookMonth,
  type BookWeek,
  type HomeBook,
  type Quality,
} from "@/lib/homeroom/book";
import { bookDoc, scopeName, weekWritten, type Scope } from "@/lib/homeroom/book-doc";
import { bookKnown, getBook, saveBook } from "@/lib/homeroom/book.functions";
import { displayDay, vnToday, type Range } from "@/lib/homeroom/periods";
import { listIncidents } from "@/lib/homeroom/records.functions";
import { PeriodSync, StudentSync } from "./BookSync";
import { errorText } from "./HomeroomFrame";
import { fileSafe } from "./sheets";
import { useBook } from "./use-book";

type Change = (fn: (b: HomeBook) => HomeBook) => void;
const put = <T,>(l: readonly T[], i: number, x: T): T[] => l.map((y, j) => (j === i ? x : y));
const without = <T,>(l: readonly T[], i: number): T[] => l.filter((_, j) => j !== i);
const monthName = (m: BookMonth) => (m.m ? `Tháng ${m.m}` : "Tháng thêm");
/** The week today is in, or the last one before it. */
function weekNow(b: HomeBook, today: string): { month: string; week: string } | null {
  let hit: { month: string; week: string } | null = null;
  for (const m of b.months)
    for (const w of m.weeks) if (w.from && w.from <= today) hit = { month: m.id, week: w.id };
  return hit;
}

export function BookEditor({ id, onBack }: { id: string; onBack: () => void }) {
  const { book, change, state, error, flush, reload } = useBook(id);
  const template = id === TEMPLATE_ID;
  const [at, setAt] = useState<string | null>(null);
  const [files, setFiles] = useState(false);
  const [students, setStudents] = useState(false);
  const [note, setNote] = useState("");
  if (!book)
    return (
      <div className="grid justify-items-start gap-3">
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft />
          Các sổ
        </Button>
        {error ? (
          <p className="error-note">{error}</p>
        ) : (
          <p className="text-muted-foreground">Đang mở sổ…</p>
        )}
      </div>
    );
  const today = vnToday();
  const now = template ? null : weekNow(book, today);
  const sections: [string, string][] = [
    ["bia", "Bìa"],
    ["phan1", "Phần I. Việc cần làm"],
    ...(template ? [] : ([["solieu", "Số liệu cơ bản"]] as [string, string][])),
    ["bienche", "Biên chế lớp"],
    ...(template ? [] : ([["hocsinh", "Danh sách học sinh"]] as [string, string][])),
    ["dacdiem", "Đặc điểm tình hình"],
    ["chitieu", "Chỉ tiêu, biện pháp"],
    ...(template ? [] : ([["theodoi", "Theo dõi chất lượng"]] as [string, string][])),
    ...book.months.map((m): [string, string] => [m.id, monthName(m)]),
    ...(template
      ? []
      : ([
          ["khenthuong", "Khen thưởng, kỷ luật"],
          ["ghichep", "Ghi chép, ký duyệt"],
        ] as [string, string][])),
  ];
  const here = at ?? now?.month ?? "bia";
  const month = book.months.find((m) => m.id === here);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void flush();
            onBack();
          }}
        >
          <ArrowLeft />
          Các sổ
        </Button>
        <h1 className="site-title mr-auto min-w-0 break-words text-xl">
          {template ? "Sổ mẫu" : book.name}
        </h1>
        <span
          role="status"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground"
        >
          {state === "saved" ? <Check className="h-4 w-4" /> : <CloudUpload className="h-4 w-4" />}
          {state === "saved"
            ? "Đã lưu"
            : state === "waiting"
              ? "Đang lưu"
              : state === "error"
                ? "Chưa lưu được, đang thử lại"
                : "Chưa lưu"}
        </span>
        {!template && book.classId && (
          <Button variant="outline" size="sm" onClick={() => setStudents(true)}>
            <Users />
            Lấy thông tin học sinh
          </Button>
        )}
        {!template && (
          <Button size="sm" onClick={() => setFiles(true)}>
            <Download />
            Xuất file
          </Button>
        )}
      </div>
      {state === "conflict" && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span className="min-w-[220px] flex-1">
            Sổ này đã được sửa ở máy hoặc cửa sổ khác. Chọn giữ bản nào:
          </span>
          <Button size="sm" variant="outline" onClick={() => void reload(true)}>
            Lấy bản mới trên web
          </Button>
          <Button size="sm" onClick={() => void flush(true)}>
            Giữ bản đang mở
          </Button>
        </div>
      )}
      {error && <p className="error-note">{error}</p>}
      {note && (
        <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
          {note}
        </p>
      )}
      {template && <TemplateTools book={book} change={change} onNote={setNote} />}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[210px_minmax(0,1fr)]">
        <nav aria-label="Các phần của sổ">
          <select
            aria-label="Phần của sổ"
            className="h-10 w-full rounded-md border bg-background px-3 text-sm font-medium lg:hidden"
            value={here}
            onChange={(e) => setAt(e.target.value)}
          >
            {sections.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <ul className="site-card hidden p-2 text-sm lg:grid">
            {sections.map(([k, label]) => (
              <li key={k}>
                <button
                  type="button"
                  aria-current={here === k ? "page" : undefined}
                  className={`w-full rounded-md px-3 py-1.5 text-left ${here === k ? "bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}`}
                  onClick={() => setAt(k)}
                >
                  {label}
                  {now?.month === k && (
                    <span className="ml-1 text-xs font-normal text-emerald-700">hiện tại</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0" key={here}>
          {month ? (
            <Month
              book={book}
              month={month}
              template={template}
              current={now?.week ?? null}
              change={change}
            />
          ) : (
            <Section at={here} book={book} template={template} change={change} onNote={setNote} />
          )}
        </div>
      </div>
      {files && <Files book={book} here={here} now={now} onClose={() => setFiles(false)} />}
      {students && <StudentSync book={book} onClose={() => setStudents(false)} onApply={change} />}
    </div>
  );
}

function TemplateTools({
  book,
  change,
  onNote,
}: {
  book: HomeBook;
  change: Change;
  onNote: (s: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
      <p className="min-w-[240px] flex-1">
        Sửa ở đây chỉ ảnh hưởng các sổ tạo về sau. Khi tạo sổ, web thay <code>{"{NH}"}</code> bằng
        năm học, <code>{"{N1}"}</code> và <code>{"{N2}"}</code> bằng năm đầu và năm sau,{" "}
        <code>{"{LOP}"}</code> bằng tên lớp. Dòng về thi tốt nghiệp chỉ vào sổ lớp 12.
      </p>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          if (!confirm("Trả sổ mẫu về nội dung ban đầu? Các chỗ đã sửa trong sổ mẫu sẽ mất."))
            return;
          change(() => ({ ...firstTemplate(), rev: book.rev }));
          onNote("Đã trả sổ mẫu về ban đầu.");
        }}
      >
        Trả về mẫu ban đầu
      </Button>
    </div>
  );
}

// ---------- pieces ----------
const Card = ({
  title,
  tools,
  children,
}: {
  title: string;
  tools?: ReactNode;
  children: ReactNode;
}) => (
  <section className="site-card mb-4 grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto font-semibold">{title}</h2>
      {tools}
    </div>
    {children}
  </section>
);
function Long({
  label,
  value,
  onChange,
  rows = 4,
  hidden = false,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  rows?: number;
  hidden?: boolean;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className={hidden ? "sr-only" : "font-medium"}>{label}</span>
      <textarea
        className="w-full rounded-md border bg-background px-3 py-2 text-[15px] leading-relaxed [field-sizing:content]"
        rows={rows}
        maxLength={12_000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
const Line = ({
  label,
  value,
  onChange,
  type = "text",
  max = 100,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  type?: string;
  max?: number;
}) => (
  <label className="grid gap-1.5 text-sm">
    <span className="font-medium">{label}</span>
    <Input
      type={type}
      maxLength={type === "date" ? undefined : max}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </label>
);
const Small = ({
  label,
  value,
  onChange,
  max = 40,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  max?: number;
  className?: string;
}) => (
  <input
    aria-label={label}
    className={`h-8 w-full min-w-0 rounded border bg-background px-1.5 text-sm ${className}`}
    maxLength={max}
    value={value}
    onChange={(e) => onChange(e.target.value)}
  />
);
const Remove = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Button type="button" size="icon" variant="ghost" aria-label={label} onClick={onClick}>
    <Trash2 />
  </Button>
);

function QualityTable({
  names,
  list,
  onChange,
  tools,
}: {
  names: readonly string[];
  list: Quality[];
  onChange: (l: Quality[]) => void;
  tools?: (i: number) => ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-center text-sm">
        <thead>
          <tr>
            <th className="p-1 text-left">Thời điểm</th>
            <th className="w-16 p-1">TSHS</th>
            <th className="w-12 p-1" />
            {LEVEL_NAMES.map((x) => (
              <th key={x} className="p-1">
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.flatMap((q, i) =>
            (["rl", "ht"] as const).map((k, j) => (
              <tr key={`${i}${k}`} className={j ? "" : "border-t"}>
                {!j && (
                  <>
                    <th rowSpan={2} className="p-1 text-left font-medium">
                      {names[i]}
                      {tools && <div className="font-normal">{tools(i)}</div>}
                    </th>
                    <td rowSpan={2} className="p-1">
                      <Small
                        label={`${names[i]}: tổng số học sinh`}
                        className="text-center"
                        max={6}
                        value={q.total}
                        onChange={(total) => onChange(put(list, i, { ...q, total }))}
                      />
                    </td>
                  </>
                )}
                <td className="p-1">{k.toUpperCase()}</td>
                {LEVEL_NAMES.map((x, c) => (
                  <td key={x} className="p-1">
                    <div className="flex items-center gap-1">
                      <Small
                        label={`${names[i]}, ${k.toUpperCase()}, ${x}`}
                        className="text-center"
                        max={6}
                        value={q[k][c]!}
                        onChange={(v) => onChange(put(list, i, { ...q, [k]: put(q[k], c, v) }))}
                      />
                      <span className="w-14 shrink-0 text-left text-xs text-muted-foreground">
                        {percent(q[k][c]!, q.total) && `${percent(q[k][c]!, q.total)}%`}
                      </span>
                    </div>
                  </td>
                ))}
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}

function Section({
  at,
  book,
  template,
  change,
  onNote,
}: {
  at: string;
  book: HomeBook;
  template: boolean;
  change: Change;
  onNote: (s: string) => void;
}) {
  const known = useServerFn(bookKnown);
  const incidents = useServerFn(listIncidents);
  const loadBook = useServerFn(getBook);
  const save = useServerFn(saveBook);
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<HomeBook>) => change((b) => ({ ...b, ...x }));
  const run = (fn: () => Promise<string>) => {
    setBusy(true);
    onNote("");
    fn()
      .then(onNote, (e) => onNote(errorText(e)))
      .finally(() => setBusy(false));
  };

  if (at === "bia")
    return (
      <Card title="Bìa sổ">
        <div className="grid gap-3 sm:grid-cols-2">
          {!template && (
            <Line
              label="Tên sổ (để tìm trên web)"
              value={book.name}
              onChange={(name) => set({ name })}
            />
          )}
          <Line
            label="Cơ quan quản lý"
            value={book.department}
            onChange={(department) => set({ department })}
          />
          <Line label="Trường" value={book.school} onChange={(school) => set({ school })} />
          <Line
            label="Giáo viên chủ nhiệm"
            value={book.teacher}
            onChange={(teacher) => set({ teacher })}
          />
          {!template && (
            <>
              <Line
                label="Lớp"
                value={book.className}
                onChange={(className) => set({ className })}
              />
              <Line
                label="Năm học"
                value={book.schoolYear}
                onChange={(schoolYear) => set({ schoolYear })}
              />
            </>
          )}
        </div>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">“Đánh giá hoạt động tuần” lấy số liệu của</span>
          <select
            className="h-9 w-full rounded-md border bg-background px-3 sm:w-80"
            value={book.looksAt}
            onChange={(e) => set({ looksAt: e.target.value as HomeBook["looksAt"] })}
          >
            <option value="truoc">Tuần liền trước (như sổ mẫu)</option>
            <option value="nay">Chính tuần đó</option>
          </select>
        </label>
        {!template && (
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (
                  !confirm(
                    "Lấy lời văn của sổ này làm sổ mẫu? Sổ mẫu đang có sẽ bị thay. Tên học sinh, số liệu và phần đánh giá không đưa vào mẫu.",
                  )
                )
                  return;
                run(async () => {
                  const tpl = await loadBook({ data: { id: TEMPLATE_ID } });
                  await save({ data: { book: { ...templateFrom(book), rev: tpl.rev } } });
                  return "Đã lưu làm sổ mẫu cho các sổ tạo về sau.";
                });
              }}
            >
              Dùng lời văn sổ này làm sổ mẫu
            </Button>
          </div>
        )}
      </Card>
    );
  if (at === "phan1")
    return (
      <Card title="Phần I: Giáo viên chủ nhiệm cần làm">
        <Long
          label="Nội dung"
          hidden
          rows={16}
          value={book.duties}
          onChange={(duties) => set({ duties })}
        />
        <p className="text-xs text-muted-foreground">
          Mỗi dòng là một đoạn. Dòng bắt đầu bằng số (1. 2. 3.) được in đậm.
        </p>
      </Card>
    );
  if (at === "solieu")
    return (
      <>
        <Card title="1. Tình hình học sinh">
          {book.ages.map((block, i) => (
            <div key={i} className="grid gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="mr-auto text-sm font-semibold">{MOMENTS[i]}</h3>
                {book.classId && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (
                        block.flat().some(Boolean) &&
                        !confirm(`Tính lại bảng ${MOMENTS[i]}? Cột TS và DT đang ghi sẽ được thay.`)
                      )
                        return;
                      run(async () => {
                        const r = agesFrom(
                          await known({ data: { classId: book.classId! } }),
                          book.schoolYear,
                        );
                        if (!r) return "Hãy ghi năm học ở phần Bìa dạng 2026 - 2027.";
                        change((b) => ({
                          ...b,
                          ages: put(
                            b.ages,
                            i,
                            // what is not counted here is kept
                            b.ages[i]!.map((row, j) => [
                              r.block[j]![0]!,
                              r.block[j]![1]!,
                              ...row.slice(2),
                            ]),
                          ),
                        }));
                        return r.without
                          ? `Đã tính. ${r.without} em chưa có ngày sinh nên không được đếm.`
                          : "Đã tính từ ngày sinh, giới tính và dân tộc trong hồ sơ.";
                      });
                    }}
                  >
                    Tính từ hồ sơ
                  </Button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-center text-sm">
                  <thead>
                    <tr>
                      <th className="w-16 p-1">Độ tuổi</th>
                      {AGE_COLUMNS.map((x) => (
                        <th key={x} className="p-1">
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.map((row, j) => (
                      <tr key={j}>
                        <th className="p-0.5 font-medium">{[...AGES, "Cộng"][j]}</th>
                        {row.map((v, k) => (
                          <td key={k} className="p-0.5">
                            <Small
                              label={`${MOMENTS[i]}, ${[...AGES, "Cộng"][j]}, ${AGE_COLUMNS[k]}`}
                              className="text-center"
                              value={v}
                              onChange={(x) =>
                                change((b) => {
                                  const next = b.ages[i]!.map((r) => [...r]);
                                  next[j]![k] = x;
                                  if (j < 5 && k < 6)
                                    next[5]![k] = addPairs(next.slice(0, 5).map((r) => r[k]!));
                                  return { ...b, ages: put(b.ages, i, next) };
                                })
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Ghi dạng tổng/nữ, ví dụ 42/23. Dòng Cộng tự tính khi sửa các dòng trên.
          </p>
        </Card>
        <Card title="2. Chất lượng giáo dục">
          <QualityTable
            names={["Đầu năm", "Cuối HKI", "Cuối năm"]}
            list={book.quality}
            onChange={(quality) => set({ quality })}
            tools={(i) => (
              <button
                type="button"
                className="text-xs text-primary underline"
                onClick={() =>
                  change((b) => ({ ...b, quality: put(b.quality, i, qualityFrom(b, i)) }))
                }
              >
                Đếm từ bảng theo dõi
              </button>
            )}
          />
        </Card>
      </>
    );
  if (at === "bienche")
    return (
      <Card title="3. Biên chế lớp">
        <div className="grid gap-2">
          {book.staff.map((x, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`Chức vụ ${i + 1}`}
                value={x.role}
                maxLength={80}
                onChange={(e) => set({ staff: put(book.staff, i, { ...x, role: e.target.value }) })}
              />
              {!template && (
                <Input
                  aria-label={`${x.role || "Chức vụ"}: họ tên`}
                  list="so-hoc-sinh"
                  placeholder="Họ và tên"
                  value={x.name}
                  maxLength={100}
                  onChange={(e) =>
                    set({ staff: put(book.staff, i, { ...x, name: e.target.value }) })
                  }
                />
              )}
              <Remove
                label={`Bỏ ${x.role}`}
                onClick={() => set({ staff: without(book.staff, i) })}
              />
            </div>
          ))}
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            onClick={() => set({ staff: [...book.staff, { role: "", name: "" }] })}
          >
            <Plus />
            Thêm chức vụ
          </Button>
        </div>
        <h3 className="text-sm font-semibold">Các tổ</h3>
        <div className="grid gap-2">
          {book.groups.map((x, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`Tổ thứ ${i + 1}`}
                value={x.group}
                maxLength={40}
                onChange={(e) =>
                  set({ groups: put(book.groups, i, { ...x, group: e.target.value }) })
                }
              />
              {!template && (
                <Input
                  aria-label={`${x.group}: tổ trưởng`}
                  list="so-hoc-sinh"
                  placeholder="Tổ trưởng"
                  value={x.leader}
                  maxLength={100}
                  onChange={(e) =>
                    set({ groups: put(book.groups, i, { ...x, leader: e.target.value }) })
                  }
                />
              )}
              <Remove
                label={`Bỏ ${x.group}`}
                onClick={() => set({ groups: without(book.groups, i) })}
              />
            </div>
          ))}
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            onClick={() =>
              set({
                groups: [...book.groups, { group: `Tổ ${book.groups.length + 1}`, leader: "" }],
              })
            }
          >
            <Plus />
            Thêm tổ
          </Button>
        </div>
        <Names book={book} />
      </Card>
    );
  if (at === "hocsinh")
    return (
      <Card title={`4. Danh sách học sinh (${book.students.length})`}>
        {book.classId && !book.students.length && (
          <p className="text-sm text-muted-foreground">
            Bấm “Lấy thông tin học sinh” ở trên để điền từ hồ sơ của lớp.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left">
                <th className="w-8 p-1">TT</th>
                <th className="w-52 p-1">Họ và tên</th>
                <th className="w-10 p-1 text-center">Nữ</th>
                <th className="p-1">Địa chỉ</th>
                <th className="w-32 p-1">Điện thoại</th>
                <th className="w-32 p-1">Ghi chú</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {book.students.map((x, i) => {
                const one = (y: Partial<typeof x>) =>
                  set({ students: put(book.students, i, { ...x, ...y }) });
                return (
                  <tr key={x.id ?? `tay-${i}`}>
                    <td className="p-0.5 text-center text-muted-foreground">{i + 1}</td>
                    <td className="p-0.5">
                      <Small
                        label={`Họ tên em ${i + 1}`}
                        max={100}
                        value={x.name}
                        onChange={(name) => one({ name })}
                      />
                    </td>
                    <td className="p-0.5 text-center">
                      <input
                        type="checkbox"
                        aria-label={`${x.name}: nữ`}
                        checked={x.female}
                        onChange={(e) => one({ female: e.target.checked })}
                      />
                    </td>
                    {(["address", "phone", "note"] as const).map((k) => (
                      <td key={k} className="p-0.5">
                        <Small
                          label={`${x.name}: ${{ address: "địa chỉ", phone: "điện thoại", note: "ghi chú" }[k]}`}
                          max={k === "address" ? 300 : k === "phone" ? 40 : 200}
                          value={x[k]}
                          onChange={(v) => one({ [k]: v })}
                        />
                      </td>
                    ))}
                    <td>
                      <Remove
                        label={`Bỏ ${x.name} khỏi sổ`}
                        onClick={() =>
                          confirm(`Bỏ ${x.name || "dòng này"} khỏi sổ?`) &&
                          set({ students: without(book.students, i) })
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="w-fit"
          disabled={book.students.length >= 80}
          onClick={() =>
            set({
              students: [
                ...book.students,
                {
                  id: null,
                  name: "",
                  female: false,
                  address: "",
                  phone: "",
                  note: "",
                  marks: ["", "", "", "", "", ""],
                  followNote: "",
                },
              ],
            })
          }
        >
          <Plus />
          Thêm dòng
        </Button>
      </Card>
    );
  if (at === "dacdiem")
    return (
      <Card title="II. Đặc điểm tình hình">
        <Long label="1. Thuận lợi" value={book.good} onChange={(good) => set({ good })} />
        <Long label="2. Khó khăn" value={book.hard} onChange={(hard) => set({ hard })} />
      </Card>
    );
  if (at === "chitieu")
    return (
      <Card title="III. Chỉ tiêu và biện pháp">
        <Long label="1. Chỉ tiêu" value={book.targets} onChange={(targets) => set({ targets })} />
        {!template && (
          <>
            <h3 className="text-sm font-semibold">Xếp loại hai mặt</h3>
            <QualityTable
              names={["Học kì I", "Cuối năm"]}
              list={book.targetTable}
              onChange={(targetTable) => set({ targetTable })}
            />
          </>
        )}
        <Long
          label="2.1. Giáo dục đạo đức"
          value={book.moral}
          onChange={(moral) => set({ moral })}
        />
        <Long
          label="2.2. Giáo dục học tập"
          value={book.study}
          onChange={(study) => set({ study })}
        />
      </Card>
    );
  if (at === "theodoi")
    return (
      <Card title="IV. Theo dõi chất lượng giáo dục">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-center text-sm">
            <thead>
              <tr>
                <th rowSpan={2} className="p-1 text-left">
                  Họ và tên
                </th>
                {["Đầu năm", "HKI", "CN"].map((x) => (
                  <th key={x} colSpan={2} className="p-1">
                    {x}
                  </th>
                ))}
                <th rowSpan={2} className="p-1">
                  Ghi chú
                </th>
              </tr>
              <tr>
                {["RL", "HT", "RL", "HT", "RL", "HT"].map((x, i) => (
                  <th key={i} className="p-1 font-medium">
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {book.students.map((x, i) => (
                <tr key={x.id ?? `tay-${i}`}>
                  <th className="whitespace-nowrap p-0.5 text-left font-medium">
                    {i + 1}. {x.name}
                  </th>
                  {x.marks.map((v, k) => (
                    <td key={k} className="p-0.5">
                      <select
                        aria-label={`${x.name}: ${["RL", "HT"][k % 2]} ${["đầu năm", "HKI", "cả năm"][Math.floor(k / 2)]}`}
                        className="h-8 w-14 rounded border bg-background text-center"
                        value={v}
                        onChange={(e) =>
                          set({
                            students: put(book.students, i, {
                              ...x,
                              marks: put(x.marks, k, e.target.value),
                            }),
                          })
                        }
                      >
                        <option value="" />
                        {MARKS.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                        {v && !(MARKS as readonly string[]).includes(v) && <option>{v}</option>}
                      </select>
                    </td>
                  ))}
                  <td className="p-0.5">
                    <Small
                      label={`${x.name}: ghi chú theo dõi`}
                      max={200}
                      value={x.followNote}
                      onChange={(followNote) =>
                        set({ students: put(book.students, i, { ...x, followNote }) })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          HKI và cả năm lấy được từ mục Đánh giá trên web bằng nút “Lấy thông tin học sinh”.
        </p>
      </Card>
    );
  if (at === "khenthuong") {
    const list = (key: "rewards" | "punished", title: string, form: string) => (
      <Card
        title={title}
        tools={
          book.classId && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const from = book.months.find((m) => m.from)?.from ?? "2020-01-01";
                  const r = await incidents({
                    data: { classId: book.classId!, from, to: vnToday() },
                  });
                  const type = key === "rewards" ? "khen" : "vi_pham";
                  const nameOf = new Map(book.students.map((x) => [x.id, x.name]));
                  const had = new Set(book[key].map((x) => `${x.name}|${x.form}|${x.note}`));
                  const fresh = r
                    .filter((x) => x.type === type && nameOf.has(x.studentId))
                    .map((x) => ({
                      name: nameOf.get(x.studentId)!,
                      form: (key === "rewards" ? x.content : x.action || x.content).slice(0, 300),
                      note: displayDay(x.day),
                    }))
                    .filter((x) => !had.has(`${x.name}|${x.form}|${x.note}`));
                  if (!fresh.length)
                    return `Không có ${type === "khen" ? "khen thưởng" : "vi phạm"} mới nào trên web.`;
                  if (
                    !confirm(
                      `Thêm ${fresh.length} dòng vào ${title.toLocaleLowerCase("vi")}?\n\n${fresh
                        .slice(0, 12)
                        .map((x) => `${x.name}: ${x.form}`)
                        .join("\n")}${fresh.length > 12 ? "\n…" : ""}`,
                    )
                  )
                    return "";
                  change((b) => ({ ...b, [key]: [...b[key], ...fresh].slice(0, 120) }));
                  return `Đã thêm ${fresh.length} dòng, có thể sửa hoặc xóa bên dưới.`;
                })
              }
            >
              <RefreshCw />
              Lấy từ web
            </Button>
          )
        }
      >
        <div className="grid gap-2">
          {book[key].map((x, i) => {
            const one = (y: Partial<typeof x>) => set({ [key]: put(book[key], i, { ...x, ...y }) });
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <Input
                  aria-label={`Dòng ${i + 1}: họ tên`}
                  list="so-hoc-sinh"
                  placeholder="Họ và tên"
                  value={x.name}
                  maxLength={100}
                  onChange={(e) => one({ name: e.target.value })}
                />
                <Input
                  aria-label={`Dòng ${i + 1}: ${form}`}
                  placeholder={form}
                  value={x.form}
                  maxLength={300}
                  onChange={(e) => one({ form: e.target.value })}
                />
                <Input
                  aria-label={`Dòng ${i + 1}: ghi chú`}
                  placeholder="Ghi chú"
                  value={x.note}
                  maxLength={300}
                  onChange={(e) => one({ note: e.target.value })}
                />
                <Remove
                  label={`Bỏ dòng ${i + 1}`}
                  onClick={() => set({ [key]: without(book[key], i) })}
                />
              </div>
            );
          })}
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            disabled={book[key].length >= 120}
            onClick={() => set({ [key]: [...book[key], { name: "", form: "", note: "" }] })}
          >
            <Plus />
            Thêm dòng
          </Button>
        </div>
      </Card>
    );
    return (
      <>
        {list("rewards", "Danh sách học sinh khen thưởng", "Hình thức khen thưởng")}
        {list("punished", "Danh sách học sinh bị kỷ luật", "Hình thức kỷ luật")}
        <Names book={book} />
      </>
    );
  }
  return (
    <>
      <Card title="Phần ghi chép thêm">
        <Long
          label="Ghi chép thêm"
          hidden
          rows={8}
          value={book.extra}
          onChange={(extra) => set({ extra })}
        />
      </Card>
      <Card title="Phần kiểm tra, ký duyệt của lãnh đạo">
        <p className="text-sm text-muted-foreground">
          Thường để trống cho lãnh đạo ghi và ký trên bản in.
        </p>
        {book.checks.map((x, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label={`Thời điểm ${i + 1}`}
              className="w-28 shrink-0"
              value={x.when}
              maxLength={20}
              onChange={(e) => set({ checks: put(book.checks, i, { ...x, when: e.target.value }) })}
            />
            <Input
              aria-label={`Nhận xét ${x.when}`}
              placeholder="Nhận xét"
              value={x.comment}
              maxLength={1000}
              onChange={(e) =>
                set({ checks: put(book.checks, i, { ...x, comment: e.target.value }) })
              }
            />
            <Remove
              label={`Bỏ ${x.when}`}
              onClick={() => set({ checks: without(book.checks, i) })}
            />
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          className="w-fit"
          disabled={book.checks.length >= 20}
          onClick={() => set({ checks: [...book.checks, { when: "", comment: "" }] })}
        >
          <Plus />
          Thêm thời điểm
        </Button>
      </Card>
    </>
  );
}
const Names = ({ book }: { book: HomeBook }) => (
  <datalist id="so-hoc-sinh">
    {book.students.map((x, i) => (
      <option key={i} value={x.name} />
    ))}
  </datalist>
);

// ---------- a month and its weeks ----------
function Month({
  book,
  month,
  template,
  current,
  change,
}: {
  book: HomeBook;
  month: BookMonth;
  template: boolean;
  current: string | null;
  change: Change;
}) {
  const [sync, setSync] = useState<{ week: BookWeek | null; range: Range; title: string } | null>(
    null,
  );
  const set = (x: Partial<BookMonth>) =>
    change((b) => ({
      ...b,
      months: b.months.map((m) => (m.id === month.id ? { ...m, ...x } : m)),
    }));
  const setWeek = (id: string, fn: (w: BookWeek) => BookWeek) =>
    change((b) => ({
      ...b,
      months: b.months.map((m) =>
        m.id === month.id ? { ...m, weeks: m.weeks.map((w) => (w.id === id ? fn(w) : w)) } : m,
      ),
    }));
  const before = monthBefore(month);
  return (
    <>
      <Card title={`Kế hoạch hoạt động ${monthName(month).toLowerCase()}`}>
        {!template && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Line label="Tháng" max={4} value={month.m} onChange={(m) => set({ m })} />
            <Line
              type="date"
              label="Từ ngày"
              value={month.from}
              onChange={(from) => set({ from })}
            />
            <Line type="date" label="Đến ngày" value={month.to} onChange={(to) => set({ to })} />
          </div>
        )}
        {!template && (
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <b className="mr-auto font-medium">1. Đánh giá hoạt động {month.reviewOf}</b>
              {book.classId && before && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setSync({
                      week: null,
                      range: before,
                      title: `Số liệu ${month.reviewOf || "tháng trước"}`,
                    })
                  }
                >
                  <RefreshCw />
                  Lấy số liệu {month.reviewOf.replace(/ năm.*/, "") || "tháng trước"}
                </Button>
              )}
            </div>
            <Long
              label={`Đánh giá hoạt động ${month.reviewOf}`}
              hidden
              value={month.review}
              onChange={(review) => set({ review })}
            />
          </div>
        )}
        <Long
          label={`2. Kế hoạch ${month.planOf || monthName(month).toLowerCase()}`}
          rows={6}
          value={month.plan}
          onChange={(plan) => set({ plan })}
        />
      </Card>
      {month.weeks.map((w) => {
        const range = lookedAt(book, w);
        const one = (x: Partial<BookWeek>) => setWeek(w.id, (y) => ({ ...y, ...x }));
        return (
          <Card
            key={w.id}
            title={`Tuần ${w.no}${w.from && w.to ? ` (${displayDay(w.from)} đến ${displayDay(w.to)})` : ""}`}
            tools={
              <>
                {current === w.id && (
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                    Tuần này
                  </span>
                )}
                {!template && !weekWritten(w) && (
                  <span className="text-xs text-muted-foreground">Chưa ghi</span>
                )}
                <Remove
                  label={`Bỏ tuần ${w.no}`}
                  onClick={() => {
                    if (!weekWritten(w) || confirm(`Bỏ tuần ${w.no} và nội dung đã ghi?`))
                      set({ weeks: month.weeks.filter((x) => x.id !== w.id) });
                  }}
                />
              </>
            }
          >
            {!template && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Line label="Tuần thứ" max={12} value={w.no} onChange={(no) => one({ no })} />
                  <Line
                    type="date"
                    label="Từ ngày"
                    value={w.from}
                    onChange={(from) => one({ from })}
                  />
                  <Line type="date" label="Đến ngày" value={w.to} onChange={(to) => one({ to })} />
                  <Line
                    label="Đánh giá tuần số"
                    max={20}
                    value={w.reviewNo}
                    onChange={(reviewNo) => one({ reviewNo })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <b className="mr-auto font-medium">
                    1. Đánh giá hoạt động tuần {w.reviewNo}
                    {range && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        ({displayDay(range.from)} đến {displayDay(range.to)})
                      </span>
                    )}
                  </b>
                  {book.classId && range && (
                    <Button
                      size="sm"
                      onClick={() =>
                        setSync({
                          week: w,
                          range,
                          title: `Số liệu để đánh giá tuần ${w.reviewNo}`,
                        })
                      }
                    >
                      <RefreshCw />
                      Lấy số liệu tuần
                    </Button>
                  )}
                </div>
                <Long
                  label={`Đánh giá hoạt động tuần ${w.reviewNo}`}
                  hidden
                  value={w.review}
                  onChange={(review) => one({ review })}
                />
                <div className="grid items-start gap-3 sm:grid-cols-[1fr_160px]">
                  <Long
                    label="Hạn chế"
                    rows={3}
                    value={w.limits}
                    onChange={(limits) => one({ limits })}
                  />
                  <Line
                    label="Hạng của lớp"
                    max={40}
                    value={w.rank}
                    onChange={(rank) => one({ rank })}
                  />
                </div>
                {w.rows.length > 0 && <WeekRows week={w} onChange={(rows) => one({ rows })} />}
              </>
            )}
            <Long
              label={template ? "Kế hoạch tuần" : `2. Kế hoạch tuần ${w.no}`}
              value={w.plan}
              onChange={(plan) => one({ plan })}
            />
          </Card>
        );
      })}
      <Button
        variant="outline"
        disabled={month.weeks.length >= 8}
        onClick={() =>
          set({
            weeks: [
              ...month.weeks,
              emptyWeek(crypto.randomUUID(), `${month.weeks.length + 1}`.padStart(2, "0")),
            ],
          })
        }
      >
        <Plus />
        Thêm tuần
      </Button>
      {sync && book.classId && (
        <PeriodSync
          title={sync.title}
          classId={book.classId}
          range={sync.range}
          withRows={!!sync.week}
          hadRows={!!sync.week?.rows.length}
          onClose={() => setSync(null)}
          onAdd={(good, limits, rows) => {
            if (sync.week)
              setWeek(sync.week.id, (w) => ({
                ...w,
                review: addLines(w.review, good),
                limits: addLines(w.limits, limits),
                rows: rows ?? w.rows,
              }));
            else
              set({
                review: addLines(
                  month.review,
                  limits.length ? [...good, "* Hạn chế:", ...limits] : good,
                ),
              });
            setSync(null);
          }}
        />
      )}
    </>
  );
}
function WeekRows({
  week,
  onChange,
}: {
  week: BookWeek;
  onChange: (rows: BookWeek["rows"]) => void;
}) {
  return (
    <details open className="rounded-lg border">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
        Theo dõi học sinh trong tuần ({week.rows.length} em)
      </summary>
      <div className="overflow-x-auto p-2">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-left">
              {["Họ và tên", "Điểm cộng", "Điểm trừ", "Vi phạm", "Vắng, trễ", ""].map((x) => (
                <th key={x} className="p-1">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {week.rows.map((r, i) => (
              <tr key={i}>
                {(["name", "plus", "minus", "faults", "absent"] as const).map((k) => (
                  <td key={k} className="p-0.5">
                    <Small
                      label={`${r.name}: ${{ name: "họ tên", plus: "điểm cộng", minus: "điểm trừ", faults: "vi phạm", absent: "vắng, trễ" }[k]}`}
                      max={k === "name" ? 100 : k === "faults" ? 400 : 200}
                      value={r[k]}
                      onChange={(v) => onChange(put(week.rows, i, { ...r, [k]: v }))}
                    />
                  </td>
                ))}
                <td>
                  <Remove label={`Bỏ ${r.name}`} onClick={() => onChange(without(week.rows, i))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

// ---------- files ----------
function Files({
  book,
  here,
  now,
  onClose,
}: {
  book: HomeBook;
  here: string;
  now: { month: string; week: string } | null;
  onClose: () => void;
}) {
  const start =
    book.months.find((m) => m.id === here)?.id ?? now?.month ?? book.months[0]?.id ?? "";
  const [kind, setKind] = useState<Scope["kind"]>("month");
  const [month, setMonth] = useState(start);
  const weeks = book.months.find((m) => m.id === month)?.weeks ?? [];
  const [week, setWeek] = useState(
    weeks.some((w) => w.id === now?.week) ? now!.week : (weeks[0]?.id ?? ""),
  );
  const [skipEmpty, setSkip] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const scope = useMemo(
    (): Scope =>
      kind === "all" ? { kind } : kind === "week" ? { kind, month, week } : { kind, month },
    [kind, month, week],
  );
  const run = (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError("");
    fn()
      .catch((e) => setError(errorText(e)))
      .finally(() => setBusy(""));
  };
  const name = fileSafe(scopeName(book, scope));
  const pdf = async () => {
    const { bookPdf } = await import("@/lib/homeroom/book-files");
    return bookPdf(bookDoc(book, scope, { skipEmpty }), name);
  };
  const save = (blob: Blob, file: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const pick = "h-9 w-full rounded-md border bg-background px-3 text-sm";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Xuất sổ chủ nhiệm</DialogTitle>
        <DialogDescription>File PDF để gửi lên SMAS, file Word để sửa hoặc in.</DialogDescription>
        <div className="grid gap-3">
          <fieldset className="grid gap-1.5 text-sm">
            <legend className="sr-only">Xuất phần nào</legend>
            {(
              [
                ["week", "Một tuần"],
                ["month", "Một tháng, gồm các tuần trong tháng"],
                ["upto", "Cả sổ, tính đến hết một tháng"],
                ["all", "Cả sổ, đủ các tháng trong năm"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="so-phan"
                  checked={kind === k}
                  onChange={() => setKind(k)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {kind !== "all" && (
            <select
              aria-label="Tháng"
              className={pick}
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                setWeek(book.months.find((m) => m.id === e.target.value)?.weeks[0]?.id ?? "");
              }}
            >
              {book.months.map((m) => (
                <option key={m.id} value={m.id}>
                  {monthName(m)}
                </option>
              ))}
            </select>
          )}
          {kind === "week" && (
            <select
              aria-label="Tuần"
              className={pick}
              value={week}
              onChange={(e) => setWeek(e.target.value)}
            >
              {weeks.map((w) => (
                <option key={w.id} value={w.id}>
                  Tuần {w.no}
                  {w.from && w.to ? ` (${displayDay(w.from)} đến ${displayDay(w.to)})` : ""}
                </option>
              ))}
            </select>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={skipEmpty}
              onChange={(e) => setSkip(e.target.checked)}
            />
            Bỏ các tuần chưa ghi. Bỏ chọn nếu muốn chừa chỗ trống để viết tay như sổ mẫu.
          </label>
          {error && <p className="error-note">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              disabled={!!busy}
              onClick={() => {
                // opened in the click itself, or the browser blocks it
                const tab = window.open("", "_blank");
                run("view", async () => {
                  try {
                    const url = URL.createObjectURL(await pdf());
                    if (tab) tab.location.href = url;
                    else window.location.assign(url);
                    setTimeout(() => URL.revokeObjectURL(url), 600_000);
                  } catch (e) {
                    tab?.close();
                    throw e;
                  }
                });
              }}
            >
              <Eye />
              {busy === "view" ? "Đang tạo…" : "Xem trước"}
            </Button>
            <Button
              variant="outline"
              disabled={!!busy}
              onClick={() =>
                run("word", async () => {
                  const { bookDocx } = await import("@/lib/homeroom/book-files");
                  save(
                    new Blob([bookDocx(bookDoc(book, scope, { skipEmpty }), name) as BlobPart], {
                      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    }),
                    `${name}.docx`,
                  );
                })
              }
            >
              <FileDown />
              {busy === "word" ? "Đang tạo…" : "Tải Word"}
            </Button>
            <Button
              disabled={!!busy}
              onClick={() => run("pdf", async () => save(await pdf(), `${name}.pdf`))}
            >
              <Download />
              {busy === "pdf" ? "Đang tạo…" : "Tải PDF"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
