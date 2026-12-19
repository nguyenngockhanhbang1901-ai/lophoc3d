// "Chạy trạm" settings of an assignment: one time for every question of a kind, or a time for
// each question (and each đúng/sai statement) on its own.
import { kindNumbering } from "@/lib/exam/assignment";
import type { QuestionKind } from "@/lib/exam/questions";
import { STATEMENT_LETTERS } from "@/lib/exam/questions";
import {
  STATION_MAX_SECONDS,
  STATION_MIN_SECONDS,
  formatSeconds,
  slotSeconds,
  stationTotalSeconds,
  type StationSettings,
} from "@/lib/exam/station";
import { Input } from "@/components/ui/input";

const PART: Record<QuestionKind, string> = { mcq: "Phần I", tf: "Phần II", short: "Phần III" };
const DEFAULT_LABEL: Record<QuestionKind, string> = {
  mcq: "Mỗi câu trắc nghiệm 4 lựa chọn",
  tf: "Mỗi ý của câu đúng/sai",
  short: "Mỗi câu trả lời ngắn",
};

function clampSeconds(value: string, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(STATION_MAX_SECONDS, Math.max(STATION_MIN_SECONDS, n));
}

function SecondsInput({
  value,
  onChange,
  disabled,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <Input
      type="number"
      aria-label={label}
      title={label}
      className="h-8 w-[4.5rem] px-2 text-right"
      min={STATION_MIN_SECONDS}
      max={STATION_MAX_SECONDS}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(clampSeconds(e.target.value, value))}
    />
  );
}

export function StationEditor({
  kinds,
  station,
  onChange,
  locked,
}: {
  /** kind of each question of the exam, in exam order */
  kinds: QuestionKind[];
  station: StationSettings;
  onChange: (next: StationSettings) => void;
  locked: boolean;
}) {
  const present = (["mcq", "tf", "short"] as const).filter((k) => kinds.includes(k));
  const separate = Object.keys(station.perSlot).length > 0;
  const total = stationTotalSeconds(
    station,
    kinds.map((kind) => ({ kind })),
  );
  const numbers = kindNumbering(kinds);
  const setSlot = (slot: number, value: number | number[]) =>
    onChange({ ...station, perSlot: { ...station.perSlot, [String(slot)]: value } });

  return (
    <div className="grid gap-3 rounded-md border p-3">
      <label className="flex items-start gap-2 text-sm font-medium">
        <input
          type="checkbox"
          className="mt-1"
          disabled={locked}
          checked={station.enabled}
          onChange={(e) => onChange({ ...station, enabled: e.target.checked })}
        />
        <span>
          Chạy trạm
          <span className="block text-xs font-normal text-muted-foreground">
            Mỗi câu trắc nghiệm, mỗi ý đúng/sai có thời gian riêng. Hết giờ, bài tự chuyển sang câu
            (ý) tiếp theo và học sinh không sửa lại được câu đã qua. Thời lượng bài bằng tổng thời
            gian các câu.
          </span>
        </span>
      </label>
      {station.enabled && (
        <>
          <div className="flex flex-wrap gap-4">
            {present.map((k) => (
              <label key={k} className="grid gap-1 text-sm">
                {DEFAULT_LABEL[k]}
                <span className="flex items-center gap-1">
                  <SecondsInput
                    label={DEFAULT_LABEL[k]}
                    disabled={locked}
                    value={station[k]}
                    onChange={(n) => onChange({ ...station, [k]: n })}
                  />
                  <span className="text-muted-foreground">giây</span>
                </span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="Cách đặt giờ">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="station-mode"
                disabled={locked}
                checked={!separate}
                onChange={() => onChange({ ...station, perSlot: {} })}
              />
              Đồng loạt: mọi câu (ý) cùng loại dùng thời gian trên
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="station-mode"
                disabled={locked || !kinds.length}
                checked={separate}
                onChange={() => {
                  // start from the defaults, written out for every question
                  const perSlot: StationSettings["perSlot"] = {};
                  kinds.forEach((k, i) => {
                    const secs = slotSeconds(station, i, k);
                    perSlot[String(i)] = k === "tf" ? secs : secs[0]!;
                  });
                  onChange({ ...station, perSlot });
                }}
              />
              Riêng từng câu, từng ý
            </label>
          </div>
          {separate && (
            <div className="max-h-72 overflow-y-auto rounded border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left">
                  <tr>
                    <th className="p-2">Câu</th>
                    <th className="p-2">Thời gian (giây)</th>
                  </tr>
                </thead>
                <tbody>
                  {kinds.map((k, i) => {
                    const secs = slotSeconds(station, i, k);
                    return (
                      <tr key={i} className="border-t">
                        <td className="p-2 whitespace-nowrap">
                          Câu {i + 1}
                          <span className="ml-1 text-xs text-muted-foreground">
                            ({PART[k]} · câu {numbers[i]})
                          </span>
                        </td>
                        <td className="p-2">
                          {k === "tf" ? (
                            <span className="flex flex-wrap items-center gap-2">
                              {secs.map((sec, j) => (
                                <span key={j} className="flex items-center gap-1">
                                  <span className="font-semibold">{STATEMENT_LETTERS[j]})</span>
                                  <SecondsInput
                                    label={`Câu ${i + 1} ý ${STATEMENT_LETTERS[j]}`}
                                    disabled={locked}
                                    value={sec}
                                    onChange={(n) =>
                                      setSlot(
                                        i,
                                        secs.map((x, m) => (m === j ? n : x)),
                                      )
                                    }
                                  />
                                </span>
                              ))}
                            </span>
                          ) : (
                            <SecondsInput
                              label={`Câu ${i + 1}`}
                              disabled={locked}
                              value={secs[0]!}
                              onChange={(n) => setSlot(i, n)}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-sm">
            Tổng thời gian làm bài: <b>{formatSeconds(total)}</b>
            {separate && (
              <span className="text-muted-foreground">
                {" "}
                · ý đúng/sai đặt theo thứ tự a, b, c, d của câu gốc (đảo ý thì thời gian đi theo ý)
              </span>
            )}
          </p>
          {locked && (
            <p className="text-xs text-amber-800">
              Đã có học sinh làm bài nên không đổi được thời gian chạy trạm.
            </p>
          )}
        </>
      )}
    </div>
  );
}
