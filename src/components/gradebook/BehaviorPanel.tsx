// "Ghi nhận trong tiết": one tap per event (phát biểu, lên bảng, không làm bài…), with today's
// counts per student and an undo for the last tap. Records feed the bonus suggestion.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { behaviorOfDay, type BehaviorEvent } from "@/lib/gradebook/gradebook.functions";
import { addRecord, countRecords, undoRecord, useOutbox, waitingFor } from "@/lib/gradebook/outbox";
import {
  BEHAVIOR_LABEL,
  bookItems,
  isGood,
  labelOf,
  type BehaviorKind,
  type BonusItem,
  type BuiltInKind,
} from "@/lib/gradebook/scores";
import { displayDay, vnToday, weekdayName } from "@/lib/homeroom/periods";
import { byGivenName, isActive, type StudentStatus } from "@/lib/homeroom/profiles";
import { errorText } from "./files";
import { matchesName } from "./ScoreGrid";
import { useBehind } from "./use-behind";

const SHORT: Record<BuiltInKind, string> = {
  phat_bieu: "Phát biểu",
  len_bang: "Lên bảng",
  lam_tot: "Làm tốt",
  khong_lam_bai: "Không làm BT",
  khong_chuan_bi: "Làm thiếu/chép thiếu",
  mat_trat_tu: "Mất trật tự",
};

/** Short on the button while the item keeps its usual name. */
const buttonText = (i: BonusItem) =>
  i.label === BEHAVIOR_LABEL[i.kind as BuiltInKind] ? SHORT[i.kind as BuiltInKind] : i.label;
const USUAL = bookItems(null);
const CLOCK = (at: string) =>
  new Date(at).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  });

export function BehaviorPanel({
  classId,
  subject,
  roster,
  note,
  onRecorded,
  query = "",
  items = USUAL,
}: {
  classId: string;
  subject: string;
  roster: { id: string; fullName: string; status: StudentStatus }[];
  note?: string;
  onRecorded?: () => void;
  /** only students whose name matches */
  query?: string;
  /** what this book records, those switched off included */
  items?: BonusItem[];
}) {
  const load = useServerFn(behaviorOfDay);
  const outbox = useOutbox();
  const [day, setDay] = useState(vnToday());
  const [events, setEvents] = useState<BehaviorEvent[]>([]);
  const [last, setLast] = useState<(BehaviorEvent & { name: string }) | null>(null);
  const [error, setError] = useState("");
  const students = useMemo(
    () =>
      roster.filter((s) => isActive(s.status) && matchesName(s.fullName, query)).sort(byGivenName),
    [roster, query],
  );

  // a page left open past midnight (or opened again the next day from memory) moves on to the new
  // day by itself while it shows "today": taps never land on yesterday by mistake
  const today = useRef(vnToday());
  useEffect(() => {
    const check = () => {
      const t = vnToday();
      if (t === today.current) return;
      const was = today.current;
      today.current = t;
      setDay((d) => (d === was ? t : d));
    };
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);

  const { waiting, later } = useBehind(() => onRecorded?.());
  const shown = useRef("");
  shown.current = `${classId}|${subject}|${day}`;
  /** a load that ran while taps were on their way may lack them */
  const stale = useRef(false);

  const pending = useRef(0);
  pending.current = waiting;
  const fetchDay = useCallback(async () => {
    stale.current = pending.current > 0;
    try {
      const rows = await load({ data: { classId, subject, day } });
      if (shown.current !== `${classId}|${subject}|${day}`) return;
      const has = new Set(rows.map((r) => r.id));
      // marks an earlier page could not send are on their way, not gone
      setEvents([...rows, ...waitingFor(classId, subject, day).filter((e) => !has.has(e.id))]);
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, [load, classId, subject, day]);
  useEffect(() => {
    void fetchDay();
  }, [fetchDay]);
  useEffect(() => {
    if (waiting || !stale.current) return;
    stale.current = false;
    void fetchDay();
  }, [waiting, fetchDay]);

  const counts = useMemo(() => {
    const m = new Map<string, Partial<Record<BehaviorKind, number>>>();
    for (const e of events) {
      const c = m.get(e.studentId) ?? {};
      c[e.kind] = (c[e.kind] ?? 0) + 1;
      m.set(e.studentId, c);
    }
    return m;
  }, [events]);

  const nameOf = useMemo(() => new Map(roster.map((s) => [s.id, s.fullName])), [roster]);
  const draft = (studentId: string, kind: BehaviorKind): BehaviorEvent => ({
    id: crypto.randomUUID(),
    studentId,
    kind,
    createdAt: new Date().toISOString(),
  });
  const failed = (name: string, e: unknown) => {
    setError(`Chưa ghi được cho ${name}, hãy bấm lại. ${errorText(e)}`);
    stale.current = true;
  };

  // the mark shows at once; the server is told behind it, one student's taps in their order
  function tap(studentId: string, name: string, kind: BehaviorKind) {
    const ev = draft(studentId, kind);
    setEvents((x) => [...x, ev]);
    setLast({ ...ev, name });
    setError("");
    later(studentId, async () => {
      try {
        const got = await addRecord({ classId, studentId, kind, subject, day }, ev.id);

        setEvents((x) => x.map((e) => (e.id === ev.id ? got : e)));
        setLast((l) => (l?.id === ev.id ? { ...got, name } : l));
      } catch (e) {
        setEvents((x) => x.filter((y) => y.id !== ev.id));
        setLast((l) => (l?.id === ev.id ? null : l));
        failed(name, e);
      }
    });
  }

  function takeBack(ev: BehaviorEvent & { name: string }) {
    setLast(null);
    setEvents((x) => x.filter((e) => e.id !== ev.id));
    // put in line at once, behind the mark itself: a closed page cannot forget it
    later(`${ev.studentId}|bo`, async () => {
      try {
        await undoRecord(ev.id);
        setEvents((x) => x.filter((e) => e.id !== ev.id));
      } catch (e) {
        failed(ev.name, e);
      }
    });
  }

  function typeCount(studentId: string, name: string, kind: BehaviorKind, count: number) {
    const mine = (e: BehaviorEvent) => e.studentId === studentId && e.kind === kind;
    const drafts = Array.from({ length: count }, () => draft(studentId, kind));
    const own = new Set(drafts.map((d) => d.id));
    const here = shown.current;
    setEvents((x) => [...x.filter((e) => !mine(e)), ...drafts]);
    setLast(null);
    setError("");
    later(studentId, async () => {
      try {
        const rows = await countRecords({ classId, studentId, kind, subject, day, count });
        if (shown.current !== here) return;
        // taps made after the number was typed are still on their way
        const late = new Set(waitingFor(classId, subject, day).map((e) => e.id));
        setEvents((x) => [
          ...x.filter((e) => !mine(e) || (late.has(e.id) && !rows.some((r) => r.id === e.id))),
          ...rows,
        ]);
      } catch (e) {
        setEvents((x) => x.filter((y) => !own.has(y.id)));
        failed(name, e);
      }
    });
  }

  return (
    <div className="grid gap-3 pb-20">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="date"
          className="w-auto"
          value={day}
          max={vnToday()}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
        <span className="text-sm text-muted-foreground">
          {weekdayName(day)}, {displayDay(day)} · môn {subject} · {events.length} lượt ghi nhận
          {outbox.length ? (
            <b className="text-amber-700"> · đang lưu {outbox.length} lượt</b>
          ) : events.length ? (
            <b className="text-emerald-700"> · đã lưu hết</b>
          ) : null}
        </span>
        {day !== vnToday() ? (
          <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
            Đang ghi cho ngày {displayDay(day)}, không phải hôm nay
            <button type="button" className="ml-2 underline" onClick={() => setDay(vnToday())}>
              Về hôm nay
            </button>
          </span>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        Chạm vào tên mục = thêm một lần; gõ số vào ô bên cạnh (rồi Enter) để sửa số lần cho đúng, gõ
        0 để xóa. Ban cán sự báo lại các tiết khác thì giáo viên chủ nhiệm ghi ở trang của lớp chủ
        nhiệm (đợt sau).{" "}
        {items !== USUAL && "Muốn đổi tên, thêm hay bỏ mục nào thì vào Cài đặt sổ."}
      </p>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {events.length > 0 && (
        <details className="site-card px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium">
            Xem lại {events.length} lượt đã ghi ngày {displayDay(day)}
          </summary>
          <ol className="mt-2 grid gap-1 sm:grid-cols-2">
            {[...events]
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
              .map((e) => (
                <li key={e.id} className="flex gap-2">
                  <span className="tabular-nums text-muted-foreground">{CLOCK(e.createdAt)}</span>
                  <span className="min-w-0 flex-1">
                    {nameOf.get(e.studentId) ?? "Học sinh khác"} – {labelOf(e.kind, items)}
                    {outbox.some((x) => x.id === e.id) && (
                      <b className="text-amber-700"> (chưa gửi được)</b>
                    )}
                  </span>
                </li>
              ))}
          </ol>
        </details>
      )}
      <ol className="site-card divide-y">
        {students.map((s, n) => {
          const c = counts.get(s.id) ?? {};
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="w-6 text-right text-xs text-muted-foreground">{n + 1}</span>
              <span className="min-w-[150px] flex-1 font-medium">{s.fullName}</span>
              <div className="flex flex-wrap gap-1">
                {/* switched off but recorded that day: still there to be taken back */}
                {items
                  .filter((i) => !i.off || c[i.kind])
                  .map(({ kind: k, ...i }) => (
                    <div
                      key={k}
                      className={`flex items-stretch overflow-hidden rounded-lg border text-xs ${isGood(k) ? "border-emerald-300 text-emerald-800" : "border-red-200 text-red-700"} ${c[k] ? (isGood(k) ? "bg-emerald-100" : "bg-red-100") : ""}`}
                    >
                      <button
                        type="button"
                        aria-label={`${i.label} – ${s.fullName}`}
                        className={`px-2 py-1 ${isGood(k) ? "hover:bg-emerald-50" : "hover:bg-red-50"}`}
                        onClick={() => tap(s.id, s.fullName, k)}
                      >
                        {buttonText({ kind: k, ...i })}
                      </button>
                      <CountBox
                        value={c[k] ?? 0}
                        label={`Số lần ${i.label} – ${s.fullName}`}
                        positive={isGood(k)}
                        onSet={(n) => typeCount(s.id, s.fullName, k, n)}
                      />
                    </div>
                  ))}
              </div>
            </li>
          );
        })}
      </ol>
      {last ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 p-3 backdrop-blur lg:left-[240px]">
          <div className="mx-auto flex max-w-3xl items-center gap-3 text-sm">
            <span className="flex-1">
              Đã ghi: <b>{last.name}</b> – {labelOf(last.kind, items)}
            </span>
            <Button size="sm" variant="outline" onClick={() => takeBack(last)}>
              <Undo2 /> Hoàn tác
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The number of times, typed: saved on Enter or when leaving the box, Esc puts it back. */
function CountBox({
  value,
  label,
  positive,
  onSet,
}: {
  value: number;
  label: string;
  positive: boolean;
  onSet: (n: number) => void;
}) {
  const [text, setText] = useState(value ? String(value) : "");
  useEffect(() => setText(value ? String(value) : ""), [value]);
  function commit() {
    const n = text.trim() === "" ? 0 : Number(text);
    if (!Number.isInteger(n) || n < 0 || n > 50) {
      setText(value ? String(value) : "");
      return;
    }
    if (n !== value) onSet(n);
  }
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      maxLength={2}
      placeholder="0"
      className={`w-8 border-l bg-white/70 text-center font-bold outline-none placeholder:font-normal placeholder:text-muted-foreground/50 focus:bg-white ${positive ? "border-emerald-300 focus:ring-1 focus:ring-emerald-400" : "border-red-200 focus:ring-1 focus:ring-red-300"}`}
      value={text}
      onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          const el = e.currentTarget;
          setText(value ? String(value) : "");
          setTimeout(() => el.blur());
        }
      }}
    />
  );
}
