// "Lời giải từng dòng": each line split at its first relation sign, so the signs of all lines
// stand under one another. Pure.
import { formulaTex } from "./graph";

export type StepLine =
  { words: string } | { left: string; sign: string; right: string; note: string };

/** Signs as typed → TeX; longer ones first. */
const SIGNS: [string, string][] = [
  ["\\Leftrightarrow", "\\Leftrightarrow"],
  ["\\Rightarrow", "\\Rightarrow"],
  ["\\approx", "\\approx"],
  ["\\leq", "\\le"],
  ["\\geq", "\\ge"],
  ["\\neq", "\\ne"],
  ["\\iff", "\\Leftrightarrow"],
  ["\\le", "\\le"],
  ["\\ge", "\\ge"],
  ["\\ne", "\\ne"],
  ["<=>", "\\Leftrightarrow"],
  ["<->", "\\Leftrightarrow"],
  ["=>", "\\Rightarrow"],
  ["<=", "\\le"],
  [">=", "\\ge"],
  ["!=", "\\ne"],
  ["⇔", "\\Leftrightarrow"],
  ["⇒", "\\Rightarrow"],
  ["≤", "\\le"],
  ["≥", "\\ge"],
  ["≠", "\\ne"],
  ["≈", "\\approx"],
  ["=", "="],
  ["<", "<"],
  [">", ">"],
];
const VIETNAMESE = /[à-ỹđ]/i;

/** Typed maths → TeX; TeX typed by hand stays. The signs inside are turned into TeX too. */
function side(text: string): string {
  let t = text.trim();
  if (!t) return "";
  if (/[\\{}]/.test(t)) return t;
  const kept: string[] = [];
  for (const [typed, tex] of SIGNS)
    if (typed.length > 1 || !/[=<>]/.test(typed))
      t = t.split(typed).join(`¤${kept.push(tex) - 1}¤`);
  return formulaTex(t).replace(/¤(\d+)¤/g, (_m, i: string) => `${kept[Number(i)]} `);
}

export function stepLine(line: string): StepLine {
  const cut = line.indexOf("//");
  const maths = (cut < 0 ? line : line.slice(0, cut)).trim();
  const note = cut < 0 ? "" : line.slice(cut + 2).trim();
  if (maths.includes("$") || (VIETNAMESE.test(maths) && !maths.includes("\\")))
    // arrows typed among words are drawn too
    return {
      words: line
        .replace("//", "")
        .trim()
        .split("$")
        .map((t, i) =>
          i % 2 ? t : t.replace(/<=>|⇔/g, "$\\Leftrightarrow$").replace(/=>|⇒/g, "$\\Rightarrow$"),
        )
        .join("$"),
    };
  let at = -1;
  let found: [string, string] | null = null;
  // the first sign outside brackets; at one place the longest wins
  let depth = 0;
  for (let i = 0; i < maths.length && !found; i++) {
    const c = maths[i]!;
    if ("({[".includes(c)) depth++;
    else if (")}]".includes(c)) depth--;
    if (depth > 0) continue;
    const s = SIGNS.find(
      ([typed]) =>
        maths.startsWith(typed, i) &&
        // \left, \leftarrow… are not \le
        !(typed.startsWith("\\") && /[a-z]/i.test(maths[i + typed.length] ?? "")),
    );
    if (s) {
      at = i;
      found = s;
    }
  }
  if (!found) return { left: side(maths), sign: "", right: "", note };
  return {
    left: side(maths.slice(0, at)),
    sign: found[1],
    right: side(maths.slice(at + found[0].length)),
    note,
  };
}
