import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ScreenShield } from "./ScreenShield";
import { CAPTURE_MS, REGION_CAPTURE_MS, captureKeyMs, focusWatch } from "@/lib/exam/screen-shield";

const key = (key: string, o = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...o,
});
const black = () => screen.getByTestId("screen-shield").style.display === "flex";
let focused = true;

describe("black screen on capture", () => {
  beforeEach(() => {
    focused = true;
    vi.useFakeTimers();
    vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("knows the capture shortcuts and leaves ordinary typing alone", () => {
    expect(captureKeyMs(key("PrintScreen"))).toBe(CAPTURE_MS);
    expect(captureKeyMs(key("Meta", { metaKey: true }))).toBe(CAPTURE_MS);
    expect(captureKeyMs(key("S", { metaKey: true, shiftKey: true }))).toBe(REGION_CAPTURE_MS);
    expect(captureKeyMs(key("S", { ctrlKey: true, shiftKey: true }))).toBe(REGION_CAPTURE_MS);
    for (const k of ["5", ",", "-", "Enter", "Shift", "Backspace", "s"])
      expect(captureKeyMs(key(k))).toBe(0);
  });

  it("is black at once when the window loses the focus and clears when it is back", () => {
    render(<ScreenShield active />);
    expect(black()).toBe(false);
    focused = false;
    window.dispatchEvent(new Event("blur"));
    expect(black()).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(black()).toBe(true);
    focused = true;
    window.dispatchEvent(new Event("focus"));
    expect(black()).toBe(false);
  });

  it("notices an overlay that takes the focus silently, and a tap never leaves it stuck", () => {
    render(<ScreenShield active />);
    focused = false;
    vi.advanceTimersByTime(250);
    expect(black()).toBe(true);
    vi.spyOn(window, "focus").mockImplementation(() => undefined);
    fireEvent.click(screen.getByTestId("screen-shield"));
    vi.advanceTimersByTime(1000);
    expect(black()).toBe(false);
  });

  it("stays clear when one answer button loses the focus to the next one tapped", () => {
    render(
      <>
        <ScreenShield active />
        <button>A</button>
        <button>B</button>
      </>,
    );
    screen.getByText("A").focus();
    screen.getByText("B").focus();
    fireEvent.blur(screen.getByText("B"));
    expect(black()).toBe(false);
  });

  it("is black for a three-finger swipe, not for two fingers", () => {
    render(<ScreenShield active />);
    const touch = (type: string, n: number) => {
      const e = new Event(type, { bubbles: true });
      Object.defineProperty(e, "touches", { value: { length: n } });
      window.dispatchEvent(e);
    };
    touch("touchstart", 2);
    expect(black()).toBe(false);
    touch("touchstart", 3);
    expect(black()).toBe(true);
    touch("touchend", 0);
    expect(black()).toBe(true);
    vi.advanceTimersByTime(CAPTURE_MS + 300);
    expect(black()).toBe(false);
  });

  it("does nothing once the paper is closed", () => {
    render(<ScreenShield active={false} />);
    window.dispatchEvent(new Event("blur"));
    expect(black()).toBe(false);
  });
});

describe("focusWatch", () => {
  it("counts a loss without an event once, after a second, and again only after coming back", () => {
    const w = focusWatch();
    expect(w.look(false, 0)).toBe(false); // focus never seen: not believed
    expect(w.look(false, 9_000)).toBe(false);
    w.look(true, 10_000);
    expect(w.look(false, 10_250)).toBe(false);
    expect(w.look(false, 11_000)).toBe(false);
    expect(w.look(false, 11_250)).toBe(true);
    expect(w.look(false, 20_000)).toBe(false);
    w.look(true, 21_000);
    w.look(false, 21_250);
    expect(w.look(false, 22_250)).toBe(true);
  });
  it("lets a short blink pass", () => {
    const w = focusWatch();
    w.look(true, 0);
    w.look(false, 250);
    w.look(true, 1_000);
    expect(w.look(false, 1_500)).toBe(false);
  });
});
