// The two keyboards: every key in the place it has on the real one, with the same second and third
// meanings. The drawing is our own.
import { VARS } from "./expr";
import type { Act, Model, State } from "./machine";

export interface Key {
  /** told by a screen reader and used in tests */
  id: string;
  label: string;
  act: Act;
  shift?: [string, Act] | undefined;
  alpha?: [string, Act] | undefined;
  /** the third colour: what it types in "Hệ đếm" and "Số phức" */
  third?: string | undefined;
  /** the word above a key that carries a picture */
  cap?: string | undefined;
  tone?: "num" | "red" | "blue" | "shift" | "alpha" | "word" | undefined;
}
type Two = [string, Act] | undefined;
const k = (
  id: string,
  label: string,
  act: Act,
  shift?: Two,
  alpha?: Two,
  more: Partial<Key> = {},
): Key => ({
  id,
  label,
  act,
  shift,
  alpha,
  ...more,
});
const v = (n: string): [string, Act] => [n, `ins:${n}`];
const num = (n: string, shift?: Two) => k(n, n, `ins:${n}`, shift, undefined, { tone: "num" });
const N = { tone: "num" } as const;

/** head: around the arrows, null where there is nothing; fn: small keys; num: big keys */
export interface Pad {
  /** rows of six places, "nav" stands for the arrows (two places wide on the 580) */
  head: (Key | null)[][];
  fn: Key[][];
  num: Key[][];
}
export const PADS: Record<Model, Pad> = {
  "580": {
    head: [
      [
        k("SHIFT", "SHIFT", "shift", undefined, undefined, { tone: "shift" }),
        k("ALPHA", "ALPHA", "alpha", undefined, undefined, { tone: "alpha" }),
        null,
        null,
        k("MENU", "MENU", "home", ["SETUP", "m:setup"]),
        k("ON", "ON", "on"),
      ],
      [
        k("OPTN", "OPTN", "m:optn"),
        k("CALC", "CALC", "calc", ["SOLVE", "solve"], ["=", "ins:="]),
        null,
        null,
        k("∫", "∫▯", "int", ["d/dx", "diff"], [":", "ins::"]),
        k("x", "x", "ins:x", ["Σ", "sum"], ["Π", "prod"]),
      ],
    ],
    fn: [
      [
        k("frac", "▭/▭", "frac", ["▯▭/▭", "mixedin"], ["÷R", "ins:÷R"]),
        k("√", "√▯", "sqrt", ["∛", "cbrt"], ["(▯)", "rec"]),
        k("x²", "x²", "sq", ["x³", "cube"], undefined, { third: "DEC" }),
        k("x^", "xⁿ", "pow", ["ⁿ√", "root"], undefined, { third: "HEX" }),
        k("log_", "logₐb", "logb", ["10ⁿ", "tenpow"], undefined, { third: "BIN" }),
        k("ln", "ln", "ins:ln(", ["eⁿ", "epow"], undefined, { third: "OCT" }),
      ],
      [
        k("(−)", "(−)", "ins:neg", ["log", "ins:log("], v("A")),
        k("°'\"", "° ' \"", "ins:°", ["FACT", "fact"], v("B")),
        k("x⁻¹", "x⁻¹", "inv", ["x!", "ins:!"], v("C")),
        k("sin", "sin", "ins:sin(", ["sin⁻¹", "ins:sin⁻¹("], v("D")),
        k("cos", "cos", "ins:cos(", ["cos⁻¹", "ins:cos⁻¹("], v("E")),
        k("tan", "tan", "ins:tan(", ["tan⁻¹", "ins:tan⁻¹("], v("F")),
      ],
      [
        k("STO", "STO", "sto", ["RECALL", "rcl"]),
        k("ENG", "ENG", "eng", ["←", "engback"], undefined, { third: "∠ i" }),
        k("(", "(", "ins:(", ["Abs", "abs"], v("x")),
        k(")", ")", "ins:)", [",", "ins:,"], v("y")),
        k("S⇔D", "S⇔D", "sd", ["a b/c", "mixed"], v("z")),
        k("M+", "M+", "mplus", ["M−", "mminus"], v("M")),
      ],
    ],
    num: [
      [
        num("7", ["CONST", "m:const"]),
        num("8", ["CONV", "m:conv"]),
        num("9", ["RESET", "m:reset"]),
        k("DEL", "DEL", "del", ["INS", "ins"], ["UNDO", "undo"], { tone: "red" }),
        k("AC", "AC", "ac", ["OFF", "off"], undefined, { tone: "red" }),
      ],
      [
        num("4"),
        num("5"),
        num("6"),
        k("×", "×", "ins:×", ["nPr", "ins:P"], ["GCD", "ins:GCD("], N),
        k("÷", "÷", "ins:÷", ["nCr", "ins:C'"], ["LCM", "ins:LCM("], N),
      ],
      [
        num("1"),
        num("2"),
        num("3"),
        k("+", "+", "ins:+", ["Pol", "ins:Pol("], ["Int", "ins:Int("], N),
        k("−", "−", "ins:-", ["Rec", "ins:Rec("], ["Intg", "ins:Intg("], N),
      ],
      [
        num("0", ["Rnd", "ins:Rnd("]),
        k(".", ".", "ins:.", ["Ran#", "ins:Ran#"], ["RanInt", "ins:RanInt#("], N),
        k("×10ˣ", "×10ˣ", "ins:E", ["π", "ins:π"], ["e", "ins:e"], N),
        k("Ans", "Ans", "ins:Ans", ["%", "ins:%"], ["PreAns", "ins:PreAns"], N),
        k("=", "=", "eq", ["≈", "approx"], undefined, N),
      ],
    ],
  },
  "880": {
    head: [
      [
        k("ON", "⏻", "on", undefined, undefined, { cap: "ON" }),
        k("HOME", "⌂", "home", undefined, undefined, { cap: "HOME" }),
        null,
        null,
        null,
        k("PAGEUP", "︽", "pageup"),
      ],
      [
        k("SETTINGS", "☰", "m:settings", undefined, undefined, { cap: "SETTINGS" }),
        k("BACK", "↩", "back"),
        null,
        null,
        null,
        k("PAGEDOWN", "︾", "pagedown"),
      ],
      [
        k("SHIFT", "⇧", "shift", undefined, undefined, { tone: "shift", cap: "SHIFT" }),
        k("VARIABLE", "⇄x", "variable", undefined, undefined, { cap: "VARIABLE" }),
        k("FUNCTION", "f(x)", "m:function", undefined, undefined, { cap: "FUNCTION" }),
        null,
        k("CATALOG", "▤", "m:catalog", undefined, undefined, { cap: "CATALOG" }),
        k("TOOLS", "•••", "m:tools", undefined, undefined, { cap: "TOOLS" }),
      ],
    ],
    fn: [
      [
        k("x", "x", "ins:x", ["QR", "qr"]),
        k("frac", "▭/▭", "frac", ["▯▭/▭", "mixedin"]),
        k("√", "√▯", "sqrt", ["ⁿ√", "root"]),
        k("x^", "▯ⁿ", "pow", ["▯⁻¹", "inv"]),
        k("x²", "▯²", "sq", ["log", "ins:log("]),
        k("log_", "logₐb", "logb", ["ln", "ins:ln("]),
      ],
      [
        k("Ans", "Ans", "ins:Ans", ["PreAns", "ins:PreAns"]),
        k("sin", "sin", "ins:sin(", ["sin⁻¹", "ins:sin⁻¹("]),
        k("cos", "cos", "ins:cos(", ["cos⁻¹", "ins:cos⁻¹("]),
        k("tan", "tan", "ins:tan(", ["tan⁻¹", "ins:tan⁻¹("]),
        k("(", "(", "ins:(", ["=", "ins:="]),
        k(")", ")", "ins:)", [",", "ins:,"]),
      ],
    ],
    num: [
      [
        num("7", ["π", "ins:π"]),
        num("8", ["e", "ins:e"]),
        num("9", ["i", "ins:i"]),
        k("DEL", "⌫", "del", ["INS", "ins"], undefined, N),
        k("AC", "AC", "ac", ["OFF", "off"], undefined, N),
      ],
      [
        num("4", v("A")),
        num("5", v("B")),
        num("6", v("C")),
        k("×", "×", "ins:×", undefined, undefined, N),
        k("÷", "÷", "ins:÷", undefined, undefined, N),
      ],
      [
        num("1", v("D")),
        num("2", v("E")),
        num("3", v("F")),
        k("+", "+", "ins:+", ["° ' \"", "ins:°"], undefined, N),
        k("−", "−", "ins:-", ["(−)", "ins:neg"], undefined, N),
      ],
      [
        num("0", v("x")),
        k(".", ".", "ins:.", v("y"), undefined, N),
        k("×10ˣ", "×10ⁿ", "ins:E", v("z"), undefined, N),
        k("FORMAT", "FORMAT", "format", undefined, undefined, { tone: "word" }),
        k("EXE", "EXE", "eq", ["≈", "approx"], undefined, N),
      ],
    ],
  },
};
/** What the key means now, with SHIFT, ALPHA, STO or RECALL pressed before. */
export function meaning(key: Key, s: Pick<State, "mod" | "work">): Act {
  const { mod, work } = s;
  const mode = work.app === "calc" ? work.mode : "";
  if (mod === "shift") {
    if (key.id === "ENG" && mode === "cx") return "ins:∠";
    return key.shift?.[1] ?? key.act;
  }
  if (mod === "alpha") return key.alpha?.[1] ?? key.act;
  if (mod === "sto" || mod === "rcl") {
    const isVar = (a?: Act) => !!a && a.startsWith("ins:") && VARS.includes(a.slice(4));
    if (isVar(key.alpha?.[1])) return key.alpha![1];
  }
  if (key.third) {
    if (mode === "cx" && key.id === "ENG") return "ins:i";
    const base = { DEC: "10", HEX: "16", BIN: "2", OCT: "8" }[key.third];
    if (mode === "base" && base) return `base:${base}`;
  }
  // A to F stand on the second row in base 16
  if (
    work.app === "calc" &&
    work.base === 16 &&
    mode === "base" &&
    /^ins:[A-F]$/.test(key.alpha?.[1] ?? "")
  )
    return key.alpha![1];
  return key.act;
}
/** The keys of a real keyboard. */
export function typed(key: string): Act | null {
  if (/^[0-9.]$/.test(key)) return `ins:${key}`;
  const MAP: Record<string, Act> = {
    ",": "ins:.",
    ";": "ins:,",
    "+": "ins:+",
    "-": "ins:-",
    "*": "ins:×",
    "/": "ins:÷",
    ":": "ins::",
    "(": "ins:(",
    ")": "ins:)",
    "=": "eq",
    Enter: "eq",
    Backspace: "del",
    Delete: "ac",
    Escape: "ac",
    ArrowLeft: "left",
    ArrowRight: "right",
    ArrowUp: "up",
    ArrowDown: "down",
    "^": "pow",
    "!": "ins:!",
    "%": "ins:%",
    x: "ins:x",
    y: "ins:y",
    z: "ins:z",
    p: "ins:π",
    e: "ins:e",
    i: "ins:i",
  };
  if (MAP[key]) return MAP[key]!;
  return /^[A-F]$/.test(key) || key === "M" ? `ins:${key}` : null;
}
