// Word equations (OMML, the format of Insert → Equation) to LaTeX for KaTeX.
// Covers what school maths uses: fractions, powers/indices, roots, brackets, accents (vector,
// angle hat, bar), sums/integrals, functions, limits, systems (eqArr) and matrices. Unknown
// elements fall back to their content, so a formula never disappears.

export const SYMBOLS: Record<string, string> = {
  "∥": "\\ss ",
  "∦": "\\nparallel ",
  "⊥": "\\perp ",
  "∈": "\\in ",
  "∉": "\\notin ",
  "∋": "\\ni ",
  "⊂": "\\subset ",
  "⊃": "\\supset ",
  "⊆": "\\subseteq ",
  "⊇": "\\supseteq ",
  "⊄": "\\not\\subset ",
  "∩": "\\cap ",
  "∪": "\\cup ",
  "∅": "\\varnothing ",
  "≤": "\\le ",
  "≥": "\\ge ",
  "≠": "\\ne ",
  "≈": "\\approx ",
  "≡": "\\equiv ",
  "∼": "\\sim ",
  "±": "\\pm ",
  "∓": "\\mp ",
  "×": "\\times ",
  "÷": "\\div ",
  "·": "\\cdot ",
  "⋅": "\\cdot ",
  "∞": "\\infty ",
  "→": "\\to ",
  "←": "\\leftarrow ",
  "⇒": "\\Rightarrow ",
  "⇐": "\\Leftarrow ",
  "⇔": "\\Leftrightarrow ",
  "↔": "\\leftrightarrow ",
  "∀": "\\forall ",
  "∃": "\\exists ",
  "∠": "\\angle ",
  "△": "\\triangle ",
  "∆": "\\Delta ",
  "°": "^\\circ ",
  "′": "'",
  "″": "''",
  "…": "\\ldots ",
  "⋯": "\\cdots ",
  "−": "-",
  ℝ: "\\mathbb{R}",
  ℕ: "\\mathbb{N}",
  ℤ: "\\mathbb{Z}",
  ℚ: "\\mathbb{Q}",
  ℂ: "\\mathbb{C}",
  α: "\\alpha ",
  β: "\\beta ",
  γ: "\\gamma ",
  δ: "\\delta ",
  ε: "\\varepsilon ",
  ϵ: "\\epsilon ",
  θ: "\\theta ",
  λ: "\\lambda ",
  μ: "\\mu ",
  π: "\\pi ",
  ρ: "\\rho ",
  σ: "\\sigma ",
  τ: "\\tau ",
  φ: "\\varphi ",
  ϕ: "\\phi ",
  ω: "\\omega ",
  Δ: "\\Delta ",
  Ω: "\\Omega ",
  Σ: "\\Sigma ",
  Π: "\\Pi ",
  Φ: "\\Phi ",
  "{": "\\{",
  "}": "\\}",
  "%": "\\%",
  "#": "\\#",
  "&": "\\&",
  $: "\\$",
  "\\": "\\backslash ",
  "⁡": "",
  "⁢": "",
  "⁣": "",
  "​": "",
};

const FUNCTIONS = new Set([
  "sin",
  "cos",
  "tan",
  "cot",
  "log",
  "ln",
  "lg",
  "exp",
  "lim",
  "max",
  "min",
  "sup",
  "inf",
  "det",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
]);

const NARY: Record<string, string> = {
  "∑": "\\sum",
  "∏": "\\prod",
  "∫": "\\int",
  "∬": "\\iint",
  "∭": "\\iiint",
  "∮": "\\oint",
  "⋃": "\\bigcup",
  "⋂": "\\bigcap",
};

const ACCENT: Record<string, string> = {
  "⃗": "\\overrightarrow",
  "→": "\\overrightarrow",
  "̂": "\\widehat",
  "^": "\\widehat",
  "̄": "\\overline",
  "̅": "\\overline",
  "¯": "\\overline",
  "̃": "\\widetilde",
  "~": "\\widetilde",
  "̇": "\\dot",
  "̈": "\\ddot",
  "⃖": "\\overleftarrow",
  "⃡": "\\overleftrightarrow",
};

const DELIM: Record<string, string> = {
  "(": "(",
  ")": ")",
  "[": "[",
  "]": "]",
  "{": "\\{",
  "}": "\\}",
  "|": "|",
  "‖": "\\|",
  "⟨": "\\langle",
  "⟩": "\\rangle",
  "〈": "\\langle",
  "〉": "\\rangle",
  "⌊": "\\lfloor",
  "⌋": "\\rfloor",
  "⌈": "\\lceil",
  "⌉": "\\rceil",
  "": ".",
};

function children(el: Element, name?: string): Element[] {
  return Array.from(el.children).filter((c) => !name || c.localName === name);
}
function child(el: Element, name: string): Element | undefined {
  return children(el, name)[0];
}
/** m:val of a property child such as <m:begChr m:val="["/>; undefined when absent. */
function prop(el: Element, prName: string, name: string): string | undefined {
  const pr = child(el, prName);
  const p = pr ? child(pr, name) : undefined;
  if (!p) return undefined;
  return p.getAttribute("m:val") ?? p.getAttribute("val") ?? "";
}
function isOn(value: string | undefined): boolean {
  return value !== undefined && value !== "0" && value !== "off" && value !== "false";
}

function group(tex: string): string {
  return `{${tex.trim()}}`;
}

/** Mathematical italic/bold letters (𝐴𝐵, 𝑥…) as plain letters, which KaTeX typesets itself. */
export function plainMathLetters(s: string): string {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if (c >= 0x1d400 && c <= 0x1d6a3) {
      const i = (c - 0x1d400) % 52;
      out += String.fromCharCode(i < 26 ? 65 + i : 97 + i - 26);
    } else if (c >= 0x1d7ce && c <= 0x1d7ff) out += String((c - 0x1d7ce) % 10);
    else if (c === 0x210e) out += "h";
    else out += ch;
  }
  return out;
}

/** Letters only Vietnamese (and other Latin) words have: such a word is text, not variables. */
const LATIN_WORD = /[À-ÖØ-öø-ÿĀ-ſƠ-ưẠ-ỹ]/;
const TEXT_WORDS = new Set(["khi", "hay", "va", "neu", "voi", "thi"]);
const isTextWord = (w: string) =>
  /\p{L}/u.test(w) && (LATIN_WORD.test(w) || TEXT_WORDS.has(w.toLowerCase()));
const escText = (w: string) => w.replace(/([\\{}$&#%_^~])/g, "\\$1");

const symbols = (t: string) => Array.from(t, (ch) => SYMBOLS[ch] ?? ch).join("");
/** A run of letters: function names typed as plain letters ("sinα", "2cosx") are functions. */
const NAME = /arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|log|lim|ln/g;
function letters(t: string): string {
  if (FUNCTIONS.has(t)) return `\\${t} `;
  let out = "";
  let at = 0;
  for (const m of t.matchAll(NAME)) {
    out += `${symbols(t.slice(at, m.index))}\\${m[0]} `;
    at = m.index + m[0].length;
  }
  return out + symbols(t.slice(at));
}

/** The letters of a run; Word keeps ℤ typed from its menu as a Z in "double-struck" script. */
const DOUBLE: Record<string, string> = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ" };
function runText(r: Element): string {
  const t = children(r, "t")
    .map((x) => x.textContent ?? "")
    .join("");
  return prop(r, "rPr", "scr") === "double-struck" ? t.replace(/[RNZQC]/g, (c) => DOUBLE[c]!) : t;
}

function textRun(rawIn: string, plain: boolean): string {
  const raw = plainMathLetters(rawIn);
  const word = raw.trim();
  if (plain && word && /[^\x20-\x7e]|[a-z]{2,}/i.test(word) && !FUNCTIONS.has(word.toLowerCase()))
    return `\\text{${escText(raw)}}`;
  if (FUNCTIONS.has(word) && word === raw) return `\\${word} `;
  // words typed inside an equation ("nếu", "khi", "và") stay upright text with their spaces;
  // everything else is maths, where spaces mean nothing. Split into spaces, letter runs and the
  // rest ("2nếu" = "2" + "nếu").
  const tokens = raw.match(/\s+|\p{L}+|[^\s\p{L}]+/gu) ?? [];
  let out = "";
  let words: string[] = []; // text words waiting, with the spaces between them
  const flush = () => {
    if (words.length) out += `\\text{${escText(words.join(""))}}`;
    words = [];
  };
  tokens.forEach((t, i) => {
    if (/^\s+$/.test(t)) {
      const next = tokens[i + 1];
      // a space of a set width was put there on purpose
      if (t.includes("\u2005")) {
        flush();
        out += "\\ ";
      } else if (words.length && next && isTextWord(next)) words.push(" ");
      else {
        const near = words.length > 0 || (next !== undefined && isTextWord(next));
        flush();
        out += near ? "\\ " : " ";
      }
    } else if (isTextWord(t)) words.push(t);
    else {
      flush();
      out += /^\p{L}/u.test(t) ? letters(t) : symbols(t);
    }
  });
  flush();
  return out;
}

/** Plain flag of a run (m:nor), so neighbouring runs of the same kind are read as one text. */
function runPlain(r: Element): boolean {
  const rPr = child(r, "rPr");
  return !!(rPr && child(rPr, "nor"));
}
function convertAll(els: Element[]): string {
  // Word and PowerPoint split one word over several runs ("n", "ế", "u"): read them together
  let out = "";
  for (let i = 0; i < els.length; i++) {
    const el = els[i]!;
    if (el.localName !== "r") {
      out += convert(el);
      continue;
    }
    const plain = runPlain(el);
    let text = "";
    let j = i;
    for (; j < els.length && els[j]!.localName === "r" && runPlain(els[j]!) === plain; j++)
      text += runText(els[j]!);
    out += textRun(text, plain);
    i = j - 1;
  }
  return out;
}

function inner(el: Element | undefined): string {
  return el ? convertAll(children(el)) : "";
}

export function convert(el: Element): string {
  switch (el.localName) {
    case "oMathPara":
    case "oMath":
    case "e":
    case "num":
    case "den":
    case "sub":
    case "sup":
    case "deg":
    case "lim":
    case "fName":
    case "box":
    case "borderBox":
    case "phant":
    case "argPr":
      return el.localName.endsWith("Pr") ? "" : convertAll(children(el));
    case "r":
      return textRun(runText(el), runPlain(el));
    case "f": {
      const type = prop(el, "fPr", "type");
      const num = inner(child(el, "num"));
      const den = inner(child(el, "den"));
      if (type === "lin") return `${group(num)}/${group(den)}`;
      if (type === "noBar") return `\\genfrac{}{}{0pt}{}${group(num)}${group(den)}`;
      return `\\frac${group(num)}${group(den)}`;
    }
    case "sSup":
      return `${group(inner(child(el, "e")))}^${group(inner(child(el, "sup")))}`;
    case "sSub":
      return `${group(inner(child(el, "e")))}_${group(inner(child(el, "sub")))}`;
    case "sSubSup":
      return `${group(inner(child(el, "e")))}_${group(inner(child(el, "sub")))}^${group(inner(child(el, "sup")))}`;
    case "sPre":
      return `{}_${group(inner(child(el, "sub")))}^${group(inner(child(el, "sup")))}${group(inner(child(el, "e")))}`;
    case "rad": {
      const deg = inner(child(el, "deg")).trim();
      const hide = isOn(prop(el, "radPr", "degHide"));
      return !hide && deg
        ? `\\sqrt[${deg}]${group(inner(child(el, "e")))}`
        : `\\sqrt${group(inner(child(el, "e")))}`;
    }
    case "d": {
      const beg = prop(el, "dPr", "begChr") ?? "(";
      const end = prop(el, "dPr", "endChr") ?? ")";
      const sep = prop(el, "dPr", "sepChr") ?? "|";
      const parts = children(el, "e").map((e) => inner(e));
      const left = DELIM[beg] ?? beg;
      const right = DELIM[end] ?? end;
      return `\\left${left}${parts.join(` ${DELIM[sep] ?? sep} `)}\\right${right}`;
    }
    case "acc": {
      const chr = prop(el, "accPr", "chr") ?? "̂";
      const cmd = ACCENT[chr] ?? "\\widehat";
      return `${cmd}${group(inner(child(el, "e")))}`;
    }
    case "bar": {
      const pos = prop(el, "barPr", "pos");
      return `${pos === "bot" ? "\\underline" : "\\overline"}${group(inner(child(el, "e")))}`;
    }
    case "groupChr": {
      const chr = prop(el, "groupChrPr", "chr") ?? "⏟";
      const pos = prop(el, "groupChrPr", "pos") ?? "bot";
      const body = group(inner(child(el, "e")));
      if (chr === "⏞" || (chr === "⏟" && pos === "top")) return `\\overbrace${body}`;
      if (chr === "⏟") return `\\underbrace${body}`;
      if (chr === "⏜" || chr === "⌢") return `\\overset{\\frown}${body}`;
      if (chr === "→")
        return pos === "top" ? `\\overrightarrow${body}` : `\\underrightarrow${body}`;
      return body;
    }
    case "nary": {
      const chr = prop(el, "naryPr", "chr") ?? "∫";
      const op = NARY[chr] ?? chr;
      const sub = isOn(prop(el, "naryPr", "subHide")) ? "" : inner(child(el, "sub")).trim();
      const sup = isOn(prop(el, "naryPr", "supHide")) ? "" : inner(child(el, "sup")).trim();
      return `${op}${sub ? `_${group(sub)}` : ""}${sup ? `^${group(sup)}` : ""} ${inner(child(el, "e"))}`;
    }
    case "func": {
      const name = inner(child(el, "fName")).trim();
      const plainName = name.replace(/^\\/, "").trim();
      const head = FUNCTIONS.has(plainName)
        ? `\\${plainName}`
        : /^[a-z]+$/i.test(name)
          ? `\\operatorname{${name}}`
          : name;
      return `${head} ${inner(child(el, "e"))}`;
    }
    case "limLow": {
      const base = inner(child(el, "e")).trim();
      const lim = inner(child(el, "lim"));
      const word = base.replace(/^\\/, "").trim();
      // as Word and PowerPoint show it: the limit under "lim", also inside a line
      if (FUNCTIONS.has(word)) return `\\${word}\\limits_${group(lim)} `;
      return `\\underset${group(lim)}${group(base)}`;
    }
    case "limUpp":
      return `\\overset${group(inner(child(el, "lim")))}${group(inner(child(el, "e")))}`;
    case "eqArr":
      // each row at full size, as Word and PowerPoint draw a system or a piecewise function
      return `\\begin{array}{l}${children(el, "e")
        .map((e) => {
          const row = inner(e).trim();
          return /\\frac|\\lim|\\sum|\\int/.test(row) ? `\\displaystyle ${row}` : row;
        })
        .join(" \\\\ ")}\\end{array}`;
    case "m": {
      const rows = children(el, "mr").map((r) =>
        children(r, "e")
          .map((e) => inner(e))
          .join(" & "),
      );
      return `\\begin{matrix}${rows.join(" \\\\ ")}\\end{matrix}`;
    }
    case "sPrePr":
    case "rPr":
    case "ctrlPr":
      return "";
    default:
      if (el.localName.endsWith("Pr")) return "";
      return convertAll(children(el));
  }
}

/** LaTeX for one <m:oMath> or <m:oMathPara>, tidied for KaTeX. */
export function ommlToLatex(el: Element): string {
  return convert(el)
    .replace(/\s+/g, " ")
    .replace(/ ([_^}])/g, "$1")
    .trim();
}
