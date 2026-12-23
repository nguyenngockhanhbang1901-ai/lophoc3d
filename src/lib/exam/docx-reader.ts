// Reading a .docx in the browser (or tests): paragraphs as runs of text that remember whether
// they are underlined or red (how teachers mark the right answer), Word equations converted to
// LaTeX, and embedded pictures. Tables are read cell by cell, so options laid out in a grid
// still come out in order.
import { unzipSync, strFromU8 } from "fflate";
import { ommlToLatex } from "./omml";
import { mathTypeOleToLatex } from "./mtef";

export type DocToken =
  | { kind: "text"; text: string; marked: boolean }
  | { kind: "math"; tex: string; marked: boolean }
  | { kind: "image"; path: string }
  | { kind: "unsupported"; what: "mathtype" | "image-format" };

export type DocParagraph = DocToken[];

export interface DocxContent {
  paragraphs: DocParagraph[];
  /** media files inside the package, by path ("word/media/image1.png") */
  media: Map<string, Uint8Array>;
  /** how a paragraph stands out, by its index: heading level (1…) and all bold */
  looks: Map<number, { heading?: number; bold?: boolean }>;
}

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function attr(el: Element, name: string): string | null {
  return el.getAttributeNS(W, name) ?? el.getAttribute(`w:${name}`);
}

/** Red-ish font colours used to mark answers: FF0000, C00000, E00000, … */
export function isRedColor(hex: string | null | undefined): boolean {
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return r >= 0xb0 && g <= 0x60 && b <= 0x60;
}

function runMarked(rPr: Element | undefined | null): boolean {
  if (!rPr) return false;
  let marked = false;
  for (const c of Array.from(rPr.children)) {
    if (c.localName === "u") {
      const v = attr(c, "val");
      if (v !== "none" && v !== "0") marked = true;
    }
    if (c.localName === "color" && isRedColor(attr(c, "val"))) marked = true;
  }
  return marked;
}

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  webp: "image/webp",
};

export function imageMime(path: string): string | null {
  return IMAGE_TYPES[path.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

function resolveTarget(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = ["word", ...target.split("/")];
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p && p !== ".") out.push(p);
  }
  return out.join("/");
}

interface Ctx {
  rels: Map<string, string>;
  files: Record<string, Uint8Array>;
  /** automatic list labels ("a)", "1.", "Câu 1."), null when the file has no numbering part */
  numbering: Numbering | null;
  /** style id → heading level */
  headings: Map<string, number>;
  looks: DocxContent["looks"];
}

// ---------- automatic list numbering ----------
// Teachers often let Word number the statements of a true/false question (a) b) c) d)) or even
// the questions ("Câu 1.") itself: the letters are not in the text of the paragraph, only a
// numbering reference, so they are worked out here and put in front of the paragraph's text.

interface NumLevel {
  fmt: string;
  text: string;
  start: number;
}

export class Numbering {
  /** abstractNum id → level → format */
  private abstracts = new Map<string, Map<number, NumLevel>>();
  /** numId → abstractNum id, and the levels whose count restarts for that list */
  private nums = new Map<string, { abstract: string; restart: Map<number, number> }>();
  /** running count per abstract list and level */
  private counters = new Map<string, number[]>();
  private started = new Set<string>();

  constructor(xml: Document) {
    for (const a of Array.from(xml.getElementsByTagNameNS(W, "abstractNum"))) {
      const id = attr(a, "abstractNumId");
      if (id === null) continue;
      const levels = new Map<number, NumLevel>();
      for (const l of Array.from(a.children).filter((c) => c.localName === "lvl")) {
        const lvl = Number(attr(l, "ilvl"));
        const child = (n: string) => Array.from(l.children).find((c) => c.localName === n);
        const start = Number(child("start") ? attr(child("start")!, "val") : 1);
        levels.set(lvl, {
          fmt: (child("numFmt") ? attr(child("numFmt")!, "val") : null) ?? "decimal",
          text: (child("lvlText") ? attr(child("lvlText")!, "val") : null) ?? "",
          start: Number.isFinite(start) ? start : 1,
        });
      }
      this.abstracts.set(id, levels);
    }
    for (const n of Array.from(xml.getElementsByTagNameNS(W, "num"))) {
      const id = attr(n, "numId");
      const abs = Array.from(n.children).find((c) => c.localName === "abstractNumId");
      if (id === null || !abs) continue;
      const restart = new Map<number, number>();
      for (const o of Array.from(n.children).filter((c) => c.localName === "lvlOverride")) {
        const so = Array.from(o.children).find((c) => c.localName === "startOverride");
        if (so) restart.set(Number(attr(o, "ilvl")), Number(attr(so, "val")));
      }
      this.nums.set(id, { abstract: attr(abs, "val") ?? "", restart });
    }
  }

  /** The label Word shows before a paragraph of list `numId` at level `ilvl`, or null (bullets). */
  label(numId: string, ilvl: number): string | null {
    const num = this.nums.get(numId);
    const levels = num ? this.abstracts.get(num.abstract) : undefined;
    const level = levels?.get(ilvl);
    if (!num || !levels || !level) return null;
    const counts = this.counters.get(num.abstract) ?? [];
    // a list that restarts its numbering (startOverride) begins again the first time it is used
    if (!this.started.has(numId)) {
      this.started.add(numId);
      for (const [lv, start] of num.restart)
        counts[lv] = (Number.isFinite(start) ? start : (levels.get(lv)?.start ?? 1)) - 1;
    }
    counts[ilvl] = (counts[ilvl] ?? level.start - 1) + 1;
    for (let k = ilvl + 1; k < counts.length; k++) delete counts[k];
    this.counters.set(num.abstract, counts);
    if (level.fmt === "bullet" || level.fmt === "none" || !level.text) return null;
    return level.text.replace(/%(\d)/g, (_, d: string) => {
      const lv = Number(d) - 1;
      const lvl = levels.get(lv);
      return formatCount(counts[lv] ?? lvl?.start ?? 1, lvl?.fmt ?? "decimal");
    });
  }
}

function formatCount(n: number, fmt: string): string {
  const letters = (k: number, base: number) => {
    let out = "";
    for (let v = k; v > 0; v = Math.floor((v - 1) / 26))
      out = String.fromCharCode(base + ((v - 1) % 26)) + out;
    return out;
  };
  const roman = (k: number) => {
    const t: [number, string][] = [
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
    let out = "";
    for (const [v, r] of t) {
      while (k >= v) {
        out += r;
        k -= v;
      }
    }
    return out;
  };
  switch (fmt) {
    case "lowerLetter":
      return letters(n, 97);
    case "upperLetter":
      return letters(n, 65);
    case "lowerRoman":
      return roman(n);
    case "upperRoman":
      return roman(n).toUpperCase();
    case "decimalZero":
      return String(n).padStart(2, "0");
    default:
      return String(n);
  }
}

/** The automatic label of a paragraph ("a) "), from its own numPr; null when it has none. */
function listLabel(p: Element, ctx: Ctx): string | null {
  if (!ctx.numbering) return null;
  const pPr = Array.from(p.children).find((c) => c.localName === "pPr");
  const numPr = pPr && Array.from(pPr.children).find((c) => c.localName === "numPr");
  if (!numPr) return null;
  const numId = Array.from(numPr.children).find((c) => c.localName === "numId");
  const ilvl = Array.from(numPr.children).find((c) => c.localName === "ilvl");
  const id = numId ? attr(numId, "val") : null;
  if (!id || id === "0") return null;
  return ctx.numbering.label(id, ilvl ? Number(attr(ilvl, "val")) || 0 : 0);
}

/** LaTeX of an embedded MathType / Equation Editor 3.0 object, or null when it cannot be read. */
function oleEquation(ole: Element, ctx: Ctx): string | null {
  const id = ole.getAttributeNS(R, "id") ?? ole.getAttribute("r:id");
  const path = id ? ctx.rels.get(id) : undefined;
  const bytes = path ? ctx.files[path] : undefined;
  if (!bytes) return null;
  try {
    const tex = mathTypeOleToLatex(bytes);
    return tex === null ? null : tex;
  } catch {
    return null;
  }
}

function collectRun(run: Element, ctx: Ctx, out: DocToken[]) {
  const rels = ctx.rels;
  const marked = runMarked(Array.from(run.children).find((c) => c.localName === "rPr"));
  for (const c of Array.from(run.children)) {
    switch (c.localName) {
      case "t":
        out.push({ kind: "text", text: c.textContent ?? "", marked });
        break;
      case "tab":
        out.push({ kind: "text", text: "\t", marked: false });
        break;
      case "br":
      case "cr":
        out.push({ kind: "text", text: "\n", marked: false });
        break;
      case "sym": {
        const code = attr(c, "char");
        if (code)
          out.push({
            kind: "text",
            text: String.fromCharCode(parseInt(code.slice(-4), 16) || 32),
            marked,
          });
        break;
      }
      case "drawing": {
        const blip = c.getElementsByTagNameNS("*", "blip")[0];
        const id = blip?.getAttributeNS(R, "embed") ?? blip?.getAttribute("r:embed");
        const path = id ? rels.get(id) : undefined;
        if (path)
          out.push(
            imageMime(path)
              ? { kind: "image", path }
              : { kind: "unsupported", what: "image-format" },
          );
        break;
      }
      case "pict":
      case "object": {
        const ole = c.getElementsByTagNameNS("*", "OLEObject")[0];
        if (ole && /equation/i.test(ole.getAttribute("ProgID") ?? "")) {
          const tex = oleEquation(ole, ctx);
          out.push(
            tex === null
              ? { kind: "unsupported", what: "mathtype" }
              : tex
                ? { kind: "math", tex, marked }
                : { kind: "text", text: "", marked },
          );
          break;
        }
        const data = c.getElementsByTagNameNS("*", "imagedata")[0];
        const id = data?.getAttributeNS(R, "id") ?? data?.getAttribute("r:id");
        const path = id ? rels.get(id) : undefined;
        if (path)
          out.push(
            imageMime(path)
              ? { kind: "image", path }
              : { kind: "unsupported", what: "image-format" },
          );
        break;
      }
      default:
        break;
    }
  }
}

/** Everything inside a paragraph, in reading order. */
function collectInline(el: Element, ctx: Ctx, out: DocToken[]) {
  for (const c of Array.from(el.children)) {
    const name = c.localName;
    if (name === "r") collectRun(c, ctx, out);
    else if (name === "oMath" || name === "oMathPara") {
      const tex = ommlToLatex(c);
      if (tex) out.push({ kind: "math", tex, marked: false });
    } else if (name === "del" || name === "pPr" || name === "moveFrom") continue;
    // hyperlinks, tracked insertions, content controls, smart tags, fields: look inside
    else collectInline(c, ctx, out);
  }
}

function lookOf(p: Element, ctx: Ctx): { heading?: number; bold?: boolean } | null {
  const child = (el: Element | undefined, n: string) =>
    el && Array.from(el.children).find((c) => c.localName === n);
  const pPr = child(p, "pPr");
  const style = child(pPr, "pStyle");
  const outline = child(pPr, "outlineLvl");
  const level = outline
    ? Number(attr(outline, "val")) + 1
    : ctx.headings.get((style && attr(style, "val")) ?? "");
  const runs = Array.from(p.getElementsByTagNameNS(W, "r")).filter((r) =>
    Array.from(r.children).some((c) => c.localName === "t" && c.textContent?.trim()),
  );
  const bold =
    runs.length > 0 &&
    runs.every((r) => {
      const b = child(child(r, "rPr"), "b");
      return !!b && !["0", "false"].includes(attr(b, "val") ?? "");
    });
  if (!level && !bold) return null;
  return { ...(level && level <= 9 ? { heading: level } : {}), ...(bold ? { bold } : {}) };
}

function collectBlocks(el: Element, ctx: Ctx, out: DocParagraph[]) {
  for (const c of Array.from(el.children)) {
    if (c.localName === "p") {
      const tokens: DocToken[] = [];
      const label = listLabel(c, ctx);
      if (label) tokens.push({ kind: "text", text: `${label} `, marked: false });
      collectInline(c, ctx, tokens);
      const look = lookOf(c, ctx);
      if (look) ctx.looks.set(out.length, look);
      out.push(tokens);
    } else if (
      c.localName === "tbl" ||
      c.localName === "tr" ||
      c.localName === "tc" ||
      c.localName === "sdt" ||
      c.localName === "sdtContent" ||
      c.localName === "customXml"
    ) {
      collectBlocks(c, ctx, out);
    }
  }
}

export function readDocx(bytes: Uint8Array): DocxContent {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error(
      "Không mở được file. Hãy dùng file Word .docx (Word 2007 trở lên; file .doc cũ hãy mở bằng Word rồi Lưu thành .docx).",
    );
  }
  const doc = files["word/document.xml"];
  if (!doc) throw new Error("File không phải tài liệu Word .docx");
  const parser = new DOMParser();
  const rels = new Map<string, string>();
  const relsXml = files["word/_rels/document.xml.rels"];
  if (relsXml) {
    const relDoc = parser.parseFromString(strFromU8(relsXml), "application/xml");
    for (const r of Array.from(relDoc.getElementsByTagName("Relationship"))) {
      const id = r.getAttribute("Id");
      const target = r.getAttribute("Target");
      if (id && target && r.getAttribute("TargetMode") !== "External")
        rels.set(id, resolveTarget(target));
    }
  }
  const xml = parser.parseFromString(strFromU8(doc), "application/xml");
  const body = xml.getElementsByTagNameNS(W, "body")[0];
  if (!body) throw new Error("File Word không có nội dung");
  const numberingXml = files["word/numbering.xml"];
  const numbering = numberingXml
    ? new Numbering(parser.parseFromString(strFromU8(numberingXml), "application/xml"))
    : null;
  const headings = new Map<string, number>();
  const stylesXml = files["word/styles.xml"];
  if (stylesXml)
    for (const s of Array.from(
      parser
        .parseFromString(strFromU8(stylesXml), "application/xml")
        .getElementsByTagNameNS(W, "style"),
    )) {
      const name = Array.from(s.children).find((c) => c.localName === "name");
      const m = /^heading (\d)$/i.exec((name && attr(name, "val")) ?? "");
      if (m) headings.set(attr(s, "styleId") ?? "", Number(m[1]));
    }
  const paragraphs: DocParagraph[] = [];
  const looks: DocxContent["looks"] = new Map();
  collectBlocks(body, { rels, files, numbering, headings, looks }, paragraphs);
  const media = new Map<string, Uint8Array>();
  for (const [path, data] of Object.entries(files))
    if (path.startsWith("word/media/")) media.set(path, data);
  return { paragraphs, media, looks };
}
