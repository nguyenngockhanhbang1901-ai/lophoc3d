// History of "Gọi tên": how often each student was called, then every call by day.
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { byDay, timesCalled } from "@/lib/slides/call-log";
import { CALL_KINDS, type Person } from "@/lib/slides/names";
import { Button } from "../ui/button";
import type { CallLog } from "./use-call-log";

export const callTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
});
const callDay = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
});

export function CallHistory({ calls, students }: { calls: CallLog; students: Person[] | null }) {
  const [days, setDays] = useState(5);
  const { log } = calls;
  if (!log || !students)
    return <p className="text-muted-foreground">{calls.error || "Đang tải…"}</p>;
  const list = byDay(log);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section>
        <h3 className="mb-2 font-semibold">Số lần được gọi (ít nhất ở trên)</h3>
        <ul className="grid max-h-96 gap-x-6 overflow-y-auto rounded-md border p-3 text-sm sm:grid-cols-2">
          {timesCalled(log, students).map((p) => (
            <li key={p.id} className="flex justify-between gap-2 border-b py-1">
              <span>{p.name}</span>
              <b className={p.times ? "" : "text-amber-700"}>
                {p.times ? `${p.times} lần` : "chưa gọi"}
              </b>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="font-semibold">Các lượt đã gọi</h3>
          {log.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                window.confirm("Xóa toàn bộ lịch sử gọi tên của lớp này? Không khôi phục được.") &&
                calls.remove(null)
              }
            >
              <Trash2 />
              Xóa hết
            </Button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto rounded-md border p-3 text-sm">
          {!log.length && <p className="text-muted-foreground">Chưa gọi ai ở lớp này.</p>}
          {list.slice(0, days).map((d) => (
            <div key={d.day} className="mb-3">
              <p className="font-semibold">{callDay.format(new Date(d.calls[0]!.at))}</p>
              <ul>
                {d.calls.map((c) => (
                  <li key={c.id} className="flex items-start gap-2 border-b py-1">
                    <span className="w-11 shrink-0 text-muted-foreground">
                      {callTime.format(new Date(c.at))}
                    </span>
                    <span className="flex-1">{c.who.map((w) => w.name).join(", ")}</span>
                    <span
                      className="text-xs text-muted-foreground"
                      title="Kiểu gọi lúc đó, theo số ở phần Cài đặt"
                    >
                      kiểu {CALL_KINDS.indexOf(c.kind) + 1}
                    </span>
                    <button
                      type="button"
                      aria-label={`Xóa lượt ${callTime.format(new Date(c.at))}`}
                      className="rounded p-1 text-muted-foreground hover:bg-muted"
                      onClick={() => calls.remove(c.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {list.length > days && (
            <Button size="sm" variant="outline" onClick={() => setDays((n) => n + 10)}>
              Xem các ngày trước
            </Button>
          )}
        </div>
      </section>
      {calls.error && <p className="error-note lg:col-span-2">{calls.error}</p>}
    </div>
  );
}
