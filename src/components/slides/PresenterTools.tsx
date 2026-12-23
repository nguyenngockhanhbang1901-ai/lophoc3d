// Tools over the slide show: pen, highlighter, eraser, laser, whiteboard, countdown, random name.
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  Dices,
  Eraser,
  Highlighter,
  Pause,
  Pen,
  Play,
  Presentation,
  Timer,
  Trash2,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { listExamClasses, listClassStudents } from "@/lib/exam/classes.functions";
import { listBooks, recordBehavior, undoBehavior } from "@/lib/gradebook/gradebook.functions";
import {
  INK_H,
  INK_W,
  clockText,
  eraseAt,
  pickName,
  strokePath,
  type Stroke,
} from "@/lib/slides/ink";

export type Tool = "pen" | "mark" | "erase" | "laser" | null;
export type Panel = "timer" | "names" | null;
const PEN_COLORS: [string, string][] = [
  ["#dc2626", "đỏ"],
  ["#1d4ed8", "xanh"],
  ["#0f172a", "đen"],
  ["#15803d", "lục"],
];
export const BOARD = "bang-trang";

/** Everything written, by slide (and the whiteboard under BOARD). */
export function useInk() {
  const [ink, setInk] = useState<Record<string, Stroke[]>>({});
  const change = useCallback(
    (key: string, fn: (s: Stroke[]) => Stroke[]) =>
      setInk((all) => {
        const before = all[key] ?? [];
        const next = fn(before);
        return next === before ? all : { ...all, [key]: next };
      }),
    [],
  );
  return { ink, change };
}

export function InkLayer({
  strokes,
  tool,
  color,
  onChange,
}: {
  strokes: Stroke[];
  tool: Tool;
  color: string;
  onChange: (fn: (s: Stroke[]) => Stroke[]) => void;
}) {
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [laser, setLaser] = useState<[number, number] | null>(null);
  const live = useRef<Stroke | null>(null);
  const pointer = useRef<number | null>(null);
  const at = (e: { clientX: number; clientY: number }, el: Element): [number, number] => {
    const r = el.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / (r.width || 1)) * INK_W,
      ((e.clientY - r.top) / (r.height || 1)) * INK_H,
    ];
  };
  function down(e: PointerEvent<SVGSVGElement>) {
    if (!tool || e.button !== 0 || pointer.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointer.current = e.pointerId;
    const p = at(e, e.currentTarget);
    if (tool === "laser") setLaser(p);
    else if (tool === "erase") onChange((s) => eraseAt(s, p));
    else {
      live.current =
        tool === "pen"
          ? { points: [p], color, width: 5 }
          : { points: [p], color: "#fde047", width: 32, wide: true };
      setDraft(live.current);
    }
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (tool === "laser") return setLaser(at(e, e.currentTarget));
    if (pointer.current !== e.pointerId) return;
    const el = e.currentTarget;
    // fast writing arrives as several points in one event
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const points = (all.length ? all : [e]).map((x) => at(x, el));
    if (tool === "erase") {
      onChange((s) => points.reduce((left, p) => eraseAt(left, p), s));
      return;
    }
    if (!live.current) return;
    live.current = { ...live.current, points: [...live.current.points, ...points] };
    setDraft(live.current);
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    const done = live.current;
    live.current = null;
    setDraft(null);
    if (done) onChange((s) => [...s, done]);
  }
  const line = (s: Stroke, key: number | string) => (
    <path
      key={key}
      d={strokePath(s.points)}
      fill="none"
      stroke={s.color}
      strokeWidth={s.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={s.wide ? 0.45 : 1}
    />
  );
  return (
    <svg
      className="slide-ink"
      data-tool={tool ?? undefined}
      data-testid="ink"
      viewBox={`0 0 ${INK_W} ${INK_H}`}
      preserveAspectRatio="none"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={() => setLaser(null)}
      // a tool in hand: a tap writes, it does not go to the next step
      onClick={(e) => e.stopPropagation()}
    >
      {strokes.map(line)}
      {draft && line(draft, "draft")}
      {tool === "laser" && laser && (
        <g fill="#ef4444">
          <circle cx={laser[0]} cy={laser[1]} r={22} opacity={0.3} />
          <circle cx={laser[0]} cy={laser[1]} r={9} />
        </g>
      )}
    </svg>
  );
}

export function ToolButtons({
  tool,
  setTool,
  color,
  setColor,
  board,
  setBoard,
  panel,
  setPanel,
  written,
  onUndo,
  onClear,
}: {
  tool: Tool;
  setTool: (t: Tool) => void;
  color: string;
  setColor: (c: string) => void;
  board: boolean;
  setBoard: (b: boolean) => void;
  panel: Panel;
  setPanel: (p: Panel) => void;
  written: boolean;
  onUndo: () => void;
  onClear: () => void;
}) {
  const button = (
    label: string,
    key: string | null,
    icon: ReactNode,
    on: boolean | null,
    act: () => void,
    disabled = false,
  ) => (
    <button
      type="button"
      aria-label={label}
      title={key ? `${label} (phím ${key})` : label}
      aria-pressed={on ?? undefined}
      disabled={disabled}
      onClick={act}
    >
      {icon}
    </button>
  );
  const pick = (t: Tool) => setTool(tool === t ? null : t);
  return (
    <>
      <i className="slide-presenter-sep" />
      {button("Bút viết", "D", <Pen />, tool === "pen", () => pick("pen"))}
      {tool === "pen" &&
        PEN_COLORS.map(([c, name]) => (
          <button
            key={c}
            type="button"
            aria-label={`Mực ${name}`}
            aria-pressed={color === c}
            onClick={() => setColor(c)}
          >
            <b className="slide-presenter-ink" style={{ background: c }} />
          </button>
        ))}
      {button("Bút tô", "H", <Highlighter />, tool === "mark", () => pick("mark"))}
      {button("Tẩy", "E", <Eraser />, tool === "erase", () => pick("erase"))}
      {written && button("Bỏ nét cuối", "Z", <Undo2 />, null, onUndo)}
      {written && button("Xóa hết nét vẽ", null, <Trash2 />, null, onClear)}
      {button("Bút laser", "L", <Zap />, tool === "laser", () => pick("laser"))}
      {button("Bảng trắng", "W", <Presentation />, board, () => setBoard(!board))}
      {button("Đếm ngược", "T", <Timer />, panel === "timer", () =>
        setPanel(panel === "timer" ? null : "timer"),
      )}
      {button("Gọi tên ngẫu nhiên", "R", <Dices />, panel === "names", () =>
        setPanel(panel === "names" ? null : "names"),
      )}
      <i className="slide-presenter-sep" />
    </>
  );
}

function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.3, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.3);
    });
    window.setTimeout(() => void ctx.close(), 1500);
  } catch {
    // no sound on this machine: the clock still turns red
  }
}

/** The clock keeps going while the slides move on. */
export function Countdown({ onClose }: { onClose: () => void }) {
  const [total, setTotal] = useState<number | null>(null);
  /** running: when it ends; paused: seconds left */
  const [end, setEnd] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [custom, setCustom] = useState("");
  const rang = useRef(false);
  useEffect(() => {
    if (end === null) return;
    const tick = () => {
      const s = (end - Date.now()) / 1000;
      setLeft(Math.max(0, s));
      if (s <= 0 && !rang.current) {
        rang.current = true;
        chime();
      }
    };
    tick();
    const t = window.setInterval(tick, 200);
    return () => window.clearInterval(t);
  }, [end]);
  const start = (seconds: number) => {
    rang.current = false;
    setTotal(seconds);
    setLeft(seconds);
    setEnd(Date.now() + seconds * 1000);
  };
  const minutes = Number(custom.replace(",", "."));
  const customOk = minutes > 0 && minutes <= 180;
  const over = total !== null && left <= 0;
  return (
    <section className="slide-presenter-panel" aria-label="Đếm ngược" data-over={over || undefined}>
      <button type="button" className="close" aria-label="Đóng đếm ngược" onClick={onClose}>
        <X />
      </button>
      {total === null ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (customOk) start(minutes * 60);
          }}
        >
          <p>Đếm ngược mấy phút?</p>
          <div className="row">
            {[1, 2, 3, 5, 10, 15].map((m) => (
              <button key={m} type="button" onClick={() => start(m * 60)}>
                {m}
              </button>
            ))}
          </div>
          <div className="row">
            <input
              aria-label="Số phút khác"
              inputMode="decimal"
              placeholder="Số khác"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
            <button type="submit" disabled={!customOk}>
              Bắt đầu
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="clock" role="timer">
            {clockText(left)}
          </p>
          <div className="row">
            {!over && (
              <button
                type="button"
                aria-label={end === null ? "Chạy tiếp" : "Tạm dừng"}
                onClick={() => setEnd(end === null ? Date.now() + left * 1000 : null)}
              >
                {end === null ? <Play /> : <Pause />}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (over) return start(60);
                if (end === null) setLeft(left + 60);
                else setEnd(end + 60_000);
              }}
            >
              +1 phút
            </button>
            <button
              type="button"
              onClick={() => {
                setTotal(null);
                setEnd(null);
              }}
            >
              Đặt lại
            </button>
          </div>
        </>
      )}
    </section>
  );
}

const CLASS_KEY = "slides.names.class";
const remembered = () => {
  try {
    return window.localStorage.getItem(CLASS_KEY) ?? "";
  } catch {
    return "";
  }
};
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

export function RandomName({ onClose }: { onClose: () => void }) {
  const loadClasses = useServerFn(listExamClasses);
  const loadStudents = useServerFn(listClassStudents);
  const loadBooks = useServerFn(listBooks);
  const record = useServerFn(recordBehavior);
  const undo = useServerFn(undoBehavior);
  const [classes, setClasses] = useState<{ id: string; name: string }[] | null>(null);
  const [subjects, setSubjects] = useState<{ classId: string; subject: string }[]>([]);
  const [classId, setClassId] = useState("");
  const [students, setStudents] = useState<{ id: string; name: string }[] | null>(null);
  const [called, setCalled] = useState<string[]>([]);
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const [rolling, setRolling] = useState("");
  const [saved, setSaved] = useState<{ id: string } | "busy" | null>(null);
  const [error, setError] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
  useEffect(() => {
    loadClasses()
      .then((r) => {
        setClasses(r);
        const last = remembered();
        setClassId((r.find((c) => c.id === last) ?? r[0])?.id ?? "");
      })
      .catch(fail);
    loadBooks()
      .then(setSubjects)
      .catch(() => undefined);
    return () => window.clearInterval(timer.current);
  }, [loadClasses, loadBooks]);
  useEffect(() => {
    if (!classId) return;
    let stop = false;
    window.clearInterval(timer.current);
    setStudents(null);
    setCalled([]);
    setWho(null);
    setRolling("");
    setSaved(null);
    loadStudents({ data: { classId } })
      .then((r) => !stop && setStudents(r.map((s) => ({ id: s.id, name: s.fullName }))))
      .catch((e) => !stop && fail(e));
    return () => {
      stop = true;
    };
  }, [classId, loadStudents]);
  const call = () => {
    const r = pickName(students ?? [], called);
    if (!r || rolling) return;
    setSaved(null);
    setError("");
    let n = 0;
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      if (++n < 14) {
        setRolling(students![Math.floor(Math.random() * students!.length)]!.name);
        return;
      }
      window.clearInterval(timer.current);
      setRolling("");
      setWho(r.who);
      setCalled(r.called);
    }, 70);
  };
  const subject = subjects.find((b) => b.classId === classId)?.subject;
  const speak = async () => {
    if (!who || !subject) return;
    setSaved("busy");
    try {
      const e = await record({
        data: { classId, studentId: who.id, kind: "phat_bieu", subject, day: today(), note: "" },
      });
      setSaved({ id: e.id });
    } catch (e) {
      setSaved(null);
      fail(e);
    }
  };
  return (
    <section className="slide-presenter-panel" aria-label="Gọi tên ngẫu nhiên">
      <button type="button" className="close" aria-label="Đóng gọi tên" onClick={onClose}>
        <X />
      </button>
      <select
        aria-label="Lớp"
        value={classId}
        onChange={(e) => {
          setClassId(e.target.value);
          try {
            window.localStorage.setItem(CLASS_KEY, e.target.value);
          } catch {
            // only a convenience
          }
          e.target.blur();
        }}
      >
        {(classes ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {classes?.length === 0 && <p>Chưa có lớp nào.</p>}
      <p className="name" data-rolling={rolling ? "true" : undefined} aria-live="polite">
        {rolling || who?.name || (students ? "?" : "…")}
      </p>
      <div className="row">
        <button type="button" disabled={!students?.length || !!rolling} onClick={call}>
          {who ? "Gọi em khác" : "Gọi tên"}
        </button>
        {who && !rolling && subject && (
          <button
            type="button"
            disabled={saved === "busy"}
            onClick={() => {
              if (saved && saved !== "busy")
                void undo({ data: { id: saved.id } }).then(() => setSaved(null), fail);
              else void speak();
            }}
          >
            {saved && saved !== "busy" ? "Đã ghi phát biểu · Bỏ" : "Ghi phát biểu"}
          </button>
        )}
      </div>
      {!!students?.length && (
        <small>
          Đã gọi {called.length}/{students.length} em, không gọi lại em nào cho đến hết lượt
        </small>
      )}
      {error && <p className="text-red-300">{error}</p>}
    </section>
  );
}
