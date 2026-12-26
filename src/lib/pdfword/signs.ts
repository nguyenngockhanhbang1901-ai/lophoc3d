// Names of signs: old fonts that number their signs in their own way (Symbol, MT Extra, the
// Vietnamese TCVN3 fonts), and how each sign is written in LaTeX.

const pairs = (s: string): Record<string, string> =>
  Object.fromEntries(
    s
      .trim()
      .split(/\s+/)
      .map((p) => [p[0]!, p.slice(1)]),
  );

/** Adobe Symbol: MathType's Greek and operators. */
const SYMBOL_LOW =
  " !∀#∃%&∍()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεϕγηιφκλμνοπθρστυϖωξψζ{|}∼";
const SYMBOL_HIGH =
  "€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪�〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭";
/** MT Extra, MathType's own: arrows over letters come in pieces "uuur". */
const EXTRA: Record<number, string> = {
  0x6c: "ℓ",
  0x4b: "…",
  0x4c: "⋯",
  0x4d: "⋮",
  0x4f: "⋱",
  0x72: "\u20d7",
  0x75: "⎯",
  0x73: "\u20d6",
  0x6d: "∓",
  0x68: "ℏ",
  0x50: "∥",
  0x6f: "∘",
  0xb5: "\u0302",
  0xb6: "\u0302",
  0xb7: "\u0302",
  0xb8: "\u0302",
  0xbb: "⌢",
  0xbc: "⌢",
  0xbd: "⌢",
  0x54: "⏟",
};
const TCVN = pairs(
  "µà ¸á ¶ả ·ã ¹ạ ¨ă »ằ ¾ắ ¼ẳ ½ẵ Æặ ©â Çầ Êấ Èẩ Éẫ Ëậ ®đ Ìè Ðé Îẻ Ïẽ Ñẹ ªê Òề Õế Óể Ôễ Öệ ×ì Ýí Øỉ Üĩ Þị ßò ãó áỏ âõ äọ «ô åồ èố æổ çỗ éộ ¬ơ êờ íớ ëở ìỡ îợ ïù óú ñủ òũ ôụ \u00adư õừ øứ öử ÷ữ ùự úỳ ýý ûỷ üỹ þỵ ¡Ă ¢Â §Đ £Ê ¤Ô ¥Ơ ¦Ư",
);
/** Pieces of tall brackets as Adobe numbers them. */
const ADOBE = "⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪⎮⎞⎟⎠⎤⎥⎦⎫⎬⎭";

/** The sign a font means, whatever its number is. */
export function signOf(ch: string, code: number, font: string): string {
  const name = font.replace(/^[A-Z]{6}\+/, "");
  let c = ch;
  let n = c.codePointAt(0) ?? 0;
  if (n >= 0xf8eb && n <= 0xf8fe) {
    const i = n - 0xf8eb;
    return ADOBE[i] ?? c;
  }
  if (n >= 0xf000 && n <= 0xf0ff) n -= 0xf000;
  if (/mt[-_ ]?extra/i.test(name)) {
    const k = n < 0x100 && n > 0x20 ? n : code & 0xff;
    return EXTRA[k] ?? EXTRA[code & 0xff] ?? c;
  }
  if (/symbol/i.test(name) && !/opensymbol|segoe|wingdings/i.test(name)) {
    // named by the PDF already
    if (n > 0xff || (n < 0x100 && c.charCodeAt(0) < 0x100 && !/[A-Za-z"$'@\\^`~\x80-\xff]/.test(c)))
      return c;
    if (n >= 0x20 && n < 0x7f) return SYMBOL_LOW[n - 0x20] ?? c;
    if (n >= 0xa0 && n <= 0xfe) return SYMBOL_HIGH[n - 0xa0] ?? c;
  }
  if (/^\.?vn[a-z]/i.test(name) && name.startsWith(".")) {
    const v = TCVN[c] ?? c;
    c = /H($|[-,])/.test(name) ? v.toLocaleUpperCase("vi") : v;
    return c;
  }
  if (c.length === 1 && c.charCodeAt(0) >= 0xf000 && c.charCodeAt(0) <= 0xf0ff)
    return n >= 0x20 && n < 0x7f ? String.fromCharCode(n) : c;
  return c;
}

/** Signs that are mathematics wherever they stand. */
export const TEX: Record<string, string> = {
  α: "\\alpha",
  β: "\\beta",
  γ: "\\gamma",
  δ: "\\delta",
  ε: "\\varepsilon",
  ϵ: "\\epsilon",
  ζ: "\\zeta",
  η: "\\eta",
  θ: "\\theta",
  ϑ: "\\vartheta",
  ι: "\\iota",
  κ: "\\kappa",
  λ: "\\lambda",
  μ: "\\mu",
  ν: "\\nu",
  ξ: "\\xi",
  π: "\\pi",
  ρ: "\\rho",
  σ: "\\sigma",
  ς: "\\varsigma",
  τ: "\\tau",
  υ: "\\upsilon",
  φ: "\\varphi",
  ϕ: "\\phi",
  χ: "\\chi",
  ψ: "\\psi",
  ω: "\\omega",
  Γ: "\\Gamma",
  Δ: "\\Delta",
  "∆": "\\Delta",
  Θ: "\\Theta",
  Λ: "\\Lambda",
  Ξ: "\\Xi",
  Π: "\\Pi",
  Σ: "\\Sigma",
  Φ: "\\Phi",
  Ψ: "\\Psi",
  Ω: "\\Omega",
  "=": "=",
  "+": "+",
  "−": "-",
  "±": "\\pm",
  "∓": "\\mp",
  "×": "\\times",
  "÷": "\\div",
  "⋅": "\\cdot",
  "·": "\\cdot",
  "∗": "*",
  "⁄": "/",
  "<": "<",
  ">": ">",
  "≤": "\\le",
  "⩽": "\\leqslant",
  "≥": "\\ge",
  "⩾": "\\geqslant",
  "≠": "\\ne",
  "≈": "\\approx",
  "≡": "\\equiv",
  "≅": "\\cong",
  "∼": "\\sim",
  "∽": "\\backsim",
  "∝": "\\propto",
  "∞": "\\infty",
  "→": "\\to",
  "⟶": "\\longrightarrow",
  "←": "\\leftarrow",
  "↔": "\\leftrightarrow",
  "↦": "\\mapsto",
  "⇒": "\\Rightarrow",
  "⟹": "\\Rightarrow",
  "⇐": "\\Leftarrow",
  "⇔": "\\Leftrightarrow",
  "⟺": "\\Leftrightarrow",
  "∈": "\\in",
  "∉": "\\notin",
  "∋": "\\ni",
  "⊂": "\\subset",
  "⊆": "\\subseteq",
  "⊄": "\\not\\subset",
  "⊃": "\\supset",
  "⊇": "\\supseteq",
  "∩": "\\cap",
  "∪": "\\cup",
  "∅": "\\varnothing",
  "∖": "\\setminus",
  "∀": "\\forall",
  "∃": "\\exists",
  "∧": "\\wedge",
  "∨": "\\vee",
  "¬": "\\neg",
  "⊥": "\\perp",
  "⟂": "\\perp",
  "∥": "\\parallel",
  "⫽": "\\parallel",
  "∦": "\\nparallel",
  "∠": "\\angle",
  "△": "\\triangle",
  "∂": "\\partial",
  "∇": "\\nabla",
  "∴": "\\therefore",
  "⋯": "\\cdots",
  "⋮": "\\vdots",
  "⋱": "\\ddots",
  ℓ: "\\ell",
  "⋮̸": "\\not\\vdots",
  "∘": "\\circ",
  "◦": "\\circ",
  "°": "^\\circ",
  "′": "'",
  "″": "''",
  "‴": "'''",
  "∑": "\\sum",
  "∏": "\\prod",
  "∫": "\\int",
  "∬": "\\iint",
  "∭": "\\iiint",
  "∮": "\\oint",
  "⋃": "\\bigcup",
  "⋂": "\\bigcap",
  "⟨": "\\langle",
  "〈": "\\langle",
  "⟩": "\\rangle",
  "〉": "\\rangle",
  "‖": "\\|",
  ℝ: "\\mathbb{R}",
  ℕ: "\\mathbb{N}",
  ℤ: "\\mathbb{Z}",
  ℚ: "\\mathbb{Q}",
  ℂ: "\\mathbb{C}",
  "∣": "\\mid",
  "⊕": "\\oplus",
  "⊗": "\\otimes",
};
/** After one of these, or before it, a number is part of the formula. */
export const JOINS = /^(?:[=+−±∓×÷⋅·∗<>≤⩽≥⩾≠≈≡≅∼∽∝→⟶←↔↦⇒⟹⇐⇔⟺∈∉∋⊂⊆⊄⊃⊇∩∪∖∀∃∧∨⊥⟂∥⫽∦∣])$/u;
export const FUNCTIONS = new Set(
  "sin cos tan cot tg cotg sec csc arcsin arccos arctan arccot log ln lg lim max min exp".split(
    " ",
  ),
);
export const functionTex = (w: string) =>
  w === "tg" || w === "cotg" || w === "arccot" ? `\\operatorname{${w}}` : `\\${w}`;
