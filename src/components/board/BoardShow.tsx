// The teacher's screen for "Sửa bài trực tuyến": the question on the left, the whiteboard on the
// right, saved by itself and sent to the students watching.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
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
  Minus,
  Pen,
  Radio,
  Redo2,
  Timer,
  Trash2,
  Undo2,
  Zap,
} from "lucide-react";
import {
  PANE_W,
  PAPERS,
  SCRATCH,
  applyOp,
  forStudent,
  hasKey,
  type BoardItem,
  type BoardOp,
  type BoardState,
  type BoardStroke,
  type Pane,
} from "@/lib/board/board";
import { saveBoardState } from "@/lib/board/board.functions";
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
import { BoardSheets } from "./BoardSheets";
import { InkPane, type BoardTool } from "./InkPane";
import { ShareDialog } from "./ShareDialog";
import "../slides/slides.css";
import "./board.css";

const COLORS: [string, string][] = [
  ["#0f172a", "đen"],
  ["#1d4ed8", "xanh"],
  ["#dc2626", "đỏ"],
  ["#15803d", "lục"],
];
const SIZES: [number, string][] = [
  [2.5, "Nét mảnh"],
  [4, "Nét vừa"],
  [7, "Nét đậm"],
];
const SAVE_AFTER = 2500;
const RATIO_KEY = "lophoc.sua-bai.cot";
const back = (op: BoardOp, gone: BoardStroke[]): BoardOp =>
  op.k === "add"
    ? { k: "del", q: op.q, pane: op.pane, ids: op.s.map((s) => s.id) }
    : { k: "add", q: op.q, pane: op.pane, s: gone };

export function BoardShow({
  id,
  title,
  items,
  initial,
  share: firstShare,
  onClose,
}: {
  id: string;
  title: string;
  items: BoardItem[];
  initial: BoardState;
  share: string | null;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [state, setState] = useState(initial);
  const now = useRef(state);
  const [tool, setTool] = useState<BoardTool>("pen");
  const [color, setColor] = useState(COLORS[1]![0]);
  const [size, setSize] = useState(4);
  const [panel, setPanel] = useState<"timer" | "names" | null>(null);
  const [share, setShare] = useState(firstShare);
  const [asking, setAsking] = useState<"share" | "clear" | null>(null);
  const [printing, setPrinting] = useState(false);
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
  const undo = useRef<Record<string, { op: BoardOp; back: BoardOp }[]>>({});
  const redo = useRef<Record<string, { op: BoardOp; back: BoardOp }[]>>({});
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
  const ink = state.ink[q] ?? {};
  const doOp = (op: BoardOp) => {
    change((s) => {
      const next = applyOp(s.ink, op);
      return next === s.ink ? s : { ...s, ink: next };
    });
    tell(op);
  };
  const write = (op: BoardOp) => {
    const before = now.current.ink[op.q]?.[op.pane] ?? [];
    const gone = op.k === "del" ? before.filter((s) => op.ids.includes(s.id)) : [];
    if (op.k === "del" && !gone.length) return;
    (undo.current[op.q] ??= []).push({ op, back: back(op, gone) });
    redo.current[op.q] = [];
    seeUndo((n) => n + 1);
    doOp(op);
  };
  const step = (from: typeof undo, to: typeof undo, way: "back" | "op") => {
    const last = from.current[q]?.pop();
    if (!last) return;
    (to.current[q] ??= []).push(last);
    seeUndo((n) => n + 1);
    doOp(last[way]);
  };
  const clear = () => {
    for (const pane of ["b", "q"] as Pane[]) {
      const ids = (now.current.ink[q]?.[pane] ?? []).map((s) => s.id);
      if (ids.length) write({ k: "del", q, pane, ids });
    }
  };
  const go = (to: string) => {
    if (to === now.current.current) return;
    change((s) => ({ ...s, current: to }));
    tell({ k: "at", q: to });
  };
  const turn = (by: number) => {
    const list = [...items.map((i) => i.id), SCRATCH];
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
    if (asking || printing || t.closest?.("input,textarea,select,[role=dialog]")) return;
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
      k: () => setTool("line"),
      e: () => setTool("erase"),
      l: () => setTool("laser"),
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
  const pane = (p: Pane) => ({
    width: PANE_W[p],
    strokes: ink[p] ?? [],
    tool,
    color,
    size,
    onAdd: (s: BoardStroke) => write({ k: "add", q, pane: p, s: [s] }),
    onErase: (ids: string[]) => write({ k: "del", q, pane: p, ids }),
  });
  const scratch = q === SCRATCH;

  return (
    <div ref={root} className="board-show">
      <header>
        {button("Thoát", <LogOut />, leave)}
        <b className="name">{title}</b>
        <nav aria-label="Các câu">
          {items.map((i) => (
            <button
              key={i.id}
              type="button"
              aria-current={i.id === q || undefined}
              data-written={
                !!(state.ink[i.id]?.b?.length || state.ink[i.id]?.q?.length) || undefined
              }
              title={i.wrong !== null ? `${i.label}: ${i.wrong}% làm sai` : i.label}
              ref={(el) => {
                if (el && i.id === q) el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
              }}
              onClick={() => go(i.id)}
            >
              {i.label.replace(/^Câu\s+/i, "")}
            </button>
          ))}
          <button type="button" aria-current={scratch || undefined} onClick={() => go(SCRATCH)}>
            Nháp
          </button>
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
        {button("Tải PDF", <FileDown />, () => setPrinting(true))}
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
          <InkPane key={`b-${q}`} {...pane("b")} paper={state.paper} label="Bảng viết" grow />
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
      <footer>
        {button("Câu trước", <ArrowLeft />, () => turn(-1), { key: "←", off: index === 0 })}
        <i />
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
              if (tool !== "line") setTool("pen");
            }}
          >
            <b style={{ background: c }} />
          </button>
        ))}
        {SIZES.map(([w, name]) => (
          <button
            key={w}
            type="button"
            aria-label={name}
            title={name}
            aria-pressed={size === w}
            className="ink"
            onClick={() => setSize(w)}
          >
            <b style={{ width: w * 2.2, height: w * 2.2, background: "currentColor" }} />
          </button>
        ))}
        {pick("line", "Kẻ đường thẳng", <Minus />, "K")}
        {pick("mark", "Bút tô", <Highlighter />, "H")}
        {pick("erase", "Tẩy", <Eraser />, "E")}
        {pick("laser", "Bút laser", <Zap />, "L")}
        <i />
        {button("Hoàn tác", <Undo2 />, () => step(undo, redo, "back"), {
          key: "Ctrl+Z",
          off: !undo.current[q]?.length,
        })}
        {button("Làm lại", <Redo2 />, () => step(redo, undo, "op"), {
          key: "Ctrl+Y",
          off: !redo.current[q]?.length,
        })}
        {button("Xóa bảng câu này", <Trash2 />, () => setAsking("clear"), {
          off: !ink.b?.length && !ink.q?.length,
        })}
        <i />
        {button("Đổi nền bảng: trắng, ô li, xanh", <Grid3x3 />, () => {
          const paper = PAPERS[(PAPERS.indexOf(now.current.paper) + 1) % PAPERS.length]!;
          change((s) => ({ ...s, paper }));
          tell({ k: "paper", paper });
        })}
        {button("Đếm ngược", <Timer />, () => setPanel(panel === "timer" ? null : "timer"), {
          on: panel === "timer",
        })}
        {button(
          "Gọi tên ngẫu nhiên",
          <Dices />,
          () => setPanel(panel === "names" ? null : "names"),
          {
            on: panel === "names",
          },
        )}
        {item &&
          hasKey(item) &&
          button(shown ? "Ẩn đáp án" : "Hiện đáp án", shown ? <EyeOff /> : <Eye />, show, {
            key: "A",
            text: shown ? "Ẩn đáp án" : "Hiện đáp án",
          })}
        <i />
        {button("Câu sau", <ArrowRight />, () => turn(1), { key: "→", off: scratch })}
      </footer>
      {asking === "clear" && (
        <div className="board-ask" role="alertdialog" aria-label="Xóa bảng câu này?">
          <p>Xóa hết nét viết của câu này? Bấm Hoàn tác để lấy lại.</p>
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
          share={share}
          status={live}
          onChange={setShare}
          onClose={() => setAsking(null)}
        />
      )}
      {printing && (
        <BoardSheets title={title} items={items} state={state} onDone={() => setPrinting(false)} />
      )}
    </div>
  );
}
