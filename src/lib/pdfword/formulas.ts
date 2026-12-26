import katex from "katex";
import { katexReady } from "@/lib/katex-text";
import type { Block, Inline } from "@/lib/latex/parse";

/** Formulas the typesetter cannot read. */
export function brokenFormulas(blocks: readonly Block[]): string[] {
  const out: string[] = [];
  const look = (l: readonly Inline[]) => {
    for (const x of l)
      if (x.t === "math")
        try {
          katex.renderToString(katexReady(x.tex), { throwOnError: true, strict: false });
        } catch {
          out.push(`$${x.tex}$`);
        }
  };
  const walk = (l: readonly Block[]) => {
    for (const b of l) {
      if (b.k === "p") look([...(b.mark ?? []), ...b.inl]);
      else if (b.k === "table") b.rows.forEach((r) => r.forEach((c) => walk(c.blocks)));
      else if (b.k === "side") b.cells.forEach(walk);
      else if (b.k === "choices") b.options.forEach((o) => walk(o.blocks));
    }
  };
  walk(blocks);
  return out;
}
