// The writing as it happens, from the teacher's board to the students watching: a Supabase
// Realtime broadcast channel named by the link's random key. Everyone with the link is on that
// channel, so each message is signed; a student's page takes only those signed by the key the
// server saved with the board.
import type { BoardItem, BoardOp, Paper } from "./board";

export type LiveMessage =
  | BoardOp
  | { k: "at"; q: string; page: number; pages: number }
  | { k: "paper"; paper: Paper }
  | { k: "show"; q: string; on: boolean; item: BoardItem }
  | { k: "end" };
interface Envelope {
  /** always rising, so an old message cannot be played again */
  n: number;
  t: string;
  s: string;
}
const ALGO = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const words = (n: number, t: string) => new TextEncoder().encode(`${n}|${t}`);

export interface Signer {
  pub: string;
  seal: (m: LiveMessage) => Promise<Envelope>;
}
export async function newSigner(now: () => number = Date.now): Promise<Signer> {
  const pair = await crypto.subtle.generateKey(ALGO, false, ["sign", "verify"]);
  const pub = b64(await crypto.subtle.exportKey("raw", pair.publicKey));
  let n = 0;
  return {
    pub,
    seal: async (m) => {
      n = Math.max(n + 1, now());
      const mine = n;
      const t = JSON.stringify(m);
      return {
        n: mine,
        t,
        s: b64(await crypto.subtle.sign(SIGN, pair.privateKey, words(mine, t))),
      };
    },
  };
}
/** Opens messages of one signer; null for anything forged, repeated or broken. */
export async function newReader(pub: string) {
  const key = await crypto.subtle.importKey("raw", bytes(pub), ALGO, false, ["verify"]);
  let last = 0;
  return async (e: unknown): Promise<LiveMessage | null> => {
    try {
      const { n, t, s } = e as Envelope;
      if (typeof n !== "number" || typeof t !== "string" || typeof s !== "string") return null;
      if (n <= last || !(await crypto.subtle.verify(SIGN, key, bytes(s), words(n, t)))) return null;
      last = Math.max(last, n);
      return JSON.parse(t) as LiveMessage;
    } catch {
      return null;
    }
  };
}

export type LiveStatus = "connecting" | "on" | "off";
export function openLive(
  key: string,
  on: (e: unknown) => void,
  status: (s: LiveStatus) => void,
): { send: (e: Envelope) => void; close: () => void } {
  let closed = false;
  let drop: (() => void) | null = null;
  let post: ((e: Envelope) => void) | null = null;
  status("connecting");
  void import("@/integrations/supabase/client").then(({ supabase }) => {
    if (closed) return;
    const channel = supabase.channel(`sua-bai-${key}`, { config: { broadcast: { self: false } } });
    channel.on("broadcast", { event: "m" }, (e) => on(e["payload"]));
    channel.subscribe((s) => {
      if (closed) return;
      if (s === "SUBSCRIBED") {
        post = (e) => void channel.send({ type: "broadcast", event: "m", payload: e });
        status("on");
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") status("off");
    });
    drop = () => void supabase.removeChannel(channel);
  });
  return {
    // what is lost while offline is in the saved board; students read that again
    send: (e) => post?.(e),
    close: () => {
      closed = true;
      drop?.();
    },
  };
}
