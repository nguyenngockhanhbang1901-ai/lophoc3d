// "Dự báo" of a gradebook: each student's average so far, what the exams to come must bring, and
// who is warned about a low average on their own page.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  averageIf,
  averageNow,
  comingExams,
  DEFAULT_ALERT,
  isLow,
  needed,
  TARGETS,
  type AlertRule,
  type ForecastMark,
} from "@/lib/gradebook/forecast";
import { formatScore, parseScore, scoreClass } from "@/lib/gradebook/scores";
import { readAlertRule, warnLow, writeAlertRule } from "@/lib/push/push.functions";

export interface ForecastRow {
  id: string;
  fullName: string;
  marks: ForecastMark[];
}
const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

export function ForecastDialog({
  bookId,
  title,
  rows,
  onClose,
}: {
  bookId: string;
  title: string;
  rows: ForecastRow[];
  onClose: () => void;
}) {
  const readRule = useServerFn(readAlertRule);
  const saveRule = useServerFn(writeAlertRule);
  const warn = useServerFn(warnLow);
  const [rule, setRule] = useState<AlertRule>(DEFAULT_ALERT);
  const [below, setBelow] = useState(formatScore(DEFAULT_ALERT.below));
  const [guess, setGuess] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    readRule()
      .then((r) => {
        setRule(r);
        setBelow(formatScore(r.below));
      })
      .catch((e) => setError(message(e)));
  }, [readRule]);
  const coming = comingExams(rows[0]?.marks ?? []);
  const low = useMemo(() => rows.filter((r) => isLow(r.marks, rule)), [rows, rule]);
  const what = parseScore(guess);
  const mark = typeof what === "number" ? what : null;

  async function keep(next: AlertRule) {
    const before = rule;
    setRule(next);
    setError("");
    try {
      await saveRule({ data: next });
    } catch (e) {
      setRule(before);
      setError(message(e));
    }
  }
  const lowIds = new Set(low.map((r) => r.id));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        <DialogTitle>Dự báo điểm trung bình môn · {title}</DialogTitle>
        <DialogDescription>
          Tính từ các điểm đã có (thường xuyên ×1, giữa kì ×2, cuối kì ×3). Cột TX còn trống không
          tính vào.
        </DialogDescription>
        <section className="grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={rule.on}
                onChange={(e) => void keep({ ...rule, on: e.target.checked })}
              />
              Cảnh báo học sinh có điểm trung bình dưới
            </label>
            <Input
              className="h-8 w-20 bg-white"
              aria-label="Mức cảnh báo"
              inputMode="decimal"
              value={below}
              onChange={(e) => setBelow(e.target.value)}
              onBlur={() => {
                const v = parseScore(below);
                if (typeof v === "number" && v >= 1 && v <= 10) {
                  setBelow(formatScore(v));
                  if (v !== rule.below) void keep({ ...rule, below: v });
                } else setBelow(formatScore(rule.below));
              }}
            />
          </div>
          <p>
            {rule.on
              ? `${low.length} em đang thấy cảnh báo trên trang học sinh của mình. Áp dụng cho mọi lớp, khi em đã có từ 2 cột điểm.`
              : "Đang tắt: học sinh không thấy cảnh báo."}
          </p>
          {rule.on && low.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="justify-self-start"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const r = await warn({ data: { bookId, studentIds: low.map((x) => x.id) } });
                  setNotice(
                    r.withPhone
                      ? `Đã gửi tới điện thoại của ${r.reached}/${r.students} em. Các em còn lại chưa bật thông báo, vẫn thấy cảnh báo khi mở trang.`
                      : "Chưa em nào bật thông báo điện thoại. Các em vẫn thấy cảnh báo khi mở trang học sinh.",
                  );
                } catch (e) {
                  setError(message(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <BellRing /> {busy ? "Đang gửi…" : `Nhắc ${low.length} em qua điện thoại`}
            </Button>
          )}
          {notice && <p className="text-emerald-800">{notice}</p>}
        </section>
        {error && <p className="error-note">{error}</p>}
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {coming.length > 0 && (
            <label className="flex items-center gap-2">
              Nếu {coming.join(" và ")} được
              <Input
                className="h-8 w-20"
                inputMode="decimal"
                placeholder="7,0"
                value={guess}
                onChange={(e) => setGuess(e.target.value)}
              />
              điểm
            </label>
          )}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={onlyLow}
              onChange={(e) => setOnlyLow(e.target.checked)}
            />
            Chỉ xem em điểm thấp
          </label>
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                <th className="p-2">Học sinh</th>
                <th className="p-2 text-center">Hiện tại</th>
                {mark !== null && coming.length > 0 && <th className="p-2 text-center">Sẽ là</th>}
                {coming.length > 0 &&
                  TARGETS.map((t) => (
                    <th key={t} className="p-2 text-center">
                      Để đạt {formatScore(t)}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {(onlyLow ? low : rows).map((r) => {
                const now = averageNow(r.marks);
                const then = mark === null ? null : averageIf(r.marks, mark);
                return (
                  <tr key={r.id} className={`border-t ${lowIds.has(r.id) ? "bg-amber-50" : ""}`}>
                    <td className="p-2 font-medium">{r.fullName}</td>
                    <td className={`p-2 text-center font-semibold ${scoreClass(now)}`}>
                      {now === null ? "—" : formatScore(now)}
                    </td>
                    {mark !== null && coming.length > 0 && (
                      <td className={`p-2 text-center font-semibold ${scoreClass(then)}`}>
                        {then === null ? "—" : formatScore(then)}
                      </td>
                    )}
                    {coming.length > 0 &&
                      TARGETS.map((t) => {
                        const n = needed(r.marks, t);
                        return (
                          <td key={t} className="p-2 text-center">
                            {n.kind === "mark" ? (
                              <b>{formatScore(n.mark)}</b>
                            ) : n.kind === "sure" ? (
                              <span className="text-emerald-700">chắc chắn</span>
                            ) : n.kind === "beyond" ? (
                              <span className="text-muted-foreground">không kịp</span>
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {coming.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Cột “Để đạt” là điểm thấp nhất {coming.join(" và ")} cần có.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
