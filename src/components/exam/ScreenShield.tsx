import { useEffect, useRef } from "react";
import { CAPTURE_FINGERS, CAPTURE_MS, captureKeyMs, shielded } from "@/lib/exam/screen-shield";

/**
 * A black sheet over the paper. It is always in the page and switched straight on the element
 * inside the event handler, without waiting for React, so it is there as early as a page can be.
 * It never reports anything: warnings stay with the exam screen's own leave rules.
 */
export function ScreenShield({ active }: { active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const state = { gone: document.hidden, fingers: 0, until: 0 };
    // some browsers never say they have the focus: its loss only counts once it was seen
    let seenFocus = document.hasFocus();
    const draw = () => {
      el.style.display = shielded(state, Date.now()) ? "flex" : "none";
    };
    const capture = (ms: number) => {
      state.until = Math.max(state.until, Date.now() + ms);
      draw();
    };
    const gone = () => {
      state.gone = true;
      draw();
    };
    // only the page itself losing the focus: an answer button losing it to the next one tapped
    // passes through here too, and must neither flash black nor swallow that tap
    const onBlur = (e: Event) => {
      if (!(e.target instanceof Element)) gone();
    };
    const back = () => {
      if (document.hidden) return;
      state.gone = false;
      draw();
    };
    const onVisibility = () => (document.hidden ? gone() : back());
    const onKey = (e: KeyboardEvent) => {
      const ms = captureKeyMs(e);
      if (ms) capture(ms);
    };
    const onTouch = (e: TouchEvent) => {
      const before = state.fingers;
      state.fingers = e.touches.length;
      if (Math.max(before, state.fingers) >= CAPTURE_FINGERS) capture(CAPTURE_MS);
    };
    // a tap always brings the paper back, also where the browser is wrong about the focus
    const onTap = () => {
      if (!state.gone) return;
      window.focus();
      seenFocus = document.hasFocus();
      back();
    };
    // an assistant drawn over the page may take the focus without any event
    const timer = window.setInterval(() => {
      if (document.hasFocus()) {
        seenFocus = true;
        if (!document.hidden) state.gone = false;
      } else if (seenFocus) state.gone = true;
      draw();
    }, 200);
    draw();
    window.addEventListener("blur", onBlur, true);
    window.addEventListener("pagehide", gone, true);
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", onVisibility, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    const touches = ["touchstart", "touchend", "touchcancel"] as const;
    for (const t of touches) window.addEventListener(t, onTouch, { capture: true, passive: true });
    el.addEventListener("click", onTap);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("blur", onBlur, true);
      window.removeEventListener("pagehide", gone, true);
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", onVisibility, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      for (const t of touches) window.removeEventListener(t, onTouch, true);
      el.removeEventListener("click", onTap);
      el.style.display = "none";
    };
  }, [active]);
  return (
    <div
      ref={ref}
      data-testid="screen-shield"
      style={{ display: "none" }}
      className="fixed inset-0 z-[45] items-center justify-center bg-black p-6 text-center text-white"
    >
      <p>
        Đề thi đang được che.
        <br />
        Không chụp màn hình, không mở ứng dụng khác. Chạm vào màn hình để tiếp tục.
      </p>
    </div>
  );
}
