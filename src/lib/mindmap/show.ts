// "Trình chiếu": the middle and the main branches are there from the start, then one idea at a time.
import { walk, type MapNode } from "./map";
import { openChildren } from "./layout";

export interface ShowStep {
  /** nodes that appear at this step */
  ids: string[];
  /** the main branch being talked about */
  branch: string;
}
export function showSteps(root: MapNode, by: "idea" | "branch"): ShowStep[] {
  const out: ShowStep[] = [];
  for (const b of openChildren(root)) {
    const ids: string[] = [];
    const go = (n: MapNode) =>
      openChildren(n).forEach((c) => {
        ids.push(c.id);
        go(c);
      });
    go(b);
    if (by === "branch") {
      if (ids.length) out.push({ ids, branch: b.id });
    } else for (const id of ids) out.push({ ids: [id], branch: b.id });
  }
  return out;
}
export function unseenAfter(steps: ShowStep[], done: number): Set<string> {
  return new Set(steps.slice(done).flatMap((s) => s.ids));
}
/** A main branch with everything open under it. */
export function branchIds(root: MapNode, id: string): string[] {
  const b = root.children.find((c) => c.id === id);
  if (!b) return [root.id];
  const out: string[] = [];
  const go = (n: MapNode) => {
    out.push(n.id);
    openChildren(n).forEach(go);
  };
  go(b);
  return out;
}
export function branchOf(root: MapNode, id: string): string | null {
  return root.children.find((b) => walk(b).some((w) => w.node.id === id))?.id ?? null;
}
