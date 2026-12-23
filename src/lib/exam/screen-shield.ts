// When the exam screen turns black: signs that the screen is about to be captured or that another
// app (an AI assistant, a split-screen window) is on top. Pure, so every rule can be tested.

/** Black this long after the last sign of a capture, so the picture taken shows nothing. */
export const CAPTURE_MS = 2_500;
/** Region tools (Cmd + Shift + 4, Win + Shift + S) leave time to drag a frame. */
export const REGION_CAPTURE_MS = 8_000;
/** Phones take a screenshot with a three-finger swipe; nothing on the paper needs three fingers. */
export const CAPTURE_FINGERS = 3;

/** Away this long without the browser saying so (a chat bubble, a floating app): it counts. */
export const SILENT_LEAVE_MS = 1_000;

/**
 * Watches for the page losing the focus without any event, as some phones do when a chat bubble
 * is opened over it. `look` is called with the focus now and says once, per loss, that the
 * student left. A browser that never says it has the focus is never believed; after coming back
 * the focus must be seen again first, so one loss is never counted twice.
 */
export function focusWatch() {
  let seen = false;
  let lostAt: number | null = null;
  return {
    look(focused: boolean, now: number): boolean {
      if (focused) {
        seen = true;
        lostAt = null;
        return false;
      }
      if (!seen) return false;
      lostAt ??= now;
      if (now - lostAt < SILENT_LEAVE_MS) return false;
      seen = false;
      lostAt = null;
      return true;
    },
  };
}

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
