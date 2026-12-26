// Thu chi: a tick for every fee of every student, shown at once; reductions, part payments, the
// time and a note behind "⋯"; who still owes; what was spent.
import { useMemo, useState } from "react";
import {
  Check,
  CheckCheck,
  CloudUpload,
  Copy,
  Download,
  Ellipsis,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { nameKey } from "@/lib/exam/accounts";
import type { CareStudent } from "@/lib/homeroom/care.functions";
import {
  cellOf,
  fromLocal,
  newId,
  owing,
  paidNow,
  readMoney,
  reminderText,
  toLocal,
  totals,
  unpaid,
  vnd,
  whenText,
  type Fee,
  type FeeBook,
  type Op,
  type Pay,
  type Spend,
} from "@/lib/homeroom/fees";
import { displayDay, vnToday } from "@/lib/homeroom/periods";
import { byGivenName, isActive } from "@/lib/homeroom/profiles";
import type { HomeroomContext } from "./HomeroomFrame";
import { fileSafe } from "./sheets";
import { useFeeBook } from "./use-fee-book";

const short = (n: number) => n.toLocaleString("vi-VN");

export function FeesPage({ cls }: HomeroomContext) {
  // another class: another book
  return <Book key={cls.id} classId={cls.id} className={cls.name} />;
}

function Book({ classId, className }: { classId: string; className: string }) {
  const { book, students, change, waiting, error, reload, flush } = useFeeBook(classId);
  const [editing, setEditing] = useState<Fee | "new" | null>(null);
  const [cell, setCell] = useState<{ fee: Fee; student: CareStudent } | null>(null);
  const [undo, setUndo] = useState<{ text: string; ops: Op[] } | null>(null);
  const today = vnToday();
  const list = useMemo(
    () => (students ?? []).filter((s) => isActive(s.status)).sort(byGivenName),
    [students],
  );
  const ids = useMemo(() => list.map((s) => s.id), [list]);
  const owed = useMemo(() => (book ? owing(book, ids, today) : []), [book, ids, today]);
  const sum = useMemo(() => (book ? totals(book, ids) : null), [book, ids]);

  if (!book || !students || !sum)
    return error ? (
      <div className="grid justify-items-start gap-2">
        <p className="error-note">{error}</p>
        <Button variant="outline" onClick={() => void reload()}>
          Tải lại
        </Button>
      </div>
    ) : (
      <p className="text-muted-foreground">Đang tải sổ thu chi…</p>
    );

  /** Records for one fee, with the way back. */
  const pay = (fee: Fee, set: Record<string, Pay | null>, text: string) => {
    const before = Object.fromEntries(
      Object.keys(set).map((s) => [s, book.pays[fee.id]?.[s] ?? null]),
    );
    change({ t: "pay", fee: fee.id, set });
    setUndo({ text, ops: [{ t: "pay", fee: fee.id, set: before }] });
  };
  const tick = (fee: Fee, s: CareStudent) => {
    const had = book.pays[fee.id]?.[s.id];
    const c = cellOf(fee, had);
    if (c.state === "free") return setCell({ fee, student: s });
    if (c.state === "done")
      pay(fee, { [s.id]: unpaid(had!) }, `Đã bỏ tick ${fee.name} của ${s.fullName}`);
    else
      pay(
        fee,
        { [s.id]: paidNow(fee, had, new Date().toISOString()) },
        `${s.fullName} đã đóng ${fee.name}`,
      );
  };

  return (
    <div className="grid gap-4 pb-20">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="site-title mr-auto text-2xl">Thu chi lớp {className}</h1>
        <SaveState waiting={waiting} error={error} onAgain={() => void flush()} />
        <Button
          variant="outline"
          disabled={!book.fees.length}
          onClick={() => void downloadBook(className, book, list)}
        >
          <Download />
          Tải Excel
        </Button>
        <Button onClick={() => setEditing("new")}>
          <Plus />
          Thêm khoản thu
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Đã thu" value={vnd(sum.paid)} tone="text-emerald-700">
          trên {vnd(sum.due)} phải thu
        </Figure>
        <Figure label="Còn thiếu" value={vnd(sum.left)} tone="text-red-700">
          {owed.length} em
        </Figure>
        <Figure label="Đã chi" value={vnd(sum.spent)}>
          {book.spends.length} lần chi
        </Figure>
        <Figure label="Còn lại" value={vnd(sum.paid - sum.spent)}>
          {sum.cut ? `Miễn giảm ${vnd(sum.cut)}` : "đã thu trừ đã chi"}
        </Figure>
      </div>

      <Tabs defaultValue="thu">
        <TabsList>
          <TabsTrigger value="thu">Thu tiền</TabsTrigger>
          <TabsTrigger value="thieu">Còn thiếu{owed.length ? ` (${owed.length})` : ""}</TabsTrigger>
          <TabsTrigger value="chi">Chi</TabsTrigger>
        </TabsList>
        <TabsContent value="thu">
          {book.fees.length ? (
            <Grid
              book={book}
              list={list}
              today={today}
              onTick={tick}
              onCell={(fee, student) => setCell({ fee, student })}
              onFee={setEditing}
              onAll={(fee) => {
                const now = new Date().toISOString();
                const left = list.filter((s) =>
                  ["none", "part"].includes(cellOf(fee, book.pays[fee.id]?.[s.id]).state),
                );
                if (
                  left.length &&
                  confirm(`Ghi ${left.length} em còn lại đã đóng đủ "${fee.name}"?`)
                )
                  pay(
                    fee,
                    Object.fromEntries(
                      left.map((s) => [s.id, paidNow(fee, book.pays[fee.id]?.[s.id], now)]),
                    ),
                    `Đã ghi ${left.length} em đóng ${fee.name}`,
                  );
              }}
              onRow={(s) => {
                const now = new Date().toISOString();
                const mine = owed.find((o) => o.studentId === s.id)?.items ?? [];
                const ops: Op[] = mine.map(({ fee }) => ({
                  t: "pay",
                  fee: fee.id,
                  set: { [s.id]: paidNow(fee, book.pays[fee.id]?.[s.id], now) },
                }));
                if (!ops.length) return;
                setUndo({
                  text: `${s.fullName} đã đóng đủ ${ops.length} khoản`,
                  ops: mine.map(({ fee }) => ({
                    t: "pay",
                    fee: fee.id,
                    set: { [s.id]: book.pays[fee.id]?.[s.id] ?? null },
                  })),
                });
                change(...ops);
              }}
            />
          ) : (
            <div className="site-card grid justify-items-center gap-3 p-8 text-center">
              <p>
                Chưa có khoản thu nào. Thêm từng khoản cần đóng trong năm, ví dụ học phí, BHYT, quỹ
                lớp.
              </p>
              <Button onClick={() => setEditing("new")}>
                <Plus />
                Thêm khoản thu
              </Button>
            </div>
          )}
        </TabsContent>
        <TabsContent value="thieu">
          <Missing owed={owed} list={list} fees={book.fees} />
        </TabsContent>
        <TabsContent value="chi">
          <Spending book={book} onChange={change} today={today} />
        </TabsContent>
      </Tabs>

      {undo && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 p-3 backdrop-blur lg:left-[240px]">
          <div className="mx-auto flex max-w-3xl items-center gap-3 text-sm">
            <span className="flex-1" role="status">
              {undo.text}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                change(...undo.ops);
                setUndo(null);
              }}
            >
              <Undo2 /> Hoàn tác
            </Button>
          </div>
        </div>
      )}
      {editing && (
        <FeeDialog
          fee={editing === "new" ? null : editing}
          paid={
            editing === "new"
              ? 0
              : Object.values(book.pays[editing.id] ?? {}).filter((p) => p.paid > 0).length
          }
          onClose={() => setEditing(null)}
          onSave={(fee, follow) => {
            change({ t: "fee", fee, follow });
            setUndo(null);
            setEditing(null);
          }}
          onRemove={(fee) => {
            change({ t: "unfee", id: fee.id });
            setUndo(null);
            setEditing(null);
          }}
        />
      )}
      {cell && (
        <CellDialog
          fee={cell.fee}
          student={cell.student}
          had={book.pays[cell.fee.id]?.[cell.student.id]}
          onClose={() => setCell(null)}
          onSave={(p) => {
            pay(
              cell.fee,
              { [cell.student.id]: p },
              `Đã lưu ${cell.fee.name} của ${cell.student.fullName}`,
            );
            setCell(null);
          }}
        />
      )}
    </div>
  );
}

function SaveState({
  waiting,
  error,
  onAgain,
}: {
  waiting: number;
  error: string;
  onAgain: () => void;
}) {
  if (error && waiting)
    return (
      <button
        type="button"
        className="rounded-md bg-amber-100 px-2 py-1 text-left text-sm text-amber-900"
        onClick={onAgain}
      >
        {waiting} thay đổi chưa gửi được, web đang thử lại. Bấm để gửi ngay.
      </button>
    );
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1 text-sm text-muted-foreground"
      title="Tick hiện ngay, web lưu ngầm phía sau"
    >
      {waiting ? <CloudUpload className="h-4 w-4" /> : <Check className="h-4 w-4" />}
      {waiting ? "Đang lưu" : "Đã lưu"}
    </span>
  );
}
function Figure({
  label,
  value,
  tone = "text-[var(--site-navy)]",
  children,
}: {
  label: string;
  value: string;
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="site-card p-3">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold sm:text-xl ${tone}`}>{value}</div>
      <div className="text-xs text-muted-foreground">{children}</div>
    </div>
  );
}

// ---------- the ticks ----------
function Grid({
  book,
  list,
  today,
  onTick,
  onCell,
  onFee,
  onAll,
  onRow,
}: {
  book: FeeBook;
  list: CareStudent[];
  today: string;
  onTick: (fee: Fee, s: CareStudent) => void;
  onCell: (fee: Fee, s: CareStudent) => void;
  onFee: (fee: Fee) => void;
  onAll: (fee: Fee) => void;
  onRow: (s: CareStudent) => void;
}) {
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState(false);
  const [one, setOne] = useState(() =>
    typeof window !== "undefined" && window.innerWidth < 640 && book.fees.length > 1
      ? book.fees[0]!.id
      : "",
  );
  const fees = book.fees.filter((f) => !one || f.id === one);
  const single = fees.length === 1 ? fees[0]! : null;
  const q = nameKey(query);
  const rows = list
    .map((s, i) => ({ s, no: i + 1 }))
    .filter(
      ({ s }) =>
        (!q || nameKey(s.fullName).includes(q)) &&
        (!only ||
          fees.some((f) => ["none", "part"].includes(cellOf(f, book.pays[f.id]?.[s.id]).state))),
    );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Tìm tên học sinh"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="Khoản thu đang xem"
          className="h-9 w-full rounded-md border bg-background px-3 text-sm sm:w-56"
          value={one}
          onChange={(e) => setOne(e.target.value)}
        >
          <option value="">Tất cả các khoản</option>
          {book.fees.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />
          Chỉ em còn thiếu
        </label>
      </div>
      <div className="site-card max-h-[75vh] overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-20 border-b bg-card px-2 py-2 text-left">
                Học sinh
              </th>
              {fees.map((f) => {
                const paid = list.filter((s) =>
                  ["done", "free"].includes(cellOf(f, book.pays[f.id]?.[s.id]).state),
                ).length;
                const late = !!f.due && f.due < today && paid < list.length;
                return (
                  <th
                    key={f.id}
                    className="sticky top-0 z-10 min-w-[118px] border-b border-l bg-card px-2 py-2 align-top font-normal"
                  >
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-semibold hover:underline"
                      title="Sửa khoản thu"
                      onClick={() => onFee(f)}
                    >
                      {f.name}
                      <Pencil className="h-3 w-3 shrink-0 text-muted-foreground" />
                    </button>
                    <div className="text-xs text-muted-foreground">{vnd(f.amount)}</div>
                    {f.due && (
                      <div className={`text-xs ${late ? "text-red-700" : "text-muted-foreground"}`}>
                        {late ? "Quá hạn" : "Hạn"} {displayDay(f.due)}
                      </div>
                    )}
                    <div className="text-xs font-medium">
                      {paid}/{list.length} em
                    </div>
                    <button
                      type="button"
                      className="text-xs text-primary underline"
                      onClick={() => onAll(f)}
                    >
                      Tick cả lớp
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, no }) => {
              const cells = fees.map((f) => ({
                f,
                p: book.pays[f.id]?.[s.id],
                c: cellOf(f, book.pays[f.id]?.[s.id]),
              }));
              const left = cells.filter((x) => x.c.left > 0).length;
              return (
                <tr key={s.id} className="hover:bg-muted/40">
                  <th className="sticky left-0 z-10 max-w-[150px] border-b bg-card px-2 py-1 text-left font-medium sm:max-w-none">
                    <span className="mr-1 text-xs text-muted-foreground">{no}</span>
                    {s.fullName}
                    {!single && left > 1 && (
                      <button
                        type="button"
                        className="ml-1 inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-normal text-primary underline"
                        onClick={() => onRow(s)}
                      >
                        <CheckCheck className="h-3 w-3" />
                        đủ hết
                      </button>
                    )}
                  </th>
                  {cells.map(({ f, p, c }) => (
                    <td key={f.id} className="border-b border-l px-1 py-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={
                            c.state === "part" ? "mixed" : c.state === "done" || c.state === "free"
                          }
                          aria-label={`${f.name} – ${s.fullName}`}
                          className={`grid h-9 w-9 shrink-0 place-items-center rounded-md border-2 font-bold ${
                            c.state === "done"
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : c.state === "free"
                                ? "border-sky-500 bg-sky-100 text-xs text-sky-800"
                                : c.state === "part"
                                  ? "border-amber-500 bg-amber-100 text-amber-800"
                                  : "border-muted-foreground/40 bg-background hover:border-emerald-600"
                          }`}
                          onClick={() => onTick(f, s)}
                        >
                          {c.state === "done" ? (
                            <Check className="h-5 w-5" />
                          ) : c.state === "free" ? (
                            "Miễn"
                          ) : c.state === "part" ? (
                            "–"
                          ) : null}
                        </button>
                        <div className="min-w-0 flex-1 text-xs leading-tight text-muted-foreground">
                          {c.state === "part" && (
                            <div className="text-amber-800">thiếu {short(c.left)}</div>
                          )}
                          {p && c.state !== "free" && p.cut > 0 && (
                            <div className="text-sky-800">giảm {short(p.cut)}</div>
                          )}
                          {p && (c.paid > 0 || c.state === "free") && (
                            <div>{single ? whenText(p.at) : whenText(p.at).slice(0, 5)}</div>
                          )}
                          {p?.note && (
                            <div className={single ? "" : "max-w-[90px] truncate"} title={p.note}>
                              {p.note}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="grid h-8 w-7 shrink-0 place-items-center rounded hover:bg-muted"
                          aria-label={`Miễn giảm, ngày giờ, ghi chú: ${f.name} – ${s.fullName}`}
                          onClick={() => onCell(f, s)}
                        >
                          <Ellipsis className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-4 text-sm text-muted-foreground">
            {only && !q ? "Cả lớp đã đóng đủ." : "Không có học sinh nào."}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Bấm ô vuông là ghi đã đóng đủ khoản đó, kèm ngày giờ lúc bấm; bấm lần nữa để bỏ. Nút ⋯ để
        ghi miễn giảm, đóng một phần, sửa ngày giờ và ghi chú.
      </p>
    </div>
  );
}

function MoneyInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (s: string) => void;
}) {
  const n = readMoney(value);
  return (
    <div>
      <Input
        id={id}
        inputMode="text"
        placeholder="Ví dụ 150.000 hoặc 150k"
        value={value}
        maxLength={20}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => n !== null && onChange(short(n))}
      />
      {value.trim() && n === null && <p className="text-xs text-destructive">Số tiền chưa đúng</p>}
    </div>
  );
}

function CellDialog({
  fee,
  student,
  had,
  onClose,
  onSave,
}: {
  fee: Fee;
  student: CareStudent;
  had: Pay | undefined;
  onClose: () => void;
  onSave: (p: Pay | null) => void;
}) {
  const [cut, setCut] = useState(had?.cut ? short(had.cut) : "");
  const [paid, setPaid] = useState(had?.paid ? short(had.paid) : "");
  const [at, setAt] = useState(toLocal(had?.at ?? new Date().toISOString()));
  const [note, setNote] = useState(had?.note ?? "");
  const cutN = cut.trim() ? readMoney(cut) : 0;
  const paidN = paid.trim() ? readMoney(paid) : 0;
  const due = Math.max(0, fee.amount - (cutN ?? 0));
  const when = fromLocal(at);
  const ok = cutN !== null && paidN !== null && when !== null && cutN <= fee.amount && paidN <= due;
  const free = cutN === fee.amount && fee.amount > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogTitle>{student.fullName}</DialogTitle>
        <DialogDescription>
          {fee.name}: {vnd(fee.amount)}
        </DialogDescription>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ok) return;
            onSave(
              cutN || paidN || note.trim()
                ? { cut: cutN!, paid: paidN!, at: when!, note: note.trim() }
                : null,
            );
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="fee-cut">Miễn giảm</Label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["Không", 0],
                  ["Giảm 50%", Math.round(fee.amount / 2)],
                  ["Miễn hết", fee.amount],
                ] as const
              ).map(([label, n]) => (
                <Button
                  key={label}
                  type="button"
                  size="sm"
                  variant={cutN === n ? "default" : "outline"}
                  onClick={() => {
                    setCut(n ? short(n) : "");
                    if ((paidN ?? 0) > fee.amount - n)
                      setPaid(fee.amount - n ? short(fee.amount - n) : "");
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            <MoneyInput id="fee-cut" value={cut} onChange={setCut} />
            {cutN !== null && cutN > fee.amount && (
              <p className="text-xs text-destructive">Giảm nhiều hơn số tiền của khoản này</p>
            )}
          </div>
          {!free && (
            <div className="grid gap-1.5">
              <Label htmlFor="fee-paid">Đã đóng (cần đóng {vnd(due)})</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={paidN === due && due > 0 ? "default" : "outline"}
                  onClick={() => setPaid(short(due))}
                >
                  Đóng đủ
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={paidN === 0 ? "default" : "outline"}
                  onClick={() => setPaid("")}
                >
                  Chưa đóng
                </Button>
              </div>
              <MoneyInput id="fee-paid" value={paid} onChange={setPaid} />
              {paidN !== null && paidN > due && (
                <p className="text-xs text-destructive">Nhiều hơn số cần đóng</p>
              )}
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="fee-at">Ngày giờ</Label>
            <Input
              id="fee-at"
              type="datetime-local"
              value={at}
              onChange={(e) => setAt(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="fee-note">Ghi chú (chỉ giáo viên thấy)</Label>
            <Input
              id="fee-note"
              value={note}
              maxLength={300}
              placeholder="Ví dụ: hộ nghèo, mẹ đóng chuyển khoản"
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button disabled={!ok}>Lưu</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FeeDialog({
  fee,
  paid,
  onClose,
  onSave,
  onRemove,
}: {
  fee: Fee | null;
  paid: number;
  onClose: () => void;
  onSave: (fee: Fee, follow: boolean) => void;
  onRemove: (fee: Fee) => void;
}) {
  const [name, setName] = useState(fee?.name ?? "");
  const [amount, setAmount] = useState(fee ? short(fee.amount) : "");
  const [due, setDue] = useState(fee?.due ?? "");
  const [note, setNote] = useState(fee?.note ?? "");
  const [follow, setFollow] = useState(true);
  const n = readMoney(amount);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogTitle>{fee ? "Sửa khoản thu" : "Thêm khoản thu"}</DialogTitle>
        <DialogDescription>
          Áp dụng cho cả lớp. Em được miễn giảm thì ghi ở nút ⋯.
        </DialogDescription>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && n)
              onSave(
                {
                  id: fee?.id ?? newId(),
                  name: name.trim(),
                  amount: n,
                  due: due || null,
                  note: note.trim(),
                },
                follow,
              );
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="f-name">Tên khoản</Label>
            <Input
              id="f-name"
              list="f-names"
              autoFocus
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <datalist id="f-names">
              {[
                "Học phí học kỳ I",
                "Học phí học kỳ II",
                "Bảo hiểm y tế",
                "Bảo hiểm thân thể",
                "Quỹ lớp",
                "Quỹ phụ huynh",
                "Nước uống",
                "Đồng phục",
              ].map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="f-amount">Số tiền mỗi em</Label>
            <MoneyInput id="f-amount" value={amount} onChange={setAmount} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="f-due">Hạn đóng (không bắt buộc)</Label>
            <Input id="f-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="f-note">Ghi chú</Label>
            <Input
              id="f-note"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {fee && paid > 0 && n !== null && n !== fee.amount && (
            <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={follow}
                onChange={(e) => setFollow(e.target.checked)}
              />
              Em nào đã đóng đủ theo mức cũ thì vẫn tính là đóng đủ. Bỏ chọn nếu các em phải đóng
              thêm phần chênh lệch.
            </label>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {fee && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto text-destructive"
                onClick={() => {
                  if (
                    confirm(
                      paid
                        ? `Xóa "${fee.name}"? ${paid} em đã đóng khoản này, ghi nhận đó cũng mất và không lấy lại được.`
                        : `Xóa "${fee.name}"?`,
                    )
                  )
                    onRemove(fee);
                }}
              >
                <Trash2 />
                Xóa khoản
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button disabled={!name.trim() || !n}>Lưu</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- who still owes ----------
function Missing({
  owed,
  list,
  fees,
}: {
  owed: ReturnType<typeof owing>;
  list: CareStudent[];
  fees: Fee[];
}) {
  const [copied, setCopied] = useState("");
  const by = new Map(list.map((s, i) => [s.id, { s, i }]));
  const copy = (key: string, text: string) =>
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(key);
        setTimeout(() => setCopied(""), 2000);
      },
      () => undefined,
    );
  if (!fees.length) return <p className="text-muted-foreground">Chưa có khoản thu nào.</p>;
  if (!owed.length)
    return (
      <p className="site-card flex items-center gap-2 p-4 text-emerald-700">
        <CheckCheck className="h-5 w-5" /> Cả lớp đã đóng đủ.
      </p>
    );
  const sorted = [...owed].sort(
    (a, b) => Number(b.late) - Number(a.late) || by.get(a.studentId)!.i - by.get(b.studentId)!.i,
  );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm">
          {owed.length} em còn thiếu, tổng {vnd(owed.reduce((n, o) => n + o.left, 0))}.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void copy(
              "all",
              sorted
                .map(
                  (o, i) =>
                    `${i + 1}. ${by.get(o.studentId)!.s.fullName}: ${o.items.map((x) => `${x.fee.name} ${vnd(x.left)}`).join(", ")}`,
                )
                .join("\n"),
            )
          }
        >
          <Copy />
          {copied === "all" ? "Đã chép" : "Chép danh sách"}
        </Button>
      </div>
      <ul className="site-card divide-y">
        {sorted.map((o) => {
          const { s } = by.get(o.studentId)!;
          return (
            <li key={o.studentId} className="grid gap-1.5 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b>{s.fullName}</b>
                {o.late && (
                  <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">
                    Quá hạn
                  </span>
                )}
                <span className="ml-auto font-semibold text-red-700">{vnd(o.left)}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {o.items.map((x) => (
                  <span
                    key={x.fee.id}
                    className={`rounded border px-1.5 py-0.5 text-xs ${x.late ? "border-red-300 bg-red-50" : ""}`}
                  >
                    {x.fee.name}: {vnd(x.left)}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void copy(o.studentId, reminderText(s.fullName, o))}
                >
                  <Copy />
                  {copied === o.studentId ? "Đã chép" : "Chép tin nhắn gửi phụ huynh"}
                </Button>
                {s.guardian?.phone && (
                  <Button size="sm" variant="outline" asChild>
                    <a href={`tel:${s.guardian.phone}`}>
                      <Phone />
                      {s.guardian.relation || s.guardian.name} {s.guardian.phone}
                    </a>
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Danh sách này chỉ giáo viên thấy. Tin nhắn chép ra không có ghi chú hay lí do miễn giảm.
      </p>
    </div>
  );
}

// ---------- spending ----------
function Spending({
  book,
  onChange,
  today,
}: {
  book: FeeBook;
  onChange: (...ops: Op[]) => void;
  today: string;
}) {
  const blank = { id: "", day: today, name: "", amount: "", fee: "", note: "" };
  const [form, setForm] = useState(blank);
  const n = readMoney(form.amount);
  const set = (x: Partial<typeof blank>) => setForm((f) => ({ ...f, ...x }));
  const spends = [...book.spends].sort((a, b) => b.day.localeCompare(a.day));
  const nameOf = (id: string | null) => book.fees.find((f) => f.id === id)?.name ?? "";
  return (
    <div className="grid gap-3">
      <form
        className="site-card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[150px_1fr_160px_170px_1fr_auto] lg:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (!form.name.trim() || !n || !form.day) return;
          const spend: Spend = {
            id: form.id || newId(),
            day: form.day,
            name: form.name.trim(),
            amount: n,
            fee: form.fee || null,
            note: form.note.trim(),
          };
          onChange({ t: "spend", spend });
          setForm(blank);
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="s-day">Ngày chi</Label>
          <Input
            id="s-day"
            type="date"
            value={form.day}
            onChange={(e) => set({ day: e.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="s-name">Nội dung chi</Label>
          <Input
            id="s-name"
            value={form.name}
            maxLength={120}
            onChange={(e) => set({ name: e.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="s-amount">Số tiền</Label>
          <MoneyInput id="s-amount" value={form.amount} onChange={(amount) => set({ amount })} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="s-fee">Lấy từ khoản</Label>
          <select
            id="s-fee"
            className="entry-select"
            value={form.fee}
            onChange={(e) => set({ fee: e.target.value })}
          >
            <option value="">Không ghi rõ</option>
            {book.fees.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="s-note">Ghi chú</Label>
          <Input
            id="s-note"
            value={form.note}
            maxLength={300}
            onChange={(e) => set({ note: e.target.value })}
          />
        </div>
        <Button disabled={!form.name.trim() || !n || !form.day}>
          {form.id ? "Lưu" : "Ghi chi"}
        </Button>
      </form>
      {book.fees.length > 0 && spends.length > 0 && (
        <div className="site-card overflow-x-auto p-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Khoản</th>
                <th className="py-1 pr-3 font-medium">Đã thu</th>
                <th className="py-1 pr-3 font-medium">Đã chi</th>
                <th className="py-1 font-medium">Còn lại</th>
              </tr>
            </thead>
            <tbody>
              {book.fees.map((f) => {
                const got = Object.values(book.pays[f.id] ?? {}).reduce((a, p) => a + p.paid, 0);
                const out = spends.filter((s) => s.fee === f.id).reduce((a, s) => a + s.amount, 0);
                return (
                  <tr key={f.id} className="border-t">
                    <td className="py-1 pr-3">{f.name}</td>
                    <td className="py-1 pr-3">{vnd(got)}</td>
                    <td className="py-1 pr-3">{vnd(out)}</td>
                    <td className={`py-1 font-medium ${got < out ? "text-red-700" : ""}`}>
                      {vnd(got - out)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {spends.length ? (
        <ul className="site-card divide-y text-sm">
          {spends.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 p-3">
              <span className="text-muted-foreground">{displayDay(s.day)}</span>
              <span className="min-w-[140px] flex-1">
                <b>{s.name}</b>
                <span className="text-muted-foreground">
                  {[nameOf(s.fee), s.note].filter(Boolean).map((t) => ` · ${t}`)}
                </span>
              </span>
              <b>{vnd(s.amount)}</b>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Sửa ${s.name}`}
                onClick={() => setForm({ ...s, amount: short(s.amount), fee: s.fee ?? "" })}
              >
                <Pencil />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Xóa ${s.name}`}
                onClick={() =>
                  confirm(`Xóa khoản chi "${s.name}"?`) && onChange({ t: "unspend", id: s.id })
                }
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Chưa ghi khoản chi nào.</p>
      )}
    </div>
  );
}

export async function downloadBook(className: string, book: FeeBook, list: CareStudent[]) {
  const { default: write } = await import("write-excel-file/browser");
  const head = (value: string) => ({
    value,
    fontWeight: "bold" as const,
    backgroundColor: "#E8EEF7",
    wrap: true,
  });
  const money = (value: number) => ({ value, type: Number, format: "#,##0" });
  const main = list.map((s, i) => {
    const cells = book.fees.map((f) => cellOf(f, book.pays[f.id]?.[s.id]));
    const left = cells.reduce((n, c) => n + c.left, 0);
    return [
      i + 1,
      s.fullName,
      ...cells.map((c) =>
        c.state === "free" ? { value: "Miễn", align: "right" as const } : money(c.paid),
      ),
      money(cells.reduce((n, c) => n + c.due, 0)),
      money(cells.reduce((n, c) => n + c.paid, 0)),
      money(left),
      left
        ? `Thiếu: ${book.fees
            .filter((_, k) => cells[k]!.left > 0)
            .map((f) => f.name)
            .join(", ")}`
        : "Đủ",
    ];
  });
  const detail = book.fees.flatMap((f) =>
    list.flatMap((s) => {
      const p = book.pays[f.id]?.[s.id];
      return p
        ? [
            [
              f.name,
              s.fullName,
              money(f.amount),
              money(p.cut),
              money(p.paid),
              whenText(p.at),
              p.note,
            ],
          ]
        : [];
    }),
  );
  await write([
    {
      sheet: "Thu tiền",
      orientation: "landscape" as const,
      columns: [
        { width: 5 },
        { width: 26 },
        ...book.fees.map(() => ({ width: 15 })),
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 40 },
      ],
      data: [
        [
          "STT",
          "Họ và tên",
          ...book.fees.map((f) => `${f.name} (${short(f.amount)})`),
          "Phải đóng",
          "Đã đóng",
          "Còn thiếu",
          "Ghi chú",
        ].map(head),
        ...main,
      ],
    },
    {
      sheet: "Chi tiết",
      columns: [22, 26, 12, 12, 12, 18, 40].map((width) => ({ width })),
      data: [
        ["Khoản", "Học sinh", "Mức thu", "Miễn giảm", "Đã đóng", "Ngày giờ", "Ghi chú"].map(head),
        ...detail,
      ],
    },
    {
      sheet: "Chi",
      columns: [12, 30, 14, 22, 40].map((width) => ({ width })),
      data: [
        ["Ngày", "Nội dung", "Số tiền", "Lấy từ khoản", "Ghi chú"].map(head),
        ...[...book.spends]
          .sort((a, b) => a.day.localeCompare(b.day))
          .map((s) => [
            displayDay(s.day),
            s.name,
            money(s.amount),
            book.fees.find((f) => f.id === s.fee)?.name ?? "",
            s.note,
          ]),
      ],
    },
  ]).toFile(`thu-chi-${fileSafe(className)}.xlsx`);
}
