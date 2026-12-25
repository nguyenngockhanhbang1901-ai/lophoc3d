// A TikZ picture ready for the TeX that runs in the browser (public/tikz), pure: which packages it
// needs, and Vietnamese words, which TeX's old fonts do not have, passed around TeX.
import type { Figure } from "./parse";

type Tikz = Extract<Figure, { kind: "tikz" }>;
/** What public/tikz/tex_files holds, of the libraries \usetikzlibrary may name. */
const LIBRARIES = new Set(
  (
    "3d angles arrows arrows.meta automata babel backgrounds bending calc calendar cd chains circuits datavisualization " +
    "decorations decorations.footprints decorations.fractals decorations.markings decorations.pathmorphing " +
    "decorations.pathreplacing decorations.shapes decorations.text er fadings fit fixedpointarithmetic folding fpu graphs hobby " +
    "intersections lindenmayersystems math matrix mindmap patterns patterns.meta perspective petri plothandlers plotmarks " +
    "positioning quotes scopes shadings shadows shapes shapes.arrows shapes.callouts shapes.geometric shapes.misc " +
    "shapes.multipart shapes.symbols snakes spy svg.path through trees turtle views"
  ).split(" "),
);
/** Teachers' files load these at the top; a pasted picture comes without them. */
const USUAL = [
  "calc",
  "angles",
  "quotes",
  "intersections",
  "patterns",
  "arrows",
  "arrows.meta",
  "decorations.markings",
  "decorations.pathreplacing",
  "decorations.pathmorphing",
  "positioning",
  "shapes.geometric",
  "through",
  "backgrounds",
];

export interface TexJob {
  code: string;
  options: { texPackages: string; tikzLibraries: string; addToPreamble: string };
}

const VIET = String.raw`\makeatletter\def\VNw#1#2{\ifmmode\else\leavevmode\fi\special{dvisvgm:raw <text class='vi' x='{?x}' y='{?y}' font-size='\f@size'>#2</text>}\phantom{#1}}\makeatother
`;
/** "đáy" → \VNw{day}{0111…}: TeX leaves the room of "day", the word itself is put in afterwards. */
export function aroundVietnamese(tex: string): string {
  return tex.replace(/[A-Za-z]*[^\s -~][A-Za-z\u0080-\uffff]*/g, (raw) => {
    // the command before the word is not part of it: \small đáy has a space, \Đ does not exist
    const word = raw.normalize("NFC");
    const base = [...word.normalize("NFD").replace(/[\u0300-\u036f]/g, "")]
      .map((c) => (c === "đ" ? "d" : c === "Đ" ? "D" : c === "°" ? "." : c > "\u007f" ? "x" : c))
      .join("");
    const code = [...word]
      .map((c) => c.codePointAt(0)!.toString(16).padStart(4, "0").slice(-4))
      .join("");
    return `\\VNw{${base}}{${code}}`;
  });
}
export const wordOf = (code: string) =>
  (code.match(/[0-9a-f]{4}/g) ?? []).map((h) => String.fromCharCode(parseInt(h, 16))).join("");

export function texJob(f: Tikz, lenient = false): TexJob {
  const all = `${f.preamble}\n${f.code}`;
  const packages: Record<string, string> = {};
  if (/\\tkzTab/.test(all)) packages["tkz-tab"] = "";
  if (/\\tkz(?!Tab)[A-Z]/.test(all)) packages["tkz-euclide"] = "";
  if (/\\tdplot/.test(all)) packages["tikz-3dplot"] = "";
  if (/\\begin\{(axis|semilogxaxis|semilogyaxis|loglogaxis)\}|\\pgfplotsset/.test(all))
    packages["pgfplots"] = "";
  if (/\\begin\{circuitikz\}|to\[\s*(R|C|L|battery)/.test(all)) packages["circuitikz"] = "";
  if (/\\begin\{tikzcd\}/.test(all)) packages["tikz-cd"] = "";
  packages["amsmath"] = "";
  packages["amssymb"] = "";
  const named = [...all.matchAll(/\\usetikzlibrary\s*\{([^}]*)\}/g)].flatMap((m) =>
    m[1]!.split(",").map((x) => x.trim()),
  );
  const libraries = [...new Set([...USUAL, ...named.filter((l) => LIBRARIES.has(l))])];
  const clean = (s: string) => s.replace(/\\usetikzlibrary\s*\{[^}]*\}/g, "");
  return {
    code: aroundVietnamese(clean(f.code)),
    options: {
      texPackages: JSON.stringify(packages),
      tikzLibraries: libraries.join(","),
      addToPreamble:
        (lenient ? "\\nonstopmode\n" : "") +
        (packages["pgfplots"] === undefined ? "" : "\\pgfplotsset{compat=1.16}\n") +
        VIET +
        aroundVietnamese(clean(f.preamble)) +
        "\n",
    },
  };
}

/** The line of TeX's log that says what went wrong. */
export function texProblem(message: string): string {
  const m = /^! (.+?)$(?:[\s\S]*?^l\.\d+ (.*)$)?/m.exec(message);
  if (!m) return "TeX không vẽ được hình này";
  const last = m[2]
    ?.trim()
    .split(/(?=\\)/)
    .at(-1)
    ?.trim();
  return m[1]!.startsWith("Undefined control sequence")
    ? `lệnh ${last ?? ""} chưa được định nghĩa`
    : m[1]!.replace(/^LaTeX Error: /, "").slice(0, 160);
}
