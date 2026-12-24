// Where every box of a mind map goes. Pure: the sizes come from the page, which has set the text.
import type { MapLayout, MapNode } from "./map";

export interface Size {
  w: number;
  h: number;
}
export interface Placed extends Size {
  x: number;
  y: number;
  /** which side of the middle it hangs on */
  side: 1 | -1;
  depth: number;
  /** place of its main branch, for the colour */
  branch: number;
}
export interface Laid {
  boxes: Map<string, Placed>;
  lines: { from: string; to: string; d: string; depth: number; color: string }[];
  /** the whole drawing */
  bounds: { x: number; y: number; w: number; h: number };
}
export const BRANCH_COLORS = [
  "#2563eb",
  "#059669",
  "#ea580c",
  "#7c3aed",
  "#e11d48",
  "#0891b2",
  "#b45309",
  "#4d7c0f",
] as const;
export const ROOT_COLOR = "#1e3a8a";

const ACROSS = [70, 44, 34];
const DOWN = [20, 8, 6];
const across = (depth: number) => ACROSS[Math.min(depth, ACROSS.length - 1)]!;
const down = (depth: number) => DOWN[Math.min(depth, DOWN.length - 1)]!;

export const openChildren = (n: MapNode) => (n.folded ? [] : n.children);

/** The colour each node is drawn with: its own, else its parent's, else the main branch's. */
export function colorsOf(root: MapNode): Map<string, string> {
  const out = new Map<string, string>([[root.id, root.color ?? ROOT_COLOR]]);
  const go = (n: MapNode, color: string) => {
    const c = n.color ?? color;
    out.set(n.id, c);
    n.children.forEach((k) => go(k, c));
  };
  root.children.forEach((c, i) => go(c, BRANCH_COLORS[i % BRANCH_COLORS.length]!));
  return out;
}

/** How many main branches go to the right so both sides are about as tall (first ones right). */
export function splitSides(heights: number[]): number {
  if (heights.length < 2) return heights.length;
  const total = heights.reduce((a, b) => a + b, 0);
  let best = 1;
  let gap = Infinity;
  let right = 0;
  for (let k = 1; k < heights.length; k++) {
    right += heights[k - 1]!;
    const d = Math.abs(total - 2 * right);
    if (d < gap - 0.5) [gap, best] = [d, k];
  }
  return best;
}

export function layoutMap(root: MapNode, sizes: Map<string, Size>, layout: MapLayout): Laid {
  const size = (n: MapNode) => sizes.get(n.id) ?? { w: 120, h: 34 };
  const tall = new Map<string, number>();
  const measure = (n: MapNode, depth: number): number => {
    const kids = openChildren(n);
    const all =
      kids.reduce((s, k) => s + measure(k, depth + 1), 0) +
      Math.max(0, kids.length - 1) * down(depth);
    const h = Math.max(size(n).h, all);
    tall.set(n.id, h);
    return h;
  };
  measure(root, 0);
  const boxes = new Map<string, Placed>();
  const mid = size(root);
  boxes.set(root.id, { ...mid, x: -mid.w / 2, y: -mid.h / 2, side: 1, depth: 0, branch: -1 });

  /** children of one parent on one side, stacked round the height `cy` */
  const hang = (
    kids: MapNode[],
    edge: number,
    cy: number,
    side: 1 | -1,
    depth: number,
    branchOf: (i: number) => number,
  ) => {
    const gap = down(depth - 1);
    const all = kids.reduce((s, k) => s + tall.get(k.id)!, 0) + Math.max(0, kids.length - 1) * gap;
    let top = cy - all / 2;
    kids.forEach((k, i) => {
      const s = size(k);
      const h = tall.get(k.id)!;
      const y = top + h / 2;
      const x = side === 1 ? edge + across(depth - 1) : edge - across(depth - 1) - s.w;
      const branch = branchOf(i);
      boxes.set(k.id, { ...s, x, y: y - s.h / 2, side, depth, branch });
      hang(openChildren(k), side === 1 ? x + s.w : x, y, side, depth + 1, () => branch);
      top += h + gap;
    });
  };
  const main = openChildren(root);
  const right =
    layout === "right" ? main.length : splitSides(main.map((k) => tall.get(k.id)! + down(0)));
  hang(main.slice(0, right), mid.w / 2, 0, 1, 1, (i) => i);
  hang(main.slice(right), -mid.w / 2, 0, -1, 1, (i) => right + i);

  const colors = colorsOf(root);
  const lines: Laid["lines"] = [];
  const join = (n: MapNode, depth: number) => {
    const a = boxes.get(n.id)!;
    for (const k of openChildren(n)) {
      const b = boxes.get(k.id)!;
      const x1 = b.side === 1 ? a.x + a.w : a.x;
      const x2 = b.side === 1 ? b.x : b.x + b.w;
      const y1 = a.y + a.h / 2;
      const y2 = b.y + b.h / 2;
      const mx = (x1 + x2) / 2;
      const r = (v: number) => Math.round(v * 10) / 10;
      lines.push({
        from: n.id,
        to: k.id,
        depth,
        color: colors.get(k.id)!,
        d: `M${r(x1)} ${r(y1)}C${r(mx)} ${r(y1)} ${r(mx)} ${r(y2)} ${r(x2)} ${r(y2)}`,
      });
      join(k, depth + 1);
    }
  };
  join(root, 0);
  return { boxes, lines, bounds: around([...boxes.values()]) };
}

export function around(list: { x: number; y: number; w: number; h: number }[]) {
  if (!list.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...list.map((b) => b.x));
  const y = Math.min(...list.map((b) => b.y));
  return {
    x,
    y,
    w: Math.max(...list.map((b) => b.x + b.w)) - x,
    h: Math.max(...list.map((b) => b.y + b.h)) - y,
  };
}

export interface Eye {
  x: number;
  y: number;
  k: number;
}
export const [MIN_ZOOM, MAX_ZOOM] = [0.12, 3];
/** The view that shows `b` whole in a window of this size. */
export function fitTo(b: Laid["bounds"], view: Size, most = 1.4, edge = 24): Eye {
  const k = Math.min(
    most,
    Math.max(
      MIN_ZOOM,
      Math.min((view.w - 2 * edge) / Math.max(1, b.w), (view.h - 2 * edge) / Math.max(1, b.h)),
    ),
  );
  return { k, x: view.w / 2 - (b.x + b.w / 2) * k, y: view.h / 2 - (b.y + b.h / 2) * k };
}
/** Zoom keeping the point under the pointer still. */
export function zoomAt(e: Eye, px: number, py: number, by: number): Eye {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, e.k * by));
  return { k, x: px - ((px - e.x) / e.k) * k, y: py - ((py - e.y) / e.k) * k };
}

/** The node an arrow key goes to. */
export function stepTo(
  root: MapNode,
  boxes: Map<string, Placed>,
  from: string,
  key: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight",
): string {
  const a = boxes.get(from);
  if (!a) return root.id;
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  let best = from;
  let far = Infinity;
  for (const [id, b] of boxes) {
    if (id === from) continue;
    const dx = b.x + b.w / 2 - ax;
    const dy = b.y + b.h / 2 - ay;
    const along =
      key === "ArrowUp" ? -dy : key === "ArrowDown" ? dy : key === "ArrowLeft" ? -dx : dx;
    if (along <= 4) continue;
    const off = key === "ArrowUp" || key === "ArrowDown" ? Math.abs(dx) * 3 : Math.abs(dy) * 1.5;
    if (along + off < far) [far, best] = [along + off, id];
  }
  return best;
}
