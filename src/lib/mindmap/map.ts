// "Sơ đồ tư duy": the map itself and every change that can be made to it. Pure.
// A map is a tree of short texts with TeX between $…$; the first node is the middle of the map.
import { z } from "zod";

export interface MapNode {
  id: string;
  text: string;
  children: MapNode[];
  /** colour of the branch from here on; without it the branch's own colour */
  color?: string | undefined;
  /** longer words, read on demand */
  note?: string | undefined;
  /** a small picture inside the box (data: or https:) */
  image?: string | undefined;
  /** a web page this node opens */
  link?: string | undefined;
  /** its branches are folded away */
  folded?: boolean | undefined;
}
export type MapLayout = "two" | "right";
export interface MapDoc {
  kind: "mindmap";
  version: 1;
  layout: MapLayout;
  root: MapNode;
}
export const MAX_NODES = 1500;
export const MAX_TEXT = 1000;
export const MAX_NOTE = 4000;
const MAX_DEPTH = 30;

const safeLink = (v: string) => /^https?:\/\//i.test(v);
const safeImage = (v: string) =>
  /^https:\/\//i.test(v) || /^data:image\/(png|jpeg|webp|gif);base64,/i.test(v);

const nodeSchema: z.ZodType<MapNode> = z.lazy(() =>
  z.object({
    id: z.string().min(1).max(60),
    text: z.string().max(MAX_TEXT),
    children: z.array(nodeSchema),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .optional(),
    note: z.string().max(MAX_NOTE).optional(),
    image: z.string().refine(safeImage).optional(),
    link: z.string().max(2000).refine(safeLink).optional(),
    folded: z.boolean().optional(),
  }),
);
const docSchema = z.object({
  kind: z.literal("mindmap"),
  version: z.literal(1),
  layout: z.enum(["two", "right"]),
  root: nodeSchema,
});

/** A saved map, checked; null when it cannot be read. */
export function parseMapDoc(value: unknown): MapDoc | null {
  if (depthOver((value as { root?: unknown } | null)?.root, MAX_DEPTH + 5)) return null;
  const r = docSchema.safeParse(value);
  return r.success ? r.data : null;
}
function depthOver(node: unknown, left: number): boolean {
  const kids = (node as { children?: unknown } | null | undefined)?.children;
  if (!Array.isArray(kids)) return false;
  return left <= 0 || kids.some((k) => depthOver(k, left - 1));
}

export type IdMaker = () => string;
export const newId: IdMaker = () => crypto.randomUUID().slice(0, 13);
export function newDoc(root: MapNode, layout: MapLayout = "two"): MapDoc {
  return { kind: "mindmap", version: 1, layout, root };
}
export const newNode = (text = "", id: IdMaker = newId): MapNode => ({
  id: id(),
  text,
  children: [],
});

/** Every node, top to bottom, with its parent and depth. */
export function walk(
  root: MapNode,
): { node: MapNode; parent: MapNode | null; depth: number; index: number }[] {
  const out: { node: MapNode; parent: MapNode | null; depth: number; index: number }[] = [];
  const go = (node: MapNode, parent: MapNode | null, depth: number, index: number) => {
    out.push({ node, parent, depth, index });
    node.children.forEach((c, i) => go(c, node, depth + 1, i));
  };
  go(root, null, 0, 0);
  return out;
}
export const countNodes = (root: MapNode): number =>
  1 + root.children.reduce((n, c) => n + countNodes(c), 0);
export function findNode(root: MapNode, id: string): MapNode | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}
export function parentOf(root: MapNode, id: string): { parent: MapNode; index: number } | null {
  const i = root.children.findIndex((c) => c.id === id);
  if (i >= 0) return { parent: root, index: i };
  for (const c of root.children) {
    const f = parentOf(c, id);
    if (f) return f;
  }
  return null;
}
const depthOf = (n: MapNode): number => 1 + Math.max(0, ...n.children.map(depthOf));

/** The tree with one node changed; every untouched branch stays the same object. */
export function change(root: MapNode, id: string, fn: (n: MapNode) => MapNode): MapNode {
  if (root.id === id) return fn(root);
  let hit = false;
  const children = root.children.map((c) => {
    if (hit) return c;
    const n = change(c, id, fn);
    if (n !== c) hit = true;
    return n;
  });
  return hit ? { ...root, children } : root;
}
export function patch(root: MapNode, id: string, p: Partial<Omit<MapNode, "id">>): MapNode {
  return change(root, id, (n) => {
    const next = { ...n, ...p };
    for (const k of ["color", "note", "image", "link", "folded"] as const)
      if (!next[k]) delete next[k];
    return next;
  });
}

function roomFor(root: MapNode, more: MapNode): void {
  if (countNodes(root) + countNodes(more) > MAX_NODES)
    throw new Error(`Sơ đồ đã đủ ${MAX_NODES} ô`);
}
/** Put a branch under `parentId`, at `index` (at the end without it). */
export function insert(root: MapNode, parentId: string, node: MapNode, index?: number): MapNode {
  roomFor(root, node);
  const next = change(root, parentId, (n) => {
    const children = [...n.children];
    children.splice(index ?? children.length, 0, node);
    const { folded: _open, ...rest } = n;
    return { ...rest, children };
  });
  if (depthOf(next) > MAX_DEPTH) throw new Error("Sơ đồ quá nhiều tầng");
  return next;
}
export function insertAfter(root: MapNode, id: string, node: MapNode): MapNode {
  const at = parentOf(root, id);
  return at ? insert(root, at.parent.id, node, at.index + 1) : insert(root, root.id, node);
}
/** Take a branch out (the middle of the map stays). */
export function remove(root: MapNode, id: string): MapNode {
  const at = parentOf(root, id);
  return at
    ? change(root, at.parent.id, (n) => ({
        ...n,
        children: n.children.filter((c) => c.id !== id),
      }))
    : root;
}
/** What to select once `id` is gone: the next one, the one before, else the parent. */
export function neighbour(root: MapNode, id: string): string {
  const at = parentOf(root, id);
  if (!at) return root.id;
  const { parent, index } = at;
  return (parent.children[index + 1] ?? parent.children[index - 1] ?? parent).id;
}
/** One place up or down among its brothers. */
export function shift(root: MapNode, id: string, by: 1 | -1): MapNode {
  const at = parentOf(root, id);
  if (!at) return root;
  const to = at.index + by;
  if (to < 0 || to >= at.parent.children.length) return root;
  return change(root, at.parent.id, (n) => {
    const children = [...n.children];
    [children[at.index], children[to]] = [children[to]!, children[at.index]!];
    return { ...n, children };
  });
}
/** Move a branch into, before or after another node; never into itself. */
export function move(
  root: MapNode,
  id: string,
  target: string,
  where: "in" | "before" | "after",
): MapNode {
  const node = findNode(root, id);
  if (!node || id === root.id || id === target || findNode(node, target)) return root;
  const rest = remove(root, id);
  if (where === "in" || target === root.id) return insert(rest, target, node);
  const at = parentOf(rest, target);
  if (!at) return root;
  return insert(rest, at.parent.id, node, at.index + (where === "after" ? 1 : 0));
}
/** The same branch with new ids. */
export function copyOf(node: MapNode, id: IdMaker = newId): MapNode {
  return { ...node, id: id(), children: node.children.map((c) => copyOf(c, id)) };
}
/** Fold everything below `depth`, or open everything (null). */
export function foldFrom(root: MapNode, depth: number | null): MapNode {
  const go = (n: MapNode, d: number): MapNode => {
    const { folded: _f, ...rest } = n;
    const children = n.children.map((c) => go(c, d + 1));
    return depth !== null && d >= depth && children.length
      ? { ...rest, children, folded: true }
      : { ...rest, children };
  };
  return go(root, 0);
}

// ---- as an outline -------------------------------------------------------------------------

/** One line per node, two spaces for each level; a line break inside a node is written " / ". */
export function toOutline(root: MapNode): string {
  const out: string[] = [];
  const line = (t: string) => t.replace(/\s*\n\s*/g, " / ").trim() || "(trống)";
  const go = (n: MapNode, d: number) => {
    out.push(`${"  ".repeat(d)}- ${line(n.text)}`);
    n.children.forEach((c) => go(c, d + 1));
  };
  root.children.forEach((c) => go(c, 0));
  return out.join("\n");
}

/** Branches from an outline: deeper lines (spaces or tabs, with or without a bullet) go under the line above. */
export function parseOutline(text: string, id: IdMaker = newId): MapNode[] {
  const top: MapNode[] = [];
  const open: { indent: number; node: MapNode }[] = [];
  let count = 0;
  for (const raw of text.normalize("NFC").replace(/\r/g, "").split("\n")) {
    if (!raw.trim()) continue;
    const lead = /^[\s\u00a0]*/.exec(raw)![0];
    const indent = [...lead].reduce((n, ch) => n + (ch === "\t" ? 2 : 1), 0);
    const words = raw
      .trim()
      .replace(/^[-–—•▪◦●○*+]\s+/, "")
      .slice(0, MAX_TEXT);
    if (!words) continue;
    if (++count > MAX_NODES) throw new Error(`Dàn ý dài quá ${MAX_NODES} dòng`);
    const node = newNode(words, id);
    while (open.length && open.at(-1)!.indent >= indent) open.pop();
    if (open.length >= MAX_DEPTH - 1) throw new Error("Dàn ý quá nhiều tầng");
    (open.at(-1)?.node.children ?? top).push(node);
    open.push({ indent, node });
  }
  return top;
}
/** Branches typed again as an outline keep the pictures, notes, links and colours of the same lines. */
export function keepExtras(old: MapNode[], fresh: MapNode[]): MapNode[] {
  const left = [...old];
  const key = (n: MapNode) => toOutline({ id: "", text: "", children: [{ ...n, children: [] }] });
  return fresh.map((n) => {
    const i = left.findIndex((o) => key(o) === key(n));
    if (i < 0) return n;
    const [o] = left.splice(i, 1);
    return { ...o!, children: keepExtras(o!.children, n.children) };
  });
}

// ---- undo ----------------------------------------------------------------------------------

export interface Past {
  past: MapDoc[];
  now: MapDoc;
  future: MapDoc[];
  /** the change being typed: more of the same is one step to undo */
  tag: string | null;
}
export const startPast = (now: MapDoc): Past => ({ past: [], now, future: [], tag: null });
export function step(p: Past, next: MapDoc, tag: string | null = null): Past {
  if (next === p.now) return p;
  if (tag !== null && tag === p.tag) return { ...p, now: next, future: [] };
  return { past: [...p.past.slice(-99), p.now], now: next, future: [], tag };
}
export function undo(p: Past): Past {
  const last = p.past.at(-1);
  return last
    ? { past: p.past.slice(0, -1), now: last, future: [p.now, ...p.future], tag: null }
    : p;
}
export function redo(p: Past): Past {
  const [next, ...rest] = p.future;
  return next ? { past: [...p.past, p.now], now: next, future: rest, tag: null } : p;
}
