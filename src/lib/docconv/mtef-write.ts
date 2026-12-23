// A formula tree as MathType's own binary (MTEF 5) and the OLE object Word keeps it in. Pure.
// The records follow the "MTEF v5" specification and what MathType 6 itself writes; the reader is
// src/lib/exam/mtef.ts.
import { itemsOf, outline, type Accent, type M } from "./math-tree";

const TF = {
  TEXT: 1,
  FUNCTION: 2,
  VARIABLE: 3,
  LCGREEK: 4,
  UCGREEK: 5,
  SYMBOL: 6,
  VECTOR: 7,
  NUMBER: 8,
  MTEXTRA: 11,
  EXPAND: 22,
  SPACE: 24,
};
const SELECT = {
  angle: 0,
  paren: 1,
  brace: 2,
  brack: 3,
  bar: 4,
  dbar: 5,
  floor: 6,
  ceil: 7,
  interval: 9,
  root: 10,
  frac: 11,
  ubar: 12,
  obar: 13,
  arrow: 14,
  integ: 15,
  sum: 16,
  prod: 17,
  coprod: 18,
  union: 19,
  inter: 20,
  lim: 23,
  hbrace: 24,
  sub: 27,
  sup: 28,
  subsup: 29,
  vec: 31,
  tilde: 32,
  hat: 33,
  arc: 34,
};

/** Where a sign sits in the Symbol font (Adobe's encoding), which MathType uses for signs. */
const SYMBOL: Record<string, number> = {};
const put = (from: number, s: string) =>
  [...s].forEach((c, i) => c !== " " && (SYMBOL[c] = from + i));
put(0x21, "! # %& () +, ./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_");
put(0x61, "αβχδεϕγηιφκλμνοπθρστυϖωξψζ{|}∼");
put(0xa1, "ϒ′≤ ∞ ♣♦♥♠↔←↑→↓°±″≥×∝∂∙÷≠≡≈…");
put(0xc0, "ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇   ∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈   ∑");
Object.assign(SYMBOL, { "∀": 0x22, "∃": 0x24, "∋": 0x27, "∗": 0x2a, "−": 0x2d, "∫": 0xf2 });
/** The same for MathType's own font, MT Extra. */
const MTEXTRA: Record<string, number> = {
  "…": 0x4b,
  "⋯": 0x4c,
  "⋮": 0x4d,
  "⋱": 0x4f,
  ℓ: 0x6c,
  "∓": 0x6d,
  "∘": 0x6f,
  "≻": 0x66,
  "≺": 0x70,
};
/** Letters with a double stroke, in the font MathType brings for them. */
const DOUBLE: Record<string, number> = { ℝ: 0xa1, ℤ: 0xa2, ℂ: 0xa3, ℚ: 0xa4, ℕ: 0xa5 };
const LOW = /[α-ωϑϕϖ]/;
const UP = /[Α-Ωϒ]/;

class Bytes {
  out: number[] = [];
  u8(...v: number[]) {
    for (const x of v) this.out.push(x & 0xff);
  }
  u16(v: number) {
    this.u8(v, v >> 8);
  }
  str(s: string) {
    for (const c of s) this.u8(c.charCodeAt(0));
    this.u8(0);
  }
}
const FULL = 10;
const SUB = 11;
const SUB2 = 12;
const SYM = 13;
const SUBSYM = 14;

class Writer extends Bytes {
  /** 0 full size, 1 script, 2 script of a script */
  level = 0;
  size(level = this.level) {
    this.u8(level === 0 ? FULL : level === 1 ? SUB : SUB2);
  }
  char(face: number, code: number, at?: number, start = false) {
    this.u8(2, (at === undefined ? 0 : 4) | (start ? 2 : 0), face + 128);
    this.u16(code);
    if (at !== undefined) this.u8(at);
  }
  template(select: number, variation: number, body: () => void) {
    this.u8(3, 0, select);
    // one byte up to 127, then two
    if (variation < 0x80) this.u8(variation);
    else this.u8((variation & 0x7f) | 0x80, variation >> 8);
    this.u8(0);
    body();
    this.u8(0);
  }
  slot(m: M | null) {
    if (!m) return this.u8(1, 1);
    this.u8(1, 0);
    this.put(m);
    this.u8(0);
  }
  /** slots of script size, back to the size around them afterwards */
  small(body: () => void) {
    const was = this.level;
    this.level = Math.min(2, was + 1);
    this.size();
    body();
    this.level = was;
  }
  words(face: number, s: string) {
    [...s].forEach((c, i) =>
      c === " "
        ? face === TF.TEXT
          ? this.char(TF.TEXT, 0x20)
          : this.char(TF.SPACE, 0xef04)
        : this.char(face, c.codePointAt(0)!, undefined, face === TF.FUNCTION && i === 0),
    );
  }
  letter(c: string, v?: "rm" | "bf") {
    const code = c.codePointAt(0)!;
    if (code > 0xffff) return;
    // two slanted strokes, as Vietnamese textbooks print it; the sign has no place in these fonts
    if (c === "∥") return this.words(TF.NUMBER, "//");
    if (c === "△" || c === "∆") return this.char(TF.UCGREEK, 0x394, SYMBOL["Δ"]);
    // typeface −1: the first explicit font defined in the header
    if (DOUBLE[c]) return this.char(-1, code, DOUBLE[c]);
    if (/\p{Nd}/u.test(c)) return this.char(v === "bf" ? TF.VECTOR : TF.NUMBER, code);
    if (/[A-Za-z]/.test(c))
      return this.char(v === "bf" ? TF.VECTOR : v === "rm" ? TF.FUNCTION : TF.VARIABLE, code);
    if (LOW.test(c)) return this.char(TF.LCGREEK, code, SYMBOL[c]);
    if (UP.test(c)) return this.char(TF.UCGREEK, code, SYMBOL[c]);
    if (MTEXTRA[c] !== undefined) return this.char(TF.MTEXTRA, code, MTEXTRA[c]);
    if (/[(),.;:!?/[\]{}|'"%&#@$]/.test(c)) return this.char(TF.FUNCTION, code);
    if (/\p{L}/u.test(c) && !/[ℂ℃-ℴ]/.test(c)) return this.char(TF.TEXT, code);
    this.char(TF.SYMBOL, code, SYMBOL[c]);
  }
  put(m: M) {
    const l = itemsOf(m);
    l.forEach((x, i) => {
      this.item(x);
      // a name keeps its distance from what it is applied to
      const next = l[i + 1];
      const name =
        x.k === "fn" || (x.k === "stack" && x.a.k === "fn") || (x.k === "script" && x.a.k === "fn");
      if (name && next && next.k !== "space" && next.k !== "fence") this.char(TF.SPACE, 0xef02);
    });
  }
  item(x: M): void {
    switch (x.k) {
      case "row":
        return this.put(x);
      case "ch":
        return this.letter(x.c, x.v);
      case "text":
        return this.words(TF.TEXT, x.s);
      case "fn":
        return this.words(TF.FUNCTION, x.s);
      case "space":
        return this.char(TF.SPACE, x.w >= 18 ? 0xef05 : x.w >= 6 ? 0xef04 : 0xef02);
      case "frac":
        if (!x.bar) return this.rows([[x.a], [x.b]], 2);
        return this.template(SELECT.frac, 0, () => {
          this.slot(x.a);
          this.slot(x.b);
        });
      case "root":
        this.template(SELECT.root, x.n ? 1 : 0, () => {
          this.slot(x.a);
          this.small(() => this.slot(x.n));
        });
        return this.size();
      case "script": {
        this.put(x.a);
        const kind = x.sub && x.sup ? SELECT.subsup : x.sub ? SELECT.sub : SELECT.sup;
        this.template(kind, 0, () =>
          this.small(() => {
            this.slot(x.sub);
            this.slot(x.sup);
          }),
        );
        return this.size();
      }
      case "stack":
        this.template(SELECT.lim, (x.under ? 0x10 : 0) | (x.over ? 0x20 : 0) | 0x40, () => {
          this.slot(x.a);
          this.small(() => {
            this.slot(x.under);
            this.slot(x.over);
          });
        });
        return this.size();
      case "big":
        return this.big(x);
      case "fence":
        return this.fence(x.l, x.r, x.a);
      case "accent":
        return this.accent(x.t, x.a);
      case "brace":
        this.template(SELECT.hbrace, x.top ? 1 : 0, () => {
          this.slot(x.a);
          this.small(() => this.slot(x.label));
          this.size();
          this.char(TF.EXPAND, x.top ? 0xfe37 : 0xfe38);
        });
        return this.size();
      case "arrow":
        this.template(
          SELECT.arrow,
          (x.left ? 0x10 : 0x20) | (x.over ? 4 : 0) | (x.under ? 8 : 0),
          () => {
            this.small(() => {
              this.slot(x.over);
              this.slot(x.under);
            });
            this.size();
            this.char(TF.EXPAND, x.left ? 0x2190 : 0x2192);
          },
        );
        return this.size();
      case "table":
        return x.eq ? this.rows(x.rows, 1) : this.matrix(x.rows);
    }
  }
  /** lines one under another; 1 set left, 2 centred */
  rows(rows: M[][], align: 1 | 2) {
    this.u8(4, 0, align, 1);
    for (const r of rows) this.slot(r[0]!);
    this.u8(0);
  }
  matrix(rows: M[][]) {
    const cols = rows[0]?.length ?? 1;
    this.u8(5, 0, 1, 2, 1, rows.length, cols);
    // no rules between rows or columns: two bits each, one more than there are
    for (const n of [rows.length, cols])
      for (let i = 0; i < Math.floor((n + 4) / 4); i++) this.u8(0);
    for (const r of rows) for (const c of r) this.slot(c);
    this.u8(0);
  }
  big(x: Extract<M, { k: "big" }>) {
    const limits = (x.sub ? 0x10 : 0) | (x.sup ? 0x20 : 0) | (x.limits ? 0x40 : 0);
    const signs: [number, number, number][] = [];
    let select = SELECT.integ;
    let variation = limits;
    const n = { "∫": 1, "∬": 2, "∭": 3, "∮": 1 }[x.op];
    if (n) {
      variation |= n | (x.op === "∮" ? 4 : 0);
      if (x.op === "∮") signs.push([TF.MTEXTRA, 0xee11, 0xd1]);
      for (let i = 0; i < n; i++) signs.push([TF.SYMBOL, 0x222b, 0xf2]);
    } else if (x.op === "∑") [select, signs[0]] = [SELECT.sum, [TF.SYMBOL, 0x2211, 0xe5]];
    else if (x.op === "∏") [select, signs[0]] = [SELECT.prod, [TF.SYMBOL, 0x220f, 0xd5]];
    else if (x.op === "∐") [select, signs[0]] = [SELECT.coprod, [TF.MTEXTRA, 0x2210, 0x43]];
    else if (x.op === "⋃") [select, signs[0]] = [SELECT.union, [TF.MTEXTRA, 0x222a, 0x55]];
    else [select, signs[0]] = [SELECT.inter, [TF.MTEXTRA, 0x2229, 0x49]];
    this.template(select, variation, () => {
      this.slot(x.body);
      this.small(() => {
        this.slot(x.sub);
        this.slot(x.sup);
      });
      this.u8(this.level === 0 ? SYM : SUBSYM);
      for (const s of signs) this.char(...s);
    });
    this.size();
  }
  fence(l: string, r: string, a: M) {
    const find = (c: string): number | undefined => {
      const kinds = ["⟨⟩", "()", "{}", "[]", "||", "‖‖", "⌊⌋", "⌈⌉"];
      const i = kinds.findIndex((k) => k.includes(c));
      return c && i >= 0 ? i : undefined;
    };
    const code = (c: string, right: boolean): number =>
      ({ "⟨": 0x2329, "⟩": 0x232a, "|": right ? 0xec08 : 0xec07, "‖": right ? 0xec0a : 0xec09 })[
        c
      ] ?? c.codePointAt(0)!;
    const [kl, kr] = [find(l), find(r)];
    const same = kl === undefined || kr === undefined || kl === kr;
    const turned =
      (kl !== undefined && ")]}⟩⌋⌉".includes(l)) || (kr !== undefined && "([{⟨⌊⌈".includes(r));
    let select = kl ?? kr ?? 1;
    let variation = (l ? 1 : 0) | (r ? 2 : 0);
    if (l && r && (!same || turned)) {
      const side = { "(": 0, ")": 1, "[": 2, "]": 3 } as Record<string, number>;
      if (side[l] === undefined || side[r] === undefined) {
        // no such pair in MathType: the signs as ordinary letters
        this.letter(l);
        this.put(a);
        return this.letter(r);
      }
      select = SELECT.interval;
      variation = side[l]! | (side[r]! << 4);
    }
    if (!l && !r) return this.put(a);
    this.template(select, variation, () => {
      this.slot(a);
      if (l) this.char(TF.EXPAND, code(l, false));
      if (r) this.char(TF.EXPAND, code(r, true));
    });
    // what stood inside may have ended in another size
    this.size();
  }
  accent(t: Accent, a: M) {
    if (t === "dot" || t === "ddot") {
      const l = itemsOf(a);
      const last = l[l.length - 1];
      if (last?.k === "ch" && /[A-Za-z]/.test(last.c)) {
        for (const x of l.slice(0, -1)) this.item(x);
        this.u8(2, 1, TF.VARIABLE + 128);
        this.u16(last.c.codePointAt(0)!);
        this.u8(6, 0, t === "dot" ? 2 : 3, 0);
        return;
      }
      return this.put(a);
    }
    const [select, variation, sign] = {
      vec: [SELECT.vec, 2, 0x20d7],
      lvec: [SELECT.vec, 1, 0x20d6],
      lrvec: [SELECT.vec, 3, 0x20e1],
      hat: [SELECT.hat, 0, 0x0302],
      tilde: [SELECT.tilde, 0, 0x0303],
      arc: [SELECT.arc, 0, 0x2322],
      bar: [SELECT.obar, 0, 0],
      under: [SELECT.ubar, 0, 0],
    }[t] as [number, number, number];
    this.template(select, variation, () => {
      this.slot(a);
      if (sign) this.char(TF.EXPAND, sign);
    });
    this.size();
  }
}

/** Half-byte digits: MathType keeps its sizes as "12f", "10a5f" (a is the decimal point). */
function sizeNibbles(pt: number): number[] {
  const s = String(Math.round(pt * 2) / 2);
  return [2, ...[...s].map((c) => (c === "." ? 10 : Number(c))), 15];
}
/** Sizes after the first (script 58 %, …) and spacings: MathType's own defaults. */
const DEFAULTS =
  "458f442f4150f4100f475f4150f21f" +
  "|" +
  "4150f4150f4100f445f425f48f425f4100f4100f435f4100f48f45f42a5f48f48f4100f4100f40f48f417f48f4100f412a5f445f45f45f45f45f410f420f420f420f";

export function writeMtef(m: M, pt = 12): Uint8Array {
  const w = new Writer();
  w.u8(5, 1, 0, 6, 9); // MTEF 5, Windows, MathType 6.9
  w.str("DSMT6");
  w.u8(0);
  w.u8(19);
  w.str("WinAllBasicCodePages");
  for (const [enc, name] of [
    [5, "Times New Roman"],
    [3, "Symbol"],
    [5, "Courier New"],
    [4, "MT Extra"],
  ] as const) {
    w.u8(17, enc);
    w.str(name);
  }
  const double = /[ℝℤℂℚℕ]/.test(outline(m));
  if (double) {
    w.u8(17, 2);
    w.str("Euclid Math Two");
  }
  w.u8(18, 0);
  const [sizes, spaces] = DEFAULTS.split("|").map((s) => [...s].map((c) => parseInt(c, 16)));
  for (const [count, nibbles] of [
    [8, [...sizeNibbles(pt), ...sizes!]],
    [33, spaces!],
  ] as const) {
    w.u8(count);
    for (let i = 0; i < nibbles.length; i += 2) w.u8((nibbles[i]! << 4) | (nibbles[i + 1] ?? 0));
  }
  // which font and slant each kind of letter has
  w.u8(12, 1, 0, 1, 0, 1, 2, 2, 2, 2, 0, 2, 0, 1, 1, 1, 0, 3, 0, 1, 0, 4, 0, 0);
  // the explicit font of typeface −1: definition 5, plain
  if (double) w.u8(8, 5, 0);
  w.u8(FULL);
  const only = itemsOf(m);
  if (only.length === 1 && only[0]!.k === "table" && only[0]!.eq) w.put(m);
  else w.slot(m);
  w.u8(0);
  return Uint8Array.from(w.out);
}

/** The "Equation Native" stream: a 28-byte header, then the MTEF. */
export function equationNative(mtef: Uint8Array): Uint8Array {
  const out = new Uint8Array(28 + mtef.length);
  const v = new DataView(out.buffer);
  v.setUint16(0, 28, true);
  v.setUint32(2, 0x00020000, true);
  v.setUint32(8, mtef.length, true);
  out.set(mtef, 28);
  return out;
}

const hex = (s: string) => Uint8Array.from(s.match(/../g)!.map((b) => parseInt(b, 16)));
const COMP_OBJ = hex(
  "0100feff030a0000ffffffff03ce020000000000c00000000000004616000000" +
    "4d6174685479706520362e30204571756174696f6e000c0000004453204571756174696f6e00" +
    "0f0000004571756174696f6e2e44534d543400f439b27100000000000000000000000000",
);
const OLE = hex("0100000208000000000000000000000000000000");
const OBJ_INFO = hex("000003000100");

/** oleObjectN.bin: the compound file Word embeds, as MathType makes it. */
export function mathTypeOle(m: M, pt = 12): Uint8Array {
  return compoundFile("0002ce03-0000-0000-c000-000000000046", [
    ["\u0001Ole", OLE],
    ["\u0001CompObj", COMP_OBJ],
    ["\u0003ObjInfo", OBJ_INFO],
    ["Equation Native", equationNative(writeMtef(m, pt))],
  ]);
}

/** A small OLE2 compound file: one storage holding these streams. */
export function compoundFile(clsid: string, streams: [string, Uint8Array][]): Uint8Array {
  const [SECTOR, MINI, CUTOFF] = [512, 64, 4096];
  const [END, FREE, FAT] = [0xfffffffe, 0xffffffff, 0xfffffffd];
  // names in a compound file are ordered by length, then by letters
  const list = [...streams].sort(
    (a, b) => a[0].length - b[0].length || (a[0].toUpperCase() < b[0].toUpperCase() ? -1 : 1),
  );
  const small = list.filter(([, d]) => d.length < CUTOFF);
  const large = list.filter(([, d]) => d.length >= CUTOFF);
  const miniFat: number[] = [];
  const mini: number[] = [];
  const start = new Map<string, number>();
  for (const [name, d] of small) {
    const n = Math.ceil(d.length / MINI);
    const at = miniFat.length;
    start.set(name, d.length ? at : END);
    for (let i = 0; i < n; i++) miniFat.push(i === n - 1 ? END : at + i + 1);
    for (let i = 0; i < n * MINI; i++) mini.push(d[i] ?? 0);
  }
  const sectors: Uint8Array[] = [];
  const fat: number[] = [];
  const add = (d: Uint8Array | number[]): number => {
    const n = Math.ceil(d.length / SECTOR);
    if (!n) return END;
    const at = sectors.length;
    for (let i = 0; i < n; i++) {
      const s = new Uint8Array(SECTOR);
      s.set(d.slice(i * SECTOR, (i + 1) * SECTOR));
      sectors.push(s);
      fat.push(i === n - 1 ? END : at + i + 1);
    }
    return at;
  };
  const words = (l: number[], fill: number): Uint8Array => {
    const size = Math.ceil((l.length * 4) / SECTOR) * SECTOR;
    const out = new Uint8Array(size);
    const v = new DataView(out.buffer);
    for (let i = 0; i < size / 4; i++) v.setUint32(i * 4, l[i] ?? fill, true);
    return out;
  };
  const dirCount = Math.ceil(((list.length + 1) * 128) / SECTOR);
  const dirAt = add(new Uint8Array(dirCount * SECTOR));
  const miniFatAt = miniFat.length ? add(words(miniFat, FREE)) : END;
  const miniAt = add(mini);
  for (const [name, d] of large) start.set(name, add(d));

  const dir = new Uint8Array(dirCount * SECTOR);
  const dv = new DataView(dir.buffer);
  for (let i = 0; i < dir.length / 128; i++)
    for (const o of [68, 72, 76]) dv.setUint32(i * 128 + o, FREE, true);
  const entry = (i: number, name: string, type: number, at: number, size: number) => {
    const o = i * 128;
    [...name].forEach((c, k) => dv.setUint16(o + k * 2, c.charCodeAt(0), true));
    dv.setUint16(o + 64, (name.length + 1) * 2, true);
    dir[o + 66] = type;
    dir[o + 67] = 1; // black
    dv.setUint32(o + 116, at, true);
    dv.setUint32(o + 120, size, true);
  };
  entry(0, "Root Entry", 5, miniAt, mini.length);
  const g = clsid.split("-");
  dv.setUint32(80, parseInt(g[0]!, 16), true);
  dv.setUint16(84, parseInt(g[1]!, 16), true);
  dv.setUint16(86, parseInt(g[2]!, 16), true);
  dir.set(hex(g[3]! + g[4]!), 88);
  list.forEach(([name, d], i) => entry(i + 1, name, 2, start.get(name)!, d.length));
  // a balanced tree of the names, so every reader finds them by halving
  const tree = (lo: number, hi: number, depth: number): number => {
    if (lo > hi) return FREE;
    const mid = (lo + hi) >> 1;
    dv.setUint32(mid * 128 + 68, tree(lo, mid - 1, depth + 1), true);
    dv.setUint32(mid * 128 + 72, tree(mid + 1, hi, depth + 1), true);
    // the lowest, unfilled level is red: the same number of black ones on every way down
    dir[mid * 128 + 67] = depth >= Math.floor(Math.log2(list.length + 1)) ? 0 : 1;
    return mid;
  };
  dv.setUint32(76, tree(1, list.length, 0), true);
  for (let i = 0; i < dirCount; i++) sectors[dirAt + i] = dir.slice(i * SECTOR, (i + 1) * SECTOR);

  let fatCount = 1;
  while (Math.ceil(((sectors.length + fatCount) * 4) / SECTOR) > fatCount) fatCount++;
  const fatAt = sectors.length;
  for (let i = 0; i < fatCount; i++) fat.push(FAT);
  const table = words(fat, FREE);
  const out = new Uint8Array((1 + sectors.length + fatCount) * SECTOR);
  const h = new DataView(out.buffer);
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  h.setUint16(24, 0x3e, true);
  h.setUint16(26, 3, true);
  h.setUint16(28, 0xfffe, true);
  h.setUint16(30, 9, true);
  h.setUint16(32, 6, true);
  h.setUint32(44, fatCount, true);
  h.setUint32(48, dirAt, true);
  h.setUint32(56, CUTOFF, true);
  h.setUint32(60, miniFatAt, true);
  h.setUint32(64, miniFat.length ? Math.ceil((miniFat.length * 4) / SECTOR) : 0, true);
  h.setUint32(68, END, true);
  for (let i = 0; i < 109; i++) h.setUint32(76 + i * 4, i < fatCount ? fatAt + i : FREE, true);
  sectors.forEach((s, i) => out.set(s, (i + 1) * SECTOR));
  out.set(table, (1 + fatAt) * SECTOR);
  return out;
}
