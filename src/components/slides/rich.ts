import katex from "katex";
import { katexReady } from "@/lib/katex-text";
import { stepLine } from "@/lib/slides/steps";
import { BULLET_NUMBERS, REFERENCE_WIDTH, type Paragraph, type TextRun } from "@/lib/slides/types";

/**
 * Rich text of a slide as HTML. One builder serves the slide itself (SlideCanvas sets it as the
 * element's markup) and the hidden box that measures text, so both always agree. Everything
 * coming from the lesson is escaped; colours are already #rrggbb (zod) and font names are
 * reduced to letters, digits and spaces.
 */
const MACROS = { "\\ss": "\\mathrel{/\\mkern-5mu/}" };
export const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );

/** Same markup MathText draws, as a string. */
export function mathHtml(text: string): string {
  return text
    .split("$")
    .map((part, i) =>
      i % 2 === 0
        ? escapeHtml(part)
        : `<span class="math-inline">${katex.renderToString(katexReady(part), { throwOnError: false, macros: { ...MACROS } })}</span>`,
    )
    .join("");
}

/** px of the 1280px slide → cqw, times the element's fit factor */
export const cqw = (px: number, fit = 1) =>
  `${Math.round(((px * fit) / (REFERENCE_WIDTH / 100)) * 1000) / 1000}cqw`;

/**
 * What to show when a PowerPoint font is not on this computer: a font with the same letter widths
 * where one exists (so lines break as in PowerPoint), else a plain sans-serif or serif — never the
 * website's own rounded font, which is much wider.
 */
export function fontFallback(f: string): string {
  const k = f.toLowerCase();
  if (/calibri/.test(k)) return "Carlito, Arial, Helvetica, sans-serif";
  if (/cambria/.test(k)) return "Caladea, 'Times New Roman', serif";
  if (/times|serif|georgia|garamond|vni-times/.test(k) && !/sans/.test(k))
    return "'Times New Roman', Tinos, 'Liberation Serif', serif";
  if (/courier|mono|consol/.test(k)) return "'Courier New', Cousine, monospace";
  return "Arial, Arimo, 'Liberation Sans', Helvetica, sans-serif";
}

const safeFont = (f: string) => f.replace(/[^\p{L}\p{N} -]/gu, "").trim();

function runStyle(r: TextRun, fit: number): string {
  const css: string[] = [];
  if (r.b !== undefined) css.push(`font-weight:${r.b ? 700 : 400}`);
  if (r.i !== undefined) css.push(`font-style:${r.i ? "italic" : "normal"}`);
  const deco = [r.u ? "underline" : "", r.s ? "line-through" : ""].filter(Boolean);
  if (deco.length) css.push(`text-decoration:${deco.join(" ")}`);
  if (r.color) css.push(`color:${r.color}`);
  if (r.hl) css.push(`background:${r.hl}`);
  if (r.size) css.push(`font-size:${cqw(r.va ? r.size * 0.65 : r.size, fit)}`);
  else if (r.va) css.push("font-size:0.65em");
  if (r.va) css.push(`vertical-align:${r.va === "sup" ? "super" : "sub"}`);
  if (r.font) {
    const f = safeFont(r.font);
    if (f) css.push(`font-family:'${f}',${fontFallback(f)}`);
  }
  return css.join(";");
}

const ROMAN: [number, string][] = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
];
function roman(n: number): string {
  let out = "";
  for (const [v, s] of ROMAN)
    while (n >= v) {
      out += s;
      n -= v;
    }
  return out;
}
function alpha(n: number): string {
  let out = "";
  while (n > 0) {
    n -= 1;
    out = String.fromCharCode(97 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}
/** The label of the n-th item (from 1) of a numbering style. */
export function numberLabel(style: (typeof BULLET_NUMBERS)[number], n: number): string {
  switch (style) {
    case "1.":
      return `${n}.`;
    case "1)":
      return `${n})`;
    case "a.":
      return `${alpha(n)}.`;
    case "a)":
      return `${alpha(n)})`;
    case "A.":
      return `${alpha(n).toUpperCase()}.`;
    case "I.":
      return `${roman(n).toUpperCase()}.`;
    case "i.":
      return `${roman(n)}.`;
  }
}

/** The bullet or number shown before each paragraph ("" for none). */
export function bulletLabels(paras: readonly Paragraph[]): string[] {
  const counters = new Map<number, number>();
  return paras.map((p) => {
    const level = p.level ?? 0;
    for (const k of [...counters.keys()]) if (k > level) counters.delete(k);
    if (!p.bullet) {
      counters.delete(level);
      return "";
    }
    if ("char" in p.bullet) {
      counters.delete(level);
      return p.bullet.char;
    }
    const n = counters.has(level) ? (counters.get(level) as number) + 1 : (p.bullet.start ?? 1);
    counters.set(level, n);
    return numberLabel(p.bullet.num, n);
  });
}

/**
 * Paragraphs as HTML. `shown` (paragraph by paragraph) hides the paragraphs from that index on,
 * keeping their place like PowerPoint. `fit` scales every explicit size.
 */
export function richHtml(paras: readonly Paragraph[], fit = 1, shown?: number): string {
  const labels = bulletLabels(paras);
  return paras
    .map((p, i) => {
      const css: string[] = [];
      const first = p.runs.find((r) => r.size)?.size;
      if (first) css.push(`font-size:${cqw(first, fit)}`);
      if (p.align) css.push(`text-align:${p.align}`);
      if (p.lh) css.push(`line-height:${p.lh * 1.2}`);
      if (p.before) css.push(`margin-top:${cqw(p.before, fit)}`);
      const indent = (p.level ?? 0) * 1.5 + (labels[i] ? 1.2 : 0);
      if (indent) css.push(`padding-left:${indent}em`);
      const label = labels[i]
        ? `<span class="rt-bullet"${
            p.bullet && "char" in p.bullet && p.bullet.color
              ? ` style="color:${p.bullet.color}"`
              : ""
          }>${escapeHtml(labels[i] as string)}</span>`
        : "";
      const body = p.runs.some((r) => r.t)
        ? p.runs
            .filter((r) => r.t)
            .map((r) => {
              const st = runStyle(r, fit);
              return st ? `<span style="${st}">${mathHtml(r.t)}</span>` : mathHtml(r.t);
            })
            .join("")
        : "&#8203;";
      const hidden = shown !== undefined && i >= shown ? ' data-hidden="true"' : "";
      return `<div class="rt-p"${hidden}${css.length ? ` style="${css.join(";")}"` : ""}>${label}${body}</div>`;
    })
    .join("");
}

/** Plain text (lines = paragraphs) as the same paragraph markup, for showing it line by line. */
export function plainParagraphs(text: string): Paragraph[] {
  return text.split("\n").map((t) => ({ runs: [{ t }] }));
}

/** A worked solution (one line of maths a line, see steps.ts), its signs under one another. */
export function stepsHtml(text: string, shown?: number): string {
  const tex = (t: string) => (t ? mathHtml(`$\\displaystyle ${t}$`) : "");
  return `<div class="slide-steps">${text
    .split("\n")
    .map((line, i) => {
      const hidden = shown !== undefined && i >= shown ? ' data-hidden="true"' : "";
      const s = stepLine(line);
      if ("words" in s)
        return `<div class="st-words"${hidden}>${mathHtml(s.words) || "&#8203;"}</div>`;
      const note = s.note ? `<span class="st-note">${mathHtml(s.note)}</span>` : "";
      return `<div class="st-left"${hidden}>${tex(s.left)}</div><div${hidden}>${tex(s.sign)}</div><div${hidden}>${tex(s.right)}${note}</div>`;
    })
    .join("")}</div>`;
}
