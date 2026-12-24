// Slide show like PowerPoint's: the whole screen, from the first slide (F5) or from the slide
// being edited (Shift+F5). Enter / → / Space / click show the next step, ← / Backspace go back,
// a slide number then Enter jumps there, Home / End go to the first / last slide, Esc ends.
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, X } from "lucide-react";
import { showTimeline } from "@/lib/slides/animation";
import { allSlides } from "@/lib/slides/model";
import type { SlideContent } from "@/lib/slides/types";
import { NameCaller } from "./NameCaller";
import { SlideCanvas } from "./SlideCanvas";
import {
  BOARD,
  Countdown,
  InkLayer,
  ToolButtons,
  useInk,
  type Panel,
  type Tool,
} from "./PresenterTools";
import { FullscreenAsk, PhonePanel, VotePanel } from "./PresenterLink";
import type { Letter } from "@/lib/slides/cards";
import type { Stroke } from "@/lib/slides/ink";
import {
  linkPhone,
  linkWindows,
  newShowKey,
  slideName,
  type LinkStatus,
  type ShowCommand,
  type ShowLink,
  type ShowState,
} from "@/lib/slides/show-link";

const Calculator = lazy(() =>
  import("../calc/Calculator").then((m) => ({ default: m.Calculator })),
);

/**
 * Asks the browser for full screen. Browsers only allow it straight from a click or key press,
 * so call this in the handler that opens the show, before any await.
 */
export function enterFullscreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen)
    el.requestFullscreen({ navigationUI: "hide" }).catch(() => {
      /* the show still fills the window */
    });
}

/** What the show leaves behind, for "Kết thúc tiết". */
export interface ShowResult {
  ink: Record<string, Stroke[]>;
  /** the slide on screen at the end */
  slideId: string;
  /** its number, and how many there are */
  n: number;
  total: number;
  minutes: number;
}

export function Presenter({
  content,
  startSlideId,
  onClose,
  windowId,
}: {
  content: SlideContent;
  /** the slide to start from (its first step); the first slide when absent */
  startSlideId?: string | undefined;
  onClose: (r: ShowResult) => void;
  /** this is the projector's window: the teacher's screen steers it over this channel */
  windowId?: string | undefined;
}) {
  const timeline = useMemo(() => showTimeline(content), [content]);
  const slides = useMemo(() => allSlides(content), [content]);
  const [at, setAt] = useState(() =>
    Math.max(0, startSlideId ? timeline.findIndex((t) => t.slideId === startSlideId) : 0),
  );
  const [typed, setTyped] = useState("");
  const [bar, setBar] = useState(true);
  const [grid, setGrid] = useState(false);
  const [tool, setTool] = useState<Tool>(null);
  const [color, setColor] = useState("#dc2626");
  const [board, setBoard] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  // the clock goes on running under the name picker
  const [clock, setClock] = useState(false);
  const [moved, setMoved] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [vote, setVote] = useState<Record<number, Letter> | null>(null);
  const [voteSize, setVoteSize] = useState(0);
  const [timerOrder, setTimerOrder] = useState<{ seconds: number; n: number } | null>(null);
  const [timerEnd, setTimerEnd] = useState<number | null>(null);
  const [callOrder, setCallOrder] = useState(0);
  const [spot, setSpot] = useState<[number, number] | null>(null);
  const [phoneKey, setPhoneKey] = useState<string | null>(null);
  const [phone, setPhone] = useState<LinkStatus>("connecting");
  const [phoneHere, setPhoneHere] = useState(false);
  const links = useRef<{ window?: ShowLink | undefined; phone?: ShowLink | undefined }>({});
  const { ink, change, put } = useInk((key, strokes) =>
    links.current.window?.send({ kind: "ink", key, strokes }),
  );
  const hide = useRef<number | undefined>(undefined);
  const last = timeline.length - 1;
  const state = timeline[Math.min(at, last)];
  const slide = state ? slides[state.slideIndex] : undefined;

  const began = useRef(Date.now());
  const result = useRef<() => ShowResult>(() => ({
    ink: {},
    slideId: "",
    n: 1,
    total: 1,
    minutes: 0,
  }));
  result.current = () => ({
    ink,
    slideId: slide?.id ?? "",
    n: (state?.slideIndex ?? 0) + 1,
    total: slides.length,
    minutes: (Date.now() - began.current) / 60_000,
  });
  const finished = useRef(false);
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    for (const l of [links.current.window, links.current.phone]) l?.send({ kind: "ended" });
    onClose(result.current());
  }, [onClose]);
  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    finish();
  }, [finish]);
  const inkKey = board ? BOARD : (slide?.id ?? "");
  const undoInk = useCallback(() => change(inkKey, (s) => s.slice(0, -1)), [change, inkKey]);
  const [calc, setCalc] = useState(false);
  const openPanel = (p: Panel) => {
    if (p === "timer") setClock(true);
    else if (p === null && panel === "timer") setClock(false);
    if (p === "vote") setVote((v) => v ?? {});
    if (p === "phone") setPhoneKey((k) => k ?? newShowKey());
    setPanel(p);
  };
  const goSlide = useCallback(
    (n: number) => {
      const i = timeline.findIndex((t) => t.slideIndex === n);
      if (i >= 0) setAt(i);
    },
    [timeline],
  );

  // Esc in full screen only leaves full screen: the show ends with it
  useEffect(() => {
    // the projector's window stays when it leaves full screen (it may have to be moved over)
    if (windowId) return;
    const onChange = () => {
      if (!document.fullscreenElement) finish();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [finish, windowId]);

  // ---------- steered from the teacher's screen or phone ----------
  const run = useRef<(c: ShowCommand) => void>(() => {});
  run.current = (c) => {
    if (c.do === "next") setAt((a) => Math.min(last, a + 1));
    else if (c.do === "prev") setAt((a) => Math.max(0, a - 1));
    else if (c.do === "go") goSlide(c.slide);
    else if (c.do === "board") setBoard(c.on);
    else if (c.do === "timer") {
      setClock(true);
      setTimerOrder((o) => ({ seconds: c.seconds, n: (o?.n ?? 0) + 1 }));
    } else if (c.do === "timer-off") setClock(false);
    else if (c.do === "names") setPanel(c.on ? "names" : null);
    else if (c.do === "call") {
      setPanel("names");
      setCallOrder((n) => n + 1);
    } else if (c.do === "vote") {
      setVote(c.on ? (vote ?? {}) : null);
      setPanel(c.on ? "vote" : null);
    } else if (c.do === "cards") setVote((v) => (v ? { ...v, ...c.answers } : v));
    else if (c.do === "ink") put(c.key, c.strokes);
    else if (c.do === "laser") setSpot(c.at);
    else if (c.do === "end") close();
  };
  const shown: ShowState = {
    slide: state?.slideIndex ?? 0,
    count: slides.length,
    at,
    last,
    step: state?.step ?? 0,
    title: slideName(slide),
    next: slideName(slides[(state?.slideIndex ?? 0) + 1]),
    notes: slide?.notes ?? "",
    board,
    timerEnd,
    names: panel === "names",
    vote: vote ? { cards: voteSize, seen: Object.keys(vote).map(Number) } : null,
  };
  const shownNow = useRef(shown);
  shownNow.current = shown;
  const shownText = JSON.stringify(shown);
  useEffect(() => {
    const m = { kind: "state", state: shownNow.current } as const;
    links.current.window?.send(m);
    links.current.phone?.send(m);
  }, [shownText]);
  useEffect(() => {
    if (!windowId) return;
    const link = linkWindows(windowId, (m) => {
      if (m.kind !== "command") return;
      if (m.command.do === "hello") link.send({ kind: "state", state: shownNow.current });
      else run.current(m.command);
    });
    links.current.window = link;
    link.send({ kind: "state", state: shownNow.current });
    return () => {
      links.current.window = undefined;
      link.close();
    };
  }, [windowId]);
  useEffect(() => {
    if (!phoneKey) return;
    const link = linkPhone(
      phoneKey,
      (m) => {
        if (m?.kind !== "command") return;
        setPhoneHere(true);
        if (m.command.do === "hello") link.send({ kind: "state", state: shownNow.current });
        else run.current(m.command);
      },
      setPhone,
    );
    links.current.phone = link;
    return () => {
      links.current.phone = undefined;
      link.close();
    };
  }, [phoneKey]);
  // once the phone is in, the QR code has done its work
  useEffect(() => {
    if (phoneHere) setPanel((p) => (p === "phone" ? null : p));
  }, [phoneHere]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (grid) {
        if (e.key === "Escape") setGrid(false);
        return;
      }
      const k = e.key;
      // typing in one of the panels
      if ((e.target as HTMLElement | null)?.closest?.("input,select")) return;
      const letter = e.ctrlKey || e.metaKey || e.altKey ? "" : k.toLowerCase();
      const pick = ({ d: "pen", h: "mark", e: "erase", l: "laser" } as const)[letter];
      if (pick) return setTool((t) => (t === pick ? null : pick));
      if (letter === "w") return setBoard((b) => !b);
      if (letter === "t") {
        setClock(true);
        return setPanel("timer");
      }
      if (letter === "m") return setCalc((c) => !c);
      if (letter === "r") return setPanel("names");
      if (letter === "q") {
        setVote((v) => v ?? {});
        return setPanel("vote");
      }
      if (k.toLowerCase() === "z") return undoInk();
      if (k === "Escape" && (tool || board)) {
        setTool(null);
        setBoard(false);
        return;
      }
      // Enter and space press a panel's button; every other key still moves the lesson
      if (
        (k === "Enter" || k === " ") &&
        (e.target as HTMLElement | null)?.closest?.(".slide-presenter-panel")
      )
        return;
      // with the name picker open the digits change how it picks (NameCaller reads them)
      if (panel === "names" && /^[1-9]$/.test(k)) return;
      if (/^[0-9]$/.test(k)) {
        setTyped((t) => (t + k).slice(-4));
        return;
      }
      if (k === "Enter" && typed) {
        goSlide(Number(typed) - 1);
        setTyped("");
        e.preventDefault();
        return;
      }
      setTyped("");
      if (["Enter", "ArrowRight", "ArrowDown", " ", "PageDown", "n", "N"].includes(k)) {
        setAt((a) => Math.min(last, a + 1));
        e.preventDefault();
      } else if (["ArrowLeft", "ArrowUp", "Backspace", "PageUp", "p", "P"].includes(k)) {
        setAt((a) => Math.max(0, a - 1));
        e.preventDefault();
      } else if (k === "Home") setAt(0);
      else if (k === "End") goSlide(slides.length - 1);
      else if (k === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [grid, typed, last, slides.length, goSlide, close, tool, board, undoInk, panel]);

  // the small bar shows on mouse movement and hides again
  const wake = () => {
    setBar(true);
    window.clearTimeout(hide.current);
    hide.current = window.setTimeout(() => setBar(false), 2500);
  };
  useEffect(() => {
    hide.current = window.setTimeout(() => setBar(false), 2500);
    return () => window.clearTimeout(hide.current);
  }, []);

  if (!state || !slide) return null;
  return (
    <div
      className="slide-presenter"
      role="dialog"
      aria-label="Trình chiếu"
      onMouseMove={wake}
      onContextMenu={(e) => {
        e.preventDefault();
        setAt((a) => Math.max(0, a - 1));
      }}
    >
      <div
        className="slide-presenter-frame"
        onClick={() => !board && setAt((a) => Math.min(last, a + 1))}
        data-testid="presenter-slide"
      >
        <SlideCanvas key={slide.id} slide={slide} step={state.step} />
        {board && <div className="slide-board" data-testid="board" />}
        <InkLayer
          strokes={ink[inkKey] ?? []}
          tool={tool}
          color={color}
          onChange={(fn) => change(inkKey, fn)}
        />
        {spot && (
          <span
            className="slide-spot"
            style={{ left: `${spot[0] * 100}%`, top: `${spot[1] * 100}%` }}
          />
        )}
      </div>
      {windowId && <FullscreenAsk />}
      <div
        className="slide-presenter-panels"
        style={{ transform: `translate(${moved.x}px, ${moved.y}px)` }}
        // the panels can be dragged off what they cover
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button,input,select")) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          drag.current = { x: e.clientX - moved.x, y: e.clientY - moved.y };
        }}
        onPointerMove={(e) => {
          if (drag.current)
            setMoved({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        // after a click in a panel, Enter goes back to moving the lesson on
        onClick={(e) => (e.target as HTMLElement).closest("button")?.blur()}
      >
        {clock && (
          <Countdown
            order={timerOrder}
            onRun={setTimerEnd}
            onClose={() => {
              setClock(false);
              if (panel === "timer") setPanel(null);
            }}
          />
        )}
        {panel === "names" && <NameCaller order={callOrder} onClose={() => setPanel(null)} />}
        {panel === "vote" && vote && (
          <VotePanel
            answers={vote}
            phone={phoneHere}
            onSize={setVoteSize}
            onAnswers={setVote}
            onPhone={() => openPanel("phone")}
            onClose={() => {
              setPanel(null);
              setVote(null);
            }}
          />
        )}
        {panel === "phone" && phoneKey && (
          <PhonePanel
            showKey={phoneKey}
            status={phone}
            here={phoneHere}
            onClose={() => setPanel(null)}
          />
        )}
      </div>
      {calc && (
        <Suspense fallback={null}>
          <Calculator onClose={() => setCalc(false)} />
        </Suspense>
      )}
      <div className="slide-presenter-bar" data-shown={bar || tool || undefined}>
        <button
          type="button"
          aria-label="Bước trước"
          onClick={() => setAt((a) => Math.max(0, a - 1))}
        >
          <ChevronLeft />
        </button>
        <span aria-live="polite">
          Slide {state.slideIndex + 1}/{slides.length}
          {typed ? ` → ${typed}` : ""}
        </span>
        <button
          type="button"
          aria-label="Bước sau"
          onClick={() => setAt((a) => Math.min(last, a + 1))}
        >
          <ChevronRight />
        </button>
        <ToolButtons
          tool={tool}
          setTool={setTool}
          color={color}
          setColor={setColor}
          board={board}
          setBoard={setBoard}
          panel={panel && panel !== "timer" ? panel : clock ? "timer" : null}
          setPanel={openPanel}
          calc={calc}
          setCalc={setCalc}
          written={(ink[inkKey] ?? []).length > 0}
          onUndo={undoInk}
          onClear={() => change(inkKey, () => [])}
        />
        <button
          type="button"
          aria-label="Chọn slide"
          title="Chọn slide"
          onClick={() => setGrid(true)}
        >
          <LayoutGrid />
        </button>
        <button
          type="button"
          aria-label="Kết thúc trình chiếu"
          title="Kết thúc (Esc)"
          onClick={close}
        >
          <X />
        </button>
      </div>
      {grid && (
        <div className="slide-presenter-grid" role="dialog" aria-label="Chọn slide để chiếu">
          <div className="slide-presenter-grid-head">
            <strong>Chọn slide</strong>
            <button type="button" aria-label="Đóng" onClick={() => setGrid(false)}>
              <X />
            </button>
          </div>
          <ol>
            {slides.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-current={i === state.slideIndex ? "true" : undefined}
                  aria-label={`Slide ${i + 1}`}
                  onClick={() => {
                    goSlide(i);
                    setGrid(false);
                  }}
                >
                  <SlideCanvas slide={s} step={999} lite />
                  <span>{i + 1}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
