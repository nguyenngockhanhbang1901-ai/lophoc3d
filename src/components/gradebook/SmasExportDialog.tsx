// "Xuất file SMAS" when the book has more TX / GK / CK columns than the SMAS file: the teacher
// chooses which book column goes into each column of the file. Planning is pure smas-plan.ts.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { BookColumn } from "@/lib/gradebook/scores";
import {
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
  onClose,
  onExport,
}: {
  columns: BookColumn[];
  slots: ExportSlot[];
  /** students with a mark, per book column key */
  filled: Record<string, number>;
  initial: ExportPick;
  onClose: () => void;
  onExport: (pick: ExportPick) => void;
}) {
  const [pick, setPick] = useState<ExportPick>(initial);
  const clashes = pickClashes(pick);
  const labelOf = (key: string) => columns.find((c) => c.key === key)?.label ?? key;
  // only the score kinds with something to choose; Đánh giá / Nhận xét go as they are
  const shown = slots.filter((s) => slotChoices(columns, s).length > 1);
  const left = useMemo(() => {
    const used = new Set(Object.values(pick).filter(Boolean));
    return columns.filter(
      (c) => shown.some((s) => s.kind === c.kind) && !used.has(c.key) && (filled[c.key] ?? 0) > 0,
    );
  }, [pick, columns, shown, filled]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Chọn cột điểm xuất ra file SMAS</DialogTitle>
        <DialogDescription>
          Sổ có nhiều cột điểm hơn file mẫu SMAS. Chọn cột của sổ cho từng cột trong file (điểm
          cộng/trừ và điểm phụ đã được tính vào điểm của cột).
        </DialogDescription>
        <div className="grid gap-2 text-sm">
          {shown.map((slot, i) => {
            const kindStart = i === 0 || shown[i - 1]!.kind !== slot.kind;
            const value = pick[slot.letter] ?? "";
            return (
              <div key={slot.letter}>
                {kindStart ? (
                  <p className="mt-1 text-xs font-semibold text-muted-foreground">
                    {KIND_NAME[slot.kind] ?? slot.kind}
                  </p>
                ) : null}
                <label className="flex items-center gap-2">
                  <span className="w-32 shrink-0">
                    Cột <b>{slot.label}</b> của SMAS
                  </span>
                  <span aria-hidden>←</span>
                  <select
                    aria-label={`Cột ${slot.label} của SMAS`}
                    className={`h-9 flex-1 rounded-md border bg-background px-2 ${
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
                    <option value="">Để trống</option>
                  </select>
                </label>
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
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button disabled={clashes.length > 0} onClick={() => onExport(pick)}>
              Xuất file SMAS
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
