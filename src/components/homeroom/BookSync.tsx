// What the site knows, put before the teacher: every line can be changed or left out, and nothing
// goes into the book until "Ghi vào sổ".
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  applyChanges,
  changesFrom,
  draftOf,
  type Change,
  type Facts,
  type HomeBook,
  type Known,
  type WeekRow,
} from "@/lib/homeroom/book";
import { bookKnown } from "@/lib/homeroom/book.functions";
import { attendanceData } from "@/lib/homeroom/homeroom.functions";
import { displayDay, type Range } from "@/lib/homeroom/periods";
import { byGivenName } from "@/lib/homeroom/profiles";
import { behaviorRange, listIncidents, weeklyData } from "@/lib/homeroom/records.functions";
import { errorText } from "./HomeroomFrame";

export function useFacts() {
  const att = useServerFn(attendanceData);
  const beh = useServerFn(behaviorRange);
  const inc = useServerFn(listIncidents);
  const wk = useServerFn(weeklyData);
  return useCallback(
    async (classId: string, range: Range): Promise<Facts> => {
      const data = { classId, ...range };
      const [a, events, incidents, w] = await Promise.all([
        att({ data }),
        beh({ data }),
        inc({ data }),
        wk({ data }),
      ]);
      return {
        students: [...a.students].sort(byGivenName).map((s) => ({ id: s.id, name: s.fullName })),
        absences: a.absences,
        events,
        incidents,
        rule: w.rule,
      };
    },
    [att, beh, inc, wk],
  );
}

interface Line {
  on: boolean;
  text: string;
}
const toLines = (l: string[]): Line[] => l.map((text) => ({ on: true, text }));

export function PeriodSync({
  title,
  classId,
  range,
  withRows,
  hadRows,
  onClose,
  onAdd,
}: {
  title: string;
  classId: string;
  range: Range;
  /** a week has a table of students as well */
  withRows: boolean;
  hadRows: boolean;
  onClose: () => void;
  onAdd: (good: string[], limits: string[], rows: WeekRow[] | null) => void;
}) {
  const load = useFacts();
  const [facts, setFacts] = useState<Facts | null>(null);
  const [error, setError] = useState("");
  const [names, setNames] = useState(false);
  const [good, setGood] = useState<Line[]>([]);
  const [limits, setLimits] = useState<Line[]>([]);
  const [rows, setRows] = useState<(WeekRow & { on: boolean })[]>([]);
  const [table, setTable] = useState(true);
  useEffect(() => {
    let stop = false;
    load(classId, range).then(
      (f) => !stop && setFacts(f),
      (e) => !stop && setError(errorText(e)),
    );
    return () => {
      stop = true;
    };
    // the range is made anew at every render; its days say when it is another one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, classId, range.from, range.to]);
  useEffect(() => {
    if (!facts) return;
    const d = draftOf(facts, range, names);
    setGood(toLines(d.good));
    setLimits(toLines(d.limits));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facts, names, range.from, range.to]);
  useEffect(() => {
    if (!facts) return;
    setRows(draftOf(facts, range, false).rows.map((r) => ({ ...r, on: true })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facts, range.from, range.to]);

  const group = (label: string, list: Line[], set: (l: Line[]) => void) => (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      {list.map((x, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="checkbox"
            aria-label={`Ghi dòng: ${x.text}`}
            checked={x.on}
            onChange={(e) =>
              set(list.map((y, j) => (j === i ? { ...y, on: e.target.checked } : y)))
            }
          />
          <Input
            aria-label={`${label}, dòng ${i + 1}`}
            className={x.on ? "" : "opacity-50"}
            value={x.text}
            onChange={(e) =>
              set(list.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)))
            }
          />
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="w-fit"
        onClick={() => set([...list, { on: true, text: "- " }])}
      >
        <Plus />
        Thêm dòng
      </Button>
    </fieldset>
  );
  const picked = (l: Line[]) =>
    l.filter((x) => x.on && x.text.replace(/^[-+\s]+/, "")).map((x) => x.text.trim());
  const none = facts && !good.length && !limits.length && !rows.length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          Số liệu trên web từ {displayDay(range.from)} đến {displayDay(range.to)}. Sửa hoặc bỏ tick
          dòng nào không cần, rồi bấm Ghi vào sổ.
        </DialogDescription>
        {error && <p className="error-note">{error}</p>}
        {!facts && !error && <p className="text-muted-foreground">Đang lấy số liệu…</p>}
        {facts && (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
            {none && (
              <p className="rounded-lg border p-3 text-sm">
                Chưa có tick phát biểu, vi phạm hay vắng nào trong những ngày này. Có thể thêm dòng
                bằng tay.
              </p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />
              Ghi kèm tên học sinh ở các dòng (các dòng sẽ được viết lại)
            </label>
            {group("Đánh giá hoạt động", good, setGood)}
            {group("Hạn chế", limits, setLimits)}
            {withRows && rows.length > 0 && (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={table}
                    onChange={(e) => setTable(e.target.checked)}
                  />
                  Bảng theo dõi từng học sinh trong tuần{hadRows && " (thay bảng đang có)"}
                </label>
                {table && (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full min-w-[760px] text-sm">
                      <thead>
                        <tr className="bg-muted/50 text-left">
                          <th className="w-8 p-1.5" />
                          <th className="p-1.5">Họ và tên</th>
                          <th className="p-1.5">Điểm cộng</th>
                          <th className="p-1.5">Điểm trừ</th>
                          <th className="p-1.5">Vi phạm</th>
                          <th className="p-1.5">Vắng, trễ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r, i) => (
                          <tr key={i} className={`border-t ${r.on ? "" : "opacity-50"}`}>
                            <td className="p-1.5 text-center">
                              <input
                                type="checkbox"
                                aria-label={`Ghi ${r.name}`}
                                checked={r.on}
                                onChange={(e) =>
                                  setRows((l) =>
                                    l.map((y, j) => (j === i ? { ...y, on: e.target.checked } : y)),
                                  )
                                }
                              />
                            </td>
                            <td className="whitespace-nowrap p-1.5 font-medium">{r.name}</td>
                            {(["plus", "minus", "faults", "absent"] as const).map((k) => (
                              <td key={k} className="p-1">
                                <Input
                                  aria-label={`${r.name}: ${k}`}
                                  className="h-8 px-2 text-sm"
                                  value={r[k]}
                                  onChange={(e) =>
                                    setRows((l) =>
                                      l.map((y, j) =>
                                        j === i ? { ...y, [k]: e.target.value } : y,
                                      ),
                                    )
                                  }
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Hủy
              </Button>
              <Button
                onClick={() =>
                  onAdd(
                    picked(good),
                    picked(limits),
                    withRows && table && rows.length
                      ? rows.filter((r) => r.on).map(({ on: _, ...r }) => r)
                      : null,
                  )
                }
              >
                Ghi vào sổ
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function StudentSync({
  book,
  onClose,
  onApply,
}: {
  book: HomeBook;
  onClose: () => void;
  onApply: (fn: (b: HomeBook) => HomeBook) => void;
}) {
  const load = useServerFn(bookKnown);
  const [known, setKnown] = useState<Known[] | null>(null);
  const [list, setList] = useState<Change[]>([]);
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState("");
  useEffect(() => {
    let stop = false;
    load({ data: { classId: book.classId! } }).then(
      (k) => {
        if (stop) return;
        const c = changesFrom(book, k);
        setKnown(k);
        setList(c);
        setOn(new Set(c.filter((x) => x.on).map((x) => x.key)));
      },
      (e) => !stop && setError(errorText(e)),
    );
    return () => {
      stop = true;
    };
    // compared once, with the book as it was when this opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  const groups = [...new Set(list.map((x) => x.group))];
  const set = (keys: string[], v: boolean) =>
    setOn((s) => {
      const n = new Set(s);
      keys.forEach((k) => (v ? n.add(k) : n.delete(k)));
      return n;
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogTitle>Lấy thông tin học sinh vào sổ</DialogTitle>
        <DialogDescription>
          Từ Hồ sơ học sinh, phiếu Thu thập thông tin và xếp loại. Ô thầy cô đã ghi khác với web thì
          để trống dấu tick, chỉ thay khi thầy cô chọn.
        </DialogDescription>
        {error && <p className="error-note">{error}</p>}
        {!known && !error && <p className="text-muted-foreground">Đang so với sổ…</p>}
        {known && !list.length && (
          <p className="rounded-lg border p-3 text-sm text-emerald-700">
            Sổ đã khớp với thông tin trên web.
          </p>
        )}
        {groups.map((g) => {
          const mine = list.filter((x) => x.group === g);
          const all = mine.every((x) => on.has(x.key));
          return (
            <section key={g} className="grid gap-1">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={all}
                  onChange={(e) =>
                    set(
                      mine.map((x) => x.key),
                      e.target.checked,
                    )
                  }
                />
                {g} ({mine.length})
              </label>
              <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border text-sm">
                {mine.map((x) => (
                  <li key={x.key}>
                    <label className="flex cursor-pointer items-start gap-2 px-3 py-1.5 hover:bg-muted/50">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={on.has(x.key)}
                        onChange={(e) => set([x.key], e.target.checked)}
                      />
                      <span className="min-w-0 flex-1">
                        <b className="font-medium">{x.label}</b>
                        <span className="block text-muted-foreground">
                          {x.from && <del>{x.from}</del>} {x.from && "→ "}
                          {x.to}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {known && !list.length ? "Đóng" : "Hủy"}
          </Button>
          {list.length > 0 && (
            <Button
              disabled={!on.size}
              onClick={() => {
                onApply((b) => applyChanges(b, known!, on));
                onClose();
              }}
            >
              Ghi {on.size} mục vào sổ
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
