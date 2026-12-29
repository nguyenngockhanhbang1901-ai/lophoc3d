// "Gọi tên" on the slide show. The class sees this panel, so it never says how names are picked:
// only a small number in its corner, which the digit keys change.
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Minus, Pause, Play, Plus, Timer, X } from "lucide-react";
import { listBooks, recordBehavior, undoBehavior } from "@/lib/gradebook/gradebook.functions";
import { dayOf } from "@/lib/slides/call-log";
import { clockText } from "@/lib/slides/ink";
import {
  ANSWER_SECONDS,
  CALL_KINDS,
  CALL_LABEL,
  pickNames,
  secondsText,
  shuffled,
  splitGroups,
  today,
  type Person,
} from "@/lib/slides/names";
import { NumberInput } from "../exam/NumberInput";
import { callTime } from "./CallHistory";
import { useCallLog, type CallLog } from "./use-call-log";
import { useClock } from "./use-clock";
import { useNames } from "./use-names";

const dayText = (at: number) =>
  new Date(at).toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
  });

type Names = ReturnType<typeof useNames>;
/** On the slide show and the board; the page "Gọi tên ngẫu nhiên" shares its own state with it. */
export function NameCaller(props: {
  onClose?: () => void;
  order?: number;
  names?: Names;
  calls?: CallLog;
}) {
  const { names, calls } = props;
  return names && calls ? (
    <Caller {...props} names={names} calls={calls} />
  ) : (
    <OwnCaller {...props} />
  );
}
function OwnCaller(props: { onClose?: () => void; order?: number }) {
  const names = useNames();
  const [seen, setSeen] = useState(false);
  const calls = useCallLog(names.classId, seen);
  return <Caller {...props} names={names} calls={calls} onHistory={() => setSeen(true)} />;
}

function Caller({
  onClose,
  order = 0,
  names: n,
  calls,
  onHistory,
}: {
  onClose?: () => void;
  names: Names;
  calls: CallLog;
  /** the history is opened here: it has to be read */
  onHistory?: () => void;
  /** goes up when the phone asks for a name */
  order?: number;
}) {
  const { plan, present, classId } = n;
  const clock = useClock();
  const [more, setMore] = useState<"settings" | "history" | null>(null);
  /** what the numbers of the ways to call mean: the class may be looking */
  const [explain, setExplain] = useState(false);
  const loadBooks = useServerFn(listBooks);
  const record = useServerFn(recordBehavior);
  const undo = useServerFn(undoBehavior);
  const [subjects, setSubjects] = useState<{ classId: string; subject: string }[]>([]);
  const [who, setWho] = useState<Person[]>([]);
  const [rolling, setRolling] = useState<string[] | null>(null);
  const [groups, setGroups] = useState<Person[][] | null>(null);
  const [splitting, setSplitting] = useState(false);
  const [size, setSize] = useState(4);
  /** record of "phát biểu" by student */
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const stopClock = useRef(clock.stop);
  stopClock.current = clock.stop;
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
  useEffect(() => {
    loadBooks()
      .then(setSubjects)
      .catch(() => undefined);
    return () => window.clearInterval(timer.current);
  }, [loadBooks]);
  useEffect(() => {
    window.clearInterval(timer.current);
    setRolling(null);
    setWho([]);
    setGroups(null);
    setSaved({});
    turn.current++;
    stopClock.current();
  }, [classId]);
  const setPlan = useRef(n.setPlan);
  setPlan.current = n.setPlan;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input,select")) return;
      const kind = /^[1-9]$/.test(e.key) ? CALL_KINDS[Number(e.key) - 1] : undefined;
      if (kind) setPlan.current({ kind });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  /** names run by for a second, then `end` shows the real ones */
  const roll = (many: number, end: () => void) => {
    let i = 0;
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      if (++i < 14)
        return setRolling(
          shuffled(present!)
            .slice(0, many)
            .map((p) => p.name),
        );
      window.clearInterval(timer.current);
      setRolling(null);
      end();
    }, 70);
  };
  /** counts the calls: a tick belongs to the call it was made in */
  const turn = useRef(0);
  const call = () => {
    if (!present?.length || rolling) return;
    const r = pickNames(present, plan, n.called, n.hints);
    setGroups(null);
    setSaved({});
    turn.current++;
    setError("");
    clock.stop();
    roll(r.who.length, () => {
      setWho(r.who);
      n.setCalled(r.called);
      calls.add({ id: crypto.randomUUID(), at: Date.now(), who: r.who, kind: plan.kind });
      if (plan.seconds) clock.start(plan.seconds);
    });
  };
  // asked from the phone: as soon as the class list is there
  const answered = useRef(0);
  const callNow = useRef(call);
  callNow.current = call;
  const ready = !!present?.length;
  useEffect(() => {
    if (!order || !ready || answered.current === order) return;
    answered.current = order;
    setSplitting(false);
    callNow.current();
  }, [order, ready]);
  const split = () => {
    if (!present?.length || rolling) return;
    setWho([]);
    setGroups(splitGroups(present, size, plan.kind === "mix" ? n.hints.means : null));
  };
  const subject = subjects.find((b) => b.classId === classId)?.subject;
  // the button turns at once; what the book has follows, one step at a time for each student
  const booked = useRef(new Map<string, string>());
  const wanted = useRef(new Map<string, boolean>());
  const working = useRef(new Set<string>());
  const speak = async (p: Person) => {
    if (!subject) return;
    const round = turn.current;
    const key = `${round}|${p.id}`;
    const on = !wanted.current.get(key);
    wanted.current.set(key, on);
    setSaved((s) => ({ ...s, [p.id]: on ? "1" : "" }));
    if (working.current.has(key)) return;
    working.current.add(key);
    try {
      while (!!booked.current.get(key) !== !!wanted.current.get(key)) {
        const had = booked.current.get(key);
        if (had) {
          await undo({ data: { id: had } });
          booked.current.delete(key);
        } else {
          const ev = await record({
            data: { classId, studentId: p.id, kind: "phat_bieu", subject, day: today(), note: "" },
          });
          booked.current.set(key, ev.id);
        }
      }
    } catch (e) {
      const has = !!booked.current.get(key);
      wanted.current.set(key, has);
      if (turn.current === round) setSaved((s) => ({ ...s, [p.id]: has ? "1" : "" }));
      fail(e);
    } finally {
      working.current.delete(key);
    }
  };
  const shown = rolling ?? who.map((p) => p.name);
  // any number up to the whole class
  const everybody = present?.length || 100;
  const calledHere = new Set(n.called.filter((id) => present?.some((p) => p.id === id))).size;
  const stepper = (label: string, value: number, max: number, set: (v: number) => void) => (
    <span className="stepper">
      <button
        type="button"
        aria-label={`Bớt ${label}`}
        disabled={value <= (label === "nhóm" ? 2 : 1)}
        onClick={() => set(value - 1)}
      >
        <Minus />
      </button>
      <NumberInput
        label={`Số ${label}`}
        integer
        min={label === "nhóm" ? 2 : 1}
        max={Math.max(max, 2)}
        value={value}
        onChange={set}
      />
      <b>{label}</b>
      <button
        type="button"
        aria-label={`Thêm ${label}`}
        disabled={value >= max}
        onClick={() => set(value + 1)}
      >
        <Plus />
      </button>
    </span>
  );
  return (
    <section
      className="slide-presenter-panel"
      aria-label="Gọi tên ngẫu nhiên"
      data-over={clock.over || undefined}
      data-wide={groups || shown.length > 8 ? "true" : undefined}
    >
      {onClose && (
        <button type="button" className="close" aria-label="Đóng gọi tên" onClick={onClose}>
          <X />
        </button>
      )}
      <span className="kind" aria-label={`Kiểu gọi ${CALL_KINDS.indexOf(plan.kind) + 1}`}>
        {CALL_KINDS.indexOf(plan.kind) + 1}
      </span>
      <div className="row">
        <select
          aria-label="Lớp"
          value={classId}
          onChange={(e) => {
            n.setClass(e.target.value);
            e.target.blur();
          }}
        >
          {(n.classes ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {splitting
          ? stepper("nhóm", size, everybody, setSize)
          : stepper("em", Math.min(plan.count, everybody), everybody, (count) =>
              n.setPlan({ count }),
            )}
      </div>
      {n.classes?.length === 0 && <p>Chưa có lớp nào.</p>}
      {groups ? (
        <ol className="groups">
          {groups.map((g, i) => (
            <li key={i}>
              <b>Nhóm {i + 1}</b>
              {g.map((p) => (
                <span key={p.id}>{p.name}</span>
              ))}
            </li>
          ))}
        </ol>
      ) : (
        <ul
          className="names"
          data-many={shown.length > 8 ? "lots" : shown.length > 3 ? "true" : undefined}
          data-rolling={rolling ? "true" : undefined}
          aria-live="polite"
        >
          {shown.length === 0 && <li>{present ? "?" : "…"}</li>}
          {shown.map((name, i) => {
            const p = rolling ? undefined : who[i];
            return (
              <li key={p?.id ?? i}>
                {name}
                {p && subject && (
                  <button
                    type="button"
                    aria-pressed={!!saved[p.id]}
                    title={saved[p.id] ? "Bỏ ghi phát biểu" : "Ghi phát biểu vào sổ"}
                    onClick={() => void speak(p)}
                  >
                    {saved[p.id] ? "Đã ghi" : "+ Phát biểu"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {clock.on && (
        <div className="call-clock">
          <p className="clock" role="timer">
            {clockText(clock.left)}
          </p>
          <div className="row">
            {!clock.over && (
              <button
                type="button"
                aria-label={clock.paused ? "Chạy tiếp" : "Tạm dừng"}
                onClick={clock.pause}
              >
                {clock.paused ? <Play /> : <Pause />}
              </button>
            )}
            <button type="button" onClick={() => clock.more(30)}>
              +30 giây
            </button>
            <button type="button" onClick={clock.stop}>
              Tắt giờ
            </button>
          </div>
        </div>
      )}
      <div className="row">
        <button
          type="button"
          disabled={!present?.length || !!rolling}
          onClick={splitting ? split : call}
        >
          {splitting ? "Chia nhóm" : who.length ? "Gọi tiếp" : "Gọi tên"}
        </button>
        <button
          type="button"
          onClick={() => {
            setSplitting((s) => !s);
            setGroups(null);
          }}
        >
          {splitting ? "Về gọi tên" : "Chia nhóm…"}
        </button>
        {!clock.on && (
          <button
            type="button"
            title="Đếm ngược ngay trên bảng gọi tên"
            onClick={() => clock.start(plan.seconds || 30)}
          >
            <Timer />
            &nbsp;{secondsText(plan.seconds || 30)}
          </button>
        )}
      </div>
      {!splitting && !!present?.length && (
        <div className="foot">
          <button
            type="button"
            aria-pressed={plan.repeat}
            onClick={() => n.setPlan({ repeat: !plan.repeat })}
          >
            {plan.repeat ? "Có thể gọi lại" : "Không gọi lại"}
          </button>
          {!plan.repeat && (
            <>
              <span>
                đã gọi {calledHere}/{present.length}
              </span>
              {calledHere > 0 && (
                <button type="button" onClick={() => n.setCalled([])}>
                  Làm lại từ đầu
                </button>
              )}
            </>
          )}
        </div>
      )}
      <div className="foot">
        <button
          type="button"
          aria-expanded={more === "settings"}
          onClick={() => setMore(more === "settings" ? null : "settings")}
        >
          Cài đặt
        </button>
        <button
          type="button"
          aria-expanded={more === "history"}
          onClick={() => {
            onHistory?.();
            setMore(more === "history" ? null : "history");
          }}
        >
          Lịch sử
        </button>
      </div>
      {more === "settings" && (
        <div className="call-more">
          <p>Kiểu gọi</p>
          <div className="row">
            {CALL_KINDS.map((k, i) => (
              <button
                key={k}
                type="button"
                aria-label={`Kiểu gọi số ${i + 1}`}
                aria-pressed={plan.kind === k}
                onClick={() => n.setPlan({ kind: k })}
              >
                {i + 1}
              </button>
            ))}
            <button type="button" onClick={() => setExplain((s) => !s)}>
              {explain ? "Giấu nghĩa" : "Các số là gì?"}
            </button>
          </div>
          {explain && (
            <ol>
              {CALL_KINDS.map((k) => (
                <li key={k} data-on={plan.kind === k || undefined}>
                  {CALL_LABEL[k]}
                </li>
              ))}
            </ol>
          )}
          <p>Gọi xong tự đếm ngược</p>
          <div className="row">
            {[0, ...ANSWER_SECONDS].map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={plan.seconds === s}
                onClick={() => n.setPlan({ seconds: s })}
              >
                {s ? secondsText(s) : "Không"}
              </button>
            ))}
          </div>
        </div>
      )}
      {more === "history" && (
        <div className="call-more">
          {!calls.log && <p>{calls.error || "Đang tải…"}</p>}
          {calls.log?.length === 0 && <p>Chưa gọi ai ở lớp này.</p>}
          <ul>
            {calls.log?.slice(0, 30).map((c, i, all) => (
              <li key={c.id}>
                {(i === 0 || dayOf(all[i - 1]!.at) !== dayOf(c.at)) && (
                  <b>{dayOf(c.at) === today() ? "Hôm nay" : dayText(c.at)}</b>
                )}
                <span>
                  {callTime.format(new Date(c.at))} · {c.who.map((w) => w.name).join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(error || n.error) && <p className="text-red-300">{error || n.error}</p>}
    </section>
  );
}
