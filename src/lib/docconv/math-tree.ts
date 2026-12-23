// A formula between two file formats. TeX (what the Word and MathType readers give) is parsed by
// KaTeX and turned into this small tree, which omml-write.ts and mtef-write.ts write out. Pure.
import katex from "katex";

export type Accent =
  | "vec" // arrow to the right over the whole
  | "lvec"
  | "lrvec"
  | "hat"
  | "tilde"
  | "bar"
  | "under"
  | "arc"
  | "dot"
  | "ddot";
export type M =
  /** one letter, digit or sign; `v` upright, bold or double-struck letters */
  | { k: "ch"; c: string; v?: "rm" | "bf" }
  | { k: "text"; s: string }
  /** sin, lim, tan… */
  | { k: "fn"; s: string }
  | { k: "space"; w: number }
  | { k: "row"; c: M[] }
  | { k: "frac"; a: M; b: M; bar: boolean }
  | { k: "root"; a: M; n: M | null }
  | { k: "script"; a: M; sub: M | null; sup: M | null }
  /** words under or over something: lim with x → 0, a letter over a letter */
  | { k: "stack"; a: M; under: M | null; over: M | null }
  | { k: "big"; op: string; sub: M | null; sup: M | null; limits: boolean; body: M }
  | { k: "fence"; l: string; r: string; a: M }
  | { k: "accent"; t: Accent; a: M }
  | { k: "brace"; top: boolean; a: M; label: M | null }
  | { k: "arrow"; left: boolean; over: M | null; under: M | null }
  /** `eq`: rows of one thing after another (a system), set left */
  | { k: "table"; rows: M[][]; eq: boolean };

export const row = (c: M[]): M => (c.length === 1 ? c[0]! : { k: "row", c });
export const itemsOf = (m: M | null): M[] => (!m ? [] : m.k === "row" ? m.c.flatMap(itemsOf) : [m]);
const empty = (m: M | null) => itemsOf(m).length === 0;

/** The site's own macro for "song song" is two slanted lines; in Word files it is this sign. */
const MACROS = { "\\ss": "\\mathrel{∥}" };
const OPTIONS = { strict: false as const, throwOnError: true, macros: MACROS, trust: false };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;
const parse = (tex: string): Node[] =>
  (katex as unknown as { __parse: (t: string, o: object) => Node[] }).__parse(tex, {
    ...OPTIONS,
    macros: { ...MACROS },
  });

const seen = new Map<string, string>();
/** "\\le" → "≤", asked of KaTeX's own tables. */
function signOf(text: string): string {
  if (!text.startsWith("\\")) return text === "-" ? "−" : text === "*" ? "∗" : text;
  const had = seen.get(text);
  if (had !== undefined) return had;
  let out = FIXED[text] ?? "";
  if (!out)
    try {
      const html = katex.renderToString(text, { output: "mathml", strict: false });
      out = (/<m[ion][^>]*>([^<]*)</.exec(html)?.[1] ?? "")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
    } catch {
      out = "";
    }
  seen.set(text, out);
  return out;
}
const FIXED: Record<string, string> = {
  "\\@cdots": "⋯",
  "\\varvdots": "⋮",
  "\\ddots": "⋱",
  "\\ldots": "…",
  "\\{": "{",
  "\\}": "}",
  "\\%": "%",
  "\\$": "$",
  "\\#": "#",
  "\\&": "&",
  "\\_": "_",
  "\\|": "‖",
  "\\vert": "|",
  "\\Vert": "‖",
  "\\backslash": "\\",
  "\\langle": "⟨",
  "\\rangle": "⟩",
  "\\lfloor": "⌊",
  "\\rfloor": "⌋",
  "\\lceil": "⌈",
  "\\rceil": "⌉",
  "\\lbrace": "{",
  "\\rbrace": "}",
  "\\lbrack": "[",
  "\\rbrack": "]",
  "\\circ": "°",
  "\\prime": "′",
  "\\cdot": "⋅",
  "\\cdotp": "⋅",
  "\\parallel": "∥",
};
const COMBINING: Record<string, string> = {
  "\\'": "\u0301",
  "\\`": "\u0300",
  "\\^": "\u0302",
  "\\~": "\u0303",
  "\\=": "\u0304",
  "\\u": "\u0306",
  "\\.": "\u0307",
  '\\"': "\u0308",
  "\\r": "\u030a",
  "\\H": "\u030b",
  "\\v": "\u030c",
  "\\c": "\u0327",
};
const ACCENTS: Record<string, Accent> = {
  "\\overrightarrow": "vec",
  "\\vec": "vec",
  "\\overrightharpoon": "vec",
  "\\overleftarrow": "lvec",
  "\\overleftharpoon": "lvec",
  "\\overleftrightarrow": "lrvec",
  "\\widehat": "hat",
  "\\hat": "hat",
  "\\widetilde": "tilde",
  "\\tilde": "tilde",
  "\\bar": "bar",
  "\\dot": "dot",
  "\\ddot": "ddot",
  "\\overgroup": "arc",
  "\\utilde": "tilde",
};
const BIG: Record<string, string> = {
  "\\sum": "∑",
  "\\prod": "∏",
  "\\coprod": "∐",
  "\\int": "∫",
  "\\iint": "∬",
  "\\iiint": "∭",
  "\\oint": "∮",
  "\\bigcup": "⋃",
  "\\bigcap": "⋂",
};
const DOUBLE: Record<string, string> = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ", P: "ℙ" };

function plainText(n: Node): string {
  if (Array.isArray(n)) return n.map(plainText).join("");
  if (n.type === "accent") return (plainText(n.base) + (COMBINING[n.label] ?? "")).normalize("NFC");
  if (n.type === "spacing") return " ";
  if (n.type === "htmlmathml") return plainText(n.mathml);
  if (typeof n.text === "string") return n.text.startsWith("\\") ? signOf(n.text) : n.text;
  if (n.body) return plainText(n.body);
  return "";
}
const delim = (d: string | null | undefined) =>
  !d || d === "." ? "" : signOf(d).replace("<", "⟨").replace(">", "⟩");

const opt = (n: Node): M | null => {
  if (!n) return null;
  const m = one(n);
  return empty(m) ? null : m;
};
const one = (n: Node): M => row(list(Array.isArray(n) ? n : [n]));

function list(nodes: Node[]): M[] {
  const out: M[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    // "\not" is a stroke set before the sign it crosses
    if (n.type === "htmlmathml" && plainText(n.mathml) === "\u0338" && nodes[i + 1]) {
      const [next] = itemsOf(one(nodes[++i]));
      if (next?.k === "ch") out.push({ k: "ch", c: (next.c + "\u0338").normalize("NFC") });
      continue;
    }
    const m = node(n);
    if (!m) continue;
    // a power belongs to the whole number: 90° is not 9 and 0°
    if (m.k === "script" && m.a.k === "ch" && /\d/.test(m.a.c)) {
      const digits: M[] = [m.a];
      while (out.length) {
        const last = out[out.length - 1]!;
        if (last.k !== "ch" || !/[\d,.]/.test(last.c)) break;
        digits.unshift(out.pop()!);
      }
      while (digits.length > 1 && digits[0]!.k === "ch" && !/\d/.test(digits[0]!.c))
        out.push(digits.shift()!);
      out.push({ ...m, a: row(digits) });
      continue;
    }
    if (m.k === "row") out.push(...m.c);
    else out.push(m);
  }
  return withBodies(out);
}
/** What a sum or an integral runs over: up to the next relation sign. */
function withBodies(l: M[]): M[] {
  for (let i = l.length - 1; i >= 0; i--) {
    const m = l[i]!;
    if (m.k !== "big" || !empty(m.body)) continue;
    let j = i + 1;
    while (j < l.length) {
      const x = l[j]!;
      if (x.k === "ch" && /[=<>≤≥≠≈≡⇒⇔→;]/.test(x.c)) break;
      j++;
    }
    const body = l.slice(i + 1, j);
    l.splice(i, j - i, { ...m, body: row(body) });
  }
  return l;
}

const chars = (s: string, v?: "rm" | "bf"): M[] =>
  [...s].map((c): M => (v ? { k: "ch", c, v } : { k: "ch", c }));

function node(n: Node): M | null {
  switch (n.type) {
    case "mathord":
    case "textord":
    case "atom": {
      const c = signOf(n.text);
      return c ? row(chars(c)) : null;
    }
    case "spacing": {
      const w: Record<string, number> = { "\\,": 3, "\\:": 4, "\\;": 5, "\\ ": 6, "\\!": 0 };
      const wide = w[n.text] ?? (/space/.test(n.text) ? 6 : 6);
      return wide ? { k: "space", w: wide } : null;
    }
    case "kern": {
      const { number, unit } = n.dimension;
      const mu = unit === "mu" ? number : number * 18;
      return mu > 1 ? { k: "space", w: mu } : null;
    }
    case "text":
      return { k: "text", s: plainText(n.body) };
    case "ordgroup":
    case "styling":
    case "sizing":
    case "color":
    case "mclass":
    case "pmb":
    case "lap":
    case "vcenter":
    case "hbox":
    case "raisebox":
    case "smash":
    case "enclose":
    case "href":
    case "html":
      return one(n.body);
    case "phantom":
    case "vphantom":
    case "hphantom":
    case "rule":
    case "cr":
    case "infix":
      return null;
    case "htmlmathml":
      return row(chars(plainText(n.mathml)));
    case "font": {
      const body = one(n.body);
      const map = (m: M): M =>
        m.k === "row"
          ? { ...m, c: m.c.map(map) }
          : m.k !== "ch"
            ? m
            : n.font === "mathbb" && DOUBLE[m.c]
              ? { k: "ch", c: DOUBLE[m.c]! }
              : /mathbf|boldsymbol|textbf/.test(n.font)
                ? { ...m, v: "bf" }
                : /mathrm|textrm|mathsf|mathtt/.test(n.font)
                  ? { ...m, v: "rm" }
                  : m;
      return map(body);
    }
    case "genfrac": {
      const f: M = { k: "frac", a: one(n.numer), b: one(n.denom), bar: !!n.hasBarLine };
      return n.leftDelim || n.rightDelim
        ? { k: "fence", l: delim(n.leftDelim), r: delim(n.rightDelim), a: f }
        : f;
    }
    case "sqrt":
      return { k: "root", a: one(n.body), n: opt(n.index) };
    case "overline":
      return { k: "accent", t: "bar", a: one(n.body) };
    case "underline":
      return { k: "accent", t: "under", a: one(n.body) };
    case "accent":
      return { k: "accent", t: ACCENTS[n.label] ?? "hat", a: one(n.base) };
    case "accentUnder":
      return { k: "accent", t: "under", a: one(n.base) };
    case "horizBrace":
      return { k: "brace", top: !!n.isOver, a: one(n.base), label: null };
    case "xArrow":
      return { k: "arrow", left: /left/.test(n.label), over: opt(n.body), under: opt(n.below) };
    case "op":
      return operator(n, null, null);
    case "operatorname":
      return { k: "fn", s: plainText(n.body) };
    case "leftright":
      return { k: "fence", l: delim(n.left), r: delim(n.right), a: one(n.body) };
    case "middle":
    case "delimsizing":
      return row(chars(delim(n.delim)));
    case "array": {
      const rows = (n.body as Node[][]).map((r) => r.map((c) => one(c)));
      const last = rows[rows.length - 1];
      if (last && rows.length > 1 && last.every(empty)) rows.pop();
      const cols = Math.max(1, ...rows.map((r) => r.length));
      const table: M = {
        k: "table",
        rows: rows.map((r) => [...r, ...Array(cols - r.length).fill({ k: "row", c: [] })]),
        eq: cols === 1,
      };
      return table;
    }
    case "supsub":
      return scripts(n);
    case "tag":
      return one(n.body);
    default:
      if (n.body) return one(n.body);
      if (n.base) return one(n.base);
      return null;
  }
}
function operator(n: Node, sub: M | null, sup: M | null): M {
  const big = BIG[n.name as string];
  if (big) return { k: "big", op: big, sub, sup, limits: !!n.limits, body: { k: "row", c: [] } };
  const base: M = n.body
    ? one(n.body)
    : n.symbol
      ? row(chars(signOf(n.name)))
      : { k: "fn", s: (n.name as string).replace(/^\\/, "") };
  if (!sub && !sup) return base;
  if (!n.limits) return { k: "script", a: base, sub, sup };
  // an arc over letters is written \overset{\frown}{AB}
  const over = itemsOf(sup);
  if (!sub && over.length === 1 && over[0]!.k === "ch" && /[⌢⏜]/.test(over[0]!.c))
    return { k: "accent", t: "arc", a: base };
  if (base.k === "brace" && !base.label && !(base.top ? sub : sup))
    return { ...base, label: base.top ? sup : sub };
  return { k: "stack", a: base, under: sub, over: sup };
}
/** ° and ′ stand high by themselves: set as a power they would be tiny and too high. */
function raised(sup: M | null): M | null {
  const l = itemsOf(sup);
  const x = l[0];
  // a power holding only a power, as the readers give "x to the °"
  if (l.length === 1 && x?.k === "script" && empty(x.a) && !x.sub) return raised(x.sup);
  return sup;
}
const HIGH = /^[°′″']$/;
function scripts(n: Node): M {
  const sub = opt(n.sub);
  const sup = raised(opt(n.sup));
  const b = n.base;
  const high = itemsOf(sup);
  if (high.length && high.every((x) => x.k === "ch" && HIGH.test(x.c))) {
    const signs = high.map((x): M => (x.k === "ch" && x.c === "'" ? { k: "ch", c: "′" } : x));
    const base = b ? one(b) : row([]);
    return row([...itemsOf(sub ? { k: "script", a: base, sub, sup: null } : base), ...signs]);
  }
  if (!b) return { k: "script", a: { k: "row", c: [] }, sub, sup };
  if (b.type === "op") return operator(b, sub, sup);
  if (b.type === "operatorname") {
    const a: M = { k: "fn", s: plainText(b.body) };
    return b.limits || b.alwaysHandleSupSub
      ? { k: "stack", a, under: sub, over: sup }
      : { k: "script", a, sub, sup };
  }
  if (b.type === "horizBrace")
    return { k: "brace", top: !!b.isOver, a: one(b.base), label: b.isOver ? sup : sub };
  return { k: "script", a: one(b), sub, sup };
}

/** The tree of a TeX formula; throws when KaTeX cannot read it. */
export const texToTree = (tex: string): M => one(parse(tex));

/** The words of a tree, to compare two formulas whatever they were written in. */
export function outline(m: M | null): string {
  if (!m) return "";
  switch (m.k) {
    case "ch":
      return m.c;
    case "text":
    case "fn":
      return `<${m.s.trim()}>`;
    case "space":
      return "";
    case "row":
      return m.c.map(outline).join("");
    case "frac":
      return `(${outline(m.a)}/${outline(m.b)})`;
    case "root":
      return `√[${outline(m.n)}](${outline(m.a)})`;
    case "script":
      return `${outline(m.a)}_(${outline(m.sub)})^(${outline(m.sup)})`;
    case "stack":
      return `${outline(m.a)}↓(${outline(m.under)})↑(${outline(m.over)})`;
    case "big":
      return `${m.op}(${outline(m.sub)};${outline(m.sup)})${outline(m.body)}`;
    case "fence":
      return `⟦${m.l}${outline(m.a)}${m.r}⟧`;
    case "accent":
      return `${m.t}(${outline(m.a)})`;
    case "brace":
      return `brace${m.top}(${outline(m.a)};${outline(m.label)})`;
    case "arrow":
      return `arrow${m.left}(${outline(m.over)};${outline(m.under)})`;
    case "table":
      return `[${m.rows.map((r) => r.map(outline).join("&")).join("//")}]`;
  }
}
