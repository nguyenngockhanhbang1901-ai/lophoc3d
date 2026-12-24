// The pocket calculator over the board and the slide show: dragged by its head, several sizes, two
// keyboards, and a whole screen for the class on a television. What was being worked out stays
// while it is closed. For the teacher only: exams have no calculator of ours.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Maximize2, Minimize2, Minus, Plus, X } from "lucide-react";
import { PADS, meaning, typed, type Key } from "@/lib/calc/keys";
import { act, fresh, type Act, type Model, type State } from "@/lib/calc/machine";
import { Screen } from "./Screen";
import "./calc.css";

const SCALES = [0.8, 1, 1.25, 1.55, 1.9];
const KEY = "lophoc.may-tinh";
interface Look {
  model: Model;
  scale: number;
}
/** whole on a low laptop screen too */
const usual = () => (window.innerHeight < 760 || window.innerWidth < 360 ? 0.8 : 1);
function readLook(): Look {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Look>;
    return {
      model: v.model === "880" ? "880" : "580",
      scale: SCALES.includes(v.scale as number) ? v.scale! : usual(),
    };
  } catch {
    return { model: "580", scale: usual() };
  }
}
/** of this visit, for both models */
const kept: { s: Record<Model, State>; at: { x: number; y: number } | null; big: boolean } = {
  s: { "580": fresh("580"), "880": fresh("880") },
  at: null,
  big: false,
};
/** drawn as on the key: ▭/▭ */
const Fraction = ({ whole }: { whole?: boolean }) => (
  <span className="calc-frac">
    {whole && <b />}
    <span>
      <b />
      <hr />
      <b />
    </span>
  </span>
);
const face = (t: string | undefined): ReactNode =>
  t === "▭/▭" ? <Fraction /> : t === "▯▭/▭" ? <Fraction whole /> : t;

export function Calculator({ onClose }: { onClose: () => void }) {
  const [look, setLook] = useState(readLook);
  const { model, scale } = look;
  const [states, setStates] = useState(kept.s);
  const s = states[model];
  /** the keys as pressed, to read them out to the class */
  const [trail, setTrail] = useState<string[]>([]);
  const [at, setAt] = useState(kept.at);
  /** the whole screen, for the last row of the class */
  const [big, setBig] = useState(kept.big);
  const box = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    kept.s = states;
    kept.at = at;
    kept.big = big;
  }, [states, at, big]);
  const change = (l: Look) => {
    setLook(l);
    try {
      localStorage.setItem(KEY, JSON.stringify(l));
    } catch {
      /* private window: only this time */
    }
  };
  const run = (a: Act) => setStates((all) => ({ ...all, [model]: act(all[model], a) }));
  const press = (k: Key) => {
    const a = meaning(k, s);
    // the word for what it does now: SHIFT, then x! and not x⁻¹
    const word =
      a === k.shift?.[1] && a !== k.act
        ? k.shift[0]
        : a === k.alpha?.[1] && a !== k.act
          ? k.alpha[0]
          : a === "ins:i" || a === "ins:∠"
            ? a.slice(4)
            : (k.cap ?? k.label);
    setTrail((t) => {
      if (["ac", "on", "off"].includes(a)) return [];
      if (a === "home") return [word];
      const done = s.res && !["sd", "sto", "shift", "alpha", "format", "mplus"].includes(a);
      return [...(done && ["=", "EXE"].includes(t.at(-1) ?? "") ? [] : t), word].slice(-60);
    });
    run(a);
  };

  // it takes the keyboard while it is the last thing touched
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as globalThis.Node)) box.current?.blur();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, []);
  // never out of reach: after a drag, a new size, a turned tablet
  useEffect(() => {
    const fit = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r || !r.width || !at || big) return;
      const x = Math.min(Math.max(at.x, 60 - r.width), window.innerWidth - 60);
      const y = Math.min(Math.max(at.y, 0), window.innerHeight - 40);
      if (x !== at.x || y !== at.y) setAt({ x, y });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [at, scale, big]);

  const read = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (read.current) read.current.scrollTop = read.current.scrollHeight;
  }, [trail]);
  const pad = PADS[model];
  const key = (k: Key, style?: CSSProperties) => (
    <button
      key={k.id}
      type="button"
      tabIndex={-1}
      className="calc-key"
      style={style}
      data-tone={k.tone}
      data-on={
        (k.id === "SHIFT" && s.mod === "shift") ||
        (k.id === "ALPHA" && s.mod === "alpha") ||
        undefined
      }
      aria-label={k.id}
      onClick={() => press(k)}
    >
      <small>
        {k.cap && <u>{k.cap}</u>}
        <i>{face(k.shift?.[0])}</i>
        <em>{k.alpha?.[0]}</em>
        <s>{k.third}</s>
      </small>
      <span>{face(k.label)}</span>
    </button>
  );
  const arrow = (a: Act, sign: string, name: string) => (
    <button
      type="button"
      tabIndex={-1}
      data-way={a}
      aria-label={name}
      onClick={() => {
        setTrail((t) => [...t, sign].slice(-60));
        run(a);
      }}
    >
      {sign}
    </button>
  );
  const size = (by: number) => {
    const next = SCALES[SCALES.indexOf(scale) + by];
    if (next) change({ model, scale: next });
  };
  return (
    <section
      ref={box}
      className="calc"
      tabIndex={-1}
      aria-label="Máy tính"
      data-model={model}
      data-big={big || undefined}
      style={
        {
          "--k": scale,
          ...(at && !big && { left: at.x, top: at.y, right: "auto", bottom: "auto" }),
        } as CSSProperties
      }
      onMouseDown={(e) => {
        // the buttons do not take the keyboard from the calculator
        e.preventDefault();
        box.current?.focus({ preventScroll: true });
      }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const a = typed(e.key);
        if (!a) return;
        e.preventDefault();
        e.stopPropagation();
        setTrail([]);
        run(a);
      }}
    >
      <header
        onPointerDown={(e) => {
          if (big || (e.target as HTMLElement).closest("button")) return;
          const r = box.current!.getBoundingClientRect();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          drag.current = { x: e.clientX - r.left, y: e.clientY - r.top };
        }}
        onPointerMove={(e) => {
          if (drag.current) setAt({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <span role="group" aria-label="Kiểu bàn phím">
          {(["580", "880"] as const).map((m) => (
            <button
              key={m}
              type="button"
              tabIndex={-1}
              aria-pressed={m === model}
              onClick={() => {
                change({ model: m, scale });
                setTrail([]);
              }}
            >
              Kiểu {m}
            </button>
          ))}
        </span>
        <button
          type="button"
          tabIndex={-1}
          className="tv"
          aria-pressed={big}
          title="Phóng to màn hình máy tính cho cả lớp thấy"
          onClick={() => setBig(!big)}
        >
          {big ? <Minimize2 /> : <Maximize2 />}
          {big ? "Thu nhỏ lại" : "Tivi"}
        </button>
        {!big && (
          <>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Thu nhỏ máy tính"
              disabled={scale === SCALES[0]}
              onClick={() => size(-1)}
            >
              <Minus />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Phóng to máy tính"
              disabled={scale === SCALES.at(-1)}
              onClick={() => size(1)}
            >
              <Plus />
            </button>
          </>
        )}
        <button type="button" tabIndex={-1} aria-label="Đóng máy tính" onClick={onClose}>
          <X />
        </button>
      </header>
      <Screen s={s} onAct={run} />
      <div className="calc-pad">
        <div className="calc-head">
          {pad.head.flatMap((r, y) =>
            r.map((k, x) => k && key(k, { gridRow: y + 1, gridColumn: x + 1 })),
          )}
          <div className="calc-arrows" role="group" aria-label="Phím mũi tên">
            {arrow("up", "▲", "Lên")}
            {arrow("left", "◀", "Trái")}
            {model === "880" && arrow("ok", "OK", "OK")}
            {arrow("right", "▶", "Phải")}
            {arrow("down", "▼", "Xuống")}
          </div>
        </div>
        {[...pad.fn, ...pad.num].map((r, i) => (
          <div key={i} className="calc-row" data-num={i >= pad.fn.length || undefined}>
            {r.map((k) => key(k))}
          </div>
        ))}
      </div>
      <p ref={read} className="calc-trail" aria-label="Các phím đã bấm">
        {trail.length
          ? trail.map((t, i) => <kbd key={i}>{face(t)}</kbd>)
          : "Các phím đã bấm sẽ hiện ở đây"}
      </p>
    </section>
  );
}
