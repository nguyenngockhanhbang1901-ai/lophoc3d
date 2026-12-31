// Hands in front of the camera → turns of the figure (pure). A closed fist takes hold of the
// figure and turns it; two fists drawn apart or together make it bigger or smaller; an open hand
// lets go, so ordinary movements while teaching do nothing.
export interface Mark {
  x: number;
  y: number;
  z?: number;
}
/** 21 points of one hand, 0…1 across the camera picture */
export type Hand = readonly Mark[];
export interface Move {
  yaw: number;
  pitch: number;
  /** 1 = as it is */
  zoom: number;
  /** fists that hold the figure now */
  holding: number;
}

const gap = (a: Mark, b: Mark, ratio: number) => Math.hypot((a.x - b.x) * ratio, a.y - b.y);
/** wrist to the root of the middle finger: how near the hand is */
export const handSize = (h: Hand, ratio: number) => gap(h[0]!, h[9]!, ratio);
/** All four fingers curled: their tips are nearer to the wrist than their middle joints. */
export function isFist(h: Hand, ratio = 4 / 3): boolean {
  if (h.length < 21) return false;
  const wrist = h[0]!;
  const curled = ([6, 10, 14, 18] as const).filter(
    (joint) => gap(h[joint + 2]!, wrist, ratio) < gap(h[joint]!, wrist, ratio) * 1.02,
  ).length;
  return curled >= 4 || (curled === 3 && gap(h[8]!, wrist, ratio) < gap(h[6]!, wrist, ratio));
}
/** the middle of the palm, mirrored: right is the viewer's right */
const palm = (h: Hand, ratio: number) => {
  const l = [0, 5, 9, 13, 17].map((i) => h[i]!);
  return {
    x: (1 - l.reduce((s, p) => s + p.x, 0) / 5) * ratio,
    y: l.reduce((s, p) => s + p.y, 0) / 5,
  };
};

/** Degrees for a move as long as the hand itself. */
const TURN = 55;
/** Pictures a fist must be seen before it takes hold, and be missed before it lets go. */
const TAKE = 2;
const LEAVE = 3;

export function handTracker() {
  let seen = 0;
  let missed = 0;
  let count = 0;
  let last: { x: number; y: number; size: number; apart: number } | null = null;
  return (hands: readonly Hand[], ratio = 4 / 3): Move => {
    const still: Move = { yaw: 0, pitch: 0, zoom: 1, holding: 0 };
    const fists = hands.filter((h) => isFist(h, ratio)).slice(0, 2);
    if (fists.length !== count) {
      // one fist more or less for a moment is mostly a slip of the eye
      if (fists.length === 0 && count && ++missed < LEAVE) return { ...still, holding: count };
      count = fists.length;
      seen = 0;
      missed = 0;
      last = null;
    } else missed = 0;
    if (!count) return still;
    if (++seen < TAKE) return still;
    const at = fists.map((h) => palm(h, ratio));
    const size = fists.reduce((s, h) => s + handSize(h, ratio), 0) / fists.length || 0.1;
    const mid = {
      x: at.reduce((s, p) => s + p.x, 0) / at.length,
      y: at.reduce((s, p) => s + p.y, 0) / at.length,
    };
    const apart = at.length === 2 ? Math.hypot(at[0]!.x - at[1]!.x, at[0]!.y - at[1]!.y) : 0;
    const was = last;
    if (!was) {
      last = { ...mid, size, apart };
      return { ...still, holding: count };
    }
    // smoothed, or the figure trembles with the hand
    const k = 0.55;
    const now = {
      x: was.x + (mid.x - was.x) * k,
      y: was.y + (mid.y - was.y) * k,
      size: was.size + (size - was.size) * 0.2,
      apart: was.apart + (apart - was.apart) * k,
    };
    last = now;
    if (count === 2) {
      const z = was.apart > 0.05 && now.apart > 0.05 ? now.apart / was.apart : 1;
      return { ...still, zoom: Math.min(1.25, Math.max(0.8, z)), holding: 2 };
    }
    const [dx, dy] = [(now.x - was.x) / now.size, (now.y - was.y) / now.size];
    // a jump longer than the hand is another hand, not a move
    if (Math.hypot(dx, dy) > 1.5) return { ...still, holding: 1 };
    const calm = Math.hypot(dx, dy) < 0.012;
    return calm
      ? { ...still, holding: 1 }
      : // like dragging: the side in front goes the way the hand goes
        { yaw: -dx * TURN, pitch: dy * TURN, zoom: 1, holding: 1 };
  };
}
