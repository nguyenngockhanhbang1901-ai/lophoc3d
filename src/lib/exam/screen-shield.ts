// When the exam screen turns black: signs that the screen is about to be captured or that another
// app (an AI assistant, a split-screen window) is on top. Pure, so every rule can be tested.

/** Black this long after the last sign of a capture, so the picture taken shows nothing. */
export const CAPTURE_MS = 2_500;
/** Region tools (Cmd + Shift + 4, Win + Shift + S) leave time to drag a frame. */
export const REGION_CAPTURE_MS = 8_000;
/** Phones take a screenshot with a three-finger swipe; nothing on the paper needs three fingers. */
export const CAPTURE_FINGERS = 3;

interface Key {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** How long a key press blackens the screen; 0 when it has nothing to do with capturing. */
export function captureKeyMs(e: Key): number {
  const k = e.key.toLowerCase();
  if (k === "printscreen") return CAPTURE_MS;
  const meta = e.metaKey || k === "meta" || k === "os";
  if (meta && (e.shiftKey || k === "shift")) return REGION_CAPTURE_MS;
  if (e.ctrlKey && e.shiftKey && k === "s") return REGION_CAPTURE_MS;
  // every system capture shortcut starts with the Windows / Command key
  return meta ? CAPTURE_MS : 0;
}

export interface ShieldState {
  /** the page is not the one in use (blur, hidden, another app on top) */
  gone: boolean;
  /** fingers on the screen now */
  fingers: number;
  /** black until this time */
  until: number;
}

export function shielded(s: ShieldState, now: number): boolean {
  return s.gone || s.fingers >= CAPTURE_FINGERS || now < s.until;
}
