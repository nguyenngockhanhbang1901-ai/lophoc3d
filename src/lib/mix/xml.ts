// Small tools on the XML of a Word paragraph. A paragraph is first made flat: every child is one
// "atom" (a run holding a single thing, or a formula), so text can be found, cut and moved
// without touching how it looks.
export const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const XML = "http://www.w3.org/XML/1998/namespace";

/** What stands for a formula and for a picture in the text of a paragraph. */
export const MATH = "\ue010";
export const PIC = "\ue011";

export const kids = (el: Element) => Array.from(el.children);
export const kid = (el: Element | null | undefined, name: string) =>
  el ? kids(el).find((c) => c.localName === name) : undefined;
export const val = (el: Element | undefined, name = "val"): string | null =>
  el ? (el.getAttributeNS(W, name) ?? el.getAttribute(`w:${name}`)) : null;
export const make = (doc: Document, name: string, attrs: Record<string, string> = {}): Element => {
  const el = doc.createElementNS(W, `w:${name}`);
  for (const [k, v] of Object.entries(attrs)) el.setAttributeNS(W, `w:${k}`, v);
  return el;
};

const GONE = new Set([
  "proofErr",
  "bookmarkStart",
  "bookmarkEnd",
  "del",
  "moveFrom",
  "commentRangeStart",
  "commentRangeEnd",
  "moveFromRangeStart",
  "moveFromRangeEnd",
  "moveToRangeStart",
  "moveToRangeEnd",
  "permStart",
  "permEnd",
]);
const OPEN = new Set(["ins", "moveTo", "smartTag", "hyperlink", "customXml", "fldSimple"]);
const NOT_IN_RUN = new Set(["lastRenderedPageBreak", "commentReference", "annotationRef"]);

/** Tracked changes are accepted, comments and page breaks left out. */
export function flatten(p: Element): void {
  const out: Element[] = [];
  const walk = (el: Element) => {
    for (const c of kids(el)) {
      const n = c.localName;
      if (n === "pPr" || GONE.has(n)) continue;
      if (OPEN.has(n)) walk(c);
      else if (n === "sdt") {
        const inner = kid(c, "sdtContent");
        if (inner) walk(inner);
      } else if (n === "r") {
        const rPr = kid(c, "rPr");
        for (const x of kids(c)) {
          if (x === rPr || NOT_IN_RUN.has(x.localName)) continue;
          if (x.localName === "br" && val(x, "type") === "page") continue;
          const run = make(c.ownerDocument, "r");
          if (rPr) run.appendChild(rPr.cloneNode(true));
          run.appendChild(x);
          out.push(run);
        }
      } else out.push(c);
    }
  };
  walk(p);
  const pPr = kid(p, "pPr");
  while (p.firstChild) p.removeChild(p.firstChild);
  if (pPr) p.appendChild(pPr);
  out.forEach((a) => p.appendChild(a));
}

export const atomsOf = (p: Element) => kids(p).filter((c) => c.localName !== "pPr");

export function atomText(a: Element): string {
  if (a.localName === "oMath" || a.localName === "oMathPara") return MATH;
  if (a.localName !== "r") return "";
  const c = kids(a).find((x) => x.localName !== "rPr");
  switch (c?.localName) {
    case "t":
      return c.textContent ?? "";
    case "tab":
      return "\t";
    case "br":
    case "cr":
      return "\n";
    case "noBreakHyphen":
      return "-";
    case "sym": {
      const code = parseInt((val(c, "char") ?? "").slice(-4), 16);
      return code ? String.fromCharCode(code) : " ";
    }
    case "object":
    case "pict":
    case "drawing":
    case "AlternateContent": {
      const ole = c.getElementsByTagNameNS("*", "OLEObject")[0];
      return ole && /equation/i.test(ole.getAttribute("ProgID") ?? "") ? MATH : PIC;
    }
    default:
      return "";
  }
}
export const textOf = (p: Element) => atomsOf(p).map(atomText).join("");

/** One run holding one text, or one tab. */
export function textRun(doc: Document, s: string, rPr?: Element | null): Element {
  const run = make(doc, "r");
  if (rPr) run.appendChild(rPr.cloneNode(true));
  if (s === "\t") run.appendChild(make(doc, "tab"));
  else {
    const t = make(doc, "t");
    t.setAttributeNS(XML, "xml:space", "preserve");
    t.textContent = s;
    run.appendChild(t);
  }
  return run;
}
export function setText(run: Element, s: string) {
  const t = kid(run, "t");
  if (t) t.textContent = s;
}

/** Makes `at` (a place in the paragraph's text) the edge of an atom; the atom that starts there, or null. */
export function cut(p: Element, at: number): Element | null {
  let seen = 0;
  for (const a of atomsOf(p)) {
    const s = atomText(a);
    if (seen === at && s) return a;
    if (seen < at && at < seen + s.length) {
      const next = a.cloneNode(true) as Element;
      for (const x of [a, next]) kid(x, "t")!.setAttributeNS(XML, "xml:space", "preserve");
      setText(a, s.slice(0, at - seen));
      setText(next, s.slice(at - seen));
      a.after(next);
      return next;
    }
    seen += s.length;
  }
  return null;
}
/** The atoms between two places in the text, cut out as whole atoms (still in the paragraph). */
export function range(p: Element, from: number, to: number): Element[] {
  if (to <= from) return [];
  const last = cut(p, to);
  const first = cut(p, from);
  const list = atomsOf(p);
  const a = first ? list.indexOf(first) : list.length;
  const b = last ? list.indexOf(last) : list.length;
  return list.slice(a, b);
}

/** Red-ish font colours used to mark answers. */
function red(hex: string | null): boolean {
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  return r >= 0xb0 && g <= 0x60 && b <= 0x60;
}
function marksIn(a: Element): Element[] {
  if (atomText(a) === PIC) return [];
  return Array.from(a.getElementsByTagNameNS(W, "rPr"))
    .flatMap(kids)
    .filter(
      (c) =>
        (c.localName === "u" && !["none", "0"].includes(val(c) ?? "")) ||
        (c.localName === "color" && red(val(c))) ||
        (c.localName === "highlight" && !["none", "white"].includes(val(c) ?? "")),
    );
}
/** Underlined, red or highlighted: how teachers mark the right answer. */
export const isMarked = (a: Element) => atomText(a).trim() !== "" && marksIn(a).length > 0;
export const unmark = (a: Element) => marksIn(a).forEach((m) => m.remove());

const RPR_AFTER_COLOR = [
  "spacing",
  "w",
  "kern",
  "position",
  "sz",
  "szCs",
  "highlight",
  "u",
  "effect",
  "bdr",
  "shd",
  "fitText",
  "vertAlign",
  "rtl",
  "cs",
  "em",
  "lang",
  "eastAsianLayout",
  "specVanish",
  "oMath",
];
/** Underlined and red, in the order Word wants. */
export function markRight(run: Element) {
  const doc = run.ownerDocument;
  let rPr = kid(run, "rPr");
  if (!rPr) {
    rPr = make(doc, "rPr");
    run.prepend(rPr);
  }
  for (const n of ["color", "u"]) kid(rPr, n)?.remove();
  const put = (el: Element, after: string[]) => {
    const next = kids(rPr!).find((c) => after.includes(c.localName));
    if (next) next.before(el);
    else rPr!.appendChild(el);
  };
  put(make(doc, "color", { val: "FF0000" }), RPR_AFTER_COLOR);
  put(make(doc, "u", { val: "single" }), RPR_AFTER_COLOR.slice(RPR_AFTER_COLOR.indexOf("u") + 1));
}

/** Children of pPr that stand before numPr. */
const PPR_FIRST = [
  "pStyle",
  "keepNext",
  "keepLines",
  "pageBreakBefore",
  "framePr",
  "widowControl",
  "numPr",
  "suppressLineNumbers",
  "pBdr",
  "shd",
  "tabs",
  "suppressAutoHyphens",
  "kinsoku",
  "wordWrap",
  "overflowPunct",
  "topLinePunct",
  "autoSpaceDE",
  "autoSpaceDN",
  "bidi",
  "adjustRightInd",
  "snapToGrid",
  "spacing",
  "ind",
];
/** Puts a paragraph property where the schema wants it, in place of one of the same name. */
export function setProperty(p: Element, el: Element) {
  let pPr = kid(p, "pPr");
  if (!pPr) {
    pPr = make(p.ownerDocument, "pPr");
    p.prepend(pPr);
  }
  kid(pPr, el.localName)?.remove();
  const rank = PPR_FIRST.indexOf(el.localName);
  const next = kids(pPr).find((c) => {
    const k = PPR_FIRST.indexOf(c.localName);
    return k < 0 || k > rank;
  });
  if (next) next.before(el);
  else pPr.appendChild(el);
}

/** The paragraphs of an element in reading order, tables opened, text boxes not. */
export function paragraphsIn(el: Element): Element[] {
  if (el.localName === "p") return [el];
  return ["tbl", "tr", "tc", "sdt", "sdtContent", "customXml", "question"].includes(el.localName)
    ? kids(el).flatMap(paragraphsIn)
    : [];
}
