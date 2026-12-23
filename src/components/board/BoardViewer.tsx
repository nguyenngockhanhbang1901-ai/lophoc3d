// The students' page: the board as the teacher writes, or question by question on their own.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, FileDown, Radio } from "lucide-react";
import { PANE_W, SCRATCH, applyOp, type BoardItem, type BoardState } from "@/lib/board/board";
import { watchBoard } from "@/lib/board/board.functions";
import { newReader, openLive, type LiveMessage, type LiveStatus } from "@/lib/board/live";
import { BoardQuestion } from "./BoardQuestion";
import { BoardSheets } from "./BoardSheets";
import { InkPane } from "./InkPane";
import "../slides/slides.css";
import "./board.css";

/** the saved board is read again this often while the live line is down */
const POLL_MS = 15_000;
/** …and at most this often when a message cannot be read (the teacher opened the board again) */
const AGAIN_MS = 8_000;

export function BoardViewer({ shareKey }: { shareKey: string }) {
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<BoardItem[] | null>(null);
  const [state, setState] = useState<BoardState | null>(null);
  const [error, setError] = useState("");
  const [live, setLive] = useState<LiveStatus>("connecting");
  /** null: with the teacher */
  const [own, setOwn] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const reader = useRef<{ pub: string; open: (e: unknown) => Promise<LiveMessage | null> } | null>(
    null,
  );
  const asked = useRef(0);
  const valid = /^[0-9a-f]{32}$/.test(shareKey);

  const load = useCallback(
    async (part: "all" | "state") => {
      asked.current = Date.now();
      const r = await watchBoard({ data: { key: shareKey, part } });
      if (r.state.pub && r.state.pub !== reader.current?.pub)
        reader.current = { pub: r.state.pub, open: await newReader(r.state.pub) };
      if (part === "all") {
        setTitle(r.title);
        setItems(r.items);
      } else if (r.items.length)
        setItems((old) => old && old.map((i) => r.items.find((x) => x.id === i.id) ?? i));
      setState(r.state);
    },
    [shareKey],
  );

  useEffect(() => {
    if (!valid) return setError("Link không đúng. Hãy xin lại link của thầy cô.");
    load("all").catch((e) => setError(e instanceof Error ? e.message : "Không mở được bài"));
  }, [load, valid]);

  const status = useRef<LiveStatus>("connecting");
  useEffect(() => {
    if (!valid) return;
    let queue = Promise.resolve();
    let again: number | null = null;
    const reload = () => {
      if (again !== null) return;
      const wait = Math.max(3000, asked.current + AGAIN_MS - Date.now());
      again = window.setTimeout(() => {
        again = null;
        load("state").catch(() => undefined);
      }, wait);
    };
    const link = openLive(
      shareKey,
      (e) => {
        queue = queue.then(async () => {
          const m = await reader.current?.open(e);
          if (!m) return reload();
          if (m.k === "show") {
            const item = m.item;
            setItems((old) => old && old.map((i) => (i.id === item.id ? item : i)));
            setState(
              (s) =>
                s && {
                  ...s,
                  shown: [...s.shown.filter((x) => x !== m.q), ...(m.on ? [m.q] : [])],
                },
            );
            return;
          }
          setState((s) =>
            !s
              ? s
              : m.k === "at"
                ? { ...s, current: m.q }
                : m.k === "paper"
                  ? { ...s, paper: m.paper }
                  : m.k === "end"
                    ? s
                    : { ...s, ink: applyOp(s.ink, m) },
          );
        });
      },
      (s) => {
        // what was written while the line was down
        if (s === "on" && status.current === "off") reload();
        status.current = s;
        setLive(s);
      },
    );
    const poll = window.setInterval(() => {
      if (status.current !== "on" && document.visibilityState === "visible")
        load("state").catch(() => undefined);
    }, POLL_MS);
    // a phone put away loses its line: read once when it comes back
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() - asked.current > AGAIN_MS)
        load("state").catch(() => undefined);
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      link.close();
      if (again !== null) window.clearTimeout(again);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", back);
    };
  }, [shareKey, valid, load]);

  const list = useMemo(() => [...(items ?? []).map((i) => i.id), SCRATCH], [items]);
  if (error || !items || !state)
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        {error ? <p className="error-note">{error}</p> : <p>Đang mở bài…</p>}
      </main>
    );
  const q = own ?? state.current;
  const item = items.find((i) => i.id === q);
  const ink = state.ink[q] ?? {};
  const at = list.indexOf(q);
  return (
    <div className="board-watch">
      <header>
        <b>{title}</b>
        <button
          type="button"
          className="live"
          aria-pressed={own === null}
          data-on={own === null && live === "on" ? true : undefined}
          onClick={() => setOwn(own === null ? state.current : null)}
        >
          <Radio />
          {own === null ? "Đang theo thầy cô" : "Quay lại theo thầy cô"}
        </button>
        <button type="button" aria-label="Tải PDF" onClick={() => setPrinting(true)}>
          <FileDown />
        </button>
      </header>
      <nav aria-label="Các câu">
        <button
          type="button"
          aria-label="Câu trước"
          disabled={at <= 0}
          onClick={() => setOwn(list[at - 1]!)}
        >
          <ArrowLeft />
        </button>
        <select aria-label="Chọn câu" value={q} onChange={(e) => setOwn(e.target.value)}>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.label}
              {state.ink[i.id]?.b?.length ? " ✎" : ""}
            </option>
          ))}
          <option value={SCRATCH}>Bảng nháp</option>
        </select>
        <button
          type="button"
          aria-label="Câu sau"
          disabled={at >= list.length - 1}
          onClick={() => setOwn(list[at + 1]!)}
        >
          <ArrowRight />
        </button>
      </nav>
      <main>
        {item && (
          <InkPane key={`q-${q}`} width={PANE_W.q} strokes={ink.q ?? []} label="Đề bài" fit>
            <BoardQuestion item={item} shown={state.shown.includes(q)} />
          </InkPane>
        )}
        <InkPane
          key={`b-${q}`}
          width={PANE_W.b}
          strokes={ink.b ?? []}
          paper={state.paper}
          label="Bảng của thầy cô"
          grow
          fit
        />
      </main>
      {printing && (
        <BoardSheets title={title} items={items} state={state} onDone={() => setPrinting(false)} />
      )}
    </div>
  );
}
