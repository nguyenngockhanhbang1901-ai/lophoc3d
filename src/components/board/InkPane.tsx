// One sheet to write on: a scrolling column drawn at its own width and scaled to fit, so writing
// stays where it was put at any size. Used for the question (writing over it) and the whiteboard.
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Copy, Group, MoreHorizontal, Palette, Trash2 } from "lucide-react";
import {
  headOf,
  inkColor,
  lowest,
  pathOf,
  ruled,
  thin,
  touched,
  type BoardStroke,
  type Paper,
} from "@/lib/board/board";
import {
  boxOf,
  figure,
  isLinear,
  recognise,
  reshape,
  snapPoint,
  type Box,
  type FigureKind,
} from "@/lib/board/shapes";

export type BoardTool =
  "pen" | "mark" | "erase" | "laser" | "select" | "text" | `fig:${FigureKind}` | null;
/** a pen kept still this long: the rough line becomes the figure meant */
const HOLD_MS = 850;
const newId = () => crypto.randomUUID().slice(0, 13);
const figOf = (t: BoardTool) => (t?.startsWith("fig:") ? (t.slice(4) as FigureKind) : null);

export const Line = memo(function Line({ s, paper }: { s: BoardStroke; paper: Paper }) {
  const color = inkColor(s.c, paper);
  if (s.t !== undefined)
    return (
      <text
        x={s.p[0]}
        y={s.p[1]! + s.w}
        fontSize={s.w}
        fill={color}
        className={/^[A-Za-zα-ωΔ][\d'′₀-₉]*$/.test(s.t) ? "letter" : undefined}
      >
        {s.t}
      </text>
    );
  const pen = {
    fill: "none",
    stroke: color,
    strokeWidth: s.w,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    opacity: s.m ? 0.4 : 1,
  } as const;
  return (
    <>
      <path
        {...pen}
        d={pathOf(s.p, !!s.s)}
        strokeDasharray={s.d ? `${s.w * 2.5 + 4} ${s.w * 2 + 5}` : undefined}
      />
      {s.a && s.p.length > 3 && <path {...pen} d={headOf(s.p, s.w)} />}
      {s.a === 2 && s.p.length > 3 && <path {...pen} d={headOf(s.p, s.w, true)} />}
    </>
  );
});

export function InkPane({
  width,
  strokes,
  tool = null,
  color = "#0f172a",
  size = 4,
  paper = "trang",
  names = true,
  onAdd,
  onErase,
  onSet,
  children,
  label,
  grow = false,
  fit = false,
}: {
  /** the sheet's own width; heights follow it */
  width: number;
  strokes: readonly BoardStroke[];
  tool?: BoardTool;
  color?: string;
  size?: number;
  paper?: Paper;
  /** letters at the vertices of ready figures */
  names?: boolean;
  onAdd?: (s: BoardStroke[]) => void;
  onErase?: (ids: string[]) => void;
  onSet?: (s: BoardStroke[]) => void;
  children?: ReactNode;
  label: string;
  /** a whiteboard: always more room below the last line */
  grow?: boolean;
  /** as tall as what is on it, no scrolling of its own (phones, paper) */
  fit?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  const [content, setContent] = useState(0);
  const [draft, setDraft] = useState<BoardStroke[] | null>(null);
  const [laser, setLaser] = useState<[number, number] | null>(null);
  const live = useRef<BoardStroke[] | null>(null);
  const start = useRef<[number, number]>([0, 0]);
  const active = useRef<number | null>(null);
  const touches = useRef(new Map<number, number>());
  /** once a real pen has written, fingers and the palm only move the sheet */
  const penSeen = useRef(false);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const snapped = useRef<string | null>(null);
  // ---- select
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [frame, setFrame] = useState<Box | null>(null);
  const [change, setChange] = useState<Parameters<typeof reshape>[1] | null>(null);
  const job = useRef<"move" | "size" | "turn" | "frame" | null>(null);
  // ---- words
  const [typing, setTyping] = useState<{ x: number; y: number; id?: string; text: string } | null>(
    null,
  );

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const el = under.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setContent(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (tool !== "select") setPicked((p) => (p.size ? new Set() : p));
  }, [tool]);

  const scale = view.w ? view.w / width : 1;
  const low = lowest(strokes);
  const height = fit
    ? Math.max(content, low ? low + 30 : 0, grow ? 120 : 0)
    : Math.max(content, view.h / scale - 1, low + (grow ? (view.h / scale) * 0.6 : 20));

  const chosen = strokes.filter((s) => picked.has(s.id));
  const chosenBox = boxOf(chosen);
  const shownBox = change ? boxOf(chosen.map((s) => reshape(s, change))) : chosenBox;
  const words = Math.max(20, size * 6);

  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    const k = width / (r.width || 1);
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  const letGo = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  const show = (s: BoardStroke[] | null) => {
    live.current = s;
    setDraft(s);
  };
  const drop = () => {
    letGo();
    active.current = null;
    snapped.current = null;
    job.current = null;
    show(null);
    setFrame(null);
    setChange(null);
  };
  useEffect(() => () => letGo(), []);
  const make = (pieces: ReturnType<typeof figure>): BoardStroke[] => {
    const g = pieces.length > 1 ? newId() : undefined;
    return pieces.map((x) => ({
      id: newId(),
      c: color,
      ...x,
      w: x.t !== undefined ? 26 : size,
      ...(g ? { g } : {}),
    }));
  };
  /** the pen has stopped: what was drawn so far becomes a clean figure */
  const settle = () => {
    hold.current = null;
    const s = live.current?.[0];
    if (!s || snapped.current) return;
    const f = recognise(s.p);
    if (!f) return;
    const { kind, ...piece } = f;
    snapped.current = kind;
    if (kind === "line") {
      const [x0, y0] = snapPoint(strokes, piece.p[0]!, piece.p[1]!);
      const [x1, y1] = snapPoint(strokes, piece.p[2]!, piece.p[3]!);
      piece.p = [x0, y0, x1, y1];
    }
    show([{ ...s, ...piece }]);
    navigator.vibrate?.(15);
  };
  const wait = (x: number, y: number) => {
    const h = hold.current;
    if (h && Math.hypot(x - h.x, y - h.y) < 7) return;
    letGo();
    hold.current = { x, y, timer: window.setTimeout(settle, HOLD_MS) };
  };
  const withGroup = (ids: Iterable<string>) => {
    const set = new Set(ids);
    const groups = new Set(strokes.filter((s) => set.has(s.id) && s.g).map((s) => s.g));
    return new Set([...set, ...strokes.filter((s) => s.g && groups.has(s.g)).map((s) => s.id)]);
  };

  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType === "pen") penSeen.current = true;
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, e.clientY);
      // a second finger moves the sheet instead of writing
      if (penSeen.current || !tool || touches.current.size > 1) return drop();
    }
    if (!tool || e.button !== 0 || active.current !== null) return;
    if (typing) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    active.current = e.pointerId;
    const [x, y] = at(e);
    start.current = [x, y];
    const fig = figOf(tool);
    if (tool === "laser") setLaser([x, y]);
    else if (tool === "erase") rub([[x, y]]);
    else if (tool === "text") return;
    else if (fig) {
      if (isLinear(fig)) start.current = snapPoint(strokes, x, y);
    } else if (tool === "select") {
      const part = (e.target as Element).getAttribute("data-handle");
      if (part && chosenBox) {
        job.current = part as "size" | "turn";
        return;
      }
      const hit = touched(strokes, x, y).pop();
      const b = chosenBox;
      const inside = b && x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 8 && y < b.y + b.h + 8;
      if (hit && !picked.has(hit)) setPicked(withGroup([hit]));
      if (hit || inside) job.current = "move";
      else {
        job.current = "frame";
        setPicked(new Set());
      }
    } else {
      show([
        {
          id: newId(),
          p: [x, y],
          c: tool === "mark" ? "#fde047" : color,
          w: tool === "mark" ? 26 : size,
          ...(tool === "mark" ? { m: 1 as const } : {}),
        },
      ]);
      if (tool === "pen") wait(x, y);
    }
  }
  const rub = (points: [number, number][]) => {
    const ids = new Set(points.flatMap(([x, y]) => touched(strokes, x, y)));
    if (ids.size) onErase?.([...ids]);
  };
  function selecting(x: number, y: number) {
    const [x0, y0] = start.current;
    const b = chosenBox;
    if (job.current === "frame")
      setFrame({
        x: Math.min(x, x0),
        y: Math.min(y, y0),
        w: Math.abs(x - x0),
        h: Math.abs(y - y0),
      });
    else if (!b) return;
    else if (job.current === "move") setChange({ box: b, dx: x - x0, dy: y - y0 });
    else if (job.current === "size") {
      const k = Math.max(0.1, ((x - b.x) / (b.w || 1) + (y - b.y) / (b.h || 1)) / 2);
      setChange({ box: b, sx: k, sy: k });
    } else if (job.current === "turn") {
      const a = Math.atan2(y - b.y - b.h / 2, x - b.x - b.w / 2) + Math.PI / 2;
      const near = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      setChange({ box: b, turn: Math.abs(a - near) < 0.05 ? near : a });
    }
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType === "touch" && touches.current.has(e.pointerId) && active.current === null) {
      const was = touches.current.get(e.pointerId)!;
      touches.current.set(e.pointerId, e.clientY);
      if (box.current) box.current.scrollTop -= (e.clientY - was) / touches.current.size;
      return;
    }
    if (tool === "laser") return setLaser(at(e));
    if (active.current !== e.pointerId) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const points = (all.length ? all : [e]).map(at);
    const [x, y] = points[points.length - 1]!;
    if (tool === "erase") return rub(points);
    if (tool === "select") return selecting(x, y);
    const fig = figOf(tool);
    if (fig) {
      const [x0, y0] = start.current;
      if (!isLinear(fig)) return show(make(figure(fig, x0, y0, x, y, names)));
      const near = snapPoint(strokes, x, y);
      const [, , x1, y1] = near[0] !== x || near[1] !== y ? [x0, y0, ...near] : ruled(x0, y0, x, y);
      return show(make(figure(fig, x0, y0, x1!, y1!, names)));
    }
    const s = live.current?.[0];
    if (!s) return;
    if (snapped.current) {
      // still holding: a straight line follows the pen, the other figures stay
      if (snapped.current !== "line") return;
      const [x0, y0] = [s.p[0]!, s.p[1]!];
      const near = snapPoint(strokes, x, y);
      return show([
        { ...s, p: near[0] !== x || near[1] !== y ? [x0, y0, ...near] : ruled(x0, y0, x, y) },
      ]);
    }
    show([{ ...s, p: [...s.p, ...points.flat()] }]);
    if (tool === "pen") wait(x, y);
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    touches.current.delete(e.pointerId);
    if (active.current !== e.pointerId) return;
    const made = live.current;
    const [x, y] = at(e);
    const clean = !!snapped.current || !!figOf(tool);
    const [doing, moved, area] = [job.current, change, frame];
    drop();
    if (tool === "text") {
      const hit = touched(strokes, x, y).pop();
      const old = strokes.find((s) => s.id === hit && s.t !== undefined);
      setTyping(
        old
          ? { x: old.p[0]!, y: old.p[1]!, id: old.id, text: old.t! }
          : { x, y: Math.max(0, y - words * 0.65), text: "" },
      );
      return;
    }
    if (doing === "frame") {
      if (!area || area.w + area.h < 8) return;
      const ids = strokes.filter((s) => {
        const b = boxOf([s])!;
        return (
          b.x >= area.x - 2 &&
          b.y >= area.y - 2 &&
          b.x + b.w <= area.x + area.w + 2 &&
          b.y + b.h <= area.y + area.h + 2
        );
      });
      setPicked(withGroup(ids.map((s) => s.id)));
      return;
    }
    if (doing) {
      if (moved) onSet?.(chosen.map((s) => reshape(s, moved)));
      return;
    }
    if (!made) return;
    if (clean) {
      const b = boxOf(made);
      if (b && b.w + b.h > 6) onAdd?.(made);
    } else onAdd?.(made.map((s) => ({ ...s, p: thin(s.p) })));
  }

  const write = () => {
    const w = typing;
    setTyping(null);
    if (!w) return;
    const t = w.text.trim();
    const old = strokes.find((s) => s.id === w.id);
    if (old) {
      if (!t) onErase?.([old.id]);
      else if (t !== old.t) onSet?.([{ ...old, t }]);
    } else if (t)
      onAdd?.([{ id: newId(), c: color, w: words, t, p: [Math.round(w.x), Math.round(w.y)] }]);
  };
  const act = {
    remove: () => {
      onErase?.([...picked]);
      setPicked(new Set());
    },
    copy: () => {
      const groups = new Map<string, string>();
      const again = chosen.map((s) => {
        const g = s.g && (groups.get(s.g) ?? groups.set(s.g, newId()).get(s.g)!);
        return {
          ...s,
          ...(g ? { g } : {}),
          id: newId(),
          p: s.p.map((v) => v + 24),
        };
      });
      onAdd?.(again);
      setPicked(new Set(again.map((s) => s.id)));
    },
    dash: () => {
      const lines = chosen.filter((s) => s.t === undefined && !s.m);
      const all = lines.every((s) => s.d);
      onSet?.(
        lines.map((s) => {
          const { d: _d, ...rest } = s;
          void _d;
          return all ? rest : { ...rest, d: 1 as const };
        }),
      );
    },
    paint: () => onSet?.(chosen.filter((s) => !s.m).map((s) => ({ ...s, c: color }))),
    group: () => {
      const one = new Set(chosen.map((s) => s.g)).size === 1 && !!chosen[0]?.g;
      const g = newId();
      onSet?.(
        chosen.map((s) => {
          const { g: _g, ...rest } = s;
          void _g;
          return one ? rest : { ...rest, g };
        }),
      );
      if (one) setPicked(new Set());
    },
  };
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    if (!picked.size || (e.target as HTMLElement).closest?.("input,textarea,select")) return;
    if (e.key === "Delete" || e.key === "Backspace") act.remove();
    else if (e.key === "Escape") setPicked(new Set());
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") act.copy();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  const focus = useCallback((el: HTMLInputElement | null) => {
    // after the pointer that opened it has gone up, or it would take the focus back
    if (el) window.setTimeout(() => el.focus(), 30);
  }, []);

  return (
    <div
      ref={box}
      className="board-pane"
      data-paper={paper}
      data-fit={fit || undefined}
      role="group"
      aria-label={label}
    >
      <div className="board-sheet" style={{ height: height * scale }}>
        <div
          ref={under}
          className="board-under"
          style={{ width, transform: `scale(${scale})` }}
          inert={!!tool || undefined}
        >
          {children}
        </div>
        <svg
          ref={svg}
          className="board-ink"
          data-tool={tool ?? undefined}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMin meet"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={(e) => {
            touches.current.delete(e.pointerId);
            if (active.current === e.pointerId) drop();
          }}
          onPointerLeave={() => setLaser(null)}
        >
          {strokes.map((s) =>
            s.id === typing?.id ? null : (
              <Line
                key={s.id}
                s={change && picked.has(s.id) ? reshape(s, change) : s}
                paper={paper}
              />
            ),
          )}
          {draft?.map((s, i) => (
            <Line key={i} s={s} paper={paper} />
          ))}
          {frame && <rect className="frame" {...rectOf(frame)} />}
          {shownBox && (
            <g className="picked">
              <rect
                x={shownBox.x - 8}
                y={shownBox.y - 8}
                width={shownBox.w + 16}
                height={shownBox.h + 16}
              />
              <circle
                data-handle="size"
                cx={shownBox.x + shownBox.w + 8}
                cy={shownBox.y + shownBox.h + 8}
                r={10}
              />
              <circle
                data-handle="turn"
                className="turn"
                cx={shownBox.x + shownBox.w / 2}
                cy={shownBox.y - 34}
                r={10}
              />
            </g>
          )}
          {tool === "laser" && laser && (
            <g fill="#ef4444">
              <circle cx={laser[0]} cy={laser[1]} r={16} opacity={0.3} />
              <circle cx={laser[0]} cy={laser[1]} r={6} />
            </g>
          )}
        </svg>
        {typing && (
          <input
            ref={focus}
            className="board-type"
            aria-label="Gõ chữ lên bảng"
            placeholder="Gõ chữ rồi Enter"
            maxLength={300}
            style={{
              left: typing.x * scale,
              top: typing.y * scale,
              fontSize: words * scale,
              maxWidth: `calc(100% - ${typing.x * scale}px)`,
            }}
            value={typing.text}
            onChange={(e) => setTyping({ ...typing, text: e.target.value })}
            onBlur={write}
            onKeyDown={(e) => {
              if (e.key === "Enter") write();
              else if (e.key === "Escape") setTyping(null);
            }}
          />
        )}
        {shownBox && !change && !frame && (
          <div
            className="board-picked"
            style={{
              left: Math.max(4, Math.min(shownBox.x * scale, view.w - 236)),
              top: (shownBox.y + shownBox.h + 26) * scale,
            }}
          >
            <button
              type="button"
              onClick={act.copy}
              aria-label="Nhân đôi"
              title="Nhân đôi (Ctrl+D)"
            >
              <Copy />
            </button>
            <button type="button" onClick={act.dash} aria-label="Nét đứt" title="Nét đứt, nét liền">
              <MoreHorizontal />
            </button>
            <button
              type="button"
              onClick={act.paint}
              aria-label="Đổi màu"
              title="Đổi sang màu mực đang chọn"
            >
              <Palette />
            </button>
            {chosen.length > 1 && (
              <button
                type="button"
                onClick={act.group}
                aria-label="Gộp hoặc tách"
                title="Gộp thành một hình, bấm lại để tách rời"
              >
                <Group />
              </button>
            )}
            <button
              type="button"
              onClick={act.remove}
              aria-label="Xóa phần chọn"
              title="Xóa (Delete)"
            >
              <Trash2 />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
const rectOf = (b: Box) => ({ x: b.x, y: b.y, width: b.w, height: b.h });
