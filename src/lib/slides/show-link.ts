// How the teacher's screen and phone talk to the slide show. The show is the one that knows; the
// others send commands and draw the state it answers with. Two ways, same words:
//  - between two windows of one computer: BroadcastChannel;
//  - with the phone: a Realtime broadcast channel named after a random key shown only in the QR
//    code (nothing is stored, no sign-in on the phone, the key dies with the show).
import type { Letter } from "./cards";
import type { Stroke } from "./ink";
import type { Slide, SlideContent } from "./types";

export type ShowCommand =
  | { do: "hello" }
  | { do: "next" }
  | { do: "prev" }
  | { do: "go"; slide: number }
  | { do: "board"; on: boolean }
  | { do: "timer"; seconds: number }
  | { do: "timer-off" }
  | { do: "names"; on: boolean }
  | { do: "call" }
  | { do: "vote"; on: boolean }
  | { do: "cards"; answers: Record<number, Letter> }
  | { do: "ink"; key: string; strokes: Stroke[] }
  | { do: "laser"; at: [number, number] | null }
  | { do: "end" };

export interface ShowState {
  slide: number;
  count: number;
  /** states passed so far / in all: how far the lesson is */
  at: number;
  last: number;
  step: number;
  title: string;
  next: string;
  notes: string;
  board: boolean;
  /** ms of the clock when the countdown ends; null when none runs */
  timerEnd: number | null;
  names: boolean;
  /** "Hỏi nhanh": null when closed */
  vote: { cards: number; seen: number[] } | null;
}
export type ShowMessage =
  | { kind: "state"; state: ShowState }
  | { kind: "command"; command: ShowCommand }
  | { kind: "ink"; key: string; strokes: Stroke[] }
  /** two windows only: the lesson itself, too large for the phone's channel */
  | { kind: "content"; content: SlideContent; from: string | null }
  | { kind: "ended" };

export interface ShowLink {
  send: (m: ShowMessage) => void;
  close: () => void;
}

export function linkWindows(id: string, on: (m: ShowMessage) => void): ShowLink {
  const channel = new BroadcastChannel(`lophoc.trinh-chieu.${id}`);
  channel.onmessage = (e) => on(e.data as ShowMessage);
  return { send: (m) => channel.postMessage(m), close: () => channel.close() };
}

/** 128 random bits: nobody finds the show without the QR code. */
export function newShowKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export const isShowKey = (k: string) => /^[0-9a-f]{32}$/.test(k);

export type LinkStatus = "connecting" | "on" | "off";
export function linkPhone(
  key: string,
  on: (m: ShowMessage) => void,
  status: (s: LinkStatus) => void,
): ShowLink {
  let closed = false;
  let drop: (() => void) | null = null;
  let post: ((m: ShowMessage) => void) | null = null;
  const waiting: ShowMessage[] = [];
  status("connecting");
  void import("@/integrations/supabase/client").then(({ supabase }) => {
    if (closed) return;
    const channel = supabase.channel(`trinh-chieu-${key}`, {
      config: { broadcast: { self: false } },
    });
    channel.on("broadcast", { event: "m" }, (e) => on(e["payload"] as ShowMessage));
    channel.subscribe((s) => {
      if (closed) return;
      if (s === "SUBSCRIBED") {
        status("on");
        for (const m of waiting.splice(0)) post?.(m);
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") status("off");
    });
    post = (m) => void channel.send({ type: "broadcast", event: "m", payload: m });
    drop = () => void supabase.removeChannel(channel);
  });
  return {
    send: (m) => (post ? post(m) : void waiting.push(m)),
    close: () => {
      closed = true;
      drop?.();
    },
  };
}

/** A slide's name for the phone: its title, else its first words. */
export function slideName(slide: Slide | undefined): string {
  if (!slide) return "";
  const el =
    slide.elements.find((e) => e.type === "title" && e.text.trim()) ??
    slide.elements.find((e) => e.text.trim());
  const t = el?.text.replace(/\s+/g, " ").trim() ?? "";
  // never cut inside a formula: what is left must have its $ in pairs
  if (t.length <= 90) return t;
  const cut = t.slice(0, 90);
  return `${cut.split("$").length % 2 ? cut : cut.slice(0, cut.lastIndexOf("$"))}…`;
}
