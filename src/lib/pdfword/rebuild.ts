// A PDF page back to LaTeX without any AI (pure): the PDF tells which letters and strokes it draws
// and where. A stroke with something over and under it is a fraction, one that starts at a √ is a
// root, small raised letters are powers, a tall brace holds the lines beside it, and so on, from
// the inside out. Every letter ends up in exactly one place; one the PDF does not name is [?].
import type { Glyph, Marks, Rule, Shape } from "./marks";
import type { Box } from "./pdfword";
import { FUNCTIONS, functionTex, JOINS, signOf, TEX } from "./signs";

interface Item {
  /** the ink */
  l: number;
  r: number;
  t: number;
  b: number;
  /** pen: spaces are measured between these */
  x: number;
  x2: number;
  /** line of writing */
  base: number;
  size: number;
  /** the sign, for a single letter; "" for something built */
  ch: string;
  /** for something built */
  tex: string;
  /** from a maths font, or slanted */
  math: boolean;
  italic: boolean;
  bold: boolean;
  under: boolean;
  color: string;
  /** cannot carry an index, and takes limits over and under */
  op?: boolean;
  fig?: boolean;
}

const MATH_FONT =
  /cmmi|cmsy|cmex|msbm|msam|lmmi|lmsy|lmex|math(?!type)|mt[-_ ]?extra|euclid|symbol|eufm|stix.*math|cambriamath/i;
const mid = (a: { l: number; r: number }) => (a.l + a.r) / 2;
const middle = (a: { t: number; b: number }) => (a.t + a.b) / 2;
const height = (a: { t: number; b: number }) => a.b - a.t;
const frameOf = (l: readonly { l: number; r: number; t: number; b: number }[]) => ({
  l: Math.min(...l.map((i) => i.l)),
  r: Math.max(...l.map((i) => i.r)),
  t: Math.min(...l.map((i) => i.t)),
  b: Math.max(...l.map((i) => i.b)),
});
const biggest = (l: readonly Item[]) => Math.max(...l.map((i) => i.size));
const inside = (a: number, lo: number, hi: number) => a >= lo && a <= hi;

function itemOf(g: Glyph): Item | null {
  let ch = signOf(g.ch, g.code, g.font);
  const alpha = /[\u{1d400}-\u{1d7ff}ℎ]/u.test(ch);
  // letters that carry their slant in their number
  const plain = alpha ? ch.normalize("NFKC") : ch;
  const upright = alpha && /[\u{1d400}-\u{1d419}\u{1d41a}-\u{1d433}\u{1d7ce}-\u{1d7ff}]/u.test(ch);
  const math = alpha || MATH_FONT.test(g.font);
  if (alpha) ch = plain === "ħ" ? "h" : plain;
  if (ch === "\u00a0" || ch === "\u200b") ch = " ";
  if (ch === "-" && math) ch = "−";
  if (ch === "–" && math) ch = "−";
  if (ch === "µ" && math) ch = "μ";
  if (ch === "\u2215") ch = "/";
  if (!ch) ch = "�";
  if (/[\ud800-\udfff]/.test(ch) && ch.length === 1) ch = "�";
  if (/msbm/i.test(g.font) && /^[A-Z]$/.test(ch)) ch = BOARD[ch] ?? ch;
  if (ch === "\\" && math) ch = "∖";
  if (ch === "·" && math) ch = "⋅";
  if (ch === "∣") ch = "|";
  const italic = alpha ? !upright : g.italic || /cmmi|lmmi/i.test(g.font);
  if (ch !== " " && g.r - g.l < 0.01 && g.b - g.t < 0.01) return null;
  return {
    l: g.l,
    r: g.r,
    t: g.t,
    b: g.b,
    x: g.x,
    x2: g.x + g.w,
    base: g.y,
    size: g.size,
    ch,
    tex: "",
    math,
    italic,
    bold: g.bold,
    under: false,
    color: g.color,
  };
}
const BOARD: Record<string, string> = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ" };
/** Signs that hang from the line or are taller than it stand round the middle of the formula. */
const CENTRED = /^[()[\]{}|‖⟨⟩∑∏∫∬∮⋃⋂]$/;
function centre(i: Item): Item {
  if (!CENTRED.test(i.ch)) return i;
  if (height(i) < i.size * 1.32 && i.b > i.base - 1 && i.t < i.base - i.size * 0.4) return i;
  return { ...i, base: middle(i) + i.size * 0.25 };
}
const built = (
  tex: string,
  f: { l: number; r: number; t: number; b: number },
  base: number,
  size: number,
  from: readonly Item[],
  more: Partial<Item> = {},
): Item => ({
  ...f,
  x: f.l,
  x2: f.r,
  base,
  size,
  ch: "",
  tex,
  math: true,
  italic: false,
  bold: from.length > 0 && from.every((i) => i.bold),
  under: false,
  color: from.find((i) => i.color)?.color ?? "",
  ...more,
});
const without = <T>(l: readonly T[], out: readonly T[]) => {
  const s = new Set(out);
  return l.filter((i) => !s.has(i));
};
const signs = (l: readonly Item[]) => l.filter((i) => i.ch !== " ");

// ---------- one line of a formula ----------
const OPEN: Record<string, string> = { "(": ")", "[": "]", "{": "}", "⟨": "⟩", "|": "|" };
const FENCE: Record<string, string> = {
  "{": "\\{",
  "}": "\\}",
  "⟨": "\\langle",
  "⟩": "\\rangle",
  "‖": "\\|",
};

function charTex(ch: string): string {
  if (TEX[ch]) return TEX[ch]!;
  if (ch === "…") return "\\ldots";
  if (ch === "�") return "\\text{[?]}";
  if ("{}%#&_$".includes(ch)) return `\\${ch}`;
  if (ch === "\\") return "\\setminus";
  if (ch === "’" || ch === "'" || ch === "´") return "'";
  if (ch === "–" || ch === "-") return "-";
  if (ch === "^") return "\\wedge";
  if (ch === "~") return "\\sim";
  if (/[^\x20-\x7e]/.test(ch)) return `\\text{${ch}}`;
  return ch;
}
/** A command and a letter after it need a space between. */
const glue = (l: readonly string[]) =>
  l.reduce((s, x) => s + (/\\[A-Za-z]+$/.test(s) && /^[A-Za-z]/.test(x) ? " " : "") + x, "");

/** Letters that found their place: what is left over is told to the reader. */
const seen = new Set<Item>();

interface Atom {
  it: Item;
  sup: Item[];
  sub: Item[];
}
/** Letters of one line with what hangs on each of them. */
function atomsOf(items: readonly Item[], base: number, size: number): Atom[] {
  const l = signs(items).sort((a, b) => a.l - b.l || a.x - b.x);
  const out: Atom[] = [];
  for (const it of l) {
    const last = out.at(-1);
    const up = base - it.base;
    // a built thing in the line's own size sits a little off when its parts are of another size
    const small = it.size < size * 0.86;
    if (last && (small || it.op !== true) && it.r > last.it.l) {
      const raised = up > size * (small ? 0.13 : 0.3) && it.b < base - size * 0.02;
      const sunk = -up > size * (small ? 0.06 : 0.25) && it.t > base - size * 0.62;
      if (raised && (small || it.tex !== "" || up > size * 0.3)) {
        last.sup.push(it);
        continue;
      }
      if (sunk && small) {
        last.sub.push(it);
        continue;
      }
    }
    out.push({ it, sup: [], sub: [] });
  }
  return out;
}
const isPrime = (i: Item) => "′″‴'’´".includes(i.ch) && i.ch !== "";
const isDegree = (i: Item) => i.ch === "∘" || i.ch === "◦" || i.ch === "°" || i.ch === "º";

function scripts(a: Atom): string {
  let s = "";
  const primes = a.sup.filter(isPrime);
  for (const i of a.sup) seen.add(i);
  const sup = without(a.sup, primes);
  s += primes.map((i) => charTex(i.ch)).join("");
  if (a.sub.length) s += `_{${rowTex(a.sub)}}`;
  if (sup.length)
    s +=
      sup.length === 1 && isDegree(sup[0]!)
        ? "^\\circ"
        : `${primes.length ? "{}" : ""}^{${rowTex(sup)}}`;
  return s;
}
/** The size and the line of writing most of a row is set on. */
function lineOf(items: readonly Item[]): { base: number; size: number } {
  const l = signs(items);
  const size = biggest(l);
  const main = l.filter((i) => i.size > size * 0.86 && !isPrime(i) && !isDegree(i));
  const count = new Map<number, number>();
  for (const i of main) {
    const k = Math.round(i.base * 2) / 2;
    count.set(k, (count.get(k) ?? 0) + (i.tex ? 0.4 : 1));
  }
  const best = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? l[0]!.base;
  const near = main.filter((i) => Math.abs(i.base - best) < 0.6 && !i.tex);
  return {
    base: near.length ? near.reduce((n, i) => n + i.base, 0) / near.length : best,
    size,
  };
}
/** Some letters as one formula. */
export function rowTex(items: readonly Item[]): string {
  const l = signs(structure(items));
  if (!l.length) return "";
  const { base, size } = lineOf(l);
  return atomsTex(atomsOf(l, base, size));
}
function atomsTex(atoms: readonly Atom[]): string {
  const out: string[] = [];
  // brackets round something tall grow with it
  const tall = new Set<number>();
  const open: number[] = [];
  atoms.forEach((a, i) => {
    const c = a.it.ch;
    if (c === "(" || c === "[" || c === "{" || c === "⟨") open.push(i);
    else if (c === ")" || c === "]" || c === "}" || c === "⟩") {
      const j = open.pop();
      if (j === undefined) return;
      const big = atoms
        .slice(j + 1, i)
        .some((x) => x.it.tex !== "" && height(x.it) > x.it.size * 1.35);
      if (big) tall.add(j).add(i);
    }
  });
  const bars = atoms.flatMap((a, i) => (a.it.ch === "|" ? [i] : []));
  for (let k = 0; k + 1 < bars.length; k += 2)
    if (
      atoms
        .slice(bars[k]! + 1, bars[k + 1])
        .some((x) => x.it.tex !== "" && height(x.it) > x.it.size * 1.35)
    )
      tall.add(bars[k]!).add(bars[k + 1]!);
  for (const a of atoms) seen.add(a.it);
  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i]!;
    const { it } = a;
    if (it.tex) {
      out.push(it.tex + scripts(a));
      continue;
    }
    // words inside a formula
    if (/\p{L}/u.test(it.ch) && !TEX[it.ch] && !it.italic) {
      let j = i;
      while (
        j + 1 < atoms.length &&
        !atoms[j]!.sup.length &&
        !atoms[j]!.sub.length &&
        !atoms[j + 1]!.it.tex &&
        /\p{L}/u.test(atoms[j + 1]!.it.ch) &&
        !TEX[atoms[j + 1]!.it.ch] &&
        !atoms[j + 1]!.it.italic &&
        atoms[j + 1]!.it.x - atoms[j]!.it.x2 < it.size * 0.12
      )
        j++;
      const word = atoms
        .slice(i, j + 1)
        .map((x) => x.it.ch)
        .join("");
      const s = scripts(atoms[j]!);
      // "xsinx" from a font without slant
      const fn = [...FUNCTIONS].find((f) => word === f);
      if (fn) out.push(functionTex(fn) + s);
      else if (/^[A-Za-z]$/.test(word))
        out.push((word === "d" || word === "e" || word === "i" ? `\\mathrm{${word}}` : word) + s);
      else if (/^[A-Z]+$/.test(word)) out.push(word + s);
      else {
        const before = i > 0 && it.x - atoms[i - 1]!.it.x2 > it.size * 0.15;
        const after = j + 1 < atoms.length && atoms[j + 1]!.it.x - atoms[j]!.it.x2 > it.size * 0.15;
        out.push(
          /^(?:[cmdk]?m|k?g|ml|s|h|d[xytu]|rad|mol|km)$/.test(word)
            ? `\\mathrm{${word}}${s}`
            : `${before ? "\\ " : ""}\\text{${word}}${s}${after ? "\\ " : ""}`,
        );
      }
      i = j;
      continue;
    }
    // sin, cos set slanted by mistake
    if (it.italic && /[a-z]/.test(it.ch)) {
      const next = atoms.slice(i, i + 6).map((x) => (x.it.tex ? " " : x.it.ch));
      const fn = [...FUNCTIONS]
        .filter((f) => f.length > 2 && next.join("").startsWith(f))
        .sort((x, y) => y.length - x.length)[0];
      if (fn && atoms.slice(i, i + fn.length - 1).every((x) => !x.sup.length && !x.sub.length)) {
        const last = atoms[i + fn.length - 1]!;
        out.push(functionTex(fn) + scripts(last));
        i += fn.length - 1;
        continue;
      }
    }
    if (it.ch === "°" || it.ch === "º") {
      out.push("^\\circ" + scripts(a));
      continue;
    }
    if (it.ch === "," || it.ch === ".") {
      const [p, n] = [atoms[i - 1]?.it, atoms[i + 1]?.it];
      const number =
        p &&
        n &&
        /\d/.test(p.ch) &&
        /\d/.test(n.ch) &&
        n.l - p.r < it.size * 0.45 &&
        !atoms[i - 1]!.sub.length;
      out.push(number && it.ch === "," ? "{,}" : it.ch === "," ? ", " : ".");
      if (a.sup.length || a.sub.length) out.push(`{}${scripts(a)}`);
      continue;
    }
    if (tall.has(i)) {
      const side = ")]}⟩".includes(it.ch) || (it.ch === "|" && bars.indexOf(i) % 2 === 1);
      out.push(`${side ? "\\right" : "\\left"}${FENCE[it.ch] ?? it.ch}${scripts(a)}`);
      continue;
    }
    out.push((FENCE[it.ch] ?? charTex(it.ch)) + scripts(a));
  }
  return glue(out).trim();
}

// ---------- things that stand over, under or round others ----------
const LIMITS = new Set(["∑", "∏", "⋃", "⋂", "∐"]);
const PIECES: Record<string, string> = {};
for (const [k, v] of [
  ["(", "⎛⎜⎝"],
  [")", "⎞⎟⎠"],
  ["[", "⎡⎢⎣"],
  ["]", "⎤⎥⎦"],
  ["{", "⎧⎨⎩"],
  ["}", "⎫⎬⎭"],
] as const)
  for (const c of v) PIECES[c] = k;

/** Tall brackets drawn in pieces become one sign. */
function joinPieces(items: Item[]): Item[] {
  const pieces = items.filter((i) => PIECES[i.ch] || ("⎪⎮⏐|".includes(i.ch) && i.ch !== ""));
  if (!pieces.length) return items;
  const left = new Set(pieces);
  const out = without(items, pieces);
  for (const p of [...pieces].sort((a, b) => a.t - b.t)) {
    if (!left.has(p)) continue;
    const group = [p];
    left.delete(p);
    for (let more = true; more;) {
      more = false;
      const f = frameOf(group);
      for (const q of left)
        if (
          Math.abs(q.x - p.x) < p.size * 0.35 &&
          q.t < f.b + p.size * 0.35 &&
          q.b > f.t - p.size * 0.35
        ) {
          group.push(q);
          left.delete(q);
          more = true;
        }
    }
    if (group.length === 1 && p.ch === "|") {
      out.push(p);
      continue;
    }
    const kind = group.map((q) => PIECES[q.ch]).find(Boolean) ?? "|";
    const f = frameOf(group);
    out.push({ ...p, ...f, ch: kind, base: (f.t + f.b) / 2 + p.size * 0.25 });
  }
  return out;
}

const ACCENT: Record<string, string> = {
  "\u20d7": "\\overrightarrow",
  "→": "\\overrightarrow",
  "⟶": "\\overrightarrow",
  "\u20d6": "\\overleftarrow",
  "\u0302": "\\widehat",
  "^": "\\widehat",
  ˆ: "\\widehat",
  "\u0303": "\\widetilde",
  "˜": "\\widetilde",
  "\u0304": "\\overline",
  "\u0305": "\\overline",
  "¯": "\\overline",
  "⌢": "\\overset{\\frown}",
  "⏜": "\\overset{\\frown}",
};
/** Arrows, hats and bars over letters. */
function accents(items: Item[], rules: Rule[]): Item[] {
  let l = items;
  for (const a of items) {
    const cmd = ACCENT[a.ch];
    if (!cmd || !l.includes(a)) continue;
    const combining = /[\u0300-\u036f\u20d0-\u20ff]/.test(a.ch);
    const arrow = cmd === "\\overrightarrow" || cmd === "\\overleftarrow";
    // the shaft of a long arrow is drawn in pieces to its left
    const mark = [a];
    let f = frameOf(mark);
    if (arrow)
      for (let more = true; more;) {
        more = false;
        for (const q of l)
          if (
            !mark.includes(q) &&
            (q.ch === "−" || q.ch === "⎯" || q.ch === "―" || (q.ch === a.ch && combining)) &&
            middle(q) > f.t - 1 &&
            middle(q) < f.b + 1 &&
            q.r > f.l - a.size * 0.12 &&
            q.l < f.r + a.size * 0.12
          ) {
            mark.push(q);
            f = frameOf(mark);
            more = true;
          }
      }
    const shaft = arrow
      ? rules.find(
          (r) =>
            r.y1 === r.y2 &&
            inside(r.y1, f.t - 0.5, f.b + 0.5) &&
            r.x2 > f.l - a.size * 0.15 &&
            r.x1 < f.l,
        )
      : undefined;
    if (shaft) f = { ...f, l: Math.min(f.l, shaft.x1) };
    // an arrow with neighbours on its own line is an arrow
    if (
      !combining &&
      l.some(
        (q) =>
          !mark.includes(q) &&
          q.ch !== " " &&
          Math.abs(q.base - a.base) < a.size * 0.1 &&
          (inside(f.l - q.r, -1, a.size * 0.4) || inside(q.l - f.r, -1, a.size * 0.4)),
      )
    )
      continue;
    const reach = a.size * (combining ? 0.5 : 0.42);
    const below = l.filter(
      (q) =>
        !mark.includes(q) &&
        q.ch !== " " &&
        q.t > f.t - 0.5 &&
        middle(q) > f.b &&
        q.t - f.b < reach &&
        inside(mid(q), f.l - a.size * 0.12, f.r + a.size * 0.12),
    );
    if (!below.length) continue;
    // the letters nearest, with what hangs on them
    const top = below.reduce((m, q) => (q.t < m.t ? q : m));
    const row = below.filter(
      (q) => q.t < top.b - height(top) * 0.3 || (q.size < top.size * 0.86 && q.t < top.b),
    );
    if (!row.length) continue;
    const line = lineOf(row);
    const wide = frameOf([...row, ...mark]);
    const body = rowTex(row);
    const one = signs(row).length === 1 && a.ch !== "⌢" && a.ch !== "⏜";
    const name =
      one && cmd === "\\overrightarrow" ? "\\vec" : one && cmd === "\\widehat" ? "\\hat" : cmd;
    const next = built(`${name}{${body}}`, wide, line.base, line.size, row, {
      x: Math.min(...row.map((q) => q.x)),
      x2: Math.max(...row.map((q) => q.x2)),
    });
    if (shaft) rules.splice(rules.indexOf(shaft), 1);
    l = [...without(l, [...row, ...mark]), next];
  }
  return l;
}

/** ∑, ∏ and lim with what stands over and under them. */
function limits(items: Item[]): Item[] {
  let l = items;
  const ops: { from: Item[]; tex: string }[] = [];
  for (const i of l) if (LIMITS.has(i.ch)) ops.push({ from: [i], tex: TEX[i.ch] ?? "\\sum" });
  const row = signs(l).sort((a, b) => a.x - b.x);
  for (const i of row)
    if ((i.ch === "l" || i.ch === "m") && !i.tex) {
      const word = [i];
      for (const q of row)
        if (
          Math.abs(q.base - i.base) < 0.5 &&
          Math.abs(q.size - i.size) < 0.5 &&
          inside(q.x - word.at(-1)!.x2, -i.size * 0.08, i.size * 0.1) &&
          word.length < 3 &&
          q !== i
        )
          word.push(q);
      const w = word.map((q) => q.ch).join("");
      if (w === "lim" || w === "max" || w === "min") ops.push({ from: word, tex: `\\${w}` });
    }
  for (const o of ops) {
    if (!o.from.every((i) => l.includes(i))) continue;
    const f = frameOf(o.from);
    const size = o.from[0]!.size;
    const near = (q: Item) =>
      !o.from.includes(q) && q.ch !== " " && q.size < size * 0.86 && q.r > f.l - size * 2.2;
    const grab = (side: "over" | "under") => {
      const seeds = l.filter(
        (q) =>
          near(q) &&
          inside(mid(q), f.l - size * 0.1, f.r + size * 0.1) &&
          (side === "over"
            ? middle(q) < f.t && f.t - q.b < size * 0.5
            : middle(q) > f.b - size * 0.05 && q.t - f.b < size * 0.6),
      );
      if (!seeds.length) return [];
      const got = new Set(seeds);
      for (let more = true; more;) {
        more = false;
        const g = frameOf([...got]);
        for (const q of l)
          if (
            near(q) &&
            !got.has(q) &&
            q.t < g.b &&
            q.b > g.t &&
            q.l < g.r + size * 0.3 &&
            q.r > g.l - size * 0.3 &&
            (side === "over" ? middle(q) < f.t : middle(q) > f.b - size * 0.05)
          ) {
            got.add(q);
            more = true;
          }
      }
      return [...got];
    };
    const [over, under] = [grab("over"), grab("under")];
    for (const i of o.from) seen.add(i);
    const letter = o.from.length > 1;
    if (letter && !under.length) continue;
    const tex =
      `${o.tex}${over.length || under.length ? "\\limits" : ""}` +
      (under.length ? `_{${rowTex(under)}}` : "") +
      (over.length ? `^{${rowTex(over)}}` : "");
    const all = [...o.from, ...over, ...under];
    l = [
      ...without(l, all),
      built(
        tex,
        frameOf(all),
        letter ? o.from[0]!.base : middle(f) + size * 0.25,
        size,
        o.from,
        // side by side with its neighbours, whatever hangs under it
        { x: f.l, x2: f.r },
      ),
    ];
  }
  return l;
}

/** A tall brace or bracket that nothing closes holds the lines beside it. */
function systems(items: Item[]): Item[] {
  let l = items;
  const tall = (i: Item) => height(i) > i.size * 1.75;
  const starts = l
    .filter((i) => (i.ch === "{" || i.ch === "[" || i.ch === "|") && tall(i))
    .sort((a, b) => b.l - a.l);
  for (const s of starts) {
    if (!l.includes(s)) continue;
    const size = Math.max(8, Math.min(s.size, 14));
    const close = OPEN[s.ch]!;
    const end = l
      .filter((i) => i !== s && i.ch === close && tall(i) && i.l > s.r)
      .filter((i) => Math.abs(middle(i) - middle(s)) < size * 0.4)
      .sort((a, b) => a.l - b.l)[0];
    const beside = l.filter(
      (i) =>
        i !== s &&
        i.ch !== " " &&
        i.l > s.r - size * 0.15 &&
        inside(middle(i), s.t - size * 0.35, s.b + size * 0.35) &&
        (!end || i.r < end.l + 1),
    );
    if (!beside.length) continue;
    const axis = middle(s);
    let inner: Item[];
    if (end) {
      const rows = rowsOf(beside, size);
      // a pair round one tall line is only a pair of brackets
      if (rows.length < 2) continue;
      inner = beside;
    } else {
      if (s.ch === "|") continue;
      // words that go on after the system stand on the middle line
      const off = (i: Item) => middle(i) < axis - size * 0.42 || middle(i) > axis + size * 0.42;
      const run: Item[] = [];
      let right = s.r;
      for (const i of beside.filter(off).sort((a, b) => a.l - b.l)) {
        if (i.l - right > size * 3.2) break;
        run.push(i);
        right = Math.max(right, i.r);
      }
      if (!run.length) continue;
      inner = [...run, ...beside.filter((i) => !off(i) && i.l < right - size * 0.3)];
    }
    const rows = rowsOf(inner, size);
    if (rows.length < 2) continue;
    const body = rows.map((r) => cellsOf(r, size));
    const cols = Math.max(...body.map((r) => r.length));
    const lines = body.map((r) => r.map((c) => rowTex(c)).join(" & ")).join(" \\\\ ");
    const f = frameOf([s, ...inner, ...(end ? [end] : [])]);
    const tex = end
      ? s.ch === "|"
        ? `\\begin{vmatrix}${lines}\\end{vmatrix}`
        : `\\left${FENCE[s.ch] ?? s.ch}\\begin{matrix}${lines}\\end{matrix}\\right${FENCE[close] ?? close}`
      : s.ch === "{"
        ? `\\begin{cases}${lines}\\end{cases}`
        : `\\left[\\begin{array}{${"l".repeat(cols)}}${lines}\\end{array}\\right.`;
    l = [
      ...without(l, [s, ...inner, ...(end ? [end] : [])]),
      built(tex, f, axis + size * 0.25, biggest(inner), inner),
    ];
  }
  return l;
}
/** Lines above one another, from the letters of full size. */
function rowsOf(items: readonly Item[], size: number): Item[][] {
  const l = signs(items);
  if (!l.length) return [];
  const big = biggest(l);
  const main = l.filter((i) => i.size > big * 0.86 && !isPrime(i) && !isDegree(i));
  const rows: { base: number; items: Item[] }[] = [];
  for (const i of [...main].sort((a, b) => a.base - b.base)) {
    const r = rows.at(-1);
    if (r && Math.abs(i.base - r.base) < size * 0.4) r.items.push(i);
    else rows.push({ base: i.base, items: [i] });
  }
  for (const i of without(l, main)) {
    const best = rows
      .map((r) => ({
        r,
        d: Math.min(
          ...r.items.map(
            (q) =>
              Math.max(0, i.l - q.r, q.l - i.l) +
              Math.max(0, i.t - q.b, q.t - i.b) * 2 +
              Math.abs(i.base - q.base) * 0.05,
          ),
        ),
      }))
      .sort((a, b) => a.d - b.d)[0];
    best?.r.items.push(i);
  }
  return rows.map((r) => r.items);
}
/** Parts of a row that stand apart. */
function cellsOf(row: readonly Item[], size: number): Item[][] {
  const out: Item[][] = [];
  let right = -Infinity;
  for (const i of [...row].sort((a, b) => a.l - b.l)) {
    if (i.l - right > size * 0.95) out.push([]);
    out.at(-1)!.push(i);
    right = Math.max(right, i.r);
  }
  return out;
}

/** Everything that is not a stroke. */
function structure(items: readonly Item[], rules: Rule[] = []): Item[] {
  if (items.every((i) => i.tex || /^[\w\s.,;:()+=−-]$/.test(i.ch)) && items.length < 3)
    return [...items];
  return systems(accents(limits(joinPieces([...items])), rules));
}

// ---------- strokes ----------
interface Sign {
  l: number;
  r: number;
  t: number;
  b: number;
  from: Item | null;
  shapes: Shape[];
}
/** The √ a level stroke starts from: a letter, or drawn with lines as MathType does. */
function rootSign(rule: Rule, items: readonly Item[], shapes: readonly Shape[]): Sign | null {
  const g = items.find(
    (i) =>
      i.ch === "√" &&
      Math.abs(i.r - rule.x1) < i.size * 0.22 &&
      Math.abs(i.t - rule.y1) < i.size * 0.2,
  );
  if (g) return { l: g.l, r: g.r, t: g.t, b: g.b, from: g, shapes: [] };
  const got: Shape[] = [];
  let [x, y] = [rule.x1, rule.y1];
  for (let n = 0; n < 4; n++) {
    const next = shapes.find(
      (s) =>
        !got.includes(s) &&
        s.points &&
        s.points.length <= 8 &&
        s.r - s.l < 14 &&
        s.points.some((p) => Math.abs(p[0] - x) < 1.4 && Math.abs(p[1] - y) < 1.4) &&
        s.r < rule.x1 + 1.5,
    );
    if (!next) break;
    got.push(next);
    // on from its left end
    const p = next.points!.reduce((a, b) => (b[0] < a[0] ? b : a));
    [x, y] = p;
  }
  if (!got.length) return null;
  const f = frameOf(got);
  return f.b - rule.y1 > 4 ? { ...f, from: null, shapes: got } : null;
}
/** Roots whose stroke and sign are one line. */
function splitRoots(shapes: Shape[], rules: Rule[]): Shape[] {
  return shapes.flatMap((s) => {
    const p = s.points;
    if (!p || p.length < 3 || p.length > 8) return [s];
    const i = p.findIndex(
      (q, k) =>
        k > 0 &&
        Math.abs(q[1] - p[k - 1]![1]) < 0.4 &&
        Math.abs(q[0] - p[k - 1]![0]) > 4 &&
        Math.abs(q[1] - s.t) < 1 &&
        Math.max(q[0], p[k - 1]![0]) > s.r - 0.6,
    );
    if (i < 1) return [s];
    const [a, b] = [p[i - 1]!, p[i]!];
    const start = Math.min(a[0], b[0]);
    if (start - s.l < 2 || start - s.l > 16 || height(s) < 5 || height(s) > 90) return [s];
    const rest = p.filter((q) => q[0] <= start + 0.1);
    if (rest.length < 2) return [s];
    rules.push({ x1: start, x2: Math.max(a[0], b[0]), y1: a[1], y2: a[1] });
    return [
      {
        l: s.l,
        r: start,
        t: s.t,
        b: s.b,
        points: rest,
      },
    ];
  });
}

/** What stands on a stroke, or hangs under it: the nearest line and what belongs to it. */
function stack(items: readonly Item[], rule: Rule, side: "over" | "under", em: number): Item[] {
  const [x1, x2] = [rule.x1 - em * 0.12, rule.x2 + em * 0.12];
  const pool = signs(items).filter(
    (i) =>
      inside(mid(i), x1, x2) &&
      i.l > rule.x1 - em * 0.35 &&
      i.r < rule.x2 + em * 0.35 &&
      (side === "over" ? middle(i) < rule.y1 : middle(i) > rule.y1),
  );
  const gap = (i: Item) => (side === "over" ? rule.y1 - i.b : i.t - rule.y1);
  const first = pool
    .filter((i) => gap(i) < em * 0.62)
    .sort((a, b) => Math.max(0, gap(a)) - Math.max(0, gap(b)) || b.size - a.size);
  if (!first.length) return [];
  const lead = first.find((i) => i.size > biggest(first) * 0.86) ?? first[0]!;
  const got = new Set([lead]);
  for (let more = true; more;) {
    more = false;
    const f = frameOf([...got]);
    const size = biggest([...got]);
    for (const i of pool) {
      if (got.has(i)) continue;
      const over = Math.min(i.b, f.b) - Math.max(i.t, f.t);
      const same = Math.abs(i.base - lead.base) < size * 0.15;
      const mark = !!ACCENT[i.ch] || i.ch === "−" || i.ch === "⎯";
      if (
        same ||
        (over >= height(i) * 0.45 && height(i) < size * 2.6) ||
        (i.size < size * 0.86 && over > -size * 0.12 && nextTo(i, got, size)) ||
        (mark && over > -size * 0.35 && i.b > f.t - size * 0.5 && side === "under") ||
        (mark && over > -size * 0.3 && height(i) < size * 0.6)
      ) {
        got.add(i);
        more = true;
      }
    }
  }
  return [...got];
}
const nextTo = (i: Item, l: Iterable<Item>, size: number) =>
  [...l].some((q) => i.l > q.l && i.l - q.r < size * 0.3);

/** Does the line go on past the end of the stroke? Then the stroke is only under some words. */
function goesOn(row: readonly Item[], items: readonly Item[], rule: Rule, em: number): boolean {
  const base = lineOf(row).base;
  return signs(items).some(
    (i) =>
      !row.includes(i) &&
      Math.abs(i.base - base) < em * 0.08 &&
      i.size > biggest(row) * 0.86 &&
      i.size < biggest(row) * 1.16 &&
      (inside(i.l - rule.x2, -em * 0.4, em * 0.38) || inside(rule.x1 - i.r, -em * 0.4, em * 0.38)),
  );
}

interface Stroked {
  items: Item[];
  rules: Rule[];
  shapes: Shape[];
}
function strokes(marks: Stroked, em: number): Stroked {
  let { items, shapes } = marks;
  const upright = marks.rules.filter((r) => r.y1 !== r.y2);
  const level = marks.rules.filter((r) => r.y1 === r.y2);
  level.sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));
  const left: Rule[] = [];
  const queue = [...level];
  for (const rule of queue) {
    const wide = rule.x2 - rule.x1;
    const root = rootSign(rule, items, shapes);
    if (root) {
      const size = root.from ? Math.min(root.from.size, em * 1.3) : em;
      const inner = signs(items).filter(
        (i) =>
          i !== root.from &&
          inside(mid(i), rule.x1 - size * 0.15, rule.x2 + size * 0.1) &&
          i.t > rule.y1 - size * 0.12 &&
          middle(i) < root.b + size * 0.25,
      );
      if (inner.length) {
        const degree = signs(items).filter(
          (i) =>
            i !== root.from &&
            !inner.includes(i) &&
            i.size < biggest(inner) * 0.8 &&
            i.r < rule.x1 + 0.5 &&
            i.l > root.l - size * 0.45 &&
            i.b < root.b - height(root) * 0.25 &&
            i.t > rule.y1 - size * 0.5,
        );
        const line = lineOf(inner);
        const all = [...inner, ...degree, ...(root.from ? [root.from] : [])];
        const f = frameOf([
          ...all,
          { l: root.l, r: rule.x2, t: rule.y1, b: Math.max(root.b, ...inner.map((i) => i.b)) },
        ]);
        items = [
          ...without(items, all),
          built(
            `\\sqrt${degree.length ? `[${rowTex(degree)}]` : ""}{${rowTex(inner)}}`,
            f,
            line.base,
            line.size,
            inner,
          ),
        ];
        shapes = without(shapes, root.shapes);
        continue;
      }
    }
    if (wide < 2) {
      left.push(rule);
      continue;
    }
    const over = stack(items, rule, "over", em);
    const under = stack(items, rule, "under", em);
    const size = over.length ? biggest(over) : em;
    const fits = (l: Item[]) => {
      const f = frameOf(l);
      return f.l > rule.x1 - size * 0.3 && f.r < rule.x2 + size * 0.3;
    };
    const slack = (l: Item[]) => wide - (frameOf(l).r - frameOf(l).l);
    if (
      over.length &&
      under.length &&
      fits(over) &&
      fits(under) &&
      !goesOn(under, items, rule, size) &&
      !goesOn(over, items, rule, size) &&
      Math.min(slack(over), slack(under)) < size * 1.8 &&
      Math.abs(mid(frameOf(over)) - (rule.x1 + rule.x2) / 2) < size * 0.9 &&
      Math.abs(mid(frameOf(under)) - (rule.x1 + rule.x2) / 2) < size * 0.9
    ) {
      const all = [...over, ...under];
      const f = frameOf([...all, { l: rule.x1, r: rule.x2, t: rule.y1, b: rule.y1 }]);
      const s = Math.max(biggest(over), biggest(under));
      items = [
        ...without(items, all),
        built(
          `\\${s > em * 0.8 ? "dfrac" : "frac"}{${rowTex(over)}}{${rowTex(under)}}`,
          f,
          rule.y1 + s * 0.25,
          s,
          all,
        ),
      ];
      continue;
    }
    // a bar right over some letters, or a line under some words
    const near = under.length && Math.min(...under.map((i) => i.t)) - rule.y1 < size * 0.28;
    const words = signs(items).filter(
      (i) =>
        inside(mid(i), rule.x1 - 0.5, rule.x2 + 0.5) &&
        inside(rule.y1 - i.base, -0.2, i.size * 0.3) &&
        !i.under,
    );
    if (words.length && !(near && !goesOn(under, items, rule, size) && !words.length)) {
      words.forEach((i) => (i.under = true));
      continue;
    }
    if (near && fits(under) && slack(under) < size && wide < em * 8) {
      const line = lineOf(under);
      items = [
        ...without(items, under),
        built(
          `\\overline{${rowTex(under)}}`,
          { ...frameOf(under), t: rule.y1 },
          line.base,
          line.size,
          under,
        ),
      ];
      continue;
    }
    left.push(rule);
  }
  return { items, rules: [...upright, ...left], shapes };
}

// ---------- drawings and tables ----------
interface Area {
  l: number;
  r: number;
  t: number;
  b: number;
}
const touch = (a: Area, b: Area, gap: number) =>
  a.l < b.r + gap && b.l < a.r + gap && a.t < b.b + gap && b.t < a.b + gap;
const holds = (a: Area, x: number, y: number, gap = 0) =>
  inside(x, a.l - gap, a.r + gap) && inside(y, a.t - gap, a.b + gap);
const areaOf = (r: Rule): Area => ({ l: r.x1, r: r.x2, t: r.y1, b: r.y2 });
function groups<T extends Area>(list: readonly T[], gap: number): T[][] {
  const out: T[][] = [];
  const left = new Set(list);
  for (const s of list) {
    if (!left.has(s)) continue;
    left.delete(s);
    const g = [s];
    for (let k = 0; k < g.length; k++)
      for (const q of left)
        if (touch(g[k]!, q, gap)) {
          g.push(q);
          left.delete(q);
        }
    out.push(g);
  }
  return out;
}
interface Grid extends Area {
  xs: number[];
  ys: number[];
  rules: Rule[];
}
const steps = (v: number[], gap: number) =>
  [...v]
    .sort((a, b) => a - b)
    .reduce<number[]>((l, x) => {
      if (!l.length || x - l.at(-1)! > gap) l.push(x);
      return l;
    }, []);

interface Drawing {
  grids: Grid[];
  figures: Area[];
  rules: Rule[];
}
/** Strokes that cross are a table, or part of a drawing when something slanted goes with them. */
function drawings(m: Marks, em: number): Drawing {
  const page = m.w * m.h;
  const shapes = m.shapes.filter(
    (s) => (s.r - s.l) * (s.b - s.t) < page * 0.6 && (s.r - s.l > 0.5 || s.b - s.t > 0.5),
  );
  type Piece = Area & { rule?: Rule; shape?: Shape };
  const pieces: Piece[] = [
    ...m.rules.map((rule) => ({ ...areaOf(rule), rule })),
    ...shapes.map((shape) => ({ l: shape.l, r: shape.r, t: shape.t, b: shape.b, shape })),
  ];
  const grids: Grid[] = [];
  const figures: Area[] = [];
  const free: Rule[] = [];
  for (const g of groups(pieces, 1.2)) {
    const rules = g.flatMap((p) => (p.rule ? [p.rule] : []));
    const f = frameOf(g);
    const slanted = g.filter((p) => p.shape);
    const [level, upright] = [
      rules.filter((r) => r.y1 === r.y2),
      rules.filter((r) => r.x1 === r.x2),
    ];
    const [xs, ys] = [
      steps(
        upright.map((r) => r.x1),
        3,
      ),
      steps(
        level.map((r) => r.y1),
        3,
      ),
    ];
    if (!slanted.length) {
      const wide = f.r - f.l > em * 2.5 && height(f) > em * 1.1;
      if (wide && ys.length >= 2 && xs.length >= 2 && xs.length + ys.length >= 5) {
        // slanted arrows inside make it a table of variation, which is a picture
        const inner = shapes.filter((s) => holds(f, mid(s), middle(s)));
        if (inner.length) figures.push(f);
        else grids.push({ ...f, xs, ys, rules });
        continue;
      }
      // a frame round some words, and lone strokes
      if (wide && ys.length >= 2 && xs.length >= 2) continue;
      free.push(...rules);
      continue;
    }
    if (f.r - f.l > em * 1.6 || height(f) > em * 2.6) figures.push(f);
    else free.push(...rules);
  }
  for (const i of m.images)
    if ((i.r - i.l) * (i.b - i.t) < page * 0.6 && i.r - i.l > 12 && i.b - i.t > 9)
      figures.push({ ...i });
  return { grids, figures, rules: free };
}

// ---------- words ----------
interface Word {
  atoms: Atom[];
  text: string;
  /** certainly a formula */
  hard: boolean;
  space: boolean;
  l: number;
  r: number;
}
const LETTER = /\p{L}/u;
const isMathSign = (i: Item) =>
  i.ch !== "" && !!TEX[i.ch] && !"·°∗′".includes(i.ch) && !(i.ch === "+" && !i.math && false);
const NUMBER = /^[-+−]?[\d.,]*\d[\d.,]*%?$/;

function hardWord(atoms: readonly Atom[]): boolean {
  return atoms.some(
    (a) =>
      (a.it.tex !== "" && !a.it.fig) ||
      a.sup.length > 0 ||
      a.sub.length > 0 ||
      isMathSign(a.it) ||
      (a.it.math && a.it.italic && LETTER.test(a.it.ch)),
  );
}
/** Slanted letters that are names of points or variables, not slanted words. */
function slantedName(w: Word): boolean {
  const l = w.atoms.map((a) => a.it).filter((i) => LETTER.test(i.ch));
  if (!l.length || !l.every((i) => i.italic)) return false;
  const s = l.map((i) => i.ch).join("");
  return /^[A-Z]{1,5}$/.test(s) || /^[a-z]$/.test(s) || /^[A-Za-z]$/.test(s);
}
function wordsOf(atoms: readonly Atom[], spaces: readonly Item[]): Word[] {
  const out: Word[] = [];
  let last: Atom | null = null;
  for (const a of atoms) {
    const right = last
      ? Math.max(last.it.x2, last.it.r, ...last.sup.map((i) => i.x2), ...last.sub.map((i) => i.x2))
      : -Infinity;
    const em = a.it.size;
    const gap = a.it.x - right;
    const blank =
      gap > em * 0.13 ||
      (gap > -em * 0.05 &&
        spaces.some((s) => s.x >= right - em * 0.2 && s.x2 <= a.it.x + em * 0.2));
    if (!last || blank) out.push({ atoms: [], text: "", hard: false, space: !!last, l: 0, r: 0 });
    out.at(-1)!.atoms.push(a);
    last = a;
  }
  for (const w of out) seal(w);
  return out;
}
function seal(w: Word): Word {
  w.text = w.atoms.map((a) => a.it.ch || "\u0001").join("");
  w.hard = hardWord(w.atoms);
  w.l = Math.min(...w.atoms.map((a) => a.it.l));
  w.r = Math.max(...w.atoms.flatMap((a) => [a.it, ...a.sup, ...a.sub].map((i) => i.r)));
  return w;
}
const balance = (s: string, a: string, b: string) => s.split(a).length - s.split(b).length;

/** Marks of the sentence that stick to a formula are cut off it. */
function loosen(w: Word): Word[] {
  if (!w.hard && !slantedName(w)) {
    // "(1;2)." and "3,"
    const core = w.text.slice(0, -1);
    if (!/[.,;:?!]$/.test(w.text) || !/^[\d()[\]{}|.,;…+−-]*[\d()[\]{}|…]$/.test(core)) return [w];
    if (/;$/.test(w.text) && balance(core, "(", ")") + balance(core, "[", "]") > 0) return [w];
    const one = (atoms: Atom[], space: boolean) =>
      seal({ atoms, text: "", hard: false, space, l: 0, r: 0 });
    return [one(w.atoms.slice(0, -1), w.space), one(w.atoms.slice(-1), false)];
  }
  const cut: Word[] = [];
  let { atoms } = w;
  const bare = (a: Atom) => !a.it.tex && !a.sup.length && !a.sub.length;
  const head: Atom[] = [];
  const tail: Atom[] = [];
  while (atoms.length > 1) {
    const end = atoms.at(-1)!;
    const s = atoms.map((a) => a.it.ch || "x").join("");
    const c = end.it.ch;
    const lone =
      bare(end) &&
      /^[.,;:?!”"]$/.test(c) &&
      !(/^[,;]$/.test(c) && balance(s, "(", ")") + balance(s, "[", "]") > 0);
    if (!lone) break;
    tail.unshift(end);
    atoms = atoms.slice(0, -1);
  }
  while (atoms.length > 1) {
    if (!(bare(atoms[0]!) && /^[“":]$/.test(atoms[0]!.it.ch))) break;
    head.push(atoms[0]!);
    atoms = atoms.slice(1);
  }
  // "vectơ" stuck to a formula
  const k = atoms.findIndex(
    (a) => !(bare(a) && LETTER.test(a.it.ch) && !a.it.italic && !a.it.math),
  );
  if (
    k > 2 &&
    !FUNCTIONS.has(
      atoms
        .slice(0, k)
        .map((a) => a.it.ch)
        .join(""),
    )
  ) {
    const s = atoms
      .slice(0, k)
      .map((a) => a.it.ch)
      .join("");
    if (/[^A-Za-z]/.test(s) || s.length > 4) {
      head.push(...atoms.slice(0, k));
      atoms = atoms.slice(k);
    }
  }
  const make = (l: Atom[], space: boolean) =>
    l.length && cut.push(seal({ atoms: l, text: "", hard: false, space, l: 0, r: 0 }));
  make(head, w.space);
  make(atoms, head.length ? false : w.space);
  make(tail, false);
  return cut;
}

type Part =
  { math: true; atoms: Atom[]; space: boolean } | { math: false; word: Word; space: boolean };

function partsOf(words: Word[]): Part[] {
  const l = words.flatMap(loosen);
  const kind: ("math" | "soft" | "text")[] = l.map((w, i) => {
    if (w.hard) return "math";
    const near = [l[i - 1], l[i + 1]].filter(
      (x) => x && /\p{Ll}{2}/u.test(x.text) && x.atoms.some((a) => a.it.italic),
    );
    if (slantedName(w)) return near.length === 2 && /^[a-z]$/.test(w.text) ? "text" : "math";
    if (/^[([]\s*[-−\d.,]+;[-−\d.,]+\s*[)\]]$/.test(w.text)) return "math";
    if (/^\d+[°º]$/.test(w.text)) return "math";
    if (/^(?:…|\.\.\.)$/.test(w.text)) return "soft";
    if (NUMBER.test(w.text) || /^[()[\]{}|,;:/!]+$/.test(w.text)) return "soft";
    if (FUNCTIONS.has(w.text) || /^\d*(?:sin|cos|tan|cot|log|ln|lim)\(?$/.test(w.text))
      return "soft";
    if (/^[([{|]*[\dA-Za-z]?[)\]}|]*$/.test(w.text) && /[()[\]{}|]/.test(w.text)) return "soft";
    if (/^[\d([][\d()[\]+;.,]*[)\];\d]$/.test(w.text)) return "soft";
    if (/^(?:dx|dt|dy|du)$/.test(w.text)) return "soft";
    return "text";
  });
  // an interval with a space inside
  for (let i = 0; i + 1 < l.length; i++) {
    const s = l[i]!.text + l[i + 1]!.text;
    if (kind[i] === "soft" && kind[i + 1] === "soft" && /^[([][-−\d.,]+;[-−\d.,]+[)\]]$/.test(s))
      kind[i] = kind[i + 1] = "math";
  }
  const joins = (w: Word, end: "first" | "last") => {
    const a = end === "first" ? w.atoms[0]! : w.atoms.at(-1)!;
    return (
      JOINS.test(a.it.ch) ||
      (end === "last" ? /^[([{]$/ : /^[)\]}]$/).test(a.it.ch) ||
      (end === "last" && /(?:sin|cos|tan|cot|log|ln|lim)$/.test(w.text)) ||
      (end === "last" &&
        /[;,]$/.test(w.text) &&
        balance(w.text, "(", ")") + balance(w.text, "[", "]") > 0)
    );
  };
  // numbers, brackets and names of functions go with the formula beside them
  for (let more = true; more;) {
    more = false;
    for (let i = 0; i < l.length; i++) {
      if (kind[i] !== "soft") continue;
      const [p, n] = [kind[i - 1] === "math", kind[i + 1] === "math"];
      const w = l[i]!;
      const fn = /(?:sin|cos|tan|cot|log|ln|lim|max|min)\(?$/.test(w.text);
      const punct = /^[,;:]+$/.test(w.text);
      if (
        (p &&
          !punct &&
          (joins(l[i - 1]!, "last") || /^[)\]}]/.test(w.text) || /^d[xtyu]$/.test(w.text))) ||
        (n && !punct && (joins(l[i + 1]!, "first") || fn || /[([{|]$/.test(w.text))) ||
        (p && n && !punct && !l[i]!.text.includes(":")) ||
        // a number right before a letter or a root multiplies it
        (n &&
          !punct &&
          NUMBER.test(w.text) &&
          l[i + 1]!.l - w.r < w.atoms[0]!.it.size * 0.42 &&
          !/^(?:Câu|Bài|câu|bài|Hình|lớp|số)$/.test(l[i - 1]?.text ?? "")) ||
        (p && fn) ||
        (p && !w.space && !punct && NUMBER.test(w.text))
      ) {
        kind[i] = "math";
        more = true;
      }
    }
  }
  const out: Part[] = [];
  l.forEach((w, i) => {
    const last = out.at(-1);
    if (kind[i] !== "math") out.push({ math: false, word: w, space: w.space });
    else if (last?.math) {
      const gap = w.l - l[i - 1]!.r;
      // far apart: two formulas
      if (gap > w.atoms[0]!.it.size * 1.6)
        out.push({ math: true, atoms: [...w.atoms], space: true });
      else last.atoms.push(...w.atoms);
    } else out.push({ math: true, atoms: [...w.atoms], space: w.space });
  });
  return out.flatMap(trimMath);
}
/** Brackets and marks that belong to the sentence, not to the formula. */
function trimMath(p: Part): Part[] {
  if (!p.math) return [p];
  const bare = (a: Atom) => !a.it.tex && !a.sup.length && !a.sub.length;
  const word = (atoms: Atom[], space: boolean): Part => ({
    math: false,
    space,
    word: seal({ atoms, text: "", hard: false, space, l: 0, r: 0 }),
  });
  let { atoms, space } = p;
  const head: Part[] = [];
  const tail: Part[] = [];
  while (atoms.length > 1) {
    const s = atoms.map((a) => a.it.ch || "x").join("");
    const [a, z] = [atoms[0]!, atoms.at(-1)!];
    const [round, square] = [balance(s, "(", ")"), balance(s, "[", "]")];
    if (
      bare(z) &&
      (/^[.,;:?!]$/.test(z.it.ch) || (z.it.ch === ")" && round < 0 && round + square < 0))
    ) {
      tail.unshift(word([z], false));
      atoms = atoms.slice(0, -1);
    } else if (bare(a) && a.it.ch === "(" && round > 0 && round + square > 0) {
      head.push(word([a], space));
      space = false;
      atoms = atoms.slice(1);
    } else break;
  }
  return [...head, { math: true, atoms, space }, ...tail];
}

const escText = (s: string) =>
  s
    .replace(/\\/g, "\\textbackslash ")
    .replace(/[{}%#&_$]/g, (c) => `\\${c}`)
    .replace(/~/g, "\\textasciitilde ")
    .replace(/\^/g, "\\textasciicircum ")
    .replace(/�/g, "\\textcolor{red}{[?]}");

interface Run {
  s: string;
  look: string;
  space: boolean;
}
/** A stretch of a line as LaTeX. */
function runsOf(atoms: readonly Atom[], spaces: readonly Item[]): Run[] {
  const out: Run[] = [];
  for (const p of partsOf(wordsOf(atoms, spaces))) {
    if (p.math) {
      const fig = p.atoms.length === 1 && p.atoms[0]!.it.fig;
      const red = p.atoms.every((a) => isRed(a.it.color));
      const tex = fig ? p.atoms[0]!.it.tex : `$${atomsTex(p.atoms)}$`;
      out.push({ s: red ? `\\textcolor{red}{${tex}}` : tex, look: "", space: p.space });
      continue;
    }
    // letters of one look
    let first = true;
    for (const a of p.word.atoms) {
      const i = a.it;
      seen.add(i);
      const look = `${i.bold ? "b" : ""}${i.italic ? "i" : ""}${i.under ? "u" : ""}${isRed(i.color) ? "r" : ""}`;
      const last = out.at(-1);
      const s = i.tex || escText(i.ch);
      if (!first && last && last.look === look) last.s += s;
      else out.push({ s, look, space: first && p.space });
      first = false;
    }
  }
  return out;
}
const isRed = (c: string) => {
  if (!c) return false;
  const [r, g, b] = [0, 2, 4].map((k) => parseInt(c.slice(k, k + 2), 16)) as [
    number,
    number,
    number,
  ];
  return r > 150 && g < 90 && b < 90;
};
function runsTex(runs: readonly Run[]): string {
  let out = "";
  for (let i = 0; i < runs.length;) {
    const { look } = runs[i]!;
    let s = runs[i]!.s;
    const space = runs[i]!.space && i > 0 && !/^[.,;:?!)]+$/.test(s);
    let j = i + 1;
    while (j < runs.length && runs[j]!.look === look && look) {
      s += (runs[j]!.space ? " " : "") + runs[j]!.s;
      j++;
    }
    if (look.includes("r")) s = `\\textcolor{red}{${s}}`;
    if (look.includes("u")) s = `\\underline{${s}}`;
    if (look.includes("i")) s = `\\textit{${s}}`;
    if (look.includes("b")) s = `\\textbf{${s}}`;
    out += (space ? " " : "") + s;
    i = j;
  }
  return out.normalize("NFC");
}

// ---------- lines and paragraphs ----------
interface Line extends Area {
  atoms: Atom[];
  spaces: Item[];
  base: number;
  size: number;
  text: string;
}
function linesOf(items: readonly Item[]): Line[] {
  const l = signs(items);
  if (!l.length) return [];
  // small letters beside bigger ones hang on them
  const small = new Set(
    l.filter(
      (i) =>
        !i.fig &&
        l.some(
          (q) =>
            q !== i &&
            q.size * 0.86 > i.size &&
            inside(i.l - q.r, -q.size * 0.6, q.size * 0.32) &&
            i.l > q.l &&
            i.t < q.b + q.size * 0.25 &&
            i.b > q.t - q.size * 0.3,
        ),
    ),
  );
  for (let more = true; more;) {
    more = false;
    for (const i of l)
      if (
        !small.has(i) &&
        !i.fig &&
        [...small].some(
          (q) =>
            Math.abs(q.base - i.base) < 0.6 &&
            i.size <= q.size * 1.05 &&
            inside(i.l - q.r, -1, q.size * 0.35),
        )
      ) {
        small.add(i);
        more = true;
      }
  }
  const rows: { base: number; size: number; items: Item[] }[] = [];
  const main = l.filter((i) => !small.has(i) && !isPrime(i) && !isDegree(i));
  for (const i of [...main].sort((a, b) => Number(!!a.tex) - Number(!!b.tex) || a.base - b.base)) {
    const near = rows
      .filter(
        (r) => Math.abs(r.base - i.base) < Math.min(r.size, i.size, 14) * (i.tex ? 0.42 : 0.24),
      )
      .sort((a, b) => Math.abs(a.base - i.base) - Math.abs(b.base - i.base))[0];
    if (near) near.items.push(i);
    else rows.push({ base: i.base, size: i.size, items: [i] });
  }
  for (const i of without(l, main)) {
    let best: (typeof rows)[number] | undefined;
    let least = Infinity;
    for (const r of rows)
      for (const q of r.items) {
        if (q.l > i.l) continue;
        const d = Math.max(0, i.l - q.r) + Math.max(0, i.t - q.b, q.t - i.b) * 1.5;
        if (d < least) [best, least] = [r, d];
      }
    if (best) best.items.push(i);
    else rows.push({ base: i.base, size: i.size, items: [i] });
  }
  const blanks = items.filter((i) => i.ch === " ");
  return rows
    .map((r): Line => {
      const line = lineOf(r.items);
      const atoms = atomsOf(r.items, line.base, line.size);
      return {
        ...frameOf(r.items),
        atoms,
        spaces: blanks.filter((s) => Math.abs(s.base - line.base) < line.size * 0.3),
        ...line,
        text: atoms.map((a) => a.it.ch || " ").join(""),
      };
    })
    .sort((a, b) => a.base - b.base);
}
/** A line cut where it leaves a wide gap. */
function pieces(line: Line, gap: number): Line[] {
  const out: Atom[][] = [[]];
  let right = Infinity;
  for (const a of line.atoms) {
    if (a.it.l - right > gap) out.push([]);
    out.at(-1)!.push(a);
    right = Math.max(...[a.it, ...a.sup, ...a.sub].map((i) => i.r));
  }
  return out.map((atoms) => ({
    ...line,
    ...frameOf(atoms.flatMap((a) => [a.it, ...a.sup, ...a.sub])),
    atoms,
    text: atoms.map((a) => a.it.ch || " ").join(""),
  }));
}
const texOf = (l: Line) => runsTex(runsOf(l.atoms, l.spaces));

/** Where the letters of the options start: "A." after a gap or at the start. */
function markers(line: Line, tf: boolean): number[] {
  const out: number[] = [];
  line.atoms.forEach((a, i) => {
    const c = a.it.ch;
    const next = line.atoms[i + 1]?.it;
    if (!next || a.sup.length || a.sub.length) return;
    if (tf ? !/^[a-d]$/.test(c) || next.ch !== ")" : !/^[A-D]$/.test(c) || !/^[.)]$/.test(next.ch))
      return;
    if (next.l - a.it.r > a.it.size * 0.25) return;
    const p = line.atoms[i - 1]?.it;
    const far = p ? a.it.x - p.x2 : Infinity;
    if (!p || far > a.it.size * (a.it.bold ? 0.2 : 0.7)) out.push(i);
  });
  return out;
}
const START =
  /^(?:Câu\s*\d|Bài\s*\d|Ví\s*dụ\s*\d|PHẦN\s|Phần\s*[IVX\d]|[IVX]+\.|\d+[.)]\s*\D|[A-D]\.|[a-e]\)|[-–•●+]\s|Lời\s*giải|Hướng\s*dẫn|Chọn\s+[A-D])/;

interface Para {
  lines: Line[];
  center: boolean;
}

export interface Rebuilt {
  tex: string;
  boxes: Map<string, Box>;
  /** signs the PDF does not name */
  unknown: number;
  /** letters that found no place */
  lost: number;
  formulas: number;
}

export function rebuildPage(m: Marks, page: number): Rebuilt {
  const parts = columns(m).map((part, i) => ({ part, i }));
  const boxes = new Map<string, Box>();
  const tex: string[] = [];
  let [unknown, lost, formulas] = [0, 0, 0];
  const em = bodySize(m.glyphs);
  for (const { part } of parts) {
    const r = rebuildPart(part, page, boxes.size, em);
    r.boxes.forEach((b, k) => boxes.set(k, b));
    if (r.tex) tex.push(r.tex);
    unknown += r.unknown;
    lost += r.lost;
    formulas += r.formulas;
  }
  return { tex: tex.join("\n\n"), boxes, unknown, lost, formulas };
}
function bodySize(glyphs: readonly Glyph[]): number {
  const count = new Map<number, number>();
  for (const g of glyphs)
    if (LETTER.test(g.ch)) {
      const k = Math.round(g.size * 2) / 2;
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;
}
/** A page in two columns as pieces in the order they are read. */
function columns(m: Marks): Marks[] {
  const em = bodySize(m.glyphs);
  const ink = m.glyphs.filter((g) => g.ch.trim());
  if (ink.length < 80) return [m];
  // rough lines
  const rows: { y: number; g: Glyph[] }[] = [];
  for (const g of [...ink].sort((a, b) => a.y - b.y)) {
    const r = rows.at(-1);
    if (r && g.y - r.y < em * 0.35) r.g.push(g);
    else rows.push({ y: g.y, g: [g] });
  }
  const [l, r] = [Math.min(...ink.map((g) => g.l)), Math.max(...ink.map((g) => g.r))];
  const crossing = (x: number) =>
    rows.filter((q) => {
      const near = [...q.g].sort((a, b) => a.l - b.l);
      // a sentence that runs through, or a letter on the spot
      const i = near.findIndex((g) => g.r > x - em * 0.02);
      return (
        i >= 0 && (near[i]!.l < x + em * 0.02 || (i > 0 && near[i]!.l - near[i - 1]!.r < em * 0.6))
      );
    });
  // the widest strip hardly anything runs through
  const tries: { x: number; n: number }[] = [];
  for (let x = l + (r - l) * 0.38; x < l + (r - l) * 0.62; x += em * 0.05)
    tries.push({ x, n: crossing(x).length });
  const least = Math.min(...tries.map((q) => q.n));
  if (least > rows.length * 0.15) return [m];
  // a heading or the number of the page may stand in it
  const most = least + Math.max(1, rows.length * 0.04);
  let strip = { from: 0, to: 0 };
  for (let k = 0; k < tries.length; k++) {
    if (tries[k]!.n > most) continue;
    let q = k;
    while (q + 1 < tries.length && tries[q + 1]!.n <= most) q++;
    if (tries[q]!.x - tries[k]!.x > strip.to - strip.from)
      strip = { from: tries[k]!.x, to: tries[q]!.x };
    k = q;
  }
  if (strip.to - strip.from < em * 0.4) return [m];
  const x = (strip.from + strip.to) / 2;
  const right = rows.flatMap((q) => {
    const g = q.g.filter((k) => k.l > x).sort((a, b) => a.l - b.l);
    return g.length ? [g] : [];
  });
  const start = Math.min(...right.map((g) => g[0]!.l));
  const aligned = right.filter((g) => g[0]!.l - start < em * 0.6).length;
  const asks = right.filter((g) =>
    /^(?:Câu|Bài)\d/.test(
      g
        .slice(0, 8)
        .map((k) => k.ch)
        .join(""),
    ),
  );
  if (right.length < 8 || aligned < 4 || !asks.length) return [m];
  // what runs across the strip parts the page
  const over = crossing(x).map((q) => ({
    t: Math.min(...q.g.map((g) => g.t)),
    b: Math.max(...q.g.map((g) => g.b)),
  }));
  for (const f of [...m.rules.map((q) => ({ l: q.x1, r: q.x2, t: q.y1, b: q.y2 })), ...m.shapes])
    if (f.l < x - em * 2 && f.r > x + em * 2) over.push({ t: f.t, b: f.b });
  over.sort((a, b) => a.t - b.t);
  const bands: { t: number; b: number; whole: boolean }[] = [];
  let y = -Infinity;
  for (const o of over) {
    const last = bands.at(-1);
    if (last?.whole && o.t < last.b + em * 0.6) last.b = y = Math.max(last.b, o.b);
    else {
      bands.push({ t: y, b: o.t, whole: false }, { ...o, whole: true });
      y = o.b;
    }
  }
  bands.push({ t: y, b: Infinity, whole: false });
  const cut = (a: { t: number; b: number }, lo: number, hi: number): Marks => {
    const on = (f: { l: number; r: number; t: number; b: number }) =>
      inside(middle(f), a.t, a.b) && inside(mid(f), lo, hi);
    return {
      ...m,
      left: Math.max(lo, l),
      right: Math.min(hi === x ? strip.from : hi, r),
      glyphs: m.glyphs.filter(on),
      rules: m.rules.filter((q) => on({ l: q.x1, r: q.x2, t: q.y1, b: q.y2 })),
      shapes: m.shapes.filter(on),
      images: m.images.filter(on),
    };
  };
  return bands
    .flatMap((b) =>
      b.whole ? [cut(b, -Infinity, Infinity)] : [cut(b, -Infinity, x), cut(b, x + 1e-6, Infinity)],
    )
    .filter((p) => p.glyphs.length || p.shapes.length || p.images.length);
}

/** Three points set apart are one sign; a row of them is a place to write in. */
function dots(items: Item[]): Item[] {
  const out: Item[] = [];
  const run: Item[] = [];
  const flush = () => {
    if (run.length === 3 && run[1]!.x - run[0]!.x > run[0]!.size * 0.32)
      out.push({ ...run[0]!, ...frameOf(run), x2: run[2]!.x2, ch: "…", italic: false, math: true });
    else out.push(...run);
    run.length = 0;
  };
  for (const i of items) {
    const last = run.at(-1);
    if (i.ch === " " && last) continue;
    if (
      i.ch === "." &&
      (!last || (Math.abs(i.base - last.base) < 0.3 && inside(i.x - last.x, 0, i.size * 0.62)))
    ) {
      run.push(i);
      continue;
    }
    flush();
    if (i.ch === ".") run.push(i);
    else out.push(i);
  }
  flush();
  return out;
}

function rebuildPart(m: Marks, page: number, had: number, em: number): Rebuilt {
  const all = dots(
    m.glyphs.flatMap((g) => {
      const i = itemOf(g);
      return i ? [i] : [];
    }),
  );
  // brackets and roots are often one letter in a huge size
  for (const i of all) {
    if ((CENTRED.test(i.ch) || i.ch === "√") && i.size > em * 1.2 && !i.bold) i.size = em;
    i.base = centre(i).base;
  }
  seen.clear();

  // roots drawn with lines look like small drawings: strokes first, on what is near letters
  const level = [...m.rules];
  const lines0 = splitRoots(m.shapes, level);
  const roots = level.flatMap((rule) => {
    if (rule.y1 !== rule.y2) return [];
    const sign = rootSign(rule, [], lines0);
    const under =
      sign &&
      all.some((i) => inside(mid(i), rule.x1, rule.x2) && inside(middle(i), rule.y1, sign.b));
    return sign && under ? [{ rule, shapes: sign.shapes }] : [];
  });
  const rootShapes = roots.flatMap((q) => q.shapes);
  const draw = drawings(
    {
      ...m,
      rules: without(
        level,
        roots.map((q) => q.rule),
      ),
      shapes: without(lines0, rootShapes),
    },
    em,
  );
  draw.rules.push(...roots.map((q) => q.rule));
  const boxes = new Map<string, Box>();
  let items = all;
  // names of points and numbers on the axes belong to the drawing
  let figures: Area[] = groups(draw.figures, em * 0.5).map(frameOf);
  if (figures.length) {
    const rough = linesOf(items).map((l) => pieces(l, em * 0.9));
    const long = rough
      .filter((l) => l.reduce((n, q) => n + q.text.length, 0) > 14)
      .map((l) => frameOf(l))
      .filter((l) => !figures.some((f) => inside(middle(l), f.t, f.b)));
    for (let turn = 0; turn < 2; turn++)
      figures = figures.map((f) => {
        const own = rough.flatMap((line) => {
          const within = (q: Area) => inside(middle(q), f.t, f.b);
          const outside = line.filter((q) => !(within(q) && inside(mid(q), f.l, f.r)));
          const letters = outside.reduce((n, q) => n + q.text.length, 0);
          return line.filter(
            (q) =>
              q.r - q.l < em * 4.5 &&
              touch(f, q, em * 0.75) &&
              // a line of the text that comes near is not a name in the drawing
              (within(q)
                ? q.text.length <= 8 || !outside.includes(q)
                : letters <= 10 &&
                  !long.some((t) => touch(t, { ...q, l: t.l, r: t.r }, em * 0.55))) &&
              !/^\s*[A-Da-d][.)]/.test(q.text) &&
              !/^\s*(?:Câu|Hình|Bảng|Phần|PHẦN|Bài)/.test(q.text),
          );
        });
        return frameOf([f, ...own]);
      });
    figures = groups(figures, 0).map(frameOf);
    // a drawing that swallows a paragraph is a frame round it, not a drawing
    items = items.filter((i) => !figures.some((f) => holds(f, mid(i), middle(i))));
    const lost = level.filter((r) =>
      figures.some((f) => holds(f, (r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, 1)),
    );
    draw.rules = without(draw.rules, lost);
    figures
      .sort((a, b) => a.t - b.t || a.l - b.l)
      .forEach((f, k) => {
        const pad = 2;
        const name = `p${page}-${had + k + 1}`;
        const l = Math.max(0, f.l - pad);
        const t = Math.max(0, f.t - pad);
        boxes.set(name, {
          x: l / m.w,
          y: t / m.h,
          w: (Math.min(m.w, f.r + pad) - l) / m.w,
          h: (Math.min(m.h, f.b + pad) - t) / m.h,
        });
        items.push(built(`\\includegraphics{${name}}`, f, f.b, em, [], { fig: true, math: false }));
      });
  }
  const s = strokes(
    {
      items,
      rules: draw.rules,
      shapes: lines0.filter((x) => !figures.some((f) => holds(f, mid(x), middle(x), 1))),
    },
    em,
  );
  items = structure(s.items, s.rules);

  const blocks: { t: number; tex: string }[] = [];
  // tables
  for (const g of draw.grids) {
    const own = items.filter((i) => holds(g, mid(i), middle(i)));
    items = without(items, own);
    blocks.push({ t: g.t, tex: tableTex(g, own) });
  }
  // figures on their own line, or options that are pictures
  const figs = items.filter((i) => i.fig);
  const lines = linesOf(without(items, figs));
  const beside = new Map<Item, Line>();
  for (const f of figs) {
    const mark = lines
      .flatMap((l) => pieces(l, em * 1.2))
      .find(
        (l) =>
          /^\s*[A-D][.)]\s*$/.test(l.text) &&
          (inside(f.l - l.r, -em * 0.5, em * 2.5) || inside(mid(l), f.l - em, f.r + em)) &&
          l.t < f.b + em * 1.6 &&
          l.b > f.t - em * 1.6,
      );
    if (mark) beside.set(f, mark);
  }
  const options = figs.filter((f) => beside.has(f));
  for (const f of without(figs, options))
    blocks.push({ t: middle(f), tex: `\\begin{center}${f.tex}\\end{center}` });

  blocks.push(...textBlocks(lines, m, em, options, beside, draw.grids));
  blocks.sort((a, b) => a.t - b.t);
  const tex = blocks.map((b) => b.tex).join("\n\n");
  return {
    tex,
    boxes,
    lost: signs(all).filter(
      (i) =>
        !seen.has(i) &&
        /[\p{L}\d=+<>∈∫∑√]/u.test(i.ch) &&
        !figures.some((f) => holds(f, mid(i), middle(i))) &&
        !(i.b < m.h * 0.06 || i.t > m.h * 0.93) &&
        !(i.ch === "√"),
    ).length,
    unknown: tex.split("[?]").length - 1,
    formulas: Math.floor((tex.match(/(?<!\\)\$/g)?.length ?? 0) / 2),
  };
}

function tableTex(g: Grid, own: readonly Item[]): string {
  const { xs, ys } = g;
  const on = (r: Rule, v: number) => Math.abs((r.x1 === r.x2 ? r.x1 : r.y1) - v) < 3;
  const up = g.rules.filter((r) => r.x1 === r.x2);
  const flat = g.rules.filter((r) => r.y1 === r.y2);
  const line = (list: Rule[], v: number, a: number, b: number) =>
    list.some(
      (r) =>
        on(r, v) &&
        Math.min(r.x1 === r.x2 ? r.y1 : r.x1, a) <= a + 2 &&
        (r.x1 === r.x2 ? r.y1 : r.x1) < (a + b) / 2 &&
        (r.x1 === r.x2 ? r.y2 : r.x2) > (a + b) / 2,
    );
  const rows = ys.slice(0, -1).map((t, i) => {
    const b = ys[i + 1]!;
    const cells: { from: number; to: number }[] = [];
    for (let c = 0; c + 1 < xs.length; c++)
      if (c === 0 || line(up, xs[c]!, t, b)) cells.push({ from: c, to: c });
      else cells.at(-1)!.to = c;
    return cells
      .map(({ from, to }) => {
        const [l, r] = [xs[from]!, xs[to + 1]!];
        const mine = own.filter((q) => inside(mid(q), l, r) && inside(middle(q), t, b));
        const inner = linesOf(mine).map(texOf).join(" ");
        return to > from ? `\\multicolumn{${to - from + 1}}{|c|}{${inner}}` : inner;
      })
      .join(" & ");
  });
  const rule = (y: number) => (line(flat, y, xs[0]!, xs[1]!) ? "\\hline " : "");
  const wide = xs.length - 1;
  return (
    `\\begin{center}\\begin{tabular}{|${"c|".repeat(wide)}}` +
    rows.map((r, i) => `${rule(ys[i]!)}${r}\\\\`).join("\n") +
    `${rule(ys.at(-1)!)}\\end{tabular}\\end{center}`
  );
}

function textBlocks(
  lines: Line[],
  m: Marks,
  em: number,
  options: readonly Item[],
  beside: ReadonlyMap<Item, Line>,
  grids: readonly Grid[],
): { t: number; tex: string }[] {
  // the number of the page
  const body = lines.filter(
    (l) =>
      !(
        /^\s*(?:Trang\s*)?\d+\s*(?:[/|]\s*\d+)?\s*(?:[-–]\s*Mã\s*đề.*)?$/i.test(l.text) &&
        (l.b < m.h * 0.06 || l.t > m.h * 0.93)
      ),
  );
  if (!body.length) return [];
  const out: { t: number; tex: string }[] = [];
  const page = (list: Line[]) => {
    if (!list.length) return;
    const left = m.left ?? Math.min(...list.map((l) => l.l));
    const right = m.right ?? Math.max(...list.map((l) => l.r));
    const paras = parasOf(list, left, right, em, grids);
    write(paras, out, options, beside, em);
  };
  {
    // a heading in two halves
    let k = 0;
    const head: { left: Line[]; right: Line[] } = { left: [], right: [] };
    for (; k < Math.min(body.length, 8); k++) {
      const p = pieces(body[k]!, em * 2.2);
      const [a, b] = p;
      const half = m.w / 2;
      if (
        p.length === 2 &&
        a!.r < half + em * 2 &&
        b!.l > half - em * 3 &&
        !markers(body[k]!, false).length
      ) {
        head.left.push(a!);
        head.right.push(b!);
      } else if (head.left.length && p.length === 1 && (a!.r < half || a!.l > half - em))
        (a!.r < half ? head.left : head.right).push(a!);
      else break;
    }
    if (head.left.length >= 2 && k >= 2) {
      const cell = (l: Line[]) => l.map((x) => texOf(x)).join(" \\newline ");
      out.push({
        t: body[0]!.t,
        tex: `\\begin{tabular}{p{7.5cm}p{9cm}}\\centering ${cell(head.left)} & \\centering ${cell(head.right)}\\end{tabular}`,
      });
      page(body.slice(k));
    } else page(body);
    return out;
  }
}
function parasOf(
  lines: readonly Line[],
  left: number,
  right: number,
  em: number,
  grids: readonly Grid[],
): Para[] {
  const out: Para[] = [];
  let last: Line | null = null;
  for (const l of lines) {
    const p = out.at(-1);
    const words = texStart(l);
    const centered =
      l.l - left > em * 2.5 &&
      Math.abs(l.l - left - (right - l.r)) < em * 2.2 &&
      !START.test(words);
    const fresh =
      !p ||
      !last ||
      START.test(words) ||
      markers(l, false)[0] === 0 ||
      markers(l, true)[0] === 0 ||
      centered !== p.center ||
      centered ||
      last.r < right - em * 3.2 ||
      l.t - last.b > em * 1.3 ||
      l.l - Math.min(last.l, l.l) > em * 1.2 ||
      grids.some((g) => g.t > last!.b - 2 && g.b < l.t + 2);
    if (fresh) out.push({ lines: [l], center: centered });
    else p.lines.push(l);
    last = l;
  }
  return out;
}
/** How a line begins, with its spaces. */
function texStart(l: Line): string {
  return wordsOf(l.atoms.slice(0, 24), l.spaces)
    .map((w) => w.text)
    .join(" ")
    .trim();
}

interface Option {
  tex: string;
  right: boolean;
}
function write(
  paras: Para[],
  out: { t: number; tex: string }[],
  figures: readonly Item[],
  beside: ReadonlyMap<Item, Line>,
  em: number,
) {
  let open: { tf: boolean; t: number; list: Option[]; lines: { t: number; tex: string }[] } | null =
    null;
  const close = () => {
    if (!open) return;
    if (open.list.length === 4)
      out.push({
        t: open.t,
        tex: `\\${open.tf ? "choiceTF" : "choice"}${open.list.map((o) => `{${o.right ? "\\True " : ""}${o.tex}}`).join("\n")}`,
      });
    else out.push(...open.lines);
    open = null;
  };
  for (const p of paras) {
    const first = p.lines[0]!;
    const tf = markers(first, true)[0] === 0;
    const at = tf ? [0] : markers(first, false);
    const letters = at.map((i) => first.atoms[i]!.it.ch);
    const expected = (n: number) => (tf ? "abcd" : "ABCD")[n];
    if (at[0] === 0) {
      const start = open && open.tf === tf ? open.list.length : 0;
      if (letters.every((c, k) => c === expected(start + k))) {
        if (!open || start === 0) {
          close();
          open = { tf, t: first.t, list: [], lines: [] };
        }
        at.forEach((i, k) => {
          const atoms = first.atoms.slice(i, at[k + 1] ?? first.atoms.length);
          const mark = atoms[0]!.it;
          const more = k === at.length - 1 ? p.lines.slice(1) : [];
          const body = [
            texOf({ ...first, atoms: atoms.slice(2) }),
            ...more.map(texOf),
            ...figures
              .filter((f) => {
                const b = beside.get(f);
                return b && b.atoms[0]!.it === mark;
              })
              .map((f) => f.tex),
          ]
            .filter(Boolean)
            .join(" ");
          open!.list.push({ tex: body.trim(), right: mark.under || isRed(mark.color) });
        });
        open.lines.push({ t: first.t, tex: paraTex(p) });
        if (open.list.length >= 4) close();
        continue;
      }
    }
    close();
    void em;
    out.push({ t: first.t, tex: paraTex(p) });
  }
  close();
}
function paraTex(p: Para): string {
  const tex = p.lines
    .map(texOf)
    .join(" ")
    // a formula that ran over the end of a line
    .replace(/([=+<>-]|\\(?:le|ge|to|in|cdot|Rightarrow|Leftrightarrow))\$ \$/g, "$1 ");
  return p.center ? `\\begin{center}${tex}\\end{center}` : tex;
}
