// "Tải PDF": every question that has writing, with the writing, one after another on A4, through
// the browser's own print window.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { PANE_W, SCRATCH, type BoardItem, type BoardState } from "@/lib/board/board";
import { BoardQuestion } from "./BoardQuestion";
import { InkPane } from "./InkPane";

export function BoardSheets({
  title,
  items,
  state,
  onDone,
}: {
  title: string;
  items: BoardItem[];
  state: BoardState;
  onDone: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let stop = false;
    void (async () => {
      const images = Array.from(box.current?.querySelectorAll("img") ?? []);
      await Promise.race([
        Promise.all([
          document.fonts?.ready,
          ...images.map((i) => i.decode().catch(() => undefined)),
        ]),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      await new Promise((r) => setTimeout(r, 300));
      if (stop) return;
      const was = document.title;
      document.title = title.replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim() || "Sua bai";
      window.print();
      document.title = was;
      done.current();
    })();
    return () => {
      stop = true;
    };
  }, [title]);
  const list = items.filter((i) => state.ink[i.id]?.b?.length || state.ink[i.id]?.q?.length);
  const scratch = state.ink[SCRATCH]?.b ?? [];
  return createPortal(
    <div ref={box} className="print-only board-sheets" aria-hidden="true">
      <style>{"@page { size: A4 portrait; margin: 10mm; }"}</style>
      <h1>{title}</h1>
      {(list.length ? list : items).map((i) => (
        <section key={i.id}>
          <div className="question">
            <InkPane width={PANE_W.q} strokes={state.ink[i.id]?.q ?? []} label={i.label} fit>
              <BoardQuestion item={{ ...i, wrong: null }} shown={state.shown.includes(i.id)} />
            </InkPane>
          </div>
          {!!state.ink[i.id]?.b?.length && (
            <InkPane
              width={PANE_W.b}
              strokes={state.ink[i.id]!.b!}
              label={`Lời giải ${i.label}`}
              fit
            />
          )}
        </section>
      ))}
      {scratch.length > 0 && (
        <section>
          <InkPane width={PANE_W.b} strokes={scratch} label="Bảng nháp" fit />
        </section>
      )}
    </div>,
    document.body,
  );
}
