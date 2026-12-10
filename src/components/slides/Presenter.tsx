// Slide show like PowerPoint's: the whole screen, from the first slide (F5) or from the slide
// being edited (Shift+F5). Enter / → / Space / click show the next step, ← / Backspace go back,
// a slide number then Enter jumps there, Home / End go to the first / last slide, Esc ends.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, X } from "lucide-react";
import { lessonTimeline } from "@/lib/slides/animation";
import { allSlides } from "@/lib/slides/model";
import type { SlideContent } from "@/lib/slides/types";
import { SlideCanvas } from "./SlideCanvas";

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

export function Presenter({
  content,
  startSlideId,
  onClose,
}: {
  content: SlideContent;
  /** the slide to start from (its first step); the first slide when absent */
  startSlideId?: string | undefined;
  onClose: () => void;
}) {
  const timeline = useMemo(() => lessonTimeline(content), [content]);
  const slides = useMemo(() => allSlides(content), [content]);
  const [at, setAt] = useState(() =>
    Math.max(0, startSlideId ? timeline.findIndex((t) => t.slideId === startSlideId) : 0),
  );
  const [typed, setTyped] = useState("");
  const [bar, setBar] = useState(true);
  const [grid, setGrid] = useState(false);
  const hide = useRef<number | undefined>(undefined);
  const last = timeline.length - 1;
  const state = timeline[Math.min(at, last)];
  const slide = state ? slides[state.slideIndex] : undefined;

  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    onClose();
  }, [onClose]);
  const goSlide = useCallback(
    (n: number) => {
      const i = timeline.findIndex((t) => t.slideIndex === n);
      if (i >= 0) setAt(i);
    },
    [timeline],
  );

  // Esc in full screen only leaves full screen: the show ends with it
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) onClose();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (grid) {
        if (e.key === "Escape") setGrid(false);
        return;
      }
      const k = e.key;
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
  }, [grid, typed, last, slides.length, goSlide, close]);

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
        onClick={() => setAt((a) => Math.min(last, a + 1))}
        data-testid="presenter-slide"
      >
        <SlideCanvas key={slide.id} slide={slide} step={state.step} />
      </div>
      <div className="slide-presenter-bar" data-shown={bar || undefined}>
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
