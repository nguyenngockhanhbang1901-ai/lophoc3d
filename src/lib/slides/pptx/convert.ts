import { strFromU8 } from "fflate";
import { ommlToLatex, plainMathLetters } from "@/lib/exam/omml";
import { autoOrder } from "../animation";
import {
  MAX_ACTIVITIES,
  MAX_ELEMENTS_PER_SLIDE,
  MAX_PARAGRAPHS,
  MAX_SLIDES_PER_ACTIVITY,
  MAX_TEXT_LENGTH,
  REFERENCE_WIDTH,
  SLIDE_CONTENT_VERSION,
  slideContentSchema,
  type Activity,
  type AnimMode,
  type ArrowHead,
  type Paragraph,
  type ShapeKind,
  type Slide,
  type SlideBackground,
  type SlideContent,
  type SlideElement,
  type TableData,
  type TextRun,
} from "../types";
import { richToText } from "../rich-text";
import { tableText } from "../table-ops";
import { PptxPackage, attr, find, findAll, kid, kids, mimeOf, num, path } from "./package";
import {
  colorOf,
  isTransparent,
  readColorMap,
  readTheme,
  type ColorCtx,
  type ThemeInfo,
} from "./theme";

/**
 * PowerPoint (.pptx) → slide lesson, in the browser. Groups are taken apart, PowerPoint's
 * inherited formats (theme, master, layout, placeholders) are worked out into each element,
 * pictures are listed for upload (`pptx:<path>` until they get an address), and every entrance
 * effect becomes the web's one appearance: "Khi nhấn Enter", "Cùng lúc" or "Hiện ngay", in
 * PowerPoint's order. What cannot come over is counted in the report.
 */
export type PptxMedia = { path: string; mime: string; bytes: Uint8Array };
export type ImportReport = {
  slides: number;
  elements: number;
  pictures: number;
  formulas: number;
  /** what was left out or changed, with how many times */
  dropped: Record<string, number>;
  fonts: string[];
};
export type ImportResult = {
  title: string;
  content: SlideContent;
  media: PptxMedia[];
  report: ImportReport;
};
export const MEDIA_PREFIX = "pptx:";

type Xf = { x: number; y: number; sx: number; sy: number; rot: number };
const IDENTITY: Xf = { x: 0, y: 0, sx: 1, sy: 1, rot: 0 };

type Part = { path: string; root: Element };
type Ctx = {
  pkg: PptxPackage;
  cx: number;
  cy: number;
  /** px of the 1280px slide per point */
  pxPerPt: number;
  theme: ThemeInfo;
  colors: ColorCtx;
  master: Part;
  layout: Part | undefined;
  slide: Part;
  defaultText: Element | undefined;
  report: ImportReport;
  media: Map<string, PptxMedia>;
  fonts: Set<string>;
  nextId: () => string;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
function drop(report: ImportReport, what: string, n = 1) {
  report.dropped[what] = (report.dropped[what] ?? 0) + n;
}

// ---------- Text ------------------------------------------------------------------------------

export { plainMathLetters };

const WINGDINGS: Record<string, string> = {
  "§": "■",
  Ø: "➢",
  ü: "✓",
  q: "❑",
  v: "❖",
  l: "●",
  n: "■",
  o: "□",
  à: "➔",
  è: "➜",
  Ÿ: "•",
  w: "◆",
  u: "◆",
  "": "•",
};
const AUTO_NUM: Record<string, NonNullable<Extract<Paragraph["bullet"], { num: string }>>["num"]> =
  {
    arabicPeriod: "1.",
    arabicParenR: "1)",
    arabicParenBoth: "1)",
    arabicPlain: "1.",
    alphaLcPeriod: "a.",
    alphaLcParenR: "a)",
    alphaLcParenBoth: "a)",
    alphaUcPeriod: "A.",
    alphaUcParenR: "A.",
    romanUcPeriod: "I.",
    romanLcPeriod: "i.",
    romanLcParenR: "i.",
  };

/** Style lists that apply to a shape's text, nearest first (lvl1pPr… inside each). */
type Placeholder = { type: string; idx: string | undefined };
function placeholderOf(sp: Element): Placeholder | undefined {
  const ph = find(
    kids(sp).find((k) => k.localName.startsWith("nv")),
    "ph",
  );
  if (!ph) return undefined;
  return { type: attr(ph, "type") ?? "body", idx: attr(ph, "idx") };
}
const isTitle = (t: string | undefined) => t === "title" || t === "ctrTitle";

function findPlaceholder(part: Part | undefined, ph: Placeholder): Element | undefined {
  if (!part) return undefined;
  const tree = path(part.root, "cSld", "spTree");
  const all = findAll(tree, "sp").filter((s) => placeholderOf(s));
  const same = (s: Element) => placeholderOf(s)!;
  return (
    (ph.idx !== undefined ? all.find((s) => same(s).idx === ph.idx) : undefined) ??
    all.find((s) => same(s).type === ph.type) ??
    (isTitle(ph.type) ? all.find((s) => isTitle(same(s).type)) : undefined) ??
    (ph.type !== "title" && ph.type !== "ctrTitle"
      ? all.find((s) => same(s).type === "body")
      : undefined)
  );
}

/** Where to look for paragraph/run formats of a shape, nearest first. */
function styleChain(sp: Element, ctx: Ctx): Element[] {
  const out: Element[] = [];
  const own = path(sp, "txBody", "lstStyle");
  if (own) out.push(own);
  const ph = placeholderOf(sp);
  const txStyles = path(ctx.master.root, "txStyles");
  if (ph) {
    for (const part of [ctx.layout, ctx.master]) {
      const p = findPlaceholder(part, ph);
      const l = path(p, "txBody", "lstStyle");
      if (l) out.push(l);
    }
    const s = kid(txStyles, isTitle(ph.type) ? "titleStyle" : "bodyStyle");
    if (s) out.push(s);
  } else {
    const s = kid(txStyles, "otherStyle");
    if (s) out.push(s);
  }
  if (ctx.defaultText) out.push(ctx.defaultText);
  return out;
}
/** Body properties (anchor, insets, autofit) along the placeholder chain. */
function bodyPr(sp: Element, ctx: Ctx): Element[] {
  const out: Element[] = [];
  const own = path(sp, "txBody", "bodyPr");
  if (own) out.push(own);
  const ph = placeholderOf(sp);
  if (ph)
    for (const part of [ctx.layout, ctx.master]) {
      const b = path(findPlaceholder(part, ph), "txBody", "bodyPr");
      if (b) out.push(b);
    }
  return out;
}
const firstAttr = (els: (Element | undefined)[], name: string) => {
  for (const e of els) {
    const v = attr(e, name);
    if (v !== undefined) return v;
  }
  return undefined;
};

function fontName(face: string | undefined, ctx: Ctx): string | undefined {
  if (!face) return undefined;
  if (face.startsWith("+mj")) return ctx.theme.majorFont;
  if (face.startsWith("+mn")) return ctx.theme.minorFont;
  return face;
}

type RunLook = Omit<TextRun, "t"> & { caps?: boolean };
function runLook(
  rPrs: (Element | undefined)[],
  ctx: Ctx,
  scale: number,
  phColor?: string,
): RunLook {
  const look: RunLook = {};
  const sz = num(
    rPrs.find((r) => num(r, "sz") !== undefined),
    "sz",
  );
  if (sz) look.size = Math.max(4, Math.min(300, r2((sz / 100) * ctx.pxPerPt * scale)));
  const b = firstAttr(rPrs, "b");
  if (b !== undefined) look.b = b === "1" || b === "true";
  const i = firstAttr(rPrs, "i");
  if (i !== undefined && (i === "1" || i === "true")) look.i = true;
  const u = firstAttr(rPrs, "u");
  if (u && u !== "none") look.u = true;
  const strike = firstAttr(rPrs, "strike");
  if (strike && strike !== "noStrike") look.s = true;
  const base = Number(firstAttr(rPrs, "baseline") ?? 0);
  if (base > 0) look.va = "sup";
  else if (base < 0) look.va = "sub";
  if (firstAttr(rPrs, "cap") === "all") look.caps = true;
  for (const r of rPrs) {
    const fill = kid(r, "solidFill");
    if (fill) {
      const c = colorOf(fill, ctx.colors);
      if (c) look.color = c;
      break;
    }
    if (kid(r, "gradFill")) {
      const c = colorOf(kid(kid(kid(r, "gradFill"), "gsLst"), "gs"), ctx.colors);
      if (c) look.color = c;
      break;
    }
  }
  if (!look.color && phColor) look.color = phColor;
  for (const r of rPrs) {
    const hl = kid(r, "highlight");
    if (hl) {
      const c = colorOf(hl, ctx.colors);
      if (c) look.hl = c;
      break;
    }
  }
  for (const r of rPrs) {
    const f = fontName(attr(kid(r, "latin"), "typeface"), ctx);
    if (f) {
      look.font = f.slice(0, 60);
      ctx.fonts.add(f);
      break;
    }
  }
  return look;
}

function levelProps(chain: Element[], lvl: number): Element[] {
  return chain.map((l) => kid(l, `lvl${lvl + 1}pPr`)).filter((e): e is Element => !!e);
}

/** One shape's text as rich paragraphs (with formulas as $…$). */
function readParagraphs(
  sp: Element,
  ctx: Ctx,
  phColor: string | undefined,
): { paras: Paragraph[]; anchor: string | undefined; formulas: number } {
  const body = kid(sp, "txBody");
  if (!body) return { paras: [], anchor: undefined, formulas: 0 };
  const chain = styleChain(sp, ctx);
  const bodies = bodyPr(sp, ctx);
  const fit = bodies.map((b) => kid(b, "normAutofit")).find(Boolean);
  const scale = (num(fit, "fontScale") ?? 100000) / 100000;
  const lnReduce = (num(fit, "lnSpcReduction") ?? 0) / 100000;
  let formulas = 0;
  const paras: Paragraph[] = [];
  for (const p of kids(body, "p")) {
    const pPr = kid(p, "pPr");
    const lvl = Math.min(8, num(pPr, "lvl") ?? 0);
    const lvlProps = [pPr, ...levelProps(chain, lvl)].filter((e): e is Element => !!e);
    const defRPrs = lvlProps.map((e) => kid(e, "defRPr"));
    const para: Paragraph = { runs: [] };
    const algn = firstAttr(lvlProps, "algn");
    if (algn === "ctr") para.align = "center";
    else if (algn === "r") para.align = "right";
    // "căn đều": lines break where the web's letters fall, not PowerPoint's, and a spread line
    // with a formula in it leaves big gaps, so imported text is left-aligned
    else if (algn === "dist") para.align = "justify";
    if (lvl) para.level = lvl;
    // bullets: the nearest of buNone / buChar / buAutoNum wins
    for (const e of lvlProps) {
      if (kid(e, "buNone")) break;
      const ch = kid(e, "buChar");
      const auto = kid(e, "buAutoNum");
      if (!ch && !auto) continue;
      if (ch) {
        let c = attr(ch, "char") ?? "•";
        const font = lvlProps.map((x) => attr(kid(x, "buFont"), "typeface")).find(Boolean) ?? "";
        if (/wingdings|symbol/i.test(font)) c = WINGDINGS[c] ?? "•";
        const bc = colorOf(lvlProps.map((x) => kid(x, "buClr")).find(Boolean), ctx.colors);
        para.bullet = { char: c.slice(0, 4), ...(bc ? { color: bc } : {}) };
      } else if (auto) {
        const start = num(auto, "startAt");
        para.bullet = {
          num: AUTO_NUM[attr(auto, "type") ?? ""] ?? "1.",
          ...(start !== undefined && start !== 1 ? { start } : {}),
        };
      }
      break;
    }
    const runs: TextRun[] = [];
    let firstSizePt: number | undefined;
    const push = (t: string, look: RunLook) => {
      if (!t) return;
      const { caps, ...rest } = look;
      const text = caps ? t.toUpperCase() : t;
      const last = runs.at(-1);
      const same =
        last &&
        (["b", "i", "u", "s", "va", "color", "hl", "size", "font"] as const).every(
          (k) => last[k] === rest[k],
        );
      if (same) last.t += text;
      else runs.push({ ...rest, t: text });
    };
    const walk = (nodes: Element[]) => {
      for (const n of nodes) {
        if (n.localName === "r" || n.localName === "fld") {
          const rPr = kid(n, "rPr");
          const look = runLook([rPr, ...defRPrs], ctx, scale, phColor);
          firstSizePt ??= num(
            [rPr, ...defRPrs].find((r) => num(r, "sz")),
            "sz",
          );
          push(kid(n, "t")?.textContent ?? "", look);
        } else if (n.localName === "br") {
          push("\n", runLook([kid(n, "rPr"), ...defRPrs], ctx, scale, phColor));
        } else if (n.localName === "m" || n.localName === "oMathPara" || n.localName === "oMath") {
          const math = n.localName === "m" ? kids(n)[0] : n;
          if (!math) continue;
          for (const t of findAll(math, "t")) t.textContent = plainMathLetters(t.textContent ?? "");
          const tex = ommlToLatex(math);
          if (tex) {
            formulas += 1;
            const rPr = find(math, "rPr");
            const look = runLook([rPr, ...defRPrs], ctx, scale, phColor);
            delete look.i;
            delete look.font;
            push(`$${tex}$`, look);
          }
        } else if (n.localName === "AlternateContent") {
          const choice = kid(n, "Choice") ?? kid(n, "Fallback");
          if (choice) walk(kids(choice));
        }
      }
    };
    walk(kids(p));
    // a formula standing alone (Equation "display") is centred, as PowerPoint shows it
    const display = find(p, "oMathPara");
    if (
      display &&
      para.align !== "center" &&
      para.align !== "right" &&
      runs.every((r) => r.t.startsWith("$") || !r.t.trim())
    ) {
      const jc = attr(find(display, "jc"), "m:val") ?? attr(find(display, "jc"), "val");
      if (jc !== "left") para.align = jc === "right" ? "right" : "center";
      // a formula on its own line is shown full size (fractions, limits below), as PowerPoint does
      for (const r of runs) if (r.t.startsWith("$")) r.t = `$\\displaystyle ${r.t.slice(1)}`;
    }
    if (!runs.length) {
      // an empty paragraph keeps its height: the size of its end mark
      const end = runLook([kid(p, "endParaRPr"), ...defRPrs], ctx, scale, phColor);
      if (end.size) runs.push({ t: "", size: end.size });
    }
    para.runs = runs.slice(0, 300);
    const lnSpc = lvlProps.map((e) => kid(e, "lnSpc")).find(Boolean);
    const pct = num(kid(lnSpc, "spcPct"), "val");
    const pts = num(kid(lnSpc, "spcPts"), "val");
    const sizePt =
      (firstSizePt ??
        num(
          defRPrs.find((r) => num(r, "sz")),
          "sz",
        ) ??
        1800) / 100;
    let lh = pct !== undefined ? pct / 100000 : pts !== undefined ? pts / 100 / (1.2 * sizePt) : 0;
    if (lh && lnReduce) lh = lh * (1 - lnReduce);
    if (lh && Math.abs(lh - 1) > 0.05) para.lh = Math.max(0.5, Math.min(4, r2(lh)));
    const bef = lvlProps.map((e) => kid(e, "spcBef")).find(Boolean);
    const befPts = num(kid(bef, "spcPts"), "val");
    const befPct = num(kid(bef, "spcPct"), "val");
    const before =
      befPts !== undefined
        ? (befPts / 100) * ctx.pxPerPt
        : befPct !== undefined
          ? (befPct / 100000) * sizePt * ctx.pxPerPt
          : 0;
    if (paras.length > 0 && before > 0.5) para.before = Math.min(200, r2(before * scale));
    paras.push(para);
  }
  // text with no font of its own uses the theme's (titles the heading font), never the site's
  const ph = placeholderOf(sp);
  const themeFont = ph && isTitle(ph.type) ? ctx.theme.majorFont : ctx.theme.minorFont;
  if (themeFont) {
    ctx.fonts.add(themeFont);
    for (const p of paras)
      for (const r of p.runs) if (!r.font && !r.t.startsWith("$")) r.font = themeFont.slice(0, 60);
  }
  // a trailing empty paragraph only adds height PowerPoint does not show
  while (paras.length > 1 && !paras.at(-1)!.runs.some((r) => r.t)) paras.pop();
  return {
    paras: paras.slice(0, MAX_PARAGRAPHS),
    anchor: firstAttr(bodies, "anchor"),
    formulas,
  };
}

// ---------- Geometry and fills -----------------------------------------------------------------

function compose(parent: Xf, grpSpPr: Element | undefined): Xf {
  const xfrm = kid(grpSpPr, "xfrm");
  if (!xfrm) return parent;
  const off = kid(xfrm, "off");
  const ext = kid(xfrm, "ext");
  const chOff = kid(xfrm, "chOff");
  const chExt = kid(xfrm, "chExt");
  const cw = num(chExt, "cx") || num(ext, "cx") || 1;
  const ch = num(chExt, "cy") || num(ext, "cy") || 1;
  const sx = (num(ext, "cx") ?? cw) / cw;
  const sy = (num(ext, "cy") ?? ch) / ch;
  // child point p → group point off + (p − chOff)·s → parent
  const ox = (num(off, "x") ?? 0) - (num(chOff, "x") ?? 0) * sx;
  const oy = (num(off, "y") ?? 0) - (num(chOff, "y") ?? 0) * sy;
  return {
    x: parent.x + ox * parent.sx,
    y: parent.y + oy * parent.sy,
    sx: parent.sx * sx,
    sy: parent.sy * sy,
    rot: parent.rot + (num(xfrm, "rot") ?? 0) / 60000,
  };
}

type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  flipH: boolean;
  flipV: boolean;
};
function boxOf(spPr: Element | undefined, xf: Xf, ctx: Ctx, fallback?: Element): Box | undefined {
  const xfrm = kid(spPr, "xfrm") ?? kid(fallback, "xfrm");
  const off = kid(xfrm, "off");
  const ext = kid(xfrm, "ext");
  if (!off || !ext) return undefined;
  const x = xf.x + (num(off, "x") ?? 0) * xf.sx;
  const y = xf.y + (num(off, "y") ?? 0) * xf.sy;
  const w = (num(ext, "cx") ?? 0) * xf.sx;
  const h = (num(ext, "cy") ?? 0) * xf.sy;
  return {
    x: (x / ctx.cx) * 100,
    y: (y / ctx.cy) * 100,
    w: (w / ctx.cx) * 100,
    h: (h / ctx.cy) * 100,
    rot: ((num(xfrm, "rot") ?? 0) / 60000 + xf.rot) % 360,
    flipH: attr(xfrm, "flipH") === "1",
    flipV: attr(xfrm, "flipV") === "1",
  };
}

type Fill =
  | { kind: "none" }
  | { kind: "color"; color: string }
  | { kind: "gradient"; gradient: NonNullable<SlideElement["gradient"]> }
  | { kind: "picture"; blip: Element; owner: string };

function fillOf(
  spPr: Element | undefined,
  ctx: Ctx,
  group: Fill | undefined,
  owner: string,
  style?: Element,
): Fill | undefined {
  for (const f of kids(spPr)) {
    switch (f.localName) {
      case "noFill":
        return { kind: "none" };
      case "solidFill": {
        if (isTransparent(f)) return { kind: "none" };
        const c = colorOf(f, ctx.colors);
        return c ? { kind: "color", color: c } : undefined;
      }
      case "gradFill": {
        const stops = kids(kid(f, "gsLst"), "gs")
          .map((g) => ({ at: r2((num(g, "pos") ?? 0) / 1000), color: colorOf(g, ctx.colors) }))
          .filter((s): s is { at: number; color: string } => !!s.color)
          .sort((a, b) => a.at - b.at)
          .slice(0, 10);
        if (stops.length < 2)
          return stops[0] ? { kind: "color", color: stops[0].color } : undefined;
        const ang = (num(kid(f, "lin"), "ang") ?? 0) / 60000;
        return { kind: "gradient", gradient: { angle: r2((ang + 90) % 360), stops } };
      }
      case "blipFill":
        return { kind: "picture", blip: f, owner };
      case "pattFill": {
        const c = colorOf(kid(f, "fgClr"), ctx.colors);
        return c ? { kind: "color", color: c } : undefined;
      }
      case "grpFill":
        return group;
    }
  }
  // the theme style of the shape (p:style/a:fillRef)
  const ref = kid(style, "fillRef");
  if (ref && (num(ref, "idx") ?? 0) > 0) {
    const c = colorOf(ref, ctx.colors);
    if (c) return { kind: "color", color: c };
  }
  return undefined;
}

type Stroke = {
  color: string;
  width: number;
  dash: SlideElement["dash"];
  head: ArrowHead | undefined;
  tail: ArrowHead | undefined;
};
const HEADS: Record<string, ArrowHead> = {
  triangle: "triangle",
  stealth: "stealth",
  arrow: "arrow",
  oval: "oval",
  diamond: "diamond",
};
function strokeOf(spPr: Element | undefined, ctx: Ctx, style?: Element): Stroke | undefined {
  const ln = kid(spPr, "ln");
  const ref = kid(style, "lnRef");
  if (ln && kid(ln, "noFill")) return undefined;
  let color = ln ? colorOf(kid(ln, "solidFill"), ctx.colors) : undefined;
  if (!color && ln && kid(ln, "gradFill"))
    color = colorOf(kid(kid(kid(ln, "gradFill"), "gsLst"), "gs"), ctx.colors);
  const refIdx = num(ref, "idx") ?? 0;
  if (!color && refIdx > 0) color = colorOf(ref, ctx.colors);
  if (!color) return undefined;
  const emu = num(ln, "w") ?? ctx.theme.lineWidths[refIdx - 1] ?? 12700;
  const width = Math.max(0.5, Math.min(50, r2((emu / 12700) * ctx.pxPerPt)));
  const d = attr(kid(ln, "prstDash"), "val");
  const dash: SlideElement["dash"] =
    !d || d === "solid"
      ? undefined
      : /dot/i.test(d) && /dash/i.test(d)
        ? "dashDot"
        : /dot/i.test(d)
          ? "dot"
          : "dash";
  return {
    color,
    width,
    dash,
    head: HEADS[attr(kid(ln, "headEnd"), "type") ?? ""],
    tail: HEADS[attr(kid(ln, "tailEnd"), "type") ?? ""],
  };
}

const PRESETS: Record<string, { kind: ShapeKind; radius?: number }> = {
  rect: { kind: "rect" },
  snip1Rect: { kind: "rect" },
  flowChartProcess: { kind: "rect" },
  flowChartAlternateProcess: { kind: "roundRect" },
  textNoShape: { kind: "rect" },
  pageCurlDouble: { kind: "rect" },
  foldedCorner: { kind: "rect" },
  frame: { kind: "rect" },
  bevel: { kind: "rect" },
  plaque: { kind: "roundRect" },
  roundRect: { kind: "roundRect" },
  round2SameRect: { kind: "roundRect" },
  round1Rect: { kind: "roundRect" },
  flowChartTerminator: { kind: "roundRect", radius: 50 },
  ellipse: { kind: "ellipse" },
  flowChartConnector: { kind: "ellipse" },
  donut: { kind: "ellipse" },
  triangle: { kind: "triangle" },
  flowChartExtract: { kind: "triangle" },
  rtTriangle: { kind: "rtTriangle" },
  diamond: { kind: "diamond" },
  flowChartDecision: { kind: "diamond" },
  parallelogram: { kind: "parallelogram" },
  flowChartInputOutput: { kind: "parallelogram" },
  trapezoid: { kind: "trapezoid" },
  pentagon: { kind: "pentagon" },
  hexagon: { kind: "hexagon" },
  flowChartPreparation: { kind: "hexagon" },
  octagon: { kind: "octagon" },
  star5: { kind: "star5" },
  star4: { kind: "star4" },
  star6: { kind: "star5" },
  star7: { kind: "star5" },
  star8: { kind: "star5" },
  plus: { kind: "plus" },
  mathPlus: { kind: "plus" },
  rightArrow: { kind: "rightArrow" },
  leftArrow: { kind: "leftArrow" },
  upArrow: { kind: "upArrow" },
  downArrow: { kind: "downArrow" },
  leftRightArrow: { kind: "leftRightArrow" },
  notchedRightArrow: { kind: "rightArrow" },
  chevron: { kind: "chevron" },
  homePlate: { kind: "homePlate" },
  heart: { kind: "heart" },
  wedgeRectCallout: { kind: "callout" },
  borderCallout1: { kind: "callout" },
  wedgeRoundRectCallout: { kind: "roundCallout" },
  wedgeEllipseCallout: { kind: "ovalCallout" },
  cloud: { kind: "cloud" },
  cloudCallout: { kind: "cloud" },
};
const LINE_PRESETS = /^(line|straightConnector1|bentConnector\d|curvedConnector\d|lineInv)$/;

/** A custom shape's outline as an absolute M/L/C/Q/Z path in a 1000 × 1000 box. */
export function customPath(custGeom: Element): string | undefined {
  const parts: string[] = [];
  const f = (n: number) => String(Math.round(n * 10) / 10);
  for (const p of kids(kid(custGeom, "pathLst"), "path")) {
    if (attr(p, "fill") === "none" && attr(p, "stroke") === "false") continue;
    const w = num(p, "w") || 1;
    const h = num(p, "h") || 1;
    const pt = (e: Element | undefined) =>
      `${f(((num(e, "x") ?? 0) / w) * 1000)} ${f(((num(e, "y") ?? 0) / h) * 1000)}`;
    let cx = 0;
    let cy = 0;
    for (const c of kids(p)) {
      const pts = kids(c, "pt");
      switch (c.localName) {
        case "moveTo":
          parts.push(`M${pt(pts[0])}`);
          cx = num(pts[0], "x") ?? 0;
          cy = num(pts[0], "y") ?? 0;
          break;
        case "lnTo":
          parts.push(`L${pt(pts[0])}`);
          cx = num(pts[0], "x") ?? 0;
          cy = num(pts[0], "y") ?? 0;
          break;
        case "cubicBezTo":
          parts.push(`C${pts.map(pt).join(" ")}`);
          cx = num(pts[2], "x") ?? cx;
          cy = num(pts[2], "y") ?? cy;
          break;
        case "quadBezTo":
          parts.push(`Q${pts.map(pt).join(" ")}`);
          cx = num(pts[1], "x") ?? cx;
          cy = num(pts[1], "y") ?? cy;
          break;
        case "arcTo": {
          // an arc of the ellipse wR × hR from stAng sweeping swAng, as cubic pieces
          const wR = num(c, "wR") ?? 0;
          const hR = num(c, "hR") ?? 0;
          const st = ((num(c, "stAng") ?? 0) / 60000) * (Math.PI / 180);
          const sw = ((num(c, "swAng") ?? 0) / 60000) * (Math.PI / 180);
          const ox = cx - wR * Math.cos(st);
          const oy = cy - hR * Math.sin(st);
          const n = Math.max(1, Math.ceil(Math.abs(sw) / (Math.PI / 2)));
          const step = sw / n;
          const k = (4 / 3) * Math.tan(step / 4);
          let a = st;
          for (let i = 0; i < n; i++) {
            const b = a + step;
            const p1 = [
              ox + wR * (Math.cos(a) - k * Math.sin(a)),
              oy + hR * (Math.sin(a) + k * Math.cos(a)),
            ];
            const p2 = [
              ox + wR * (Math.cos(b) + k * Math.sin(b)),
              oy + hR * (Math.sin(b) - k * Math.cos(b)),
            ];
            const p3 = [ox + wR * Math.cos(b), oy + hR * Math.sin(b)];
            parts.push(
              `C${[p1, p2, p3].map(([x, y]) => `${f((x! / w) * 1000)} ${f((y! / h) * 1000)}`).join(" ")}`,
            );
            a = b;
          }
          cx = ox + wR * Math.cos(st + sw);
          cy = oy + hR * Math.sin(st + sw);
          break;
        }
        case "close":
          parts.push("Z");
          break;
      }
    }
  }
  const d = parts.join(" ");
  return d && d.length <= 20000 ? d : undefined;
}

// ---------- Elements ---------------------------------------------------------------------------

/** What one node of the shape tree made; a group lists every part it holds as `members`. */
type Made = { els: SlideElement[]; spid: string | undefined; members?: SlideElement[] };

function mediaFor(blip: Element | undefined, relsOf: string, ctx: Ctx): string | undefined {
  const id =
    attr(blip, "r:embed") ??
    blip?.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "embed",
    ) ??
    undefined;
  if (!id) return undefined;
  const rel = ctx.pkg.rels(relsOf).get(id);
  if (!rel || rel.external) {
    drop(ctx.report, "Ảnh nằm ngoài file (liên kết)");
    return undefined;
  }
  const mime = mimeOf(rel.target);
  const bytes = ctx.pkg.files[rel.target];
  if (!mime || !bytes) {
    drop(ctx.report, "Ảnh dạng EMF/WMF/TIFF (web không hiển thị được)");
    return undefined;
  }
  if (!ctx.media.has(rel.target)) ctx.media.set(rel.target, { path: rel.target, mime, bytes });
  return `${MEDIA_PREFIX}${rel.target}`;
}

function cropOf(blipFill: Element | undefined): SlideElement["crop"] | undefined {
  const src = kid(blipFill, "srcRect");
  if (!src) return undefined;
  const v = (k: string) => Math.max(0, Math.min(99, r2((num(src, k) ?? 0) / 1000)));
  const c = { l: v("l"), t: v("t"), r: v("r"), b: v("b") };
  return c.l || c.t || c.r || c.b ? c : undefined;
}

function base(
  box: Box,
  ctx: Ctx,
): Pick<SlideElement, "id" | "x" | "y" | "w" | "h" | "anim" | "custom" | "text"> &
  Partial<SlideElement> {
  const out: Pick<SlideElement, "id" | "x" | "y" | "w" | "h" | "anim" | "custom" | "text"> &
    Partial<SlideElement> = {
    id: ctx.nextId(),
    x: r2(Math.max(-20, Math.min(120, box.x))),
    y: r2(Math.max(-20, Math.min(120, box.y))),
    w: r2(Math.max(0.5, Math.min(150, box.w))),
    h: r2(Math.max(0.5, Math.min(150, box.h))),
    anim: "immediate",
    custom: true,
    text: "",
  };
  const rot = r2((((box.rot % 360) + 540) % 360) - 180);
  if (Math.abs(rot) > 0.1) out.rot = rot;
  return out;
}

function pictureElement(
  box: Box,
  blipFill: Element | undefined,
  relsOf: string,
  ctx: Ctx,
  alt: string | undefined,
): SlideElement | undefined {
  const src = mediaFor(kid(blipFill, "blip"), relsOf, ctx);
  if (!src) return undefined;
  ctx.report.pictures += 1;
  const el: SlideElement = {
    ...base(box, ctx),
    type: "image",
    src,
    crop: cropOf(blipFill) ?? { l: 0, t: 0, r: 0, b: 0 },
  };
  if (alt) el.alt = alt.slice(0, 200);
  if (box.flipH) el.flipH = true;
  if (box.flipV) el.flipV = true;
  return el;
}

function shapeElements(
  sp: Element,
  xf: Xf,
  group: Fill | undefined,
  relsOf: string,
  ctx: Ctx,
  decoration: boolean,
): SlideElement[] {
  const spPr = kid(sp, "spPr");
  const style = kid(sp, "style");
  const ph = placeholderOf(sp);
  // placeholders with nothing typed are only prompts in PowerPoint
  if (ph && decoration) return [];
  const inherited = ph
    ? [findPlaceholder(ctx.layout, ph), findPlaceholder(ctx.master, ph)].map((p) => kid(p, "spPr"))
    : [];
  const box = boxOf(
    spPr,
    xf,
    ctx,
    inherited.find((p) => kid(p, "xfrm")),
  );
  if (!box) return [];
  const prst = attr(kid(spPr, "prstGeom"), "prst");
  const cust = kid(spPr, "custGeom");
  const fill = fillOf(spPr, ctx, group, relsOf, style);
  const stroke = strokeOf(spPr, ctx, style);
  const fontRefColor = colorOf(kid(style, "fontRef"), ctx.colors);
  const { paras, anchor, formulas } = readParagraphs(sp, ctx, fontRefColor);
  ctx.report.formulas += formulas;
  const hasText = paras.some((p) => p.runs.some((r) => r.t.trim()));

  // a line or connector
  if (sp.localName === "cxnSp" || (prst && LINE_PRESETS.test(prst))) {
    if (!stroke) return [];
    const b = { ...box };
    if (b.h < 0.5) b.y -= (0.5 - b.h) / 2;
    if (b.w < 0.5) b.x -= (0.5 - b.w) / 2;
    const el: SlideElement = {
      ...base(b, ctx),
      type: "line",
      stroke: stroke.color,
      strokeW: stroke.width,
    };
    if (stroke.dash) el.dash = stroke.dash;
    if (stroke.head) el.headStart = stroke.head;
    if (stroke.tail) el.headEnd = stroke.tail;
    if (box.flipH) el.flipH = true;
    if (box.flipV) el.flipV = true;
    return [el];
  }
  // a shape filled with a picture
  if (fill?.kind === "picture") {
    const pic = pictureElement(box, fill.blip, relsOf, ctx, undefined);
    return pic ? [pic] : [];
  }
  const visibleFill = fill && fill.kind !== "none";
  if (!hasText && !visibleFill && !stroke) return [];

  const text = richToText(paras).slice(0, MAX_TEXT_LENGTH);
  const textPart: Partial<SlideElement> = hasText
    ? {
        text,
        rich: paras,
        fontSize: paras.flatMap((p) => p.runs).find((r) => r.size)?.size ?? r2(18 * ctx.pxPerPt),
        bold: false,
        align: "left",
        valign: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top",
      }
    : {};
  const paint: Partial<SlideElement> = {};
  if (fill?.kind === "color") paint.fill = fill.color;
  if (fill?.kind === "gradient") paint.gradient = fill.gradient;
  if (stroke) {
    paint.stroke = stroke.color;
    paint.strokeW = stroke.width;
    if (stroke.dash) paint.dash = stroke.dash;
  }
  const simple = !cust && (!prst || prst === "rect" || prst === "textNoShape");
  if (hasText && simple) {
    const el: SlideElement = {
      ...base(box, ctx),
      type: ph && isTitle(ph.type) ? "title" : "text",
      ...textPart,
      ...paint,
    } as SlideElement;
    return [el];
  }
  let kind: ShapeKind = "rect";
  let d: string | undefined;
  let radius: number | undefined;
  if (cust) {
    d = customPath(cust);
    kind = d ? "path" : "rect";
  } else if (prst) {
    const p = PRESETS[prst];
    if (p) {
      kind = p.kind;
      radius = p.radius;
    } else drop(ctx.report, `Hình "${prst}" (đổi thành hình chữ nhật)`);
  }
  const el: SlideElement = {
    ...base(box, ctx),
    type: "shape",
    shape: kind,
    ...(d ? { d } : {}),
    ...(radius !== undefined ? { radius } : {}),
    ...textPart,
    ...paint,
  } as SlideElement;
  if (box.flipH) el.flipH = true;
  if (box.flipV) el.flipV = true;
  return [el];
}

function tableElement(frame: Element, xf: Xf, ctx: Ctx): SlideElement | undefined {
  const tbl = find(frame, "tbl");
  const box = boxOf(frame, xf, ctx);
  if (!tbl || !box) return undefined;
  const cols = kids(kid(tbl, "tblGrid"), "gridCol").map((g) =>
    Math.max(0.01, (num(g, "w") ?? 1) / 12700),
  );
  if (!cols.length) return undefined;
  let border: string | undefined;
  let borderW: number | undefined;
  const rows: TableData["rows"] = kids(tbl, "tr")
    .slice(0, 100)
    .map((tr) => ({
      h: Math.max(0.01, (num(tr, "h") ?? 12700) / 12700),
      cells: kids(tr, "tc")
        .slice(0, cols.length)
        .map((tc) => {
          if (attr(tc, "hMerge") === "1" || attr(tc, "vMerge") === "1")
            return { text: "", covered: true };
          const fake = tc.ownerDocument.createElement("sp");
          const body = kid(tc, "txBody");
          if (body) fake.appendChild(body.cloneNode(true));
          const { paras } = readParagraphs(fake, ctx, undefined);
          const tcPr = kid(tc, "tcPr");
          const fillC = colorOf(kid(tcPr, "solidFill"), ctx.colors);
          if (!border) {
            const ln = kid(tcPr, "lnB") ?? kid(tcPr, "lnT");
            const c = colorOf(kid(ln, "solidFill"), ctx.colors);
            if (c) {
              border = c;
              borderW = r2(((num(ln, "w") ?? 12700) / 12700) * ctx.pxPerPt);
            }
          }
          const anchor = attr(tcPr, "anchor");
          return {
            text: richToText(paras).slice(0, MAX_TEXT_LENGTH),
            ...(paras.some((p) => p.runs.some((r) => r.t)) ? { rich: paras } : {}),
            ...(fillC ? { fill: fillC } : {}),
            ...(num(tc, "gridSpan") && num(tc, "gridSpan")! > 1
              ? { colSpan: Math.min(50, num(tc, "gridSpan")!) }
              : {}),
            ...(num(tc, "rowSpan") && num(tc, "rowSpan")! > 1
              ? { rowSpan: Math.min(100, num(tc, "rowSpan")!) }
              : {}),
            ...(anchor === "ctr"
              ? { valign: "middle" as const }
              : anchor === "b"
                ? { valign: "bottom" as const }
                : {}),
          };
        }),
    }));
  for (const r of rows)
    while (r.cells.length < cols.length) r.cells.push({ text: "", covered: true });
  const table: TableData = { cols, rows, border: border ?? "#94a3b8", borderW: borderW ?? 1 };
  return {
    ...base(box, ctx),
    type: "table",
    table,
    text: tableText(table),
    fontSize: r2(18 * ctx.pxPerPt),
  };
}

/** Walks a shape tree; each element remembers the PowerPoint id it came from (for effects). */
function walkTree(
  tree: Element,
  xf: Xf,
  group: Fill | undefined,
  relsOf: string,
  ctx: Ctx,
  decoration: boolean,
  out: Made[],
) {
  for (const node of kids(tree)) {
    const nv = kids(node).find((k) => k.localName.startsWith("nv"));
    const cNvPr = kid(nv, "cNvPr");
    if (attr(cNvPr, "hidden") === "1") continue;
    const spid = attr(cNvPr, "id");
    switch (node.localName) {
      case "sp":
      case "cxnSp":
        out.push({ els: shapeElements(node, xf, group, relsOf, ctx, decoration), spid });
        break;
      case "pic": {
        if (find(node, "videoFile") || find(node, "audioFile") || find(node, "media")) {
          drop(ctx.report, "Video, âm thanh");
          break;
        }
        const box = boxOf(kid(node, "spPr"), xf, ctx);
        const pic = box
          ? pictureElement(box, kid(node, "blipFill"), relsOf, ctx, attr(cNvPr, "descr"))
          : undefined;
        out.push({ els: pic ? [pic] : [], spid });
        break;
      }
      case "grpSp": {
        const gPr = kid(node, "grpSpPr");
        const inner: Made[] = [];
        walkTree(
          node,
          compose(xf, gPr),
          fillOf(gPr, ctx, group, relsOf) ?? group,
          relsOf,
          ctx,
          decoration,
          inner,
        );
        // the parts keep their own ids (for their own effects); the group's id stands for all
        out.push(...inner, { els: [], spid, members: inner.flatMap((m) => m.els) });
        break;
      }
      case "graphicFrame": {
        const uri = attr(find(node, "graphicData"), "uri") ?? "";
        if (uri.endsWith("/table")) {
          const t = tableElement(node, xf, ctx);
          out.push({ els: t ? [t] : [], spid });
        } else if (uri.endsWith("/chart")) {
          drop(ctx.report, "Biểu đồ (chưa nhập được)");
        } else if (uri.endsWith("/diagram")) {
          const els = smartArt(node, xf, relsOf, ctx, decoration);
          if (!els.length) drop(ctx.report, "SmartArt (chưa nhập được)");
          out.push({ els, spid });
        } else {
          // OLE objects (MathType, Equation 3.0…): their picture
          const pic = find(node, "pic");
          const box = boxOf(node, xf, ctx);
          const el =
            pic && box
              ? pictureElement(box, kid(pic, "blipFill"), relsOf, ctx, undefined)
              : undefined;
          if (!el) drop(ctx.report, "Đối tượng nhúng (OLE)");
          out.push({ els: el ? [el] : [], spid });
        }
        break;
      }
      case "AlternateContent": {
        const choice = kid(node, "Choice") ?? kid(node, "Fallback");
        if (choice) walkTree(choice, xf, group, relsOf, ctx, decoration, out);
        break;
      }
    }
  }
}

/** SmartArt: PowerPoint keeps a ready drawing of it (diagrams/drawingN.xml) — its shapes. */
function smartArt(
  frame: Element,
  xf: Xf,
  relsOf: string,
  ctx: Ctx,
  decoration: boolean,
): SlideElement[] {
  const rels = ctx.pkg.rels(relsOf);
  for (const r of rels.values()) {
    if (r.type !== "diagramDrawing") continue;
    const root = ctx.pkg.doc(r.target)?.documentElement;
    const tree = find(root, "spTree");
    if (!tree) continue;
    // the drawing's shapes are placed from the frame's corner
    const off = path(frame, "xfrm", "off");
    const at: Xf = {
      ...xf,
      x: xf.x + (num(off, "x") ?? 0) * xf.sx,
      y: xf.y + (num(off, "y") ?? 0) * xf.sy,
    };
    const made: Made[] = [];
    walkTree(tree, at, undefined, r.target, ctx, decoration, made);
    return made.flatMap((m) => m.els);
  }
  return [];
}

// ---------- Backgrounds ------------------------------------------------------------------------

function backgroundOf(ctx: Ctx): SlideBackground | undefined {
  for (const part of [ctx.slide, ctx.layout, ctx.master]) {
    if (!part) continue;
    const bg = path(part.root, "cSld", "bg");
    if (!bg) continue;
    const pr = kid(bg, "bgPr");
    const ref = kid(bg, "bgRef");
    const fill = pr
      ? fillOf(pr, ctx, undefined, part.path)
      : ref
        ? (() => {
            const idx = num(ref, "idx") ?? 0;
            const style = idx > 1000 ? ctx.theme.bgFills[idx - 1001] : undefined;
            const phClr = colorOf(ref, ctx.colors);
            if (style && style.localName !== "solidFill") {
              const wrap = style.ownerDocument.createElement("bgPr");
              wrap.appendChild(style.cloneNode(true));
              return fillOf(
                wrap,
                { ...ctx, colors: { ...ctx.colors, ...(phClr ? { phClr } : {}) } },
                undefined,
                part.path,
              );
            }
            return phClr ? ({ kind: "color", color: phClr } as Fill) : undefined;
          })()
        : undefined;
    if (!fill) continue;
    if (fill.kind === "color") return fill.color === "#ffffff" ? undefined : { color: fill.color };
    if (fill.kind === "gradient") return { gradient: fill.gradient };
    if (fill.kind === "picture") {
      const src = mediaFor(kid(fill.blip, "blip"), part.path, ctx);
      if (src) {
        ctx.report.pictures += 1;
        return { image: src };
      }
    }
    return undefined;
  }
  return undefined;
}

// ---------- Effects ----------------------------------------------------------------------------

type Effect = { spid: string; node: string; para: number | undefined };
/** Entrance effects of the slide in PowerPoint's order (clicks, then interactive sequences). */
export function entranceEffects(slideRoot: Element, report?: ImportReport): Effect[] {
  const timing = kid(slideRoot, "timing");
  if (!timing) return [];
  const out: Effect[] = [];
  for (const cTn of findAll(timing, "cTn")) {
    const cls = attr(cTn, "presetClass");
    if (!cls) continue;
    const tgt = find(cTn, "spTgt");
    const spid = attr(tgt, "spid");
    if (!spid) continue;
    if (cls !== "entr") {
      if (report)
        drop(
          report,
          cls === "exit"
            ? "Hiệu ứng biến mất"
            : cls === "emph"
              ? "Hiệu ứng nhấn mạnh"
              : cls === "path"
                ? "Đường chuyển động"
                : "Hiệu ứng khác",
        );
      continue;
    }
    const pRg = find(tgt, "pRg");
    out.push({
      spid,
      node: attr(cTn, "nodeType") ?? "clickEffect",
      para: pRg ? (num(pRg, "st") ?? 0) : undefined,
    });
  }
  return out;
}

function applyEffects(slide: Slide, made: Made[], effects: Effect[]): Slide {
  const bySpid = new Map<string, SlideElement[]>();
  for (const m of made) {
    if (!m.spid) continue;
    const els = m.members ?? m.els;
    if (els.length) bySpid.set(m.spid, [...(bySpid.get(m.spid) ?? []), ...els]);
  }
  const modes = new Map<string, AnimMode>();
  const order: string[] = [];
  const byPara = new Set<string>();
  const seenPara = new Set<string>();
  for (const e of effects) {
    const els = bySpid.get(e.spid);
    if (!els?.length) continue;
    if (e.para !== undefined) {
      const id = els[0]!.id;
      if (seenPara.has(id)) {
        byPara.add(id);
        continue;
      }
      seenPara.add(id);
    }
    els.forEach((el, i) => {
      if (modes.has(el.id)) return;
      const first = order.length === 0;
      const mode: AnimMode =
        i > 0 ? "with" : e.node === "clickEffect" ? "enter" : first ? "immediate" : "with";
      modes.set(el.id, mode);
      order.push(el.id);
    });
  }
  const elements = slide.elements.map((el) => {
    const mode = modes.get(el.id) ?? "immediate";
    const next: SlideElement = { ...el, anim: mode };
    if (byPara.has(el.id) && mode !== "immediate") next.byParagraph = true;
    return next;
  });
  const still = elements.filter((e) => !modes.has(e.id)).map((e) => e.id);
  return { ...slide, elements, order: [...still, ...order] };
}

// ---------- The whole file ---------------------------------------------------------------------

function sections(pkg: PptxPackage, pres: Element): { name: string; ids: string[] }[] {
  const out: { name: string; ids: string[] }[] = [];
  for (const s of findAll(pres, "section")) {
    const ids = findAll(s, "sldId").map((x) => attr(x, "id") ?? "");
    out.push({ name: (attr(s, "name") ?? "").trim(), ids });
  }
  void pkg;
  return out;
}

export function importPptx(bytes: Uint8Array, fileName = "Bài giảng"): ImportResult {
  const pkg = new PptxPackage(bytes);
  const presPath = "ppt/presentation.xml";
  const pres = pkg.doc(presPath)!.documentElement;
  const size = kid(pres, "sldSz");
  const cx = num(size, "cx") ?? 12192000;
  const cy = num(size, "cy") ?? 6858000;
  const report: ImportReport = {
    slides: 0,
    elements: 0,
    pictures: 0,
    formulas: 0,
    dropped: {},
    fonts: [],
  };
  if (Math.abs(cx / cy - 16 / 9) > 0.05) drop(report, "Khổ slide không phải 16:9 (đã kéo về 16:9)");
  const media = new Map<string, PptxMedia>();
  const fonts = new Set<string>();
  const presRels = pkg.rels(presPath);
  const slideList = kids(kid(pres, "sldIdLst"), "sldId").map((s) => ({
    id: attr(s, "id") ?? "",
    path: presRels.get(attr(s, "r:id") ?? "")?.target ?? "",
  }));
  let n = 0;
  const nextId = () => `p${(n++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const slides = new Map<string, Slide>();
  let firstTitle = "";
  for (const s of slideList) {
    const sd = pkg.doc(s.path)?.documentElement;
    if (!sd) continue;
    if (attr(sd, "show") === "0") {
      drop(report, "Slide ẩn (không nhập)");
      continue;
    }
    const layoutPath = pkg.relOfType(s.path, "slideLayout");
    const layoutRoot = layoutPath ? pkg.doc(layoutPath)?.documentElement : undefined;
    const masterPath = layoutPath ? pkg.relOfType(layoutPath, "slideMaster") : undefined;
    const masterRoot = masterPath ? pkg.doc(masterPath)?.documentElement : undefined;
    if (!masterRoot || !masterPath) continue;
    const theme = readTheme(pkg, masterPath);
    const override = find(kid(sd, "clrMapOvr"), "overrideClrMapping");
    const ctx: Ctx = {
      pkg,
      cx,
      cy,
      pxPerPt: REFERENCE_WIDTH / (cx / 12700),
      theme,
      colors: { theme, clrMap: readColorMap(masterRoot, override) },
      master: { path: masterPath, root: masterRoot },
      layout: layoutRoot && layoutPath ? { path: layoutPath, root: layoutRoot } : undefined,
      slide: { path: s.path, root: sd },
      defaultText: kid(pres, "defaultTextStyle"),
      report,
      media,
      fonts,
      nextId,
    };
    const made: Made[] = [];
    // the master's and the layout's own drawings sit behind the slide's
    if (attr(sd, "showMasterSp") !== "0") {
      if (layoutRoot && attr(layoutRoot, "showMasterSp") !== "0") {
        const t = path(masterRoot, "cSld", "spTree");
        if (t) walkTree(t, IDENTITY, undefined, masterPath, ctx, true, made);
      }
      const lt = path(layoutRoot, "cSld", "spTree");
      if (lt && layoutPath) walkTree(lt, IDENTITY, undefined, layoutPath, ctx, true, made);
    }
    const decorations = made.length;
    const tree = path(sd, "cSld", "spTree");
    if (tree) walkTree(tree, IDENTITY, undefined, s.path, ctx, false, made);
    let elements = made.flatMap((m) => m.els);
    if (elements.length > MAX_ELEMENTS_PER_SLIDE) {
      drop(report, "Phần tử vượt quá 100 trên một slide", elements.length - MAX_ELEMENTS_PER_SLIDE);
      elements = elements.slice(elements.length - MAX_ELEMENTS_PER_SLIDE);
    }
    const bg = backgroundOf(ctx);
    let slide: Slide = {
      id: nextId(),
      layout: "blank",
      elements,
      order: autoOrder(elements),
      ...(bg ? { bg } : {}),
    };
    slide = applyEffects(slide, made.slice(decorations), entranceEffects(sd, report));
    if (!firstTitle) {
      const t = elements.find((e) => e.type === "title")?.text ?? "";
      firstTitle = t.replace(/\s+/g, " ").trim();
    }
    report.elements += elements.length;
    report.slides += 1;
    slides.set(s.id, slide);
  }
  // activities: PowerPoint's sections, else one "Bài giảng" (split every 100 slides)
  const secs = sections(pkg, pres).filter((x) => x.ids.some((id) => slides.has(id)));
  const activities: Activity[] = [];
  const used = new Set<string>();
  const addChunked = (title: string, list: Slide[]) => {
    for (let i = 0; i < list.length; i += MAX_SLIDES_PER_ACTIVITY) {
      if (activities.length >= MAX_ACTIVITIES) {
        drop(report, "Slide vượt quá số hoạt động cho phép", list.length - i);
        return;
      }
      const part = list.slice(i, i + MAX_SLIDES_PER_ACTIVITY);
      activities.push({
        id: nextId(),
        title: (list.length > MAX_SLIDES_PER_ACTIVITY
          ? `${title} (${i / MAX_SLIDES_PER_ACTIVITY + 1})`
          : title
        ).slice(0, 150),
        slides: part,
      });
    }
  };
  if (secs.length) {
    const loose = slideList.filter(
      (s) => slides.has(s.id) && !secs.some((x) => x.ids.includes(s.id)),
    );
    if (loose.length)
      addChunked(
        "Mở đầu",
        loose.map((s) => slides.get(s.id)!),
      );
    for (const sec of secs) {
      const list = sec.ids.filter((id) => slides.has(id) && !used.has(id));
      list.forEach((id) => used.add(id));
      if (list.length)
        addChunked(
          sec.name || `Phần ${activities.length + 1}`,
          list.map((id) => slides.get(id)!),
        );
    }
  } else
    addChunked(
      "Bài giảng",
      slideList.filter((s) => slides.has(s.id)).map((s) => slides.get(s.id)!),
    );
  if (!activities.length) throw new Error("File không có slide nào để nhập");

  const coreTitle = (() => {
    const core = pkg.files["docProps/core.xml"];
    if (!core) return "";
    const m = /<dc:title>([^<]*)<\/dc:title>/.exec(strFromU8(core));
    return (m?.[1] ?? "").trim();
  })();
  // a template's own name (Canva, SlidesGo…) often stays in the file's properties: the file's
  // name says more about the lesson
  const fromFile = fileName
    .replace(/\.pptx$/i, "")
    .replace(/[_]+/g, " ")
    .trim();
  void coreTitle;
  const title = (firstTitle || fromFile || "Bài giảng").slice(0, 150);
  report.fonts = [...fonts].sort();
  const content = cleanContent(
    { kind: "slides", version: SLIDE_CONTENT_VERSION, activities },
    report,
  );
  return { title, content, media: [...media.values()], report };
}

/** Whatever still fails the lesson's checks is left out (counted), so the lesson always saves. */
function cleanContent(content: SlideContent, report: ImportReport): SlideContent {
  const first = slideContentSchema.safeParse(content);
  if (first.success) return first.data;
  const bad = new Set<string>();
  for (const issue of first.error.issues) {
    const [a, ai, s, si, e, ei] = issue.path;
    if (a === "activities" && s === "slides" && e === "elements")
      bad.add(`${String(ai)}/${String(si)}/${String(ei)}`);
  }
  const cleaned: SlideContent = {
    ...content,
    activities: content.activities.map((act, ai) => ({
      ...act,
      slides: act.slides.map((sl, si) => {
        const elements = sl.elements.filter((_, ei) => !bad.has(`${ai}/${si}/${ei}`));
        if (elements.length !== sl.elements.length)
          drop(report, "Phần tử không đọc được", sl.elements.length - elements.length);
        const ids = new Set(elements.map((e) => e.id));
        return { ...sl, elements, order: sl.order.filter((id) => ids.has(id)) };
      }),
    })),
  };
  return slideContentSchema.parse(cleaned);
}
