// One sheet to write on: a scrolling column drawn at its own width and scaled to fit, so writing
// stays where it was put at any size. Used for the question (writing over it) and the whiteboard.
import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  BookmarkPlus,
  CaseSensitive,
  Copy,
  Group,
  MoreHorizontal,
  Palette,
  Rotate3d,
  SquareFunction,
  Trash2,
} from "lucide-react";
import {
  cloneStrokes,
  headOf,
  inkColor,
  isWords,
  lowest,
  pathOf,
  ruled,
  runsOf,
  thinPen,
  touched,
  type BoardStroke,
  type Paper,
} from "@/lib/board/board";
import {
  boxOf,
  figure,
  isLetter,
  isLinear,
  named,
  recognise,
  reshape,
  snapPoint,
  type Box,
  type FigureKind,
} from "@/lib/board/shapes";
import { cutStroke, insideLoop, isDiagonal } from "@/lib/board/erase";
import {
  geoTap,
  isPoint,
  pointNear,
  settle as follow,
  withMarks,
  type GeoTool,
} from "@/lib/board/geo";
import { oneSolid, spin } from "@/lib/board/solids";
import { cornerNear, cornersIn, pull, type Corner } from "@/lib/board/corners";
import { Formulas } from "./Formulas";

export type BoardTool =
  | "pen"
  | "mark"
  | "erase"
  | "laser"
  | "select"
  | "text"
  | `fig:${FigureKind}`
  | `geo:${GeoTool}`
  | null;
/** The eraser: whole lines, or only what it passes over within r. */
export interface Rubber {
  whole: boolean;
  r: number;
}
export interface PaneHandle {
  /** the part of the sheet on screen, in its own units */
  seen: () => Box;
  pick: (ids: string[]) => void;
}
const MOST_ZOOM = 4;
/** a pen kept still this long: the rough line becomes the figure meant */
const HOLD_MS = 850;
const newId = () => crypto.randomUUID().slice(0, 13);
const geoOf = (t: BoardTool) => (t?.startsWith("geo:") ? (t.slice(4) as GeoTool) : null);
const figOf = (t: BoardTool) => (t?.startsWith("fig:") ? (t.slice(4) as FigureKind) : null);

export const Line = memo(function Line({ s, paper }: { s: BoardStroke; paper: Paper }) {
  const color = inkColor(s.c, paper);
  if (s.x !== undefined) return null;
  if (s.t !== undefined)
    return (
      <text
        x={s.p[0]}
        y={s.p[1]! + s.w}
        fontSize={s.w}
        fill={color}
        className={isLetter(s.t) ? "letter" : undefined}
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
  if (s.f)
    return (
      <>
        {runsOf(s).map((r, i) => (
          <path key={i} {...pen} strokeWidth={r.w} d={r.d} />
        ))}
      </>
    );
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
  labels,
  extra = false,
  rubber = { whole: true, r: 10 },
  pressure = true,
  handle,
  onAdd,
  onErase,
  onSet,
  onSwap,
  onFormula,
  onKeep,
  onRename,
  onDrawn,
  onWaiting,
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
  /** the teacher's own letters for the figure being drawn */
  labels?: readonly string[] | undefined;
  /** solids with their height and the diagonals of the base */
  extra?: boolean;
  rubber?: Rubber;
  /** a real pen pressed harder writes thicker */
  pressure?: boolean;
  handle?: RefObject<PaneHandle | null>;
  onAdd?: (s: BoardStroke[]) => void;
  onErase?: (ids: string[]) => void;
  onSet?: (s: BoardStroke[]) => void;
  /** these go, those come, as one step to undo */
  onSwap?: (ids: string[], add: BoardStroke[]) => void;
  /** handwriting to be read as a formula, or one formula to be written anew */
  onFormula?: (s: BoardStroke[]) => void;
  /** into "Hình của tôi" */
  onKeep?: (s: BoardStroke[]) => void;
  /** other letters at the corners of what is chosen */
  onRename?: (s: BoardStroke[]) => void;
  /** a ready figure was put on the board */
  onDrawn?: (ids: string[]) => void;
  /** "Dựng hình" waits for a second tap */
  onWaiting?: (what: "point" | "line" | null) => void;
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
  const touches = useRef(new Map<number, [number, number]>());
  /** the pen's pressure along the line being written */
  const force = useRef<number[]>([]);
  /** once a real pen has written, fingers and the palm only move the sheet */
  const penSeen = useRef(false);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const snapped = useRef<string | null>(null);
  // ---- select
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [frame, setFrame] = useState<Box | null>(null);
  const [loop, setLoop] = useState<number[] | null>(null);
  const way = useRef<number[]>([]);
  /** how things look while they are dragged: these instead of the strokes with their ids */
  const [change, setChange] = useState<BoardStroke[] | null>(null);
  const job = useRef<"move" | "size" | "turn" | "spin" | "frame" | "pull" | "corner" | null>(null);
  const pulled = useRef<BoardStroke | null>(null);
  const corner = useRef<Corner | null>(null);
  // ---- the eraser: what is left of each stroke it went over
  const cuts = useRef(new Map<string, BoardStroke[]>());
  const [cut, setCut] = useState<ReadonlyMap<string, BoardStroke[]> | null>(null);
  const [rubbing, setRubbing] = useState<[number, number] | null>(null);
  // ---- "Dựng hình": tapped before for the same figure
  const [pending, setPending] = useState<string[]>([]);
  // ---- zoom
  const [zoom, setZoom] = useState(1);
  const keepAt = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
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
    setPending((p) => (p.length ? [] : p));
    setRubbing(null);
  }, [tool]);

  const scale = view.w ? (view.w * zoom) / width : 1;
  const low = lowest(strokes);
  const height = fit
    ? Math.max(content, low ? low + 30 : 0, grow ? 120 : 0)
    : Math.max(content, view.h / scale - 1, low + (grow ? (view.h / scale) * 0.6 : 20));

  const chosen = strokes.filter((s) => picked.has(s.id));
  const chosenBox = boxOf(chosen);
  const changed = change && new Map(change.map((s) => [s.id, s]));
  const shownBox = changed ? boxOf(chosen.map((s) => changed.get(s.id) ?? s)) : chosenBox;
  const solid = oneSolid(chosen);
  /** corners to pull: of what is chosen, and of every figure for "Kéo điểm" */
  const corners = useMemo(
    () =>
      tool === "geo:move"
        ? cornersIn(strokes)
        : tool === "select" && picked.size
          ? cornersIn(strokes.filter((s) => picked.has(s.id)))
          : [],
    [tool, strokes, picked],
  );
  const waiting = strokes.find((s) => s.id === pending[0]?.split("#")[0]);
  const waits = !waiting ? null : isPoint(waiting) ? "point" : "line";
  const tellWaiting = useRef(onWaiting);
  tellWaiting.current = onWaiting;
  useEffect(() => tellWaiting.current?.(waits), [waits]);
  const byHand = chosen.filter((s) => !isWords(s) && !s.s && !s.e && !s.o && !s.m);
  const formulaOnly = chosen.length === 1 && chosen[0]!.x !== undefined;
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
    setLoop(null);
    setChange(null);
    pulled.current = null;
    corner.current = null;
    cuts.current = new Map();
    setCut(null);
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
      ...(x.o ? { o: { ...x.o, n: g ?? "s" } } : {}),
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
      touches.current.set(e.pointerId, [e.clientX, e.clientY]);
      // a second finger moves and stretches the sheet instead of writing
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
    const geo = geoOf(tool);
    if (tool === "laser") setLaser([x, y]);
    else if (tool === "erase") {
      setRubbing([x, y]);
      rub([[x, y]]);
    } else if (tool === "text") return;
    else if (geo) {
      if (geo === "move") {
        const s = pointNear(strokes, x, y, 26);
        pulled.current = s && (s.e!.k === "pt" || s.e!.k === "on") ? s : null;
        // a point put at a corner of a figure: the corner is meant
        const c = cornerNear(corners, x, y);
        if (c && (!pulled.current || [0, 1].includes(pulled.current.e!.v?.[0] ?? -1)))
          [corner.current, pulled.current] = [c, null];
        job.current = corner.current ? "corner" : "pull";
      } else tap(geo, x, y);
    } else if (fig) {
      if (isLinear(fig)) start.current = snapPoint(strokes, x, y);
    } else if (tool === "select") {
      const part = (e.target as Element).getAttribute("data-handle");
      if (part?.startsWith("c")) {
        corner.current = corners[Number(part.slice(1))] ?? null;
        job.current = "corner";
        return;
      }
      if (part && chosenBox) {
        job.current = part as "size" | "turn" | "spin";
        return;
      }
      const hit = touched(strokes, x, y).pop();
      const b = chosenBox;
      const inside = b && x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 8 && y < b.y + b.h + 8;
      if (hit && !picked.has(hit)) setPicked(withGroup([hit]));
      if (hit || inside) job.current = "move";
      else {
        job.current = "frame";
        way.current = [x, y];
        setPicked(new Set());
      }
    } else {
      force.current = tool === "pen" && e.pointerType === "pen" && pressure ? [pressed(e)] : [];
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
    if (rubber.whole || !onSwap) {
      const ids = new Set(points.flatMap(([x, y]) => touched(strokes, x, y)));
      if (ids.size) onErase?.(withMarks(strokes, ids));
      return;
    }
    const [x, y] = points[points.length - 1]!;
    const path = [...start.current, ...points.flat()];
    start.current = [x, y];
    let any = false;
    for (const s of strokes) {
      const had = cuts.current.get(s.id);
      let hit = false;
      const left = (had ?? [s]).flatMap((c) => {
        const r = cutStroke(c, path, rubber.r, newId);
        if (r) hit = true;
        return r ?? [c];
      });
      if (!hit) continue;
      any = true;
      cuts.current.set(s.id, left);
    }
    if (any) setCut(new Map(cuts.current));
  };
  const tap = (geo: Exclude<GeoTool, "move">, x: number, y: number) => {
    const r = geoTap(strokes, geo, pending, x, y, { c: color, w: size, names, newId });
    if (r.drop && onSwap) onSwap(r.drop, r.add);
    else if (r.add.length) onAdd?.(r.add);
    setPending(r.pending);
    // two taps, or one drag from the first point to the second
    job.current = r.pending.length && !pending.length ? "pull" : null;
  };
  function selecting(x: number, y: number) {
    const [x0, y0] = start.current;
    const b = chosenBox;
    if (job.current === "frame") {
      way.current.push(x, y);
      const plain = isDiagonal(way.current);
      setLoop(plain ? null : [...way.current]);
      setFrame(
        plain
          ? { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) }
          : null,
      );
      return;
    }
    if (!b) return;
    const to = (o: Omit<Parameters<typeof reshape>[1], "box">) =>
      setChange(
        follow(
          strokes,
          chosen.map((s) => reshape(s, { box: b, ...o })),
        ),
      );
    if (job.current === "move") to({ dx: x - x0, dy: y - y0 });
    else if (job.current === "size") {
      const k = Math.max(0.1, ((x - b.x) / (b.w || 1) + (y - b.y) / (b.h || 1)) / 2);
      to({ sx: k, sy: k });
    } else if (job.current === "spin")
      setChange(
        follow(
          strokes,
          chosen.map((s) => spin(s, (x - x0) / 130, (y - y0) / 150)),
        ),
      );
    else if (job.current === "turn") {
      const a = Math.atan2(y - b.y - b.h / 2, x - b.x - b.w / 2) + Math.PI / 2;
      const near = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      to({ turn: Math.abs(a - near) < 0.05 ? near : a });
    }
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (e.pointerType === "touch" && touches.current.has(e.pointerId) && active.current === null) {
      const was = touches.current.get(e.pointerId)!;
      touches.current.set(e.pointerId, [e.clientX, e.clientY]);
      // two fingers: pinch() below
      if (box.current && touches.current.size === 1) {
        box.current.scrollTop -= e.clientY - was[1];
        box.current.scrollLeft -= e.clientX - was[0];
      }
      return;
    }
    if (tool === "laser") return setLaser(at(e));
    if (tool === "erase" && !rubber.whole && e.pointerType !== "touch") setRubbing(at(e));
    if (active.current !== e.pointerId) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const points = (all.length ? all : [e]).map(at);
    const [x, y] = points[points.length - 1]!;
    if (tool === "erase") {
      if (!rubber.whole) setRubbing([x, y]);
      return rub(points);
    }
    if (job.current === "corner") {
      if (corner.current) setChange(follow(strokes, pull(strokes, corner.current, x, y)));
      return;
    }
    if (tool === "select") return selecting(x, y);
    const geo = geoOf(tool);
    if (geo) {
      if (job.current !== "pull") return;
      if (geo === "move") {
        if (pulled.current) setChange(follow(strokes, [{ ...pulled.current, p: [x, y] }]));
      } else if (geo === "seg" || geo === "line" || geo === "circ") {
        const from = strokes.find((s) => s.id === pending[0]);
        if (from && Math.hypot(x - from.p[0]!, y - from.p[1]!) > 14)
          show([{ id: "d", c: color, w: size, s: 1, d: 1, p: [from.p[0]!, from.p[1]!, x, y] }]);
      }
      return;
    }
    const fig = figOf(tool);
    if (fig) {
      const [x0, y0] = start.current;
      if (!isLinear(fig)) return show(make(named(figure(fig, x0, y0, x, y, names, extra), labels)));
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
    if (force.current.length)
      force.current.push(...(all.length ? all : [e]).map((v) => pressed(v)));
    show([
      {
        ...s,
        p: [...s.p, ...points.flat()],
        ...(force.current.length ? { f: smooth(force.current) } : {}),
      },
    ]);
    if (tool === "pen") wait(x, y);
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    touches.current.delete(e.pointerId);
    if (active.current !== e.pointerId) return;
    const made = live.current;
    const [x, y] = at(e);
    const clean = !!snapped.current || !!figOf(tool);
    const [doing, moved, area, round, from] = [job.current, change, frame, loop, start.current];
    const gone = cuts.current;
    drop();
    if (tool === "erase") {
      if (e.pointerType === "touch") setRubbing(null);
      if (gone.size) onSwap?.(withMarks(strokes, gone.keys()), [...gone.values()].flat());
      return;
    }
    const geo = geoOf(tool);
    if (geo) {
      if (geo === "move") {
        if (moved) onSet?.(moved);
      } else if (doing === "pull" && Math.hypot(x - from[0], y - from[1]) > 14) tap(geo, x, y);
      return;
    }
    if (tool === "text") {
      const hit = touched(strokes, x, y).pop();
      const formula = strokes.find((s) => s.id === hit && s.x !== undefined);
      if (formula && onFormula) return onFormula([formula]);
      const old = strokes.find((s) => s.id === hit && s.t !== undefined);
      setTyping(
        old
          ? { x: old.p[0]!, y: old.p[1]!, id: old.id, text: old.t! }
          : { x, y: Math.max(0, y - words * 0.65), text: "" },
      );
      return;
    }
    if (doing === "frame") {
      if (round) return setPicked(withGroup(insideLoop(strokes, round)));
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
      if (moved) onSet?.(moved);
      return;
    }
    const fig = figOf(tool);
    const drawn = made && boxOf(made);
    if (fig && !isLinear(fig) && (!drawn || Math.hypot(x - from[0], y - from[1]) < 12)) {
      // tapped, not dragged: a figure of the usual size there
      const [l, t] = [Math.max(12, x - 130), Math.max(12, y - 110)];
      const s = make(named(figure(fig, l, t, l + 260, t + 220, names, extra), labels));
      onAdd?.(s);
      onDrawn?.(s.map((v) => v.id));
      return;
    }
    if (!made) return;
    if (clean) {
      if (drawn && drawn.w + drawn.h > 6) {
        onAdd?.(made);
        if (fig && !isLinear(fig)) onDrawn?.(made.map((v) => v.id));
      }
    } else
      onAdd?.(
        made.map((s) => {
          const { f, ...rest } = s;
          // hardly any difference: an ordinary line
          const even = !f || Math.max(...f) - Math.min(...f) < 14;
          return { ...rest, ...thinPen(s.p, even ? undefined : f) };
        }),
      );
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
      onErase?.(withMarks(strokes, picked));
      setPicked(new Set());
    },
    copy: () => {
      const again = cloneStrokes(chosen, newId, 24, 24);
      onAdd?.(again);
      setPicked(new Set(again.map((s) => s.id)));
    },
    dash: () => {
      const lines = chosen.filter((s) => !isWords(s) && !s.m);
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

  useImperativeHandle(
    handle,
    () => ({
      seen: () => {
        const el = box.current;
        const k = scale || 1;
        return el
          ? {
              x: el.scrollLeft / k,
              y: el.scrollTop / k,
              w: el.clientWidth / k,
              h: el.clientHeight / k,
            }
          : { x: 0, y: 0, w: width, h: 400 };
      },
      pick: (ids) => setPicked(new Set(ids)),
    }),
    [scale, width],
  );

  // ---- two fingers, or Ctrl and the wheel: larger and smaller where they are
  const zoomTo = useCallback(
    (z: number, cx: number, cy: number, dx = 0, dy = 0) => {
      const el = box.current;
      if (!el || fit) return;
      const r = el.getBoundingClientRect();
      const [px, py] = [cx - r.left, cy - r.top];
      const next = Math.min(MOST_ZOOM, Math.max(1, z));
      const k = next / zoomNow.current;
      const from = keepAt.current ?? { x: 0, y: 0, left: el.scrollLeft, top: el.scrollTop };
      keepAt.current = {
        x: 0,
        y: 0,
        left: (from.left + px) * k - px - dx,
        top: (from.top + py) * k - py - dy,
      };
      zoomNow.current = next;
      if (k === 1) {
        el.scrollLeft = keepAt.current.left;
        el.scrollTop = keepAt.current.top;
        keepAt.current = null;
      } else setZoom(next);
    },
    [fit],
  );
  const zoomNow = useRef(1);
  useLayoutEffect(() => {
    const el = box.current;
    const to = keepAt.current;
    keepAt.current = null;
    if (!el || !to) return;
    el.scrollLeft = to.left;
    el.scrollTop = to.top;
  }, [zoom]);
  useEffect(() => {
    const el = box.current;
    if (!el || fit) return;
    let last: { d: number; x: number; y: number } | null = null;
    const two = (e: TouchEvent) => {
      const [a, b] = [e.touches[0]!, e.touches[1]!];
      return {
        d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
      };
    };
    const begin = (e: TouchEvent) => {
      last = e.touches.length === 2 ? two(e) : null;
      if (last) e.preventDefault();
    };
    const go = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !last) return;
      e.preventDefault();
      const now = two(e);
      zoomTo((zoomNow.current * now.d) / last.d, now.x, now.y, now.x - last.x, now.y - last.y);
      last = now;
    };
    const end = (e: TouchEvent) => {
      if (e.touches.length < 2) last = null;
    };
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomTo(zoomNow.current * Math.exp(-e.deltaY / 250), e.clientX, e.clientY);
    };
    el.addEventListener("touchstart", begin, { passive: false });
    el.addEventListener("touchmove", go, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", begin);
      el.removeEventListener("touchmove", go);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
      el.removeEventListener("wheel", wheel);
    };
  }, [fit, zoomTo]);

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
      <div
        className="board-sheet"
        style={{
          height: height * scale,
          ...(zoom > 1 ? { width: `${zoom * 100}%`, ["--zoom" as string]: zoom } : {}),
        }}
      >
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
          onPointerLeave={() => {
            setLaser(null);
            setRubbing(null);
          }}
        >
          {strokes.map((s) =>
            s.id === typing?.id
              ? null
              : (cut?.get(s.id) ?? [changed?.get(s.id) ?? s]).map((x) => (
                  <Line key={x.id} s={x} paper={paper} />
                )),
          )}
          {pending.map((id) => {
            const [own, side] = id.split("#") as [string, string?];
            const all = strokes.find((x) => x.id === own);
            if (!all) return null;
            const s =
              side === undefined
                ? all
                : { ...all, p: all.p.slice(2 * Number(side), 2 * Number(side) + 4) };
            return isPoint(s) ? (
              <circle key={`w${id}`} className="waiting" cx={s.p[0]} cy={s.p[1]} r={15} />
            ) : (
              <path key={`w${id}`} className="waiting" d={pathOf(s.p, !!s.s)} />
            );
          })}
          {draft?.map((s, i) => (
            <Line key={i} s={s} paper={paper} />
          ))}
          {frame && <rect className="frame" {...rectOf(frame)} />}
          {loop && <path className="frame" d={`${pathOf(loop, true)}Z`} />}
          {rubbing && !rubber.whole && (
            <circle className="rubber" cx={rubbing[0]} cy={rubbing[1]} r={rubber.r} />
          )}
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
              {solid && (
                <g
                  className="spin"
                  transform={`translate(${shownBox.x + shownBox.w / 2} ${shownBox.y + shownBox.h / 2})`}
                >
                  <circle data-handle="spin" r={19} />
                  <Rotate3d x={-12} y={-12} width={24} height={24} />
                </g>
              )}
            </g>
          )}
          {(shownBox || tool === "geo:move") && (!change || job.current === "corner") && (
            <g className="corners">
              {(changed
                ? cornersIn(
                    strokes.flatMap((s) =>
                      tool === "geo:move" || picked.has(s.id) ? [changed.get(s.id) ?? s] : [],
                    ),
                  )
                : corners
              ).map((c, i) => (
                <circle key={i} data-handle={`c${i}`} cx={c.x} cy={c.y} r={8} />
              ))}
            </g>
          )}
          {tool === "laser" && laser && (
            <g fill="#ef4444">
              <circle cx={laser[0]} cy={laser[1]} r={16} opacity={0.3} />
              <circle cx={laser[0]} cy={laser[1]} r={6} />
            </g>
          )}
        </svg>
        <div className="board-words" style={{ width, transform: `scale(${scale})` }}>
          <Formulas
            strokes={strokes.flatMap((s) => cut?.get(s.id) ?? [changed?.get(s.id) ?? s])}
            paper={paper}
          />
        </div>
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
              left: Math.max(4, Math.min(shownBox.x * scale, view.w * zoom - 430)),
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
            {onFormula && (byHand.length > 0 || formulaOnly) && (
              <button
                type="button"
                onClick={() => onFormula(formulaOnly ? chosen : byHand)}
                aria-label={formulaOnly ? "Sửa công thức" : "Đổi thành công thức in"}
                title={formulaOnly ? "Sửa công thức" : "Đổi chữ viết tay thành công thức in"}
              >
                <SquareFunction />
              </button>
            )}
            {onRename && chosen.some((s) => isLetter(s.t)) && (
              <button
                type="button"
                onClick={() => onRename(chosen)}
                aria-label="Đổi tên đỉnh"
                title="Đổi tên đỉnh"
              >
                <CaseSensitive />
              </button>
            )}
            {onKeep && (
              <button
                type="button"
                onClick={() => onKeep(chosen)}
                className="wide"
                aria-label="Lưu vào Hình của tôi"
                title="Lưu vào Hình của tôi, bài nào cũng lấy ra dùng được"
              >
                <BookmarkPlus /> Lưu hình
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
            {corners.length > 0 && (
              <small>
                Kéo chấm xanh lá để đổi đỉnh, kéo dài hay thu ngắn cạnh
                {solid && " · kéo nút cam để xoay"}
              </small>
            )}
          </div>
        )}
      </div>
      {zoom > 1 && (
        <button
          type="button"
          className="board-zoom"
          title="Về cỡ thường"
          onClick={() => {
            const r = box.current!.getBoundingClientRect();
            zoomTo(1, r.left, r.top);
          }}
        >
          {Math.round(zoom * 100)}% ✕
        </button>
      )}
    </div>
  );
}
/** 0…1 from the pen → how thick, percent */
const pressed = (e: { pressure: number }) => Math.round(45 + 110 * Math.min(1, e.pressure || 0.5));
/** the hand's trembling taken out of the pressure */
function smooth(f: readonly number[]): number[] {
  return f.map((_, i) => {
    const l = f.slice(Math.max(0, i - 3), i + 4);
    return Math.round(l.reduce((a, b) => a + b, 0) / l.length);
  });
}
const rectOf = (b: Box) => ({ x: b.x, y: b.y, width: b.w, height: b.h });
