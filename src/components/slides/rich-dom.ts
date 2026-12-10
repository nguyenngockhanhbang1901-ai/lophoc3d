import { BULLET_NUMBERS, type Paragraph, type TextRun } from "@/lib/slides/types";
import { bulletLabels, escapeHtml } from "./rich";

/**
 * The "Định dạng chữ" box edits rich paragraphs in a contentEditable area. Paragraphs are its
 * direct <div> children (alignment, level and bullet in data-* attributes); formats come from
 * the browser's own editing (b/i/u/strike/sup/sub tags, inline colour styles) plus data-size and
 * data-font, which only this code sets. readEditable turns whatever the browser made back into
 * paragraphs; formulas stay as their $…$ source while editing.
 */
export const EDIT_SCALE = 0.55; // px on screen per px of the 1280px slide

function runHtml(r: TextRun): string {
  const css: string[] = [];
  if (r.b !== undefined) css.push(`font-weight:${r.b ? 700 : 400}`);
  if (r.i !== undefined) css.push(`font-style:${r.i ? "italic" : "normal"}`);
  const deco = [r.u ? "underline" : "", r.s ? "line-through" : ""].filter(Boolean);
  if (deco.length) css.push(`text-decoration:${deco.join(" ")}`);
  if (r.color) css.push(`color:${r.color}`);
  if (r.hl) css.push(`background-color:${r.hl}`);
  if (r.size) css.push(`font-size:${r.size * EDIT_SCALE}px`);
  if (r.font) css.push(`font-family:'${r.font.replace(/[^\p{L}\p{N} -]/gu, "")}'`);
  const attrs = [
    css.length ? `style="${css.join(";")}"` : "",
    r.size ? `data-size="${r.size}"` : "",
    r.font ? `data-font="${escapeHtml(r.font)}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  let inner = escapeHtml(r.t);
  if (r.va) inner = `<${r.va}>${inner}</${r.va}>`;
  return attrs ? `<span ${attrs}>${inner}</span>` : inner;
}

export function blockAttrs(p: Paragraph, label: string): string {
  const out: string[] = [];
  const css: string[] = [];
  if (p.align) {
    out.push(`data-align="${p.align}"`);
    css.push(`text-align:${p.align}`);
  }
  if (p.level) out.push(`data-level="${p.level}"`);
  if (p.bullet) {
    if ("char" in p.bullet) {
      out.push(`data-bullet="${escapeHtml(p.bullet.char)}"`);
      if (p.bullet.color) out.push(`data-bullet-color="${p.bullet.color}"`);
    } else {
      out.push(`data-num="${escapeHtml(p.bullet.num)}"`);
      if (p.bullet.start !== undefined) out.push(`data-start="${p.bullet.start}"`);
    }
  }
  if (p.lh) out.push(`data-lh="${p.lh}"`);
  if (p.before) out.push(`data-before="${p.before}"`);
  if (label) out.push(`data-label="${escapeHtml(label)}"`);
  const indent = (p.level ?? 0) * 1.5 + (label ? 1.2 : 0);
  if (indent) css.push(`padding-left:${indent}em`);
  if (css.length) out.push(`style="${css.join(";")}"`);
  return out.join(" ");
}

export function editableHtml(paras: readonly Paragraph[]): string {
  const labels = bulletLabels(paras);
  return paras
    .map((p, i) => {
      const a = blockAttrs(p, labels[i] ?? "");
      const body =
        p.runs
          .filter((r) => r.t)
          .map(runHtml)
          .join("") || "<br>";
      return `<div${a ? ` ${a}` : ""}>${body}</div>`;
    })
    .join("");
}

const HEX = /^#[0-9a-f]{6}$/i;
/** "rgb(1, 2, 3)" / "#abc" / "#aabbcc" → "#aabbcc"; anything else (transparent…) → undefined */
export function toHex(c: string | null | undefined): string | undefined {
  if (!c) return undefined;
  const s = c.trim().toLowerCase();
  if (HEX.test(s)) return s;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(s);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return undefined;
  return `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
}

type Look = Omit<TextRun, "t">;
/** The look of one piece of text: the closest element that says something about a format wins. */
function lookOf(node: Node, block: Element): Look {
  const look: Look = {};
  const has = (k: keyof Look) => k in look;
  for (let el = node.parentElement; el && el !== block; el = el.parentElement) {
    const tag = el.tagName;
    const st = (el as HTMLElement).style;
    if (!has("b")) {
      if (tag === "B" || tag === "STRONG") look.b = true;
      else if (st?.fontWeight)
        look.b =
          st.fontWeight === "bold" || st.fontWeight === "bolder" || Number(st.fontWeight) >= 600;
    }
    if (!has("i")) {
      if (tag === "I" || tag === "EM") look.i = true;
      else if (st?.fontStyle) look.i = st.fontStyle === "italic" || st.fontStyle === "oblique";
    }
    const deco = `${st?.textDecorationLine ?? ""} ${st?.textDecoration ?? ""}`;
    if (!has("u")) {
      if (tag === "U" || tag === "INS") look.u = true;
      else if (/underline/.test(deco)) look.u = true;
      else if (/\bnone\b/.test(deco)) look.u = false;
    }
    if (!has("s")) {
      if (tag === "S" || tag === "STRIKE" || tag === "DEL") look.s = true;
      else if (/line-through/.test(deco)) look.s = true;
      else if (/\bnone\b/.test(deco)) look.s = false;
    }
    if (!has("va")) {
      if (tag === "SUP") look.va = "sup";
      else if (tag === "SUB") look.va = "sub";
      else if (st?.verticalAlign === "super") look.va = "sup";
      else if (st?.verticalAlign === "sub") look.va = "sub";
    }
    if (!has("color")) {
      const c = toHex(el.getAttribute("color") ?? st?.color);
      if (c) look.color = c;
    }
    if (!has("hl")) {
      const c = toHex(st?.backgroundColor);
      if (c) look.hl = c;
    }
    if (!has("size")) {
      const v = Number((el as HTMLElement).dataset?.["size"]);
      if (v >= 4 && v <= 300) look.size = v;
    }
    if (!has("font")) {
      const f = (el as HTMLElement).dataset?.["font"];
      if (f) look.font = f.slice(0, 60);
    }
  }
  // "not underlined" / "not struck" only matter as overrides of nothing: drop them
  if (look.u === false) delete look.u;
  if (look.s === false) delete look.s;
  return look;
}
const sameLook = (a: Look, b: Look) =>
  (["b", "i", "u", "s", "va", "color", "hl", "size", "font"] as const).every((k) => a[k] === b[k]);

function blockOf(el: Element): Paragraph {
  const d = (el as HTMLElement).dataset ?? {};
  const p: Paragraph = { runs: [] };
  const align = d["align"];
  if (align === "left" || align === "center" || align === "right" || align === "justify")
    p.align = align;
  const level = Number(d["level"]);
  if (level > 0) p.level = Math.min(8, Math.round(level));
  if (d["bullet"]) {
    const color = toHex(d["bulletColor"]);
    p.bullet = { char: d["bullet"].slice(0, 4), ...(color ? { color } : {}) };
  } else if (d["num"] && (BULLET_NUMBERS as readonly string[]).includes(d["num"])) {
    const start = Number(d["start"]);
    p.bullet = {
      num: d["num"] as (typeof BULLET_NUMBERS)[number],
      ...(Number.isFinite(start) && d["start"] ? { start } : {}),
    };
  }
  const lh = Number(d["lh"]);
  if (lh) p.lh = lh;
  const before = Number(d["before"]);
  if (before) p.before = before;
  return p;
}

/** Paragraphs from the editing area (whatever the browser made of it). */
export function readEditable(root: HTMLElement): Paragraph[] {
  const blocks: { el: Element | null; nodes: Node[] }[] = [];
  let loose: Node[] = [];
  const flushLoose = () => {
    if (loose.length) blocks.push({ el: null, nodes: loose });
    loose = [];
  };
  for (const child of [...root.childNodes]) {
    if (child.nodeType === 1 && /^(DIV|P|LI|H\d)$/.test((child as Element).tagName)) {
      flushLoose();
      blocks.push({ el: child as Element, nodes: [child] });
    } else if (child.nodeType === 1 && (child as Element).tagName === "BR") {
      flushLoose();
      blocks.push({ el: null, nodes: [] });
    } else loose.push(child);
  }
  flushLoose();
  const out: Paragraph[] = [];
  for (const b of blocks) {
    const p: Paragraph = b.el ? blockOf(b.el) : { runs: [] };
    const host = b.el ?? root;
    const texts: Node[] = [];
    for (const n of b.nodes) {
      if (n.nodeType === 3) texts.push(n);
      else {
        const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) texts.push(t);
      }
    }
    for (const t of texts) {
      const text = (t.textContent ?? "").replace(/\u200b/g, "");
      if (!text) continue;
      const look = lookOf(t, host);
      const last = p.runs.at(-1);
      if (last && sameLook(last, look)) last.t += text;
      else p.runs.push({ ...look, t: text });
    }
    out.push(p);
  }
  return out.length ? out : [{ runs: [] }];
}

/** True when the paragraphs carry no format at all (then plain text is kept instead). */
export function isPlain(paras: readonly Paragraph[]): boolean {
  return paras.every(
    (p) =>
      !p.align &&
      !p.level &&
      !p.bullet &&
      !p.lh &&
      !p.before &&
      p.runs.every((r) => Object.keys(r).length === 1),
  );
}

/** Rewrites bullet labels and indents after paragraphs changed (they number each other). */
export function refreshLabels(root: HTMLElement) {
  const blocks = [...root.children].filter((c) => /^(DIV|P)$/.test(c.tagName)) as HTMLElement[];
  const paras = blocks.map(blockOf);
  const labels = bulletLabels(paras);
  blocks.forEach((b, i) => {
    const label = labels[i] ?? "";
    if (label) b.dataset["label"] = label;
    else delete b.dataset["label"];
    const indent = (paras[i]!.level ?? 0) * 1.5 + (label ? 1.2 : 0);
    b.style.paddingLeft = indent ? `${indent}em` : "";
    b.style.textAlign = paras[i]!.align ?? "";
  });
}

/** The paragraph blocks the current selection touches. */
export function selectedBlocks(root: HTMLElement): HTMLElement[] {
  const sel = typeof window !== "undefined" ? window.getSelection() : null;
  const blocks = [...root.children] as HTMLElement[];
  if (!sel || !sel.rangeCount) return [];
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return [];
  return blocks.filter((b) => range.intersectsNode(b));
}

/** Gives the selected text a size (px of the 1280px slide). */
export function applySize(root: HTMLElement, size: number) {
  document.execCommand("styleWithCSS", false, "false");
  document.execCommand("fontSize", false, "7");
  const made: HTMLElement[] = [];
  for (const f of [...root.querySelectorAll('font[size="7"]')]) {
    const span = document.createElement("span");
    span.dataset["size"] = String(size);
    span.style.fontSize = `${size * EDIT_SCALE}px`;
    while (f.firstChild) span.appendChild(f.firstChild);
    // the new size wins over sizes set inside it before
    for (const inner of span.querySelectorAll<HTMLElement>("[data-size]")) {
      delete inner.dataset["size"];
      inner.style.fontSize = "";
    }
    f.replaceWith(span);
    made.push(span);
  }
  // keep the same words selected, so another format can follow at once
  const sel = window.getSelection();
  if (made.length && sel) {
    const r = document.createRange();
    r.setStartBefore(made[0]!);
    r.setEndAfter(made.at(-1)!);
    sel.removeAllRanges();
    sel.addRange(r);
  }
}
