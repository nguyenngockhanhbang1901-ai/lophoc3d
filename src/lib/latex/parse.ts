// A LaTeX file as the blocks of a Word document (pure): paragraphs, formulas, tables, lists,
// pictures and the questions of the ex_test package. What is not understood is named, not hidden.
import {
  argument,
  balanced,
  collectMacros,
  expand,
  isEscaped,
  option,
  skipSpace,
  withoutComments,
} from "./macros";

export interface Look {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  mono?: boolean;
  color?: string;
  /** points */
  size?: number;
  va?: "sup" | "sub";
}
export type Figure =
  | { kind: "tikz"; code: string; preamble: string }
  /** width and height in points, or a scale; both missing = the picture's own size */
  | { kind: "file"; name: string; width?: number; height?: number; scale?: number };
export type Inline =
  | ({ t: "text"; s: string } & Look)
  | { t: "math"; tex: string; display: boolean; color?: string }
  | { t: "fig"; fig: Figure }
  | { t: "br" };
export type Align = "left" | "center" | "right" | "both";
export interface Para {
  k: "p";
  inl: Inline[];
  align: Align;
  style?: "title" | "h1" | "h2" | "h3";
  /** levels of indent; `mark` hangs before the first line */
  indent: number;
  mark?: Inline[];
}
export interface Cell {
  blocks: Block[];
  span: number;
  rows: number;
  /** hidden below a cell that spans rows */
  covered: boolean;
  align: Align;
  fill?: string;
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}
export interface Table {
  k: "table";
  /** points; null = as wide as what is in it */
  widths: (number | null)[];
  full: boolean;
  rows: Cell[][];
  align: Align;
}
export type Block =
  | Para
  | Table
  /** things side by side: \immini, minipages. Shares of the width */
  | { k: "side"; cells: Block[][]; widths: number[] }
  | { k: "choices"; options: { blocks: Block[]; right: boolean }[]; tf: boolean }
  | { k: "page" };

export interface Parsed {
  blocks: Block[];
  figures: Figure[];
  /** commands and environments passed over */
  unknown: string[];
}
export interface ParseOptions {
  /** "\loigiai" */
  solutions?: boolean;
  /** \input{…}, by name with or without .tex */
  files?: Map<string, string>;
}

/** The text width of the page made by docx.ts: A4 with 2 cm at each side. */
export const TEXT_WIDTH = 482;

export function lengthPt(s: string): number | undefined {
  const m =
    /^\s*(-?[\d.,]*)\s*(\\(?:text|line|column|h)(?:width|size)|pt|cm|mm|in|em|ex|bp|px)/.exec(s);
  if (!m) return undefined;
  const n = m[1] === "" ? 1 : m[1] === "-" ? -1 : Number(m[1]!.replace(",", "."));
  const unit = m[2]!.startsWith("\\")
    ? TEXT_WIDTH
    : { pt: 1, bp: 1, px: 0.75, cm: 28.35, mm: 2.835, in: 72, em: 12, ex: 5.2 }[m[2]!]!;
  return Number.isFinite(n) ? n * unit : undefined;
}

const COLORS: Record<string, string> = {
  black: "000000",
  red: "FF0000",
  blue: "0000FF",
  green: "008000",
  cyan: "00AEEF",
  magenta: "EC008C",
  yellow: "FFF200",
  orange: "FF8000",
  violet: "800080",
  purple: "BF0040",
  brown: "BF8040",
  gray: "808080",
  darkgray: "404040",
  lightgray: "BFBFBF",
  teal: "008080",
  olive: "808000",
  lime: "BFFF00",
  pink: "FFBFBF",
  white: "FFFFFF",
};
/** "red", "blue!50", "red!50!blue": mixed as xcolor does. */
export function colorOf(name: string, own: Map<string, string>): string | undefined {
  const parts = name.trim().split("!");
  const hex = (n: string) => own.get(n) ?? COLORS[n.toLowerCase()];
  let at = hex(parts[0]!);
  if (!at) return undefined;
  for (let i = 1; i < parts.length; i += 2) {
    const share = Number(parts[i]) / 100;
    const other = hex(parts[i + 1] ?? "white");
    if (!Number.isFinite(share) || !other) return at;
    at = [0, 2, 4]
      .map((k) =>
        Math.round(
          parseInt(at!.slice(k, k + 2), 16) * share +
            parseInt(other.slice(k, k + 2), 16) * (1 - share),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase();
  }
  return at;
}

/** Cut at `&` or `\\` that belong to this level only. */
export function cut(s: string, at: "&" | "\\\\"): string[] {
  const out: string[] = [];
  let from = 0;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\") {
      if (s[i + 1] === "\\") {
        if (at === "\\\\" && depth === 0) {
          out.push(s.slice(from, i));
          i++;
          if (s[i + 1] === "*") i++;
          const [o, next] = s[i + 1] === "[" ? option(s, i + 1) : [null, i + 1];
          // \\[2pt] is a distance; \\ [a] in a formula is not
          if (o !== null && lengthPt(o) !== undefined) i = next - 1;
          from = i + 1;
        } else i++;
        continue;
      }
      const env = /^\\(begin|end)\{/.exec(s.slice(i, i + 8));
      if (env) depth += env[1] === "begin" ? 1 : -1;
      else if (at === "\\\\" && depth === 0 && /^\\tabularnewline/.test(s.slice(i, i + 16))) {
        out.push(s.slice(from, i));
        i += 14;
        from = i + 1;
        continue;
      }
      i++;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === at && depth === 0) {
      out.push(s.slice(from, i));
      from = i + 1;
    }
  }
  out.push(s.slice(from));
  return out;
}

/** What stands between \begin{name} (just read, `i` after it) and its \end, and where that ends. */
function environment(s: string, i: number, name: string): [string, number] {
  const re = new RegExp(`\\\\(begin|end)\\{${name.replace(/[*]/g, "\\*")}\\}`, "g");
  re.lastIndex = i;
  let depth = 1;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m[1] === "begin") depth++;
    else if (--depth === 0) return [s.slice(i, m.index), m.index + m[0].length];
  }
  return [s.slice(i), s.length];
}

const ALIGNED = "aligned|align\\*?|alignedat|split|eqnarray\\*?|flalign\\*?|alignat\\*?";
/**
 * A formula KaTeX and Word both read: systems keep one column, and where lines are to stand under
 * each other the sign & goes on into Word's own equation array, which means the same there.
 */
export function readyMath(tex: string): string {
  let s = tex
    .replace(
      /\\(?:label|vspace|hspace)\*?\{[^{}]*\}|\\(?:nonumber|notag|allowbreak|break)(?![a-zA-Z])/g,
      "",
    )
    .replace(/\\tag\*?\{([^{}]*)\}/g, "\\quad($1)")
    .replace(/\\(?:mbox|textnormal|textup)(?=\s*\{)/g, "\\text")
    .replace(/\\hfill(?![a-zA-Z])/g, "\\quad ")
    .replace(/\\(?:kern|hskip)\s*-?[\d.]+\s*(?:pt|em|mm|cm)/g, "");
  const begin = new RegExp(`\\\\begin\\{(${ALIGNED})\\}`);
  for (let round = 0; round < 40; round++) {
    const m = begin.exec(s);
    if (!m) break;
    let at = m.index + m[0].length;
    const [body, end] = environment(s, at, m[1]!);
    let inside = body;
    if (/alignat|alignedat/.test(m[1]!)) inside = inside.slice(argument(inside, 0)[1]);
    at = option(inside, 0)[1];
    // a [t] of \begin{aligned}[t], not a bracket of the formula
    if (at && /^\s*\[[tbc]\]/.test(inside)) inside = inside.slice(at);
    let rows = cut(inside, "\\\\").map((r) => cut(r, "&"));
    if (rows.length > 1 && rows.at(-1)!.join("").trim() === "") rows = rows.slice(0, -1);
    if (rows.every((r) => r.length > 1 && !r[0]!.trim())) rows = rows.map((r) => r.slice(1));
    s =
      s.slice(0, m.index) +
      `\\begin{gathered}${rows.map((r) => r.map((c) => c.trim()).join(" \\& ")).join(" \\\\ ")}\\end{gathered}` +
      s.slice(end);
  }
  return s.trim();
}

interface Column {
  align: Align;
  width: number | null;
}
interface Spec {
  columns: Column[];
  /** a line before column i; one more at the end */
  lines: boolean[];
}
export function columnSpec(spec: string): Spec {
  let s = spec;
  for (let m = /\*\s*\{(\d+)\}\s*/.exec(s); m; m = /\*\s*\{(\d+)\}\s*/.exec(s)) {
    const [inner, end] = argument(s, m.index + m[0].length);
    s = s.slice(0, m.index) + inner.repeat(Math.min(50, Number(m[1]))) + s.slice(end);
  }
  const columns: Column[] = [];
  const lines: boolean[] = [false];
  let next: Align | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "|") lines[columns.length] = true;
    else if (/[@!<]/.test(c)) i = argument(s, i + 1)[1] - 1;
    else if (c === ">") {
      const [what, end] = argument(s, i + 1);
      if (/\\centering|\\Centering/.test(what)) next = "center";
      else if (/\\raggedleft/.test(what)) next = "right";
      else if (/\\raggedright/.test(what)) next = "left";
      i = end - 1;
    } else if (/[lcrSXLCRJYZpmbMP]/.test(c)) {
      let width: number | null = null;
      if (s[skipSpace(s, i + 1)] === "{" && /[pmbMP]/.test(c)) {
        const [w, end] = argument(s, i + 1);
        width = lengthPt(w) ?? null;
        i = end - 1;
      }
      const align: Align = /[lpmbXLJ]/.test(c) ? "left" : /[rR]/.test(c) ? "right" : "center";
      columns.push({ align: next ?? align, width });
      lines[columns.length] = false;
      next = null;
    }
  }
  return { columns, lines };
}

const SIZES: Record<string, number> = {
  tiny: 6,
  scriptsize: 8,
  footnotesize: 9,
  small: 10.5,
  normalsize: 12,
  large: 14,
  Large: 16,
  LARGE: 18,
  huge: 22,
  Huge: 26,
};
const SIGNS: Record<string, string> = {
  ldots: "…",
  dots: "…",
  textellipsis: "…",
  quad: "\u2003",
  qquad: "\u2003\u2003",
  enspace: "\u2002",
  textbullet: "•",
  textdegree: "°",
  degree: "°",
  copyright: "©",
  textbackslash: "\\",
  textasciitilde: "~",
  textasciicircum: "^",
  textbar: "|",
  textless: "<",
  textgreater: ">",
  S: "§",
  P: "¶",
  lq: "‘",
  rq: "’",
  textquotedblleft: "“",
  textquotedblright: "”",
  textendash: "–",
  textemdash: "—",
  dj: "đ",
  DJ: "Đ",
  ohorn: "ơ",
  uhorn: "ư",
  OHORN: "Ơ",
  UHORN: "Ư",
  ae: "æ",
  oe: "œ",
  ss: "ß",
  LaTeX: "LaTeX",
  TeX: "TeX",
  i: "ı",
  hfill: "\t",
  dotfill: " …………………………………… ",
  hrulefill: " ______________________________ ",
  checkmark: "✓",
  phantomsection: "",
};
const ACCENT_MARK: Record<string, string> = {
  "'": "\u0301",
  "`": "\u0300",
  "^": "\u0302",
  "~": "\u0303",
  '"': "\u0308",
  ".": "\u0307",
  "=": "\u0304",
  u: "\u0306",
  v: "\u030c",
  c: "\u0327",
  d: "\u0323",
  h: "\u0309",
};
/** Commands with nothing to show; the number is how many arguments go with them. */
const SILENT: Record<string, number> = Object.fromEntries([
  ...(
    "noindent indent par centering raggedright raggedleft smallskip medskip bigskip hfil vfil vfill null relax " +
    "sloppy maketitle tableofcontents newline strut protect allowbreak nopagebreak samepage boldmath unboldmath " +
    "selectfont normalfont rmfamily sffamily upshape mdseries displaystyle leavevmode ignorespaces unskip " +
    "restoregeometry onehalfspacing doublespacing singlespacing frontmatter mainmatter backmatter appendix hline " +
    "boncot haicot motcot bonchu makeatletter makeatother begingroup endgroup bgroup egroup dongcham"
  )
    .split(" ")
    .map((w) => [w, 0]),
  ...(
    "label vspace pagestyle thispagestyle pagenumbering usetikzlibrary usepgfplotslibrary bibliographystyle bibliography " +
    "Opensolutionfile Closesolutionfile Writetofile hyphenation input include addtocounter index " +
    "pgfplotsset tikzset geometry hypersetup captionsetup setlist linespread usepackage documentclass " +
    "tabcolsep setstretch columnbreak color@ graphicspath DeclareGraphicsExtensions"
  )
    .split(" ")
    .map((w) => [w, 1]),
  ...("setlength addtolength setcounter fontsize settowidth numberwithin newtheorem renewcommand definecolor@"
    .split(" ")
    .map((w) => [w, 2]) as [string, number][]),
]);
const MATH_ENV = /^(equation|align|alignat|gather|multline|eqnarray|flalign|displaymath|math)\*?$/;
const TIKZ_ENV = /^(tikzpicture|tikzcd|circuitikz|pspicture)$/;
const TABLE_ENV = /^(tabular\*?|tabularx|tabulary|longtable|tabu|supertabular|array)$/;
const LIST_ENV = /^(itemize|enumerate|enumEX|listEX|tasks|description|itemchoice|enumerate\*)$/;
const QUESTION_ENV = /^(ex|bt|vd|EX|baitap|cau|question)$/;
const THEOREMS: Record<string, string> = {
  dl: "Định lí",
  dn: "Định nghĩa",
  tc: "Tính chất",
  hq: "Hệ quả",
  nx: "Nhận xét",
  note: "Chú ý",
  luuy: "Lưu ý",
  dang: "Dạng",
  theorem: "Định lí",
  definition: "Định nghĩa",
  proof: "Chứng minh",
  example: "Ví dụ",
  remark: "Nhận xét",
};

class Page {
  blocks: Block[] = [];
  private cur: Inline[] = [];
  mark: Inline[] | undefined;
  align: Align;
  indent: number;
  style: Para["style"];
  /** minipages follow each other on one line until something else comes */
  open = false;
  constructor(align: Align = "both", indent = 0) {
    this.align = align;
    this.indent = indent;
  }
  put(x: Inline) {
    if (x.t === "text") {
      if (!this.cur.length || this.cur.at(-1)!.t === "br") {
        const s = x.s.replace(/^[ \n]+/, "");
        if (!s) return;
        x = { ...x, s };
      }
      const last = this.cur.at(-1);
      if (last?.t === "text") {
        if (/[ ]$/.test(last.s) && x.s.startsWith(" ")) x = { ...x, s: x.s.slice(1) };
        const { s: a, ...l1 } = last;
        const { s: b, ...l2 } = x;
        if (JSON.stringify(l1) === JSON.stringify(l2)) {
          this.cur[this.cur.length - 1] = { ...last, s: a + b };
          return;
        }
      }
    }
    this.open = false;
    this.cur.push(x);
  }
  /** The number of a question when nothing else is on its line yet. */
  takeLead(): Inline | null {
    const [a, ...rest] = this.cur;
    if (rest.length || a?.t !== "text" || !a.b || !/^(Câu|Bài|Ví dụ) \d+\. *$/.test(a.s))
      return null;
    this.cur = [];
    return a;
  }
  end() {
    const inl = this.cur;
    while (inl.at(-1)?.t === "br") inl.pop();
    const last = inl.at(-1);
    if (last?.t === "text") {
      const s = last.s.replace(/[ \n]+$/, "");
      if (s) inl[inl.length - 1] = { ...last, s };
      else inl.pop();
    }
    if (inl.length || this.mark) {
      this.blocks.push({
        k: "p",
        inl,
        align: this.align,
        indent: this.indent,
        ...(this.style ? { style: this.style } : {}),
        ...(this.mark ? { mark: this.mark } : {}),
      });
      this.mark = undefined;
    }
    this.cur = [];
  }
  add(...b: Block[]) {
    this.end();
    this.open = false;
    this.blocks.push(...b);
  }
}

const letters = (n: number) => String.fromCharCode(97 + ((n - 1) % 26));
const roman = (n: number) =>
  (
    [
      [10, "x"],
      [9, "ix"],
      [5, "v"],
      [4, "iv"],
      [1, "i"],
    ] as const
  ).reduce((o, [v, r]) => {
    while (n >= v) {
      o += r;
      n -= v;
    }
    return o;
  }, "");
export function marker(pattern: string | null, n: number, level: number): string {
  if (pattern === null) return [`${n}.`, `${letters(n)})`, `${roman(n)}.`][Math.min(level, 2)]!;
  const p = pattern
    .replace(/\\(?:bfseries|itshape|bf|it|color\{[^}]*\}|textbf|textit|upshape|normalfont)/g, "")
    .replace(/[{}]/g, "");
  const star = /\\(arabic|alph|Alph|roman|Roman)\s*\*/;
  if (star.test(p))
    return p.replace(star, (_, k: string) =>
      k === "arabic"
        ? `${n}`
        : k === "alph"
          ? letters(n)
          : k === "Alph"
            ? letters(n).toUpperCase()
            : k === "roman"
              ? roman(n)
              : roman(n).toUpperCase(),
    );
  // the short form of the enumerate package: [a)], [(1)], [Bài 1.]
  return p.replace(/(1|(?<![\p{L}])[aAiI](?![\p{L}]))/u, (c) =>
    c === "1"
      ? `${n}`
      : c === "a"
        ? letters(n)
        : c === "A"
          ? letters(n).toUpperCase()
          : c === "i"
            ? roman(n)
            : roman(n).toUpperCase(),
  );
}

export function parseLatex(source: string, o: ParseOptions = {}): Parsed {
  const figures: Figure[] = [];
  const unknown = new Set<string>();
  const colors = new Map<string, string>();
  const theorems = new Map(Object.entries(THEOREMS));
  let question = 0;
  const section = [0, 0, 0];

  let text = withoutComments(source);
  for (let round = 0; round < 10 && o.files?.size; round++) {
    const before: string = text;
    text = text.replace(/\\(?:input|include|subfile)\s*\{([^{}]+)\}/g, (whole, name: string) => {
      const base = name
        .trim()
        .replace(/^.*\//, "")
        .replace(/\.tex$/i, "")
        .toLowerCase();
      const got = o.files!.get(base);
      return got === undefined ? whole : withoutComments(got);
    });
    if (text === before) break;
  }
  for (const m of text.matchAll(/\\definecolor\s*\{([^}]+)\}\s*\{(\w+)\}\s*\{([^}]+)\}/g)) {
    const n = m[3]!.split(",").map(Number);
    const hex = (v: number) => Math.round(v).toString(16).padStart(2, "0").toUpperCase();
    if (m[2] === "HTML") colors.set(m[1]!, m[3]!.trim().toUpperCase());
    else if (m[2] === "RGB") colors.set(m[1]!, n.map(hex).join(""));
    else if (m[2] === "rgb") colors.set(m[1]!, n.map((v) => hex(v * 255)).join(""));
    else if (m[2] === "gray") colors.set(m[1]!, hex(n[0]! * 255).repeat(3));
  }
  for (const m of text.matchAll(/\\newtheorem\*?\s*\{(\w+)\}\s*(?:\[\w+\])?\s*\{([^}]+)\}/g))
    theorems.set(m[1]!, m[2]!);
  const { text: plain, macros } = collectMacros(text);
  text = expand(plain, macros);

  const doc = /\\begin\s*\{document\}/.exec(text);
  const head = doc ? text.slice(0, doc.index) : "";
  if (doc) text = environment(text, doc.index + doc[0].length, "document")[0];
  // what a TikZ picture may need from before it
  const forFigures = [
    ...`${head}\n${text}`.matchAll(
      /\\(?:tikzset|pgfplotsset|definecolor|tikzstyle|usetikzlibrary|colorlet|tdplotsetmaincoords)(?![A-Za-z])/g,
    ),
  ]
    .map((m) => {
      const s = `${head}\n${text}`;
      let at = m.index + m[0].length;
      if (m[0] === "\\tikzstyle") {
        const end = /^\s*(?:\{[^}]*\}|[^=]+)\s*=\s*/.exec(s.slice(at));
        if (!end) return "";
        at += end[0].length;
        const b = option(s, at);
        return b[0] === null ? "" : s.slice(m.index, b[1]);
      }
      const n = m[0] === "\\definecolor" ? 3 : /colorlet|tdplot/.test(m[0]) ? 2 : 1;
      for (let k = 0; k < n; k++) at = argument(s, at)[1];
      return s.slice(m.index, at);
    })
    .filter(Boolean)
    .join("\n");
  const meta = (name: string) => {
    const m = new RegExp(`\\\\${name}\\s*(?=\\{)`).exec(`${head}${text}`);
    return m ? argument(`${head}${text}`, m.index + m[0].length)[0] : "";
  };

  const figure = (f: Figure): Inline => {
    figures.push(f);
    return { t: "fig", fig: f };
  };
  const inlineOf = (s: string, look: Look): Inline[] => {
    const p = new Page();
    walk(s, look, p);
    p.end();
    return p.blocks.flatMap((b) => (b.k === "p" ? b.inl : []));
  };
  const blocksOf = (s: string, look: Look, align: Align = "both"): Block[] => {
    const p = new Page(align);
    walk(s, look, p);
    p.end();
    return p.blocks;
  };

  function math(tex: string, display: boolean, look: Look, p: Page) {
    const t = tex.trim();
    // a table drawn in math mode is a table
    const array = /^(?:\\displaystyle\s*)?\\begin\{array\}\s*(?:\[[tbc]\])?\s*(?=\{)/.exec(t);
    if (array) {
      const [spec, at] = argument(t, array[0].length);
      const [body, end] = environment(t, at, "array");
      if (!t.slice(end).trim() && (spec.includes("|") || /\\hline/.test(body))) {
        p.add(table(body, columnSpec(spec), look, true, "center", false));
        return;
      }
    }
    const ready = readyMath(t);
    if (!ready) return;
    const x: Inline = {
      t: "math",
      tex: ready,
      display,
      ...(look.color ? { color: look.color } : {}),
    };
    if (!display) return p.put(x);
    p.end();
    const was = p.align;
    p.align = "center";
    p.put(x);
    p.end();
    p.align = was;
  }

  function table(
    body: string,
    spec: Spec,
    look: Look,
    inMath: boolean,
    align: Align,
    full: boolean,
  ): Table {
    const n = Math.max(1, spec.columns.length);
    const rows: Cell[][] = [];
    /** lines above row i, per column */
    const across: boolean[][] = [];
    const lineAt = (i: number) => (across[i] ??= Array<boolean>(n).fill(false));
    const spans: number[] = Array<number>(n).fill(0);
    const clean = body.replace(
      /\\(?:endhead|endfirsthead|endfoot|endlastfoot|centering|addlinespace)(?![A-Za-z])(?:\[[^\]]*\])?/g,
      "",
    );
    for (let raw of cut(clean, "\\\\")) {
      let fill: string | undefined;
      for (;;) {
        const m =
          /^\s*\\(hline|toprule|midrule|bottomrule|cline|cmidrule|rowcolor|specialrule|Xhline|hdashline)(?![A-Za-z])/.exec(
            raw,
          );
        if (!m) break;
        let at = m[0].length;
        if (m[1] === "cline" || m[1] === "cmidrule") {
          at = option(raw, at)[1];
          if (raw[skipSpace(raw, at)] === "(") at = raw.indexOf(")", at) + 1;
          const [r, end] = argument(raw, at);
          const [a, b] = r.split("-").map(Number);
          for (let c = a!; c <= (b ?? a!) && c <= n; c++) lineAt(rows.length)[c - 1] = true;
          at = end;
        } else if (m[1] === "rowcolor") {
          at = option(raw, at)[1];
          const [c, end] = argument(raw, at);
          fill = colorOf(c, colors);
          at = end;
        } else {
          if (m[1] === "specialrule") for (let k = 0; k < 3; k++) at = argument(raw, at)[1];
          if (m[1] === "Xhline") at = argument(raw, at)[1];
          across[rows.length] = Array<boolean>(n).fill(true);
        }
        raw = raw.slice(at);
      }
      if (!raw.trim()) continue;
      const row: Cell[] = [];
      let col = 0;
      for (const piece of cut(raw, "&")) {
        if (col >= n) break;
        let inside = piece;
        let span = 1;
        let down = 1;
        let cellAlign = spec.columns[col]?.align ?? "center";
        let left = !!spec.lines[col];
        let right: boolean | null = null;
        let own = fill;
        for (;;) {
          const m = /^\s*\\(multicolumn|multirow|cellcolor)(?![A-Za-z])\*?/.exec(inside);
          if (!m) break;
          let at = m[0].length;
          if (m[1] === "cellcolor") {
            at = option(inside, at)[1];
            const [c, end] = argument(inside, at);
            own = colorOf(c, colors) ?? own;
            inside = inside.slice(end);
            continue;
          }
          if (m[1] === "multirow") at = option(inside, at)[1];
          const [count, a1] = argument(inside, at);
          const a2 = m[1] === "multirow" ? option(inside, a1)[1] : a1;
          const [how, b] = argument(inside, a2);
          const [what, end] = argument(inside, m[1] === "multirow" ? option(inside, b)[1] : b);
          if (m[1] === "multicolumn") {
            span = Math.max(1, Math.min(n - col, Number(count) || 1));
            const s = columnSpec(how);
            cellAlign = s.columns[0]?.align ?? cellAlign;
            left = left || !!s.lines[0];
            right = !!s.lines[1];
          } else down = Math.max(1, Math.abs(Number(count)) || 1);
          inside = what + inside.slice(end);
        }
        const covered = spans[col]! > 0 && !inside.trim();
        for (let k = col; k < col + span; k++)
          spans[k] = covered ? spans[k]! - 1 : Math.max(0, down - 1);
        const words = inside.trim();
        row.push({
          blocks: words
            ? inMath
              ? blocksOf(`$${words}$`, look, cellAlign)
              : blocksOf(words, look, cellAlign)
            : [],
          span,
          rows: down,
          covered,
          align: cellAlign,
          ...(own ? { fill: own } : {}),
          left,
          right: right ?? !!spec.lines[col + span],
          top: false,
          bottom: false,
        });
        col += span;
      }
      for (; col < n; col++) {
        const covered = spans[col]! > 0;
        if (covered) spans[col] = spans[col]! - 1;
        row.push({
          blocks: [],
          span: 1,
          rows: 1,
          covered,
          align: "center",
          left: !!spec.lines[col],
          right: !!spec.lines[col + 1],
          top: false,
          bottom: false,
        });
      }
      rows.push(row);
    }
    rows.forEach((row, r) => {
      let c = 0;
      for (const cell of row) {
        cell.top = !!across[r]?.[c];
        cell.bottom = !!across[r + 1]?.[c];
        c += cell.span;
      }
    });
    return { k: "table", widths: spec.columns.map((c) => c.width), full, rows, align };
  }

  function list(name: string, body: string, look: Look, p: Page) {
    let at = 0;
    let pattern: string | null = null;
    let options: string | null;
    if (name === "listEX" || name === "enumEX") [options, at] = option(body, 0);
    else [options, at] = option(body, 0);
    if (name === "enumEX" || name === "listEX") {
      if (body[skipSpace(body, at)] === "{") at = argument(body, at)[1];
    }
    if (name === "tasks" && body[skipSpace(body, at)] === "(") at = body.indexOf(")", at) + 1;
    if (options !== null) {
      const label = /label\s*=\s*/.exec(options);
      if (label) {
        const rest = options.slice(label.index + label[0].length);
        pattern = rest.startsWith("{") ? argument(rest, 0)[0] : cutComma(rest);
      } else if (!/=/.test(options)) pattern = options;
    }
    const bullets = name === "itemize" && !(pattern && /\\(arabic|alph|Alph|roman)/.test(pattern));
    const inner = body.slice(at);
    p.end();
    const level = p.indent;
    const word = name === "tasks" ? "task" : name === "itemchoice" ? "itemch" : "item";
    const starts: number[] = [];
    let depth = 0;
    const re = new RegExp(`\\\\(begin|end)\\{|\\\\${word}(?![A-Za-z])|[{}]|\\\\.`, "gs");
    for (let m = re.exec(inner); m; m = re.exec(inner)) {
      if (m[1] === "begin") {
        depth++;
        re.lastIndex = m.index + m[0].length - 1;
      } else if (m[1] === "end") {
        depth--;
        re.lastIndex = m.index + m[0].length - 1;
      } else if (m[0] === "{") depth++;
      else if (m[0] === "}") depth--;
      else if (m[0] === `\\${word}` && depth === 0) starts.push(m.index);
    }
    let n = 0;
    starts.forEach((s, k) => {
      const piece = inner.slice(s + word.length + 1, starts[k + 1] ?? inner.length);
      const [own, from] = option(piece, 0);
      n++;
      const sub = new Page(p.align, level + 1);
      const auto = bullets
        ? pattern && !/[a-zA-Z]{3,}/.test(pattern)
          ? pattern.replace(/[{}$\\]/g, "")
          : ["•", "–", "+"][Math.min(level, 2)]!
        : marker(
            name === "tasks" || name === "itemchoice" || name === "enumEX"
              ? (pattern ?? "a)")
              : pattern,
            n,
            level,
          );
      sub.mark =
        own !== null
          ? inlineOf(own, { ...look, ...(name === "description" ? { b: true } : {}) })
          : [{ t: "text", s: auto, ...look }];
      walk(piece.slice(from), look, sub);
      sub.end();
      p.add(...sub.blocks);
    });
  }

  function choices(s: string, i: number, tf: boolean, look: Look, p: Page): number {
    let at = option(s, i)[1];
    const options: { blocks: Block[]; right: boolean }[] = [];
    for (let k = 0; k < 4; k++) {
      const open = skipSpace(s, at);
      const got = balanced(s, open);
      if (!got) break;
      const right = /\\True(?![A-Za-z])/.test(got[0]);
      options.push({
        blocks: blocksOf(got[0].replace(/\\True(?![A-Za-z])/g, ""), look, "left"),
        right,
      });
      at = got[1];
    }
    if (options.length) p.add({ k: "choices", options, tf });
    return at;
  }

  function walk(s: string, start: Look, p: Page) {
    let look = start;
    let words = "";
    const flush = () => {
      if (!words) return;
      const t = words
        .replace(/[ \t\n]+/g, " ")
        .replace(/---/g, "—")
        .replace(/--/g, "–")
        .replace(/``/g, "“")
        .replace(/''/g, "”");
      words = "";
      p.put({ t: "text", s: t, ...look });
    };
    const inside = (inner: string, l: Look = look) => {
      flush();
      walk(inner, l, p);
    };
    for (let i = 0; i < s.length; i++) {
      const c = s[i]!;
      if (c === "\n") {
        const gap = /^\n[ \t]*\n\s*/.exec(s.slice(i));
        if (gap) {
          flush();
          p.end();
          p.open = false;
          i += gap[0].length - 1;
        } else words += " ";
        continue;
      }
      if (c === "~") {
        words += "\u00a0";
        continue;
      }
      if (c === "{") {
        const got = balanced(s, i);
        if (got) {
          inside(got[0]);
          i = got[1] - 1;
        }
        continue;
      }
      if (c === "}") continue;
      if (c === "$") {
        flush();
        const two = s[i + 1] === "$";
        const from = i + (two ? 2 : 1);
        let end = from;
        let depth = 0;
        for (; end < s.length; end++) {
          if (s[end] === "\\") end++;
          else if (s[end] === "{") depth++;
          else if (s[end] === "}") depth--;
          else if (s[end] === "$" && depth <= 0) break;
        }
        math(s.slice(from, end), two, look, p);
        i = end + (two ? 1 : 0);
        continue;
      }
      if (c !== "\\") {
        words += c;
        continue;
      }
      // a command
      const m = /^\\([A-Za-z@]+)\*?/.exec(s.slice(i, i + 60));
      if (!m) {
        const x = s[i + 1] ?? "";
        i++;
        if (x === "\\") {
          flush();
          if (s[i + 1] === "*") i++;
          const [d, next] = s[i + 1] === "[" ? option(s, i + 1) : [null, i + 1];
          if (d !== null && lengthPt(d) !== undefined) i = next - 1;
          p.put({ t: "br" });
        } else if (x === "(" || x === "[") {
          flush();
          const close = x === "(" ? "\\)" : "\\]";
          let end = s.indexOf(close, i);
          while (end > 0 && isEscaped(s, end)) end = s.indexOf(close, end + 1);
          if (end < 0) end = s.length;
          math(s.slice(i + 1, end), x === "[", look, p);
          i = end + 1;
        } else if (ACCENT_MARK[x] && x !== "=" && /[\s{A-Za-z\\]/.test(s[i + 1] ?? "")) {
          const [a, next] = argument(s, i + 1);
          words += accented(x, a);
          i = next - 1;
        } else if (x === "," || x === ";" || x === ":") words += "\u2009";
        else if (x === " " || x === "\n") words += " ";
        else if (x === "/" || x === "-" || x === "!" || x === "@") words += "";
        else words += x;
        continue;
      }
      const name = m[1]!;
      let at = i + m[0].length;
      const past = () => {
        // the spaces after a command's name belong to it
        while (s[at] === " " || s[at] === "\t") at++;
        i = at - 1;
      };
      if (name === "begin") {
        const [env, from] = argument(s, at);
        const [body, end] = environment(s, from, env);
        flush();
        begin(env, body, look, p);
        i = end - 1;
        continue;
      }
      if (name === "end") {
        i = argument(s, at)[1] - 1;
        continue;
      }
      const styled: Record<string, Look> = {
        textbf: { b: true },
        textit: { i: true },
        emph: { i: true },
        textsl: { i: true },
        underline: { u: true },
        uline: { u: true },
        texttt: { mono: true },
        textsuperscript: { va: "sup" },
        textsubscript: { va: "sub" },
        textrm: {},
        textsf: {},
        textsc: {},
        textnormal: {},
        text: {},
        mbox: {},
        fbox: {},
        boxed: {},
        centerline: {},
        indam: { b: true },
        indamm: { b: true },
        innghieng: { i: true },
      };
      if (Object.hasOwn(styled, name)) {
        const [a, end] = argument(s, at);
        inside(a, { ...look, ...styled[name] });
        i = end - 1;
        continue;
      }
      const switched: Record<string, Look> = {
        bfseries: { b: true },
        bf: { b: true },
        itshape: { i: true },
        it: { i: true },
        em: { i: true },
        slshape: { i: true },
        ttfamily: { mono: true },
      };
      if (Object.hasOwn(switched, name)) {
        flush();
        look = { ...look, ...switched[name] };
        past();
        continue;
      }
      if (Object.hasOwn(SIZES, name)) {
        flush();
        const { size: _size, ...rest } = look;
        look = name === "normalsize" ? rest : { ...rest, size: SIZES[name]! };
        past();
        continue;
      }
      if (Object.hasOwn(SIGNS, name)) {
        words += SIGNS[name];
        past();
        if (s[i + 1] === "{" && s[i + 2] === "}") i += 2;
        continue;
      }
      if (name === "color" || name === "textcolor") {
        const [model, a0] = option(s, at);
        const [c1, a1] = argument(s, a0);
        const color =
          model === "HTML" ? c1.toUpperCase() : model === null ? colorOf(c1, colors) : undefined;
        const next = { ...look, ...(color ? { color } : {}) };
        flush();
        if (name === "color") {
          look = next;
          at = a1;
          past();
        } else {
          const [a, end] = argument(s, a1);
          inside(a, next);
          i = end - 1;
        }
        continue;
      }
      const block = () => {
        flush();
        p.end();
      };
      if (/^(section|subsection|subsubsection|chapter|part|paragraph)$/.test(name)) {
        block();
        at = option(s, at)[1];
        const [a, end] = argument(s, at);
        const level = { part: 0, chapter: 0, section: 0, subsection: 1 }[name] ?? 2;
        const starred = m[0].endsWith("*") || name === "paragraph";
        if (!starred) {
          section[level]!++;
          section.fill(0, level + 1);
        }
        const number = starred ? "" : `${section.slice(0, level + 1).join(".")}. `;
        p.blocks.push({
          k: "p",
          inl: [...(number ? [{ t: "text" as const, s: number }] : []), ...inlineOf(a, {})],
          align: "left",
          indent: 0,
          style: (["h1", "h2", "h3"] as const)[level]!,
        });
        i = end - 1;
        continue;
      }
      switch (name) {
        case "par":
        case "newline":
          block();
          past();
          continue;
        case "maketitle": {
          block();
          const was = p.align;
          p.align = "center";
          for (const [k, l] of [
            ["title", { b: true, size: 16 }],
            ["author", {}],
            ["date", { i: true }],
          ] as const) {
            const what = meta(k).replace(/\\today/g, "");
            if (what) walk(what, l, p);
            p.end();
          }
          p.align = was;
          past();
          continue;
        }
        case "title":
        case "author":
        case "date":
          i = argument(s, at)[1] - 1;
          continue;
        case "newpage":
        case "clearpage":
        case "cleardoublepage":
        case "pagebreak":
          flush();
          p.add({ k: "page" });
          past();
          continue;
        case "centering":
          p.align = "center";
          past();
          continue;
        case "verb": {
          const q = s[at]!;
          const end = s.indexOf(q, at + 1);
          flush();
          p.put({ t: "text", s: s.slice(at + 1, end < 0 ? undefined : end), ...look, mono: true });
          i = end < 0 ? s.length : end;
          continue;
        }
        case "href": {
          const [, a1] = argument(s, at);
          const [a, end] = argument(s, a1);
          inside(a);
          i = end - 1;
          continue;
        }
        case "url": {
          const [a, end] = argument(s, at);
          words += a;
          i = end - 1;
          continue;
        }
        case "footnote": {
          const [a, end] = argument(s, option(s, at)[1]);
          words += " (";
          inside(a);
          words += ")";
          i = end - 1;
          continue;
        }
        case "caption": {
          const [a, end] = argument(s, option(s, at)[1]);
          block();
          const was = p.align;
          p.align = "center";
          inside(a, { ...look, i: true });
          p.end();
          p.align = was;
          i = end - 1;
          continue;
        }
        case "ref":
        case "eqref":
        case "pageref":
        case "cite": {
          i = argument(s, option(s, at)[1])[1] - 1;
          words += "…";
          continue;
        }
        case "includegraphics": {
          const [opts, a0] = option(s, at);
          const [file, end] = argument(s, a0);
          const get = (k: string) =>
            new RegExp(`(?:^|,)\\s*${k}\\s*=\\s*([^,\\]]+)`).exec(opts ?? "")?.[1];
          const width = lengthPt(get("width") ?? "");
          const height = lengthPt(get("height") ?? "");
          const scale = Number(get("scale") ?? NaN);
          flush();
          p.put(
            figure({
              kind: "file",
              name: file.trim(),
              ...(width ? { width } : {}),
              ...(height ? { height } : {}),
              ...(scale > 0 ? { scale } : {}),
            }),
          );
          i = end - 1;
          continue;
        }
        case "tikz": {
          const [opts, a0] = option(s, at);
          const from = skipSpace(s, a0);
          let end = from;
          if (s[from] === "{") end = argument(s, from)[1];
          else {
            // up to the ; of this level
            for (let depth = 0; end < s.length; end++) {
              if (s[end] === "\\") end++;
              else if (s[end] === "{") depth++;
              else if (s[end] === "}") depth--;
              else if (s[end] === ";" && depth === 0) break;
            }
            end++;
          }
          flush();
          const code = s.slice(from, end).replace(/^\{([\s\S]*)\}$/, "$1");
          p.put(
            figure({
              kind: "tikz",
              code: `\\begin{tikzpicture}${opts === null ? "" : `[${opts}]`}${code}\\end{tikzpicture}`,
              preamble: forFigures,
            }),
          );
          i = end - 1;
          continue;
        }
        case "scalebox":
        case "resizebox":
        case "rotatebox":
        case "raisebox":
        case "parbox":
        case "colorbox":
        case "adjustbox": {
          let k = argument(s, at)[1];
          k = option(s, k)[1];
          if (name === "resizebox") k = argument(s, k)[1];
          const [a, end] = argument(s, k);
          inside(a);
          i = end - 1;
          continue;
        }
        case "immini":
        case "imminiL": {
          const [, a0] = option(s, at);
          const [a, a1] = argument(s, a0);
          const [b, end] = argument(s, a1);
          // "Câu 3." goes in with the words, not on a line of its own above them
          const lead = p.takeLead();
          block();
          const l = blocksOf(a, look);
          if (lead) {
            const first = l[0];
            if (first?.k === "p") first.inl = [lead, ...first.inl];
            else l.unshift({ k: "p", inl: [lead], align: p.align, indent: 0 });
          }
          const r = blocksOf(b, look, "center");
          p.add({ k: "side", cells: [l, r], widths: [0.62, 0.38] });
          i = end - 1;
          continue;
        }
        case "choice":
        case "choiceEX":
          flush();
          i = choices(s, at, false, look, p) - 1;
          continue;
        case "choiceTF":
        case "choiceTFt":
        case "choiceTFn":
        case "TFchoice":
          flush();
          i = choices(s, at, true, look, p) - 1;
          continue;
        case "shortans":
        case "dapso": {
          const [a, end] = argument(s, option(s, at)[1]);
          block();
          walk(`\\textbf{Đáp án:} ${a}`, look, p);
          p.end();
          i = end - 1;
          continue;
        }
        case "loigiai":
        case "huongdan": {
          const [a, end] = argument(s, at);
          block();
          if (o.solutions !== false) {
            p.blocks.push({
              k: "p",
              inl: [{ t: "text", s: "Lời giải", b: true }],
              align: "center",
              indent: 0,
            });
            p.add(...blocksOf(a, look));
          }
          i = end - 1;
          continue;
        }
        case "True":
          past();
          continue;
        case "Opensolutionfile":
        case "Closesolutionfile":
          i = option(s, argument(s, at)[1])[1] - 1;
          continue;
        case "hspace":
        case "hskip":
          if (s[skipSpace(s, at)] === "{") at = argument(s, at)[1];
          words += "\u2003";
          i = at - 1;
          continue;
      }
      if (ACCENT_MARK[name]) {
        const [a, end] = argument(s, at);
        words += accented(name, a);
        i = end - 1;
        continue;
      }
      if (Object.hasOwn(SILENT, name)) {
        at = option(s, at)[1];
        for (let k = 0; k < SILENT[name]!; k++) at = argument(s, at)[1];
        past();
        continue;
      }
      if (name === "definecolor") {
        for (let k = 0; k < 3; k++) at = argument(s, at)[1];
        i = at - 1;
        continue;
      }
      if (name === "tikzstyle") {
        const eq = s.indexOf("=", at);
        i = option(s, eq + 1)[1] - 1;
        continue;
      }
      // a sign of mathematics written outside of $…$, else something this reader does not know
      if (MATH_WORD.test(name)) {
        flush();
        p.put({ t: "math", tex: `\\${name}`, display: false });
      } else unknown.add(`\\${name}`);
      past();
    }
    flush();
  }

  function begin(env: string, body: string, look: Look, p: Page) {
    if (TIKZ_ENV.test(env)) {
      p.put(
        figure({
          kind: "tikz",
          code: `\\begin{${env}}${body}\\end{${env}}`,
          preamble: forFigures,
        }),
      );
      return;
    }
    if (MATH_ENV.test(env)) {
      const base = env.replace("*", "");
      const inner = /^(align|alignat|eqnarray|flalign|gather|multline)$/.test(base)
        ? `\\begin{${base === "gather" || base === "multline" ? "aligned" : env}}${body}\\end{${base === "gather" || base === "multline" ? "aligned" : env}}`
        : body;
      return math(inner, base !== "math", look, p);
    }
    if (TABLE_ENV.test(env)) {
      let at = 0;
      if (/^(tabular\*|tabularx|tabulary)$/.test(env)) at = argument(body, 0)[1];
      at = option(body, at)[1];
      const [spec, from] = argument(body, at);
      p.add(
        table(
          body.slice(from),
          columnSpec(spec),
          look,
          env === "array",
          p.align === "both" ? "center" : p.align,
          /^(tabular\*|tabularx|tabulary)$/.test(env),
        ),
      );
      return;
    }
    if (LIST_ENV.test(env)) return list(env, body, look, p);
    if (/^(center|flushright|flushleft|figure\*?|table\*?|wrapfigure|wraptable)$/.test(env)) {
      let at = option(body, 0)[1];
      if (env.startsWith("wrap")) {
        at = argument(body, option(body, 0)[1])[1];
        at = argument(body, at)[1];
      }
      const inner = new Page(
        env === "flushright" ? "right" : env === "flushleft" ? "left" : "center",
        p.indent,
      );
      walk(body.slice(at), look, inner);
      inner.end();
      p.add(...inner.blocks);
      return;
    }
    if (env === "minipage") {
      let at = option(body, 0)[1];
      at = option(body, at)[1];
      at = option(body, at)[1];
      const [w, from] = argument(body, at);
      const cell = blocksOf(body.slice(from), look);
      const share = (lengthPt(w) ?? TEXT_WIDTH / 2) / TEXT_WIDTH;
      const joined = p.open;
      p.end();
      const last = p.blocks.at(-1);
      if (joined && last?.k === "side") {
        last.cells.push(cell);
        last.widths.push(share);
      } else p.blocks.push({ k: "side", cells: [cell], widths: [share] });
      p.open = true;
      return;
    }
    if (QUESTION_ENV.test(env)) {
      p.end();
      const from = option(body, 0)[1];
      question++;
      const q = new Page(p.align, p.indent);
      const word = env === "vd" ? "Ví dụ" : env === "bt" || env === "baitap" ? "Bài" : "Câu";
      q.put({ t: "text", s: `${word} ${question}. `, b: true });
      walk(body.slice(from), look, q);
      q.end();
      p.add(...q.blocks);
      return;
    }
    if (env === "verbatim" || env === "lstlisting") {
      p.end();
      for (const line of body.replace(/^\n|\n$/g, "").split("\n")) {
        p.blocks.push({
          k: "p",
          inl: [{ t: "text", s: line, mono: true }],
          align: "left",
          indent: p.indent,
        });
      }
      return;
    }
    const theorem = theorems.get(env);
    if (theorem) {
      p.end();
      const [own, a0] = option(body, 0);
      let from = a0;
      let title = own ?? "";
      if (env === "dang") [title, from] = argument(body, 0);
      walk(`\\textbf{${theorem}${title ? `: ${title}` : ""}.} `, look, p);
      walk(body.slice(from), look, p);
      p.end();
      return;
    }
    if (
      !/^(multicols\*?|document|spacing|quote|quotation|abstract|onehalfspace|tcolorbox|mdframed|framed|frame|subfigure|sloppypar|titlepage|note|boxdn|boxdl|khung4)$/.test(
        env,
      )
    )
      unknown.add(env);
    p.end();
    let at = option(body, 0)[1];
    if (/^(multicols\*?|spacing|subfigure)$/.test(env)) at = argument(body, at)[1];
    walk(body.slice(at), look, p);
    p.end();
  }

  const page = new Page();
  walk(text, {}, page);
  page.end();
  return { blocks: flat(page.blocks), figures, unknown: [...unknown] };
}

const MATH_WORD =
  /^(alpha|beta|gamma|delta|varepsilon|epsilon|theta|lambda|mu|pi|rho|sigma|tau|varphi|phi|omega|Delta|Omega|Sigma|infty|le|ge|leq|geq|ne|neq|pm|times|cdot|div|to|rightarrow|leftarrow|Rightarrow|Leftrightarrow|Leftarrow|in|notin|subset|cup|cap|perp|parallel|angle|triangle|forall|exists|circ|approx|equiv|sim|star|bullet)$/;

function accented(mark: string, a: string): string {
  const inner = a
    .replace(/\\(['`^~".uvcdh])\s*\{?(\\?[A-Za-z]+)\}?/g, (_, m: string, b: string) =>
      accented(m, b),
    )
    .replace(/^\\([ij])$/, "$1")
    .replace(/\\([A-Za-z]+)/g, (_, w: string) => SIGNS[w] ?? "")
    .replace(/[{}\s]/g, "");
  const base = [...inner.normalize("NFD")];
  if (!base.length) return "";
  return (base[0]! + base.slice(1).join("") + ACCENT_MARK[mark]!).normalize("NFC");
}
/** Up to the comma of this level: "label=\alph*), leftmargin=…". */
function cutComma(s: string): string {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}") depth--;
    else if (s[i] === "," && depth === 0) return s.slice(0, i);
  }
  return s;
}
/** One thing "side by side" with nothing is only itself. */
function flat(blocks: Block[]): Block[] {
  return blocks.flatMap((b): Block[] =>
    b.k === "side"
      ? b.cells.length === 1
        ? flat(b.cells[0]!)
        : [{ ...b, cells: b.cells.map(flat) }]
      : [b],
  );
}

/** Only what the page will show: the drawings of left-out solutions are not drawn. */
export function figuresIn(blocks: readonly Block[]): Figure[] {
  return blocks.flatMap((b): Figure[] => {
    switch (b.k) {
      case "p":
        return [...(b.mark ?? []), ...b.inl].flatMap((x) => (x.t === "fig" ? [x.fig] : []));
      case "table":
        return b.rows.flatMap((r) => r.flatMap((c) => figuresIn(c.blocks)));
      case "side":
        return b.cells.flatMap(figuresIn);
      case "choices":
        return b.options.flatMap((o) => figuresIn(o.blocks));
      case "page":
        return [];
    }
  });
}
