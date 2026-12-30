// The teacher's screen for "Sửa bài trực tuyến": the question on the left, the whiteboard on the
// right, saved by itself and sent to the students watching.
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Calculator as CalculatorIcon,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Compass,
  Dices,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  Grid3x3,
  Highlighter,
  LogOut,
  Maximize,
  Minimize,
  MousePointer2,
  Pen,
  Plus,
  Radio,
  Redo2,
  Settings2,
  Shapes,
  Timer,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import {
  MAX_PAGES,
  PANE_W,
  PAPERS,
  SCRATCH,
  applyOp,
  cloneStrokes,
  forStudent,
  hasKey,
  pageKey,
  pagesOf,
  type BoardItem,
  type BoardOp,
  type BoardState,
  type BoardStroke,
  type Kept,
  type Pane,
} from "@/lib/board/board";
import { GEO_TOOLS, nextTap, settle, type GeoTool } from "@/lib/board/geo";
import { FIGURES, boxOf, cornerName, usualNames } from "@/lib/board/shapes";
import { refit } from "@/lib/board/solids";
import { emptied, tableStrokes } from "@/lib/board/table-ink";
import {
  readBarPrefs,
  readNames,
  saveBarPrefs,
  saveNames,
  type BarPrefs,
  type OwnNames,
} from "@/lib/board/bar-prefs";
import { graphPieces } from "@/lib/board/graph-ink";
import { saveBoardState } from "@/lib/board/board.functions";
import type { FigureKind } from "@/lib/board/shapes";
import {
  newSigner,
  openLive,
  type LiveMessage,
  type LiveStatus,
  type Signer,
} from "@/lib/board/live";
import { NameCaller } from "../slides/NameCaller";
import { Countdown } from "../slides/PresenterTools";
import { BoardQuestion } from "./BoardQuestion";
import { FigureMenu } from "./FigureMenu";
import { GraphAskDialog } from "./GraphAskDialog";
import { InkPane, type BoardTool, type PaneHandle, type Rubber } from "./InkPane";
import { BarSettings } from "./BarSettings";
import { KeepDialog } from "./KeepDialog";
import { RenameDialog, twice } from "./RenameDialog";
import { ShareDialog } from "./ShareDialog";
import "../slides/slides.css";
import "./board.css";

const FormulaDialog = lazy(() =>
  import("./FormulaDialog").then((m) => ({ default: m.FormulaDialog })),
);
const Calculator = lazy(() =>
  import("../calc/Calculator").then((m) => ({ default: m.Calculator })),
);
const TableDialog = lazy(() => import("./TableDialog").then((m) => ({ default: m.TableDialog })));

const RUBBERS: [string, Rubber][] = [
  ["Cả nét", { whole: true, r: 10 }],
  ["Từng phần, nhỏ", { whole: false, r: 7 }],
  ["Từng phần, vừa", { whole: false, r: 16 }],
  ["Từng phần, to", { whole: false, r: 34 }],
];
const newId = () => crypto.randomUUID().slice(0, 13);
/** one thing done, which may be several changes */
type Step = { op: BoardOp; back: BoardOp }[];
const COLORS: [string, string][] = [
  ["#0f172a", "đen"],
  ["#1d4ed8", "xanh"],
  ["#dc2626", "đỏ"],
  ["#15803d", "lục"],
];
/** of a sheet 1000 wide: on a full screen a line looks nearly twice as thick */
const SIZES: [number, string][] = [
  [1, "Nét rất mảnh"],
  [1.7, "Nét mảnh"],
  [2.8, "Nét vừa"],
  [5, "Nét đậm"],
];
const SIZE_KEY = "lophoc.bang.net";
const lastSize = (): number => {
  try {
    const v = Number(localStorage.getItem(SIZE_KEY));
    return SIZES.some(([w]) => w === v) ? v : 1.7;
  } catch {
    return 1.7;
  }
};
const SAVE_AFTER = 2500;
const RATIO_KEY = "lophoc.sua-bai.cot";
const back = (op: BoardOp, gone: BoardStroke[]): BoardOp =>
  op.k === "add"
    ? { k: "del", q: op.q, pane: op.pane, ids: op.s.map((s) => s.id) }
    : op.k === "set"
      ? { ...op, s: gone }
      : { k: "add", q: op.q, pane: op.pane, s: gone };

export function BoardShow({
  id,
  title,
  items,
  initial,
  share: firstShare,
  classes: firstClasses,
  onClose,
}: {
  id: string;
  title: string;
  items: BoardItem[];
  initial: BoardState;
  share: string | null;
  /** classes that find this board in their accounts */
  classes: string[];
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [state, setState] = useState(initial);
  const now = useRef(state);
  const [tool, setTool] = useState<BoardTool>("pen");
  const [color, setColor] = useState(COLORS[1]![0]);
  const [size, setSizeNow] = useState(lastSize);
  const setSize = (w: number) => {
    setSizeNow(w);
    try {
      localStorage.setItem(SIZE_KEY, String(w));
    } catch {
      // no storage: for this time only
    }
  };
  const [panel, setPanel] = useState<"timer" | "names" | null>(null);
  const [calc, setCalc] = useState(false);
  const [share, setShare] = useState(firstShare);
  const [classes, setClasses] = useState(firstClasses);
  const [asking, setAsking] = useState<
    "share" | "clear" | "graph" | "vartable" | "signtable" | "bar" | null
  >(null);
  const [rubber, setRubber] = useState<Rubber>(RUBBERS[0]![1]);
  const [extra, setExtra] = useState(false);
  const [prefs, setPrefs] = useState<BarPrefs>(readBarPrefs);
  const hands = { q: useRef<PaneHandle | null>(null), b: useRef<PaneHandle | null>(null) };
  /** strokes a dialog is open for */
  const [formula, setFormula] = useState<{ pane: Pane; s: BoardStroke[] } | null>(null);
  const [renaming, setRenaming] = useState<{ pane: Pane; s: BoardStroke[] } | null>(null);
  /** own letters by figure, kept on this device */
  const [own, setOwn] = useState<OwnNames>(readNames);
  const [keeping, setKeeping] = useState<BoardStroke[] | null>(null);
  const [figures, setFigures] = useState(false);
  const [names, setNames] = useState(true);
  /** "Dựng hình": what was tapped first */
  const [waiting, setWaiting] = useState<"point" | "line" | null>(null);
  const [making, setMaking] = useState("");
  const [full, setFull] = useState(false);
  const [saved, setSaved] = useState<"saved" | "saving" | "error">("saved");
  const [live, setLive] = useState<LiveStatus>("off");
  const [ratio, setRatio] = useState(() => {
    try {
      const r = Number(localStorage.getItem(RATIO_KEY));
      return r >= 0.15 && r <= 0.75 ? r : 0.42;
    } catch {
      return 0.42;
    }
  });
  const undo = useRef<Record<string, Step[]>>({});
  const redo = useRef<Record<string, Step[]>>({});
  const [, seeUndo] = useState(0);

  // ---- saving
  const timer = useRef<number | null>(null);
  const busy = useRef(false);
  const dirty = useRef(false);
  const flush = useCallback(async () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (busy.current || !dirty.current) return;
    busy.current = true;
    dirty.current = false;
    setSaved("saving");
    try {
      await saveBoardState({ data: { id, state: now.current } });
      setSaved(dirty.current ? "saving" : "saved");
    } catch {
      dirty.current = true;
      setSaved("error");
    }
    busy.current = false;
    if (dirty.current) timer.current = window.setTimeout(() => void flush(), 5000);
  }, [id]);
  const change = useCallback(
    (fn: (s: BoardState) => BoardState) => {
      const next = fn(now.current);
      if (next === now.current) return;
      now.current = next;
      setState(next);
      dirty.current = true;
      setSaved((s) => (s === "error" ? s : "saving"));
      timer.current ??= window.setTimeout(() => void flush(), SAVE_AFTER);
    },
    [flush],
  );
  useEffect(() => {
    const stay = (e: BeforeUnloadEvent) => {
      if (!dirty.current && !busy.current) return;
      void flush();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", stay);
    return () => {
      window.removeEventListener("beforeunload", stay);
      void flush();
    };
  }, [flush]);

  // ---- the students watching
  const line = useRef<{ signer: Signer; send: (m: LiveMessage) => void } | null>(null);
  useEffect(() => {
    if (!share) return;
    let stop = false;
    let close = () => undefined as void;
    void newSigner().then((signer) => {
      if (stop) return;
      const link = openLive(share, () => undefined, setLive);
      close = link.close;
      // one after another, so they arrive in the order they were made
      let queue = Promise.resolve();
      line.current = {
        signer,
        send: (m) => {
          queue = queue.then(async () => link.send(await signer.seal(m)));
        },
      };
      change((s) => ({ ...s, pub: signer.pub }));
      void flush();
    });
    return () => {
      stop = true;
      line.current?.send({ k: "end" });
      line.current = null;
      window.setTimeout(close, 400);
      setLive("off");
    };
  }, [share, change, flush]);
  const tell = (m: LiveMessage) => line.current?.send(m);

  // ---- writing
  const q = state.current;
  const index = items.findIndex((i) => i.id === q);
  const item = items[index];
  const pages = pagesOf(state, q);
  const page = Math.min(state.page ?? 1, pages);
  /** where this sheet's writing is kept */
  const sheet = pageKey(q, page);
  const ink = { q: state.ink[q]?.q, b: state.ink[sheet]?.b };
  const doOp = (op: BoardOp) => {
    change((s) => {
      const next = applyOp(s.ink, op);
      return next === s.ink ? s : { ...s, ink: next };
    });
    tell(op);
  };
  const write = (...ops: BoardOp[]) => {
    const done: Step = [];
    for (const op of ops) {
      const before = now.current.ink[op.q]?.[op.pane] ?? [];
      const gone =
        op.k === "add"
          ? []
          : before.filter((s) =>
              op.k === "del" ? op.ids.includes(s.id) : op.s.some((x) => x.id === s.id),
            );
      if (op.k === "add" ? !op.s.length : !gone.length) continue;
      done.push({ op, back: back(op, gone) });
      doOp(op);
    }
    if (!done.length) return;
    (undo.current[q] ??= []).push(done);
    redo.current[q] = [];
    seeUndo((n) => n + 1);
  };
  const step = (from: typeof undo, to: typeof undo, way: "back" | "op") => {
    const last = from.current[q]?.pop();
    if (!last) return;
    // the change may be on another sheet of this question: go and see it
    const { q: where, pane } = last[0]!.op;
    const on = Number(where.split("~")[1] ?? 1);
    if (pane === "b" && on !== page) turnPage(on);
    (to.current[q] ??= []).push(last);
    seeUndo((n) => n + 1);
    for (const x of way === "op" ? last : [...last].reverse()) doOp(x[way]);
  };
  const clear = () => {
    const ids = (ink.b ?? []).map((s) => s.id);
    if (ids.length) write({ k: "del", q: sheet, pane: "b", ids });
    else if (ink.q?.length) write({ k: "del", q, pane: "q", ids: ink.q.map((s) => s.id) });
  };
  const turnPage = (to: number) => {
    change((s) => ({ ...s, page: to }));
    tell({ k: "at", q, page: to, pages: pagesOf(now.current, q) });
  };
  /** a clean sheet after the last one */
  const addPage = () => {
    if (pages >= MAX_PAGES) return;
    change((s) => ({
      ...s,
      pages: { ...s.pages, [q]: pagesOf(s, q) + 1 },
      page: pagesOf(s, q) + 1,
    }));
    tell({ k: "at", q, page: pages + 1, pages: pages + 1 });
  };
  const dropPage = () => {
    change((s) => ({ ...s, pages: { ...s.pages, [q]: pages - 1 }, page: pages - 1 }));
    tell({ k: "at", q, page: pages - 1, pages: pages - 1 });
  };
  /** onto the part of the whiteboard on screen, chosen so it can be moved at once */
  const place = (made: BoardStroke[], at?: { x: number; y: number }) => {
    const b = boxOf(made);
    if (!b) return;
    const seen = hands.b.current?.seen() ?? { x: 0, y: 0, w: PANE_W.b, h: 400 };
    const x = at?.x ?? Math.max(20, seen.x + (seen.w - b.w) / 2);
    const y = at?.y ?? Math.max(30, seen.y + Math.max(30, (seen.h - b.h) / 2));
    const s = cloneStrokes(made, newId, Math.round(x - b.x), Math.round(y - b.y));
    write({ k: "add", q: sheet, pane: "b", s });
    setTool("select");
    window.setTimeout(() => hands.b.current?.pick(s.map((v) => v.id)), 30);
  };
  const drawGraph = (g: Parameters<typeof graphPieces>[0]) => {
    setAsking(null);
    const low = Math.max(
      0,
      ...(ink.b ?? []).map((s) => boxOf([s])).map((b) => (b ? b.y + b.h : 0)),
    );
    const r = graphPieces(g, 60, low ? low + 60 : 50, 420);
    if (typeof r === "string") return;
    const group = newId();
    place(
      [
        ...r.pieces.map((x) => ({ ...x, c: "#0f172a", w: x.t !== undefined ? 20 : 2.5 })),
        ...r.curve.map((x) => ({ ...x, c: color === "#0f172a" ? "#1d4ed8" : color, w: 4 })),
      ].map((x): BoardStroke => ({ ...x, id: newId(), g: group })),
    );
  };
  const pdf = async () => {
    setMaking("Đang tạo file PDF…");
    try {
      const { saveBoardPdf } = await import("./board-pdf");
      await saveBoardPdf(title, items, now.current, setMaking);
      setMaking("");
    } catch {
      setMaking("Không tạo được file PDF, hãy thử lại");
      window.setTimeout(() => setMaking(""), 4000);
    }
  };
  const go = (to: string) => {
    if (to === now.current.current) return;
    change((s) => ({ ...s, current: to, page: 1 }));
    tell({ k: "at", q: to, page: 1, pages: pagesOf(now.current, to) });
  };
  const turn = (by: number) => {
    const list = [...items.map((i) => i.id), SCRATCH];
    if (!items.length) {
      const to = page + by;
      if (to >= 1 && to <= pages) turnPage(to);
      return;
    }
    const next = list[list.indexOf(now.current.current) + by];
    if (next) go(next);
  };
  const shown = state.shown.includes(q);
  const show = () => {
    if (!item || !hasKey(item)) return;
    change((s) => ({ ...s, shown: shown ? s.shown.filter((x) => x !== q) : [...s.shown, q] }));
    tell({ k: "show", q, on: !shown, item: forStudent(item, !shown) });
  };
  const scrollBoard = (by: number) => {
    const el = root.current?.querySelector<HTMLElement>(".board-write .board-pane");
    el?.scrollBy({ top: by * el.clientHeight * 0.6, behavior: "smooth" });
  };

  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const leave = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    void flush();
    onClose();
  };
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const t = e.target as HTMLElement;
    if (
      asking ||
      formula ||
      keeping ||
      renaming ||
      t.closest?.("input,textarea,select,[role=dialog]")
    )
      return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === "z" && !e.shiftKey) step(undo, redo, "back");
      else if (k === "y" || (k === "z" && e.shiftKey)) step(redo, undo, "op");
      else return;
      return e.preventDefault();
    }
    if (e.altKey) return;
    const act: Record<string, () => void> = {
      arrowleft: () => turn(-1),
      pageup: () => turn(-1),
      arrowright: () => turn(1),
      pagedown: () => turn(1),
      arrowup: () => scrollBoard(-1),
      arrowdown: () => scrollBoard(1),
      d: () => setTool("pen"),
      h: () => setTool("mark"),
      k: () => setTool("fig:line"),
      s: () => setTool("select"),
      t: () => setTool("text"),
      n: addPage,
      e: () => setTool("erase"),
      l: () => setTool("laser"),
      g: () => setTool("geo:pt"),
      m: () => setCalc((c) => !c),
      v: () => setTool(null),
      a: show,
    };
    if (!act[k]) return;
    e.preventDefault();
    act[k]();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const button = (
    label: string,
    icon: ReactNode,
    act: () => void,
    o: { on?: boolean; key?: string; off?: boolean; text?: string } = {},
  ) => (
    <button
      type="button"
      aria-label={label}
      title={o.key ? `${label} (phím ${o.key})` : label}
      aria-pressed={o.on}
      disabled={o.off}
      onClick={act}
    >
      {icon}
      {o.text}
    </button>
  );
  const pick = (t: BoardTool, label: string, icon: ReactNode, key: string) =>
    button(label, icon, () => setTool(tool === t ? null : t), { on: tool === t, key });
  const fig = tool?.startsWith("fig:") ? (tool.slice(4) as FigureKind) : null;
  const tall = extra && !!fig && ["tetra", "pyramid", "pyrq", "pyrt"].includes(fig);
  /** with the foot of the height there is one letter more, so its names are kept apart */
  const figKey = fig && (tall ? `${fig}+` : fig);
  const usual = fig && names ? usualNames(fig, tall) : [];
  const labels = figKey ? own[figKey] : undefined;
  const nameFig = (l: string[] | null) => {
    if (!figKey) return;
    const { [figKey]: _was, ...rest } = own;
    void _was;
    const next = l ? { ...rest, [figKey]: l } : rest;
    setOwn(next);
    saveNames(next);
  };
  const where = (p: Pane) => (p === "b" ? sheet : q);
  const pane = (p: Pane) => ({
    width: PANE_W[p],
    strokes: ink[p] ?? [],
    tool,
    color,
    size,
    names,
    extra,
    rubber,
    pressure: prefs.pressure,
    handle: hands[p],
    onSwap: (ids: string[], s: BoardStroke[]) =>
      write({ k: "del", q: where(p), pane: p, ids }, { k: "add", q: where(p), pane: p, s }),
    onFormula: (s: BoardStroke[]) => setFormula({ pane: p, s }),
    onKeep: setKeeping,
    onRename: (s: BoardStroke[]) => setRenaming({ pane: p, s }),
    labels,
    // chosen at once: its corners can be pulled, it can be kept
    onDrawn: (ids: string[]) => {
      setTool("select");
      window.setTimeout(() => hands[p].current?.pick(ids), 30);
    },
    onWaiting: setWaiting,
    onAdd: (s: BoardStroke[]) => write({ k: "add", q: where(p), pane: p, s }),
    onErase: (ids: string[]) => write({ k: "del", q: where(p), pane: p, ids }),
    onSet: (s: BoardStroke[]) => write({ k: "set", q: where(p), pane: p, s }),
  });
  const geo = tool?.startsWith("geo:") ? (tool.slice(4) as GeoTool) : null;
  const has = (k: BarPrefs["hide"][number]) => !prefs.hide.includes(k);
  const scratch = q === SCRATCH;
  const written = new Set(
    Object.entries(state.ink)
      .filter(([, i]) => i.q?.length || i.b?.length)
      .map(([k]) => k.split("~")[0]),
  );
  const emptyLast = !ink.b?.length && pages > 1 && page === pages;

  return (
    <div ref={root} className="board-show" data-bar={prefs.at}>
      <header>
        {button("Thoát", <LogOut />, leave)}
        <b className="name">{title}</b>
        <nav aria-label="Các câu">
          {items.map((i) => (
            <button
              key={i.id}
              type="button"
              aria-current={i.id === q || undefined}
              data-written={written.has(i.id) || undefined}
              title={i.wrong !== null ? `${i.label}: ${i.wrong}% làm sai` : i.label}
              ref={(el) => {
                if (el && i.id === q) el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
              }}
              onClick={() => go(i.id)}
            >
              {i.label.replace(/^Câu\s+/i, "")}
            </button>
          ))}
          {items.length > 0 && (
            <button type="button" aria-current={scratch || undefined} onClick={() => go(SCRATCH)}>
              Nháp
            </button>
          )}
        </nav>
        <span className="saved" role="status" data-state={saved}>
          {saved === "saved"
            ? "Đã lưu"
            : saved === "saving"
              ? "Đang lưu…"
              : "Chưa lưu được, đang thử lại"}
        </span>
        <button
          type="button"
          className="live"
          data-on={share && live === "on" ? true : undefined}
          onClick={() => setAsking("share")}
        >
          <Radio />
          {share ? "Học sinh đang xem được" : "Cho học sinh xem"}
        </button>
        {button("Tải PDF", <FileDown />, () => void pdf(), { off: !!making })}
        {button(full ? "Thu nhỏ" : "Toàn màn hình", full ? <Minimize /> : <Maximize />, () => {
          if (full) void document.exitFullscreen().catch(() => undefined);
          else void document.documentElement.requestFullscreen?.().catch(() => undefined);
        })}
      </header>
      <main>
        {!scratch && item && (
          <>
            <div className="board-read" style={{ width: `${ratio * 100}%` }}>
              <InkPane key={`q-${q}`} {...pane("q")} label="Đề bài">
                <BoardQuestion item={item} shown={shown} />
              </InkPane>
            </div>
            <div
              className="board-split"
              role="separator"
              aria-label="Kéo để đổi độ rộng phần đề"
              aria-orientation="vertical"
              title="Kéo để phóng to phần đề hoặc phần bảng"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                e.preventDefault();
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const r = e.currentTarget.parentElement!.getBoundingClientRect();
                setRatio(Math.min(0.75, Math.max(0.15, (e.clientX - r.left) / r.width)));
              }}
              onPointerUp={() => {
                try {
                  localStorage.setItem(RATIO_KEY, String(ratio));
                } catch {
                  // private window: only this time
                }
              }}
            />
          </>
        )}
        <div className="board-write">
          <InkPane key={`b-${sheet}`} {...pane("b")} paper={state.paper} label="Bảng viết" grow />
          <div className="board-pages" role="group" aria-label="Trang của bảng">
            <button
              type="button"
              aria-label="Trang trước"
              disabled={page <= 1}
              onClick={() => turnPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            <span>
              Trang {page}/{pages}
            </span>
            <button
              type="button"
              aria-label="Trang sau"
              disabled={page >= pages}
              onClick={() => turnPage(page + 1)}
            >
              <ChevronRight />
            </button>
            <button
              type="button"
              title="Thêm trang viết (phím N)"
              disabled={pages >= MAX_PAGES}
              onClick={addPage}
            >
              <Plus />
              Thêm trang
            </button>
          </div>
          <div className="board-scroll">
            {button("Cuộn bảng lên", <ArrowUp />, () => scrollBoard(-1), { key: "↑" })}
            {button("Cuộn bảng xuống", <ArrowDown />, () => scrollBoard(1), { key: "↓" })}
          </div>
        </div>
        <div className="slide-presenter-panels board-panels">
          {panel === "timer" && <Countdown onClose={() => setPanel(null)} />}
          {panel === "names" && <NameCaller onClose={() => setPanel(null)} />}
        </div>
      </main>
      {tool === "erase" && (
        <div className="board-strip" role="group" aria-label="Kiểu tẩy">
          {RUBBERS.map(([label, r]) => (
            <button
              key={label}
              type="button"
              aria-pressed={r.whole === rubber.whole && r.r === rubber.r}
              onClick={() => setRubber(r)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {fig && usual.length > 0 && (
        <div className="board-strip" role="group" aria-label="Tên đỉnh của hình">
          <span>{FIGURES.find((f) => f[0] === fig)![1]}, tên đỉnh:</span>
          {usual.map((u, i) => (
            <input
              key={`${figKey}-${i}`}
              aria-label={`Tên thay cho ${u}`}
              maxLength={6}
              autoCapitalize="characters"
              value={labels?.[i] ?? u}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const l = usual.map((v, k) => labels?.[k] ?? v);
                l[i] = cornerName(e.target.value);
                nameFig(l);
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          ))}
          {labels && (
            <button type="button" onClick={() => nameFig(null)}>
              Về tên gốc
            </button>
          )}
          <span>
            {twice(usual.map((u, i) => labels?.[i] ?? u))
              ? "Đang có hai đỉnh cùng tên."
              : "Rồi chạm hoặc kéo trên bảng để vẽ."}
          </span>
        </div>
      )}
      {geo && (
        <div className="board-strip" role="group" aria-label="Dựng hình">
          {GEO_TOOLS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={geo === k}
              onClick={() => setTool(`geo:${k}`)}
            >
              {label}
            </button>
          ))}
          <span data-now={waiting || undefined}>
            {waiting ? nextTap(geo, waiting) : GEO_TOOLS.find((t) => t[0] === geo)![2]}.
          </span>
        </div>
      )}
      <footer>
        {items.length > 0 &&
          button("Câu trước", <ArrowLeft />, () => turn(-1), { key: "←", off: index === 0 })}
        {items.length > 0 && <i />}
        {pick("pen", "Bút viết", <Pen />, "D")}
        {COLORS.map(([c, name]) => (
          <button
            key={c}
            type="button"
            aria-label={`Mực ${name}`}
            aria-pressed={color === c}
            className="ink"
            onClick={() => {
              setColor(c);
              if (!tool || ["mark", "erase", "laser"].includes(tool)) setTool("pen");
            }}
          >
            <b style={{ background: c }} />
          </button>
        ))}
        {has("size") &&
          SIZES.map(([w, name]) => (
            <button
              key={w}
              type="button"
              aria-label={name}
              title={name}
              aria-pressed={size === w}
              className="ink"
              onClick={() => setSize(w)}
            >
              <b style={{ width: 2 + w * 3, height: 2 + w * 3, background: "currentColor" }} />
            </button>
          ))}
        {button("Hình vẽ sẵn", <Shapes />, () => setFigures(!figures), {
          on: figures || !!tool?.startsWith("fig:"),
          text: "Hình",
        })}
        {has("geo") &&
          button(
            "Dựng hình: điểm, đường, trung điểm, song song, vuông góc",
            <Compass />,
            () => setTool(geo ? null : "geo:pt"),
            { on: !!geo, key: "G", text: "Dựng" },
          )}
        {has("text") && pick("text", "Gõ chữ, tên điểm", <Type />, "T")}
        {pick(
          "select",
          "Chọn: khoanh quanh hoặc kéo khung, rồi di chuyển, phóng to, xoay",
          <MousePointer2 />,
          "S",
        )}
        {has("mark") && pick("mark", "Bút tô", <Highlighter />, "H")}
        {pick("erase", "Tẩy", <Eraser />, "E")}
        {has("laser") && pick("laser", "Bút laser", <CircleDot />, "L")}
        <i />
        {button("Hoàn tác", <Undo2 />, () => step(undo, redo, "back"), {
          key: "Ctrl+Z",
          off: !undo.current[q]?.length,
        })}
        {button("Làm lại", <Redo2 />, () => step(redo, undo, "op"), {
          key: "Ctrl+Y",
          off: !redo.current[q]?.length,
        })}
        {has("clear") &&
          button("Xóa trang này", <Trash2 />, () => (emptyLast ? dropPage() : setAsking("clear")), {
            off: !ink.b?.length && !ink.q?.length && !emptyLast,
          })}
        <i />
        {has("paper") &&
          button("Đổi nền bảng: trắng, ô li, xanh", <Grid3x3 />, () => {
            const paper = PAPERS[(PAPERS.indexOf(now.current.paper) + 1) % PAPERS.length]!;
            change((s) => ({ ...s, paper }));
            tell({ k: "paper", paper });
          })}
        {has("timer") &&
          button("Đếm ngược", <Timer />, () => setPanel(panel === "timer" ? null : "timer"), {
            on: panel === "timer",
          })}
        {has("names") &&
          button(
            "Gọi tên ngẫu nhiên",
            <Dices />,
            () => setPanel(panel === "names" ? null : "names"),
            {
              on: panel === "names",
            },
          )}
        {has("calc") &&
          button("Máy tính", <CalculatorIcon />, () => setCalc(!calc), { on: calc, key: "M" })}
        {button("Sắp xếp thanh công cụ", <Settings2 />, () => setAsking("bar"))}
        {item &&
          hasKey(item) &&
          button(shown ? "Ẩn đáp án" : "Hiện đáp án", shown ? <EyeOff /> : <Eye />, show, {
            key: "A",
            text: shown ? "Ẩn đáp án" : "Hiện đáp án",
          })}
        {items.length > 0 && <i />}
        {items.length > 0 &&
          button("Câu sau", <ArrowRight />, () => turn(1), { key: "→", off: scratch })}
      </footer>
      {calc && (
        <Suspense fallback={null}>
          <Calculator onClose={() => setCalc(false)} />
        </Suspense>
      )}
      {asking === "clear" && (
        <div className="board-ask" role="alertdialog" aria-label="Xóa trang này?">
          <p>Xóa hết nét viết của trang này? Bấm Hoàn tác để lấy lại.</p>
          <button type="button" onClick={() => setAsking(null)}>
            Hủy
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              setAsking(null);
              clear();
            }}
          >
            Xóa
          </button>
        </div>
      )}
      {asking === "share" && (
        <ShareDialog
          id={id}
          classes={classes}
          onClasses={setClasses}
          share={share}
          status={live}
          onChange={setShare}
          onClose={() => setAsking(null)}
        />
      )}
      {asking === "bar" && (
        <BarSettings
          prefs={prefs}
          onChange={(p) => {
            setPrefs(p);
            saveBarPrefs(p);
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {(asking === "vartable" || asking === "signtable") && (
        <Suspense fallback={null}>
          <TableDialog
            kind={asking}
            onClose={() => setAsking(null)}
            onDraw={async (t, blank) => {
              setAsking(null);
              const { measureFormula } = await import("./Formulas");
              const wide = Math.min(PANE_W.b - 60, 190 + 130 * t.xs.length);
              place(await tableStrokes(blank ? emptied(t) : t, 0, 0, wide, measureFormula, newId));
            }}
          />
        </Suspense>
      )}
      {formula && (
        <Suspense fallback={null}>
          <FormulaDialog
            strokes={formula.s}
            onClose={() => setFormula(null)}
            onDone={(made) => {
              const [p, ids] = [formula.pane, formula.s.map((s) => s.id)];
              setFormula(null);
              write(
                { k: "del", q: where(p), pane: p, ids },
                { k: "add", q: where(p), pane: p, s: made },
              );
            }}
          />
        </Suspense>
      )}
      {renaming && (
        <RenameDialog
          strokes={renaming.s}
          onClose={() => setRenaming(null)}
          onDone={(changed, gone) => {
            const p = renaming.pane;
            setRenaming(null);
            const s = settle(
              ink[p] ?? [],
              changed.map((x) => (x.o ? refit(x, x.o) : x)),
            );
            write(
              { k: "set", q: where(p), pane: p, s },
              { k: "del", q: where(p), pane: p, ids: gone },
            );
          }}
        />
      )}
      {keeping && <KeepDialog strokes={keeping} onClose={() => setKeeping(null)} />}
      {asking === "graph" && <GraphAskDialog onClose={() => setAsking(null)} onDraw={drawGraph} />}
      {figures && (
        <FigureMenu
          current={tool?.startsWith("fig:") ? (tool.slice(4) as FigureKind) : null}
          names={names}
          extra={extra}
          onExtra={setExtra}
          onTable={(kind) => {
            setFigures(false);
            setAsking(kind);
          }}
          onKept={(k: Kept) => {
            setFigures(false);
            place(k.s);
          }}
          onNames={setNames}
          onPick={(k) => {
            setTool(`fig:${k}`);
            setFigures(false);
          }}
          onGraph={() => {
            setFigures(false);
            setAsking("graph");
          }}
        />
      )}
      {making && (
        <p className="board-making" role="status">
          {making}
        </p>
      )}
    </div>
  );
}
