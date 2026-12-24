// The two keyboards. Our own drawing, arranged so that a pupil finds the same key in about the
// same place on their own calculator.
import type { Act, Model, State } from "./machine";
import { VARS } from "./expr";

export interface Key {
  /** told by a screen reader and used in tests */
  id: string;
  label: string;
  act: Act;
  shift?: [string, Act] | undefined;
  alpha?: [string, Act] | undefined;
  tone?: "num" | "red" | "blue" | "shift" | "alpha" | "small" | undefined;
}
const k = (
  id: string,
  label: string,
  act: Act,
  shift?: [string, Act],
  alpha?: [string, Act],
  tone?: Key["tone"],
): Key => ({ id, label, act, shift, alpha, tone });
const v = (n: string): [string, Act] => [n, `ins:${n}`];
const num = (n: string, shift?: [string, Act], alpha?: [string, Act]) =>
  k(n, n, `ins:${n}`, shift, alpha, "num");

/** rows of keys; the arrows are drawn apart */
export const PADS: Record<Model, { top: [Key[], Key[]]; fn: Key[][]; num: Key[][] }> = {
  "580": {
    top: [
      [
        k("SHIFT", "SHIFT", "shift", undefined, undefined, "shift"),
        k("ALPHA", "ALPHA", "alpha", undefined, undefined, "alpha"),
      ],
      [k("MENU", "MENU", "home", ["SETUP", "settings"]), k("ON", "ON", "on")],
    ],
    fn: [
      [
        k("OPTN", "OPTN", "optn"),
        k("CALC", "CALC", "calc", ["SOLVE", "solve"], ["=", "ins:="]),
        k("∫", "∫", "int", ["d/dx", "diff"]),
        k("x", "x", "ins:x", ["Σ", "sum"]),
      ],
      [
        k("frac", "▭/▭", "frac"),
        k("√", "√", "sqrt", ["∛", "cbrt"]),
        k("x²", "x²", "sq", ["x³", "cube"]),
        k("x^", "xⁿ", "pow", ["ⁿ√", "root"]),
        k("log_", "logₐb", "logb", ["10ˣ", "tenpow"]),
        k("ln", "ln", "ins:ln(", ["eˣ", "epow"]),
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
        k("ENG", "ENG", "eng"),
        k("(", "(", "ins:(", ["Abs", "abs"]),
        k(")", ")", "ins:)", [";", "ins:,"], v("x")),
        k("S⇔D", "S⇔D", "sd", ["hỗn số", "mixed"], v("y")),
        k("M+", "M+", "mplus", ["M−", "mminus"], v("M")),
      ],
    ],
    num: [
      [
        num("7"),
        num("8"),
        num("9"),
        k("DEL", "DEL", "del", undefined, undefined, "red"),
        k("AC", "AC", "ac", ["OFF", "off"], undefined, "red"),
      ],
      [
        num("4"),
        num("5"),
        num("6"),
        k("×", "×", "ins:×", ["nPr", "ins:P"], ["GCD", "ins:GCD("], "num"),
        k("÷", "÷", "ins:÷", ["nCr", "ins:C'"], ["LCM", "ins:LCM("], "num"),
      ],
      [
        num("1"),
        num("2"),
        num("3"),
        k("+", "+", "ins:+", undefined, ["Int", "ins:Int("], "num"),
        k("−", "−", "ins:-", undefined, undefined, "num"),
      ],
      [
        num("0", ["Rnd", "ins:Rnd("]),
        k(".", ",", "ins:.", ["Ran#", "ins:Ran#"], ["RanInt", "ins:RanInt#("], "num"),
        k("×10ˣ", "×10ˣ", "ins:E", ["π", "ins:π"], ["e", "ins:e"], "num"),
        k("Ans", "Ans", "ins:Ans", ["%", "ins:%"], undefined, "num"),
        k("=", "=", "eq", ["≈", "approx"], undefined, "num"),
      ],
    ],
  },
  "880": {
    top: [
      [k("HOME", "HOME", "home"), k("SETTINGS", "SETUP", "settings")],
      [k("BACK", "↩", "back"), k("ON", "⏻", "on", ["OFF", "off"])],
    ],
    fn: [
      [
        k("SHIFT", "SHIFT", "shift", undefined, undefined, "shift"),
        k("VARIABLE", "VARIABLE", "variable", undefined, undefined, "small"),
        k("FUNCTION", "FUNCTION", "function", undefined, undefined, "small"),
        k("CATALOG", "CATALOG", "catalog", undefined, undefined, "small"),
        k("TOOLS", "TOOLS", "tools", undefined, undefined, "small"),
      ],
      [
        k("x", "x", "ins:x"),
        k("frac", "▭/▭", "frac"),
        k("√", "√", "sqrt", ["ⁿ√", "root"]),
        k("x^", "xⁿ", "pow", ["x⁻¹", "inv"]),
        k("x²", "x²", "sq", ["logₐb", "logb"]),
        k("eˣ", "eˣ", "epow", ["ln", "ins:ln("]),
      ],
      [
        k("Ans", "Ans", "ins:Ans"),
        k("sin", "sin", "ins:sin(", ["sin⁻¹", "ins:sin⁻¹("]),
        k("cos", "cos", "ins:cos(", ["cos⁻¹", "ins:cos⁻¹("]),
        k("tan", "tan", "ins:tan(", ["tan⁻¹", "ins:tan⁻¹("]),
        k("(", "(", "ins:(", ["=", "ins:="]),
        k(")", ")", "ins:)", [";", "ins:,"]),
      ],
    ],
    num: [
      [
        num("7", ["π", "ins:π"]),
        num("8", ["e", "ins:e"]),
        num("9", ["n!", "ins:!"]),
        k("DEL", "⌫", "del", undefined, undefined, "red"),
        k("AC", "AC", "ac", undefined, undefined, "red"),
      ],
      [
        num("4", v("A")),
        num("5", v("B")),
        num("6", v("C")),
        k("×", "×", "ins:×", ["nPr", "ins:P"], undefined, "num"),
        k("÷", "÷", "ins:÷", ["nCr", "ins:C'"], undefined, "num"),
      ],
      [
        num("1", v("D")),
        num("2", v("E")),
        num("3", v("F")),
        k("+", "+", "ins:+", undefined, undefined, "num"),
        k("−", "−", "ins:-", ["(−)", "ins:neg"], undefined, "num"),
      ],
      [
        num("0", v("x")),
        k(".", ",", "ins:.", v("y"), undefined, "num"),
        k("×10ˣ", "×10ˣ", "ins:E", v("z"), undefined, "num"),
        k("FORMAT", "FORMAT", "format", undefined, undefined, "small"),
        k("EXE", "EXE", "eq", ["≈", "approx"], undefined, "blue"),
      ],
    ],
  },
};
/** What the key means now, with SHIFT, ALPHA, STO or RECALL pressed before. */
export function meaning(key: Key, mod: State["mod"]): Act {
  if (mod === "shift") return key.shift?.[1] ?? key.act;
  if (mod === "alpha") return key.alpha?.[1] ?? key.act;
  if (mod) {
    const isVar = (a?: Act) => !!a && a.startsWith("ins:") && VARS.includes(a.slice(4));
    if (isVar(key.alpha?.[1])) return key.alpha![1];
    if (isVar(key.shift?.[1])) return key.shift![1];
  }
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
    ":": "ins:÷",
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
  };
  if (MAP[key]) return MAP[key]!;
  return /^[A-F]$/.test(key) || key === "M" ? `ins:${key}` : null;
}
