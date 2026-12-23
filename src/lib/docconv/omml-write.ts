// A formula tree as Word's own Equation (OMML), as text. Pure.
import { itemsOf, type Accent, type M } from "./math-tree";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ACCENT: Record<Exclude<Accent, "under" | "bar" | "arc">, string> = {
  vec: "\u20d7",
  lvec: "\u20d6",
  lrvec: "\u20e1",
  hat: "\u0302",
  tilde: "\u0303",
  dot: "\u0307",
  ddot: "\u0308",
};

/** A function's name, alone or with an index or a limit. */
const named = (x: M): boolean =>
  x.k === "fn" || ((x.k === "stack" || x.k === "script") && itemsOf(x.a)[0]?.k === "fn");
const stops = (x: M) => x.k === "ch" && /[=<>≤≥≠≈≡+−±⇒⇔→,;)\]}|]/.test(x.c);

/** `rPr`: the run's own look (size, colour), carried over from the words around. */
export function writeOmml(m: M, rPr = ""): string {
  const w = `<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>${rPr}</w:rPr>`;
  const run = (s: string, style = "") =>
    s ? `<m:r>${style}${w}<m:t xml:space="preserve">${esc(s)}</m:t></m:r>` : "";
  const PLAIN = '<m:rPr><m:sty m:val="p"/></m:rPr>';
  const BOLD = '<m:rPr><m:sty m:val="b"/></m:rPr>';
  const slot = (tag: string, x: M | null) => `<m:${tag}>${x ? put([x]) : ""}</m:${tag}>`;

  function put(l: M[]): string {
    const c = l.flatMap(itemsOf);
    let out = "";
    let word = "";
    let look = "";
    const flush = () => {
      out += run(word, look);
      word = "";
    };
    for (let i = 0; i < c.length; i++) {
      const x = c[i]!;
      if (x.k === "ch") {
        const style = x.v === "rm" ? PLAIN : x.v === "bf" ? BOLD : "";
        if (style !== look) flush();
        look = style;
        word += x.c;
        continue;
      }
      flush();
      look = "";
      if (!named(x)) {
        out += item(x);
        continue;
      }
      // sin, lim… and what it is applied to, as Word keeps them
      let j = i + 1;
      while (c[j]?.k === "space") j++;
      const from = j;
      let depth = 0;
      for (; j < c.length; j++) {
        const y = c[j]!;
        const sign = y.k === "ch" ? y.c : "";
        if (!depth && (named(y) || stops(y))) break;
        if (/[([{]/.test(sign)) depth++;
        else if (/[)\]}]/.test(sign)) depth--;
      }
      out +=
        j > from
          ? `<m:func><m:fName>${item(x)}</m:fName><m:e>${put(c.slice(from, j))}</m:e></m:func>`
          : item(x);
      if (j > from) i = j - 1;
    }
    flush();
    return out;
  }
  function item(x: M): string {
    switch (x.k) {
      case "row":
        return put(x.c);
      case "ch":
        return run(x.c);
      case "text":
        return run(x.s, "<m:rPr><m:nor/></m:rPr>");
      case "fn":
        return run(x.s, PLAIN);
      case "space":
        return run(x.w >= 18 ? "\u2003" : x.w >= 6 ? "\u2005" : "\u2009");
      case "frac":
        return `<m:f>${x.bar ? "" : '<m:fPr><m:type m:val="noBar"/></m:fPr>'}${slot("num", x.a)}${slot("den", x.b)}</m:f>`;
      case "root":
        return `<m:rad>${x.n ? "" : '<m:radPr><m:degHide m:val="1"/></m:radPr>'}${slot("deg", x.n)}${slot("e", x.a)}</m:rad>`;
      case "script":
        return x.sub && x.sup
          ? `<m:sSubSup>${slot("e", x.a)}${slot("sub", x.sub)}${slot("sup", x.sup)}</m:sSubSup>`
          : x.sub
            ? `<m:sSub>${slot("e", x.a)}${slot("sub", x.sub)}</m:sSub>`
            : `<m:sSup>${slot("e", x.a)}${slot("sup", x.sup)}</m:sSup>`;
      case "stack": {
        let s = put([x.a]);
        if (x.under) s = `<m:limLow><m:e>${s}</m:e>${slot("lim", x.under)}</m:limLow>`;
        if (x.over) s = `<m:limUpp><m:e>${s}</m:e>${slot("lim", x.over)}</m:limUpp>`;
        return s;
      }
      case "big":
        return (
          `<m:nary><m:naryPr><m:chr m:val="${x.op}"/><m:limLoc m:val="${x.limits ? "undOvr" : "subSup"}"/>` +
          `${x.sub ? "" : '<m:subHide m:val="1"/>'}${x.sup ? "" : '<m:supHide m:val="1"/>'}</m:naryPr>` +
          `${slot("sub", x.sub)}${slot("sup", x.sup)}${slot("e", x.body)}</m:nary>`
        );
      case "fence":
        return `<m:d><m:dPr><m:begChr m:val="${esc(x.l)}"/><m:endChr m:val="${esc(x.r)}"/></m:dPr>${slot("e", x.a)}</m:d>`;
      case "accent":
        if (x.t === "bar" || x.t === "under")
          return `<m:bar><m:barPr><m:pos m:val="${x.t === "bar" ? "top" : "bot"}"/></m:barPr>${slot("e", x.a)}</m:bar>`;
        if (x.t === "arc")
          return `<m:groupChr><m:groupChrPr><m:chr m:val="⏜"/><m:pos m:val="top"/><m:vertJc m:val="bot"/></m:groupChrPr>${slot("e", x.a)}</m:groupChr>`;
        return `<m:acc><m:accPr><m:chr m:val="${ACCENT[x.t]}"/></m:accPr>${slot("e", x.a)}</m:acc>`;
      case "brace": {
        const s = `<m:groupChr><m:groupChrPr><m:chr m:val="${x.top ? "⏞" : "⏟"}"/><m:pos m:val="${x.top ? "top" : "bot"}"/><m:vertJc m:val="${x.top ? "bot" : "top"}"/></m:groupChrPr>${slot("e", x.a)}</m:groupChr>`;
        if (!x.label) return s;
        const tag = x.top ? "limUpp" : "limLow";
        return `<m:${tag}><m:e>${s}</m:e>${slot("lim", x.label)}</m:${tag}>`;
      }
      case "arrow": {
        const at = x.over ? "top" : "bot";
        const s = `<m:groupChr><m:groupChrPr><m:chr m:val="${x.left ? "←" : "→"}"/><m:pos m:val="${at === "top" ? "bot" : "top"}"/></m:groupChrPr>${slot("e", x.over ?? x.under)}</m:groupChr>`;
        return x.over && x.under
          ? `<m:limLow><m:e>${s}</m:e>${slot("lim", x.under)}</m:limLow>`
          : s;
      }
      case "table":
        if (x.eq) return `<m:eqArr>${x.rows.map((r) => slot("e", r[0]!)).join("")}</m:eqArr>`;
        return `<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="${x.rows[0]?.length ?? 1}"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs></m:mPr>${x.rows
          .map((r) => `<m:mr>${r.map((e) => slot("e", e)).join("")}</m:mr>`)
          .join("")}</m:m>`;
    }
  }
  return `<m:oMath>${put([m])}</m:oMath>`;
}
