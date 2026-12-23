// "Hai màn hình": the teacher's side. The lesson runs in the projector's window; here are the
// slide on screen, the next one, the notes and the clock.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Dices, Presentation, Timer, Vote, X } from "lucide-react";
import { allSlides } from "@/lib/slides/model";
import { showTimeline } from "@/lib/slides/animation";
import { clockText, type Stroke } from "@/lib/slides/ink";
import {
  linkWindows,
  type ShowCommand,
  type ShowLink,
  type ShowState,
} from "@/lib/slides/show-link";
import type { SlideContent } from "@/lib/slides/types";
import { MathText } from "../MathText";
import { Button } from "../ui/button";
import { BOARD, InkLayer, type Tool } from "./PresenterTools";
import { SlideCanvas } from "./SlideCanvas";
import type { ShowResult } from "./Presenter";

const time = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" });

/** Opened inside the click; put on the second screen by itself where the browser allows it. */
export function openProjector(id: string): Window | null {
  const w = window.open(
    `/trinh-chieu#${id}`,
    `trinh-chieu-${id}`,
    `popup,width=${Math.round(window.screen.availWidth * 0.6)},height=${Math.round(window.screen.availHeight * 0.6)}`,
  );
  const s = window as unknown as {
    getScreenDetails?: () => Promise<{
      currentScreen: unknown;
      screens: { availLeft: number; availTop: number; availWidth: number; availHeight: number }[];
    }>;
  };
  void s
    .getScreenDetails?.()
    .then((d) => {
      const other = d.screens.find((x) => x !== d.currentScreen);
      if (!w || !other) return;
      w.moveTo(other.availLeft, other.availTop);
      w.resizeTo(other.availWidth, other.availHeight);
    })
    .catch(() => undefined);
  return w;
}

export function PresenterConsole({
  id,
  content,
  from,
  projector,
  onClose,
}: {
  id: string;
  content: SlideContent;
  from: string | null;
  projector: Window | null;
  onClose: (r: ShowResult) => void;
}) {
  const slides = useMemo(() => allSlides(content), [content]);
  const timeline = useMemo(() => showTimeline(content), [content]);
  const [state, setState] = useState<ShowState | null>(null);
  const [ink, setInk] = useState<Record<string, Stroke[]>>({});
  const [tool, setTool] = useState<Tool>(null);
  const [color, setColor] = useState("#dc2626");
  const [began] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const link = useRef<ShowLink | null>(null);
  const start = useRef({ content, from });
  const result = useRef<() => ShowResult>(null!);
  result.current = () => ({
    ink,
    slideId: slides[state?.slide ?? 0]?.id ?? "",
    n: (state?.slide ?? 0) + 1,
    total: slides.length,
    minutes: (Date.now() - began) / 60_000,
  });
  const done = useRef(false);
  const finish = useRef(() => undefined as void);
  finish.current = () => {
    if (done.current) return;
    done.current = true;
    onClose(result.current());
  };
  useEffect(() => {
    const l = linkWindows(id, (m) => {
      if (m.kind === "command" && m.command.do === "hello")
        l.send({ kind: "content", ...start.current });
      else if (m.kind === "state") setState(m.state);
      else if (m.kind === "ink") setInk((x) => ({ ...x, [m.key]: m.strokes }));
      else if (m.kind === "ended") finish.current();
    });
    link.current = l;
    return () => l.close();
  }, [id]);
  useEffect(() => {
    const t = window.setInterval(() => {
      setNow(Date.now());
      // the projector's window was closed by hand
      if (projector?.closed) finish.current();
    }, 500);
    return () => window.clearInterval(t);
  }, [projector]);
  const send = (command: ShowCommand) => link.current?.send({ kind: "command", command });
  const sendNow = useRef(send);
  sendNow.current = send;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input,select,textarea")) return;
      const k = e.key;
      if (["Enter", "ArrowRight", "ArrowDown", " ", "PageDown"].includes(k)) {
        e.preventDefault();
        sendNow.current({ do: "next" });
      } else if (["ArrowLeft", "ArrowUp", "Backspace", "PageUp"].includes(k)) {
        e.preventDefault();
        sendNow.current({ do: "prev" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const slide = slides[state?.slide ?? 0];
  const next = timeline[(state?.at ?? 0) + 1];
  const nextSlide = next ? slides[next.slideIndex] : undefined;
  const key = state?.board ? BOARD : (slide?.id ?? "");
  const write = (fn: (s: Stroke[]) => Stroke[]) => {
    const strokes = fn(ink[key] ?? []);
    if (strokes === ink[key]) return;
    setInk({ ...ink, [key]: strokes });
    send({ do: "ink", key, strokes });
  };
  const left = state?.timerEnd ? (state.timerEnd - now) / 1000 : null;
  const pens: [Exclude<Tool, null>, string][] = [
    ["pen", "Bút"],
    ["mark", "Bút tô"],
    ["erase", "Tẩy"],
  ];
  return (
    <div className="slide-console" role="dialog" aria-label="Màn hình giáo viên">
      <header>
        <b>Màn hình giáo viên</b>
        <span>
          Slide {(state?.slide ?? 0) + 1}/{slides.length}
        </span>
        <span>
          Đã dạy <b className="font-mono">{clockText((now - began) / 1000)}</b>
        </span>
        <span>{time.format(now)}</span>
        {left !== null && (
          <span className={left <= 0 ? "text-red-400" : "text-amber-300"}>
            Đếm ngược <b className="font-mono">{clockText(left)}</b>
          </span>
        )}
        <Button
          size="sm"
          variant="destructive"
          className="ml-auto"
          onClick={() => {
            send({ do: "end" });
            projector?.close();
            finish.current();
          }}
        >
          <X />
          Kết thúc
        </Button>
      </header>
      {!state ? (
        <p className="p-10 text-center">
          Đang mở cửa sổ máy chiếu… Nếu không thấy cửa sổ mới, hãy cho phép trang này mở cửa sổ
          (biểu tượng ở thanh địa chỉ) rồi bấm lại “Hai màn hình”.
        </p>
      ) : (
        <div className="body">
          <section>
            <div className="now">
              {slide && <SlideCanvas slide={slide} step={state.step} lite />}
              {state.board && <div className="slide-board" />}
              <InkLayer strokes={ink[key] ?? []} tool={tool} color={color} onChange={write} />
            </div>
            <div className="tools">
              <Button
                variant="secondary"
                aria-label="Bước trước"
                onClick={() => send({ do: "prev" })}
              >
                <ChevronLeft />
              </Button>
              <Button onClick={() => send({ do: "next" })}>
                Tiếp
                <ChevronRight />
              </Button>
              {pens.map(([t, name]) => (
                <Button
                  key={t}
                  variant={tool === t ? "default" : "secondary"}
                  onClick={() => setTool(tool === t ? null : t)}
                >
                  {name}
                </Button>
              ))}
              {tool === "pen" && (
                <input
                  type="color"
                  aria-label="Màu bút"
                  className="h-9 w-10 rounded"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                />
              )}
              {(ink[key] ?? []).length > 0 && (
                <Button variant="secondary" onClick={() => write(() => [])}>
                  Xóa nét
                </Button>
              )}
              <Button
                variant={state.board ? "default" : "secondary"}
                onClick={() => send({ do: "board", on: !state.board })}
              >
                <Presentation />
                Bảng trắng
              </Button>
              <Button variant="secondary" onClick={() => send({ do: "call" })}>
                <Dices />
                Gọi tên
              </Button>
              <Button
                variant={state.vote ? "default" : "secondary"}
                onClick={() => send({ do: "vote", on: !state.vote })}
              >
                <Vote />
                Hỏi nhanh
              </Button>
              {[1, 3, 5].map((m) => (
                <Button
                  key={m}
                  variant="secondary"
                  onClick={() => send({ do: "timer", seconds: m * 60 })}
                >
                  <Timer />
                  {m}′
                </Button>
              ))}
            </div>
            <ol className="strip">
              {slides.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-label={`Chiếu slide ${i + 1}`}
                    aria-current={i === state.slide ? "true" : undefined}
                    onClick={() => send({ do: "go", slide: i })}
                  >
                    <SlideCanvas slide={s} step={999} lite />
                  </button>
                </li>
              ))}
            </ol>
          </section>
          <aside>
            <p className="label">Bấm tiếp sẽ hiện</p>
            {next && nextSlide ? (
              <SlideCanvas slide={nextSlide} step={next.step} lite />
            ) : (
              <p className="rounded border border-slate-600 p-6 text-center">Hết bài</p>
            )}
            <p className="label mt-4">Ghi chú</p>
            <div className="notes">
              {state.notes ? (
                <MathText text={state.notes} />
              ) : (
                <span className="opacity-60">Slide này chưa có ghi chú.</span>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
