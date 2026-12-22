// "Xuất file SMAS" when the book has more TX / GK / CK columns than the SMAS file: the teacher
// chooses which book column goes into each column of the file, or lets it take each student's
// highest marks among the columns not fixed. Planning is pure smas-plan.ts.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatScore, type BookColumn, type Values } from "@/lib/gradebook/scores";
import {
  BEST,
  bestGroups,
  bestPool,
  bestSources,
  pickClashes,
  slotChoices,
  type ExportPick,
  type ExportSlot,
} from "@/lib/gradebook/smas-plan";

const KIND_NAME: Record<string, string> = {
  tx: "ĐĐG thường xuyên",
  gk: "Giữa kỳ",
  ck: "Cuối kỳ",
  dg: "Đánh giá",
  nx: "Nhận xét",
};

export function SmasExportDialog({
  columns,
  slots,
  filled,
  initial,
  initialSkip = [],
  students,
  onClose,
  onExport,
}: {
  columns: BookColumn[];
  slots: ExportSlot[];
  /** students with a mark, per book column key */
  filled: Record<string, number>;
  initial: ExportPick;
  /** book columns left out of "highest marks" last time */
  initialSkip?: string[];
  /** the class in the table's order, with each mark as it would be exported (bonus applied) */
  students: { id: string; name: string; values: Values }[];
  onClose: () => void;
  onExport: (pick: ExportPick, skip: string[]) => void;
}) {
  const [pick, setPick] = useState<ExportPick>(initial);
  const [skip, setSkip] = useState<string[]>(initialSkip);
  const clashes = pickClashes(pick);
  const groups = bestGroups(columns, slots, pick, skip);
  const labelOf = (key: string) => columns.find((c) => c.key === key)?.label ?? key;
  // only the score kinds with something to choose; Đánh giá / Nhận xét go as they are
  const shown = slots.filter((s) => slotChoices(columns, s).length > 1);
  const left = useMemo(() => {
    const used = new Set(Object.values(pick).filter(Boolean));
    for (const g of bestGroups(columns, slots, pick, skip)) for (const k of g.keys) used.add(k);
    return columns.filter(
      (c) => shown.some((s) => s.kind === c.kind) && !used.has(c.key) && (filled[c.key] ?? 0) > 0,
    );
  }, [pick, skip, slots, columns, shown, filled]);

  /** how a kind's "highest marks" columns stand: what they pick from, and how many there are */
  const bestOf = (kind: ExportSlot["kind"]) => {
    const letters = shown.filter((s) => s.kind === kind && pick[s.letter] === BEST);
    const pool = bestPool(columns, kind, pick);
    return { count: letters.length, pool, taken: pool.filter((c) => !skip.includes(c.key)).length };
  };
  const setKind = (kind: ExportSlot["kind"], keepFirst: boolean) =>
    setPick((p) => {
      const next = { ...p };
      shown
        .filter((s) => s.kind === kind)
        .forEach((s, i) => {
          if (i > 0 || !keepFirst) next[s.letter] = BEST;
          else if (!p[s.letter] || p[s.letter] === BEST) next[s.letter] = s.key;
        });
      return next;
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl grid-cols-1 overflow-y-auto">
        <DialogTitle>Chọn cột điểm xuất ra file SMAS</DialogTitle>
        <DialogDescription>
          Sổ có nhiều cột điểm hơn file mẫu SMAS. Với từng cột trong file, chọn một cột cố định của
          sổ hoặc “Điểm lớn nhất” để lấy điểm cao nhất của từng học sinh trong các cột còn lại (điểm
          cộng/trừ và điểm phụ đã được tính vào điểm của cột).
        </DialogDescription>
        <div className="grid min-w-0 grid-cols-1 gap-2 text-sm">
          {shown.map((slot, i) => {
            const kindStart = i === 0 || shown[i - 1]!.kind !== slot.kind;
            const kindEnd = shown[i + 1]?.kind !== slot.kind;
            const numeric = slot.kind === "tx" || slot.kind === "gk" || slot.kind === "ck";
            const best = bestOf(slot.kind);
            const value = pick[slot.letter] ?? "";
            return (
              <div key={slot.letter}>
                {kindStart ? (
                  <div className="mt-1 mb-1 flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      {KIND_NAME[slot.kind] ?? slot.kind}
                    </p>
                    {numeric && !kindEnd ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          onClick={() => setKind(slot.kind, true)}
                        >
                          Giữ cột đầu, còn lại lấy lớn nhất
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          onClick={() => setKind(slot.kind, false)}
                        >
                          Tất cả lấy lớn nhất
                        </Button>
                      </>
                    ) : null}
                  </div>
                ) : null}
                <label className="flex items-center gap-2">
                  <span className="w-32 shrink-0">
                    Cột <b>{slot.label}</b> của SMAS
                  </span>
                  <span aria-hidden>←</span>
                  <select
                    aria-label={`Cột ${slot.label} của SMAS`}
                    className={`h-9 min-w-0 flex-1 rounded-md border bg-background px-2 ${
                      value && clashes.includes(value) ? "border-destructive" : ""
                    }`}
                    value={value}
                    onChange={(e) =>
                      setPick((p) => ({ ...p, [slot.letter]: e.target.value || null }))
                    }
                  >
                    {slotChoices(columns, slot).map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label} của sổ · {filled[c.key] ?? 0} điểm
                      </option>
                    ))}
                    {numeric ? (
                      <option value={BEST}>Điểm lớn nhất trong các cột còn lại</option>
                    ) : null}
                    <option value="">Để trống</option>
                  </select>
                </label>
                {kindEnd && best.count > 0 ? (
                  <fieldset className="mt-2 rounded-md border p-2">
                    <legend className="px-1 text-xs">
                      Lấy <b>{best.count}</b> điểm lớn nhất trong các cột
                    </legend>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {best.pool.map((c) => (
                        <label key={c.key} className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={!skip.includes(c.key)}
                            onChange={(e) =>
                              setSkip((x) =>
                                e.target.checked ? x.filter((k) => k !== c.key) : [...x, c.key],
                              )
                            }
                          />
                          {c.label}
                        </label>
                      ))}
                    </div>
                    {best.taken < best.count ? (
                      <p className="mt-1 text-xs text-amber-800">
                        Chỉ còn {best.taken} cột để chọn nên {best.count - best.taken} cột SMAS sẽ
                        để trống.
                      </p>
                    ) : null}
                  </fieldset>
                ) : null}
              </div>
            );
          })}
          {left.length ? (
            <p className="rounded-md bg-muted/50 p-2 text-xs">
              Không xuất: {left.map((c) => `${c.label} (${filled[c.key] ?? 0} điểm)`).join(", ")}
            </p>
          ) : null}
          {clashes.length ? (
            <p className="text-destructive">
              Cột {clashes.map(labelOf).join(", ")} của sổ đang được chọn cho nhiều cột SMAS.
            </p>
          ) : null}
          {groups.length && !clashes.length ? (
            <div>
              <p className="mb-1 text-xs text-muted-foreground">
                Xem trước điểm ghi vào file (chữ nhỏ là cột của sổ):
              </p>
              <div className="max-h-56 overflow-auto rounded border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      <th className="p-1.5 text-left">Học sinh</th>
                      {shown.map((s) => (
                        <th key={s.letter} className="p-1.5">
                          {s.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((st) => {
                      const from: ExportPick = { ...pick };
                      for (const g of groups) Object.assign(from, bestSources(g, st.values));
                      return (
                        <tr key={st.id} className="border-t">
                          <td className="p-1.5 whitespace-nowrap">{st.name}</td>
                          {shown.map((s) => {
                            const key = from[s.letter];
                            const v = key ? st.values[key] : null;
                            return (
                              <td key={s.letter} className="p-1.5 text-center whitespace-nowrap">
                                {key && v !== null && v !== undefined ? (
                                  <>
                                    <b>{formatScore(v)}</b>{" "}
                                    <span className="text-[10px] text-muted-foreground">
                                      {labelOf(key)}
                                    </span>
                                  </>
                                ) : null}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button disabled={clashes.length > 0} onClick={() => onExport(pick, skip)}>
              Xuất file SMAS
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
