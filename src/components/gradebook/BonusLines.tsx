import type { BonusDetails, BonusLine } from "@/lib/gradebook/bonus-details";
import { formatNumber } from "@/lib/gradebook/scores";

const day = (d: string | null) => (d ? d.split("-").reverse().join("/") : "Không ghi ngày");

/** Every plus and minus of a student: what for, which day, why. */
export function BonusLines({
  details,
  side,
}: {
  details: BonusDetails;
  /** only what was added, or only what was taken off */
  side?: "plus" | "minus";
}) {
  const lines = groupSameDay(
    details.lines.filter((l) => !side || l.points > 0 === (side === "plus")),
  );
  if (!lines.length)
    return (
      <p className="text-sm text-muted-foreground">
        {side === "plus"
          ? "Chưa có điểm cộng."
          : side === "minus"
            ? "Không có điểm trừ."
            : "Chưa có điểm cộng, điểm trừ."}
      </p>
    );
  return (
    <div className="grid gap-2">
      <ul className="divide-y rounded-lg border text-sm">
        {lines.map((l, i) => (
          <li key={i} className="flex items-start gap-3 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="font-medium [overflow-wrap:anywhere]">
                {l.what}
                {l.times > 1 ? ` × ${l.times}` : ""}
              </p>
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {day(l.day)}
                {l.reason ? ` · ${l.reason}` : ""}
              </p>
            </div>
            <b className={l.points > 0 ? "text-emerald-700" : "text-red-700"}>
              {l.points > 0 ? "+" : "−"}
              {formatNumber(Math.abs(l.points))}
            </b>
          </li>
        ))}
      </ul>
      {details.converted > 0 && side !== "minus" ? (
        <p className="text-xs text-muted-foreground">
          Đã đổi {formatNumber(details.converted)} điểm cộng thành{" "}
          {Math.round(details.converted / 10)} điểm 10 (ô xanh), không còn tính trong ô Điểm cộng.
        </p>
      ) : null}
    </div>
  );
}

/** Records of the same kind, day and reason as one line ("Phát biểu × 3"), points added up. */
export function groupSameDay(lines: BonusLine[]): (BonusLine & { times: number })[] {
  const out: (BonusLine & { times: number })[] = [];
  const at = new Map<string, number>();
  for (const l of lines) {
    const k = `${l.day}|${l.what}|${l.reason}|${l.points > 0}`;
    const i = at.get(k);
    if (i === undefined) {
      at.set(k, out.length);
      out.push({ ...l, times: 1 });
    } else {
      const g = out[i]!;
      g.times += 1;
      g.points = Math.round((g.points + l.points) * 100) / 100;
    }
  }
  return out;
}
