// "Chuyển đổi công thức": every formula of a Word file made an Equation (OMML) or a MathType
// object, everything else in the file left as it is. Runs in the browser; the file goes nowhere.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { mathTypeOleToLatex } from "@/lib/exam/mtef";
import { ommlToLatex } from "@/lib/exam/omml";
import { texToTree, type M } from "./math-tree";
import { mathTypeOle } from "./mtef-write";
import { writeOmml } from "./omml-write";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MATH = "http://schemas.openxmlformats.org/officeDocument/2006/math";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const V = "urn:schemas-microsoft-com:vml";
const O = "urn:schemas-microsoft-com:office:office";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const NS = `xmlns:w="${W}" xmlns:m="${MATH}" xmlns:r="${R}" xmlns:v="${V}" xmlns:o="${O}"`;

export type Target = "equation" | "mathtype";
/** How a formula looks on paper until MathType opens it. */
export interface Picture {
  png: Uint8Array;
  /** points; `down` is how far it goes below the line of writing */
  w: number;
  h: number;
  down: number;
}
export interface Asked {
  tex: string;
  /** letters' size in points */
  pt: number;
  display: boolean;
  color: string | null;
}
export interface Result {
  file: Uint8Array;
  equation: number;
  mathtype: number;
  latex: number;
  /** left as they were */
  failed: number;
}

/** Cyrillic and full-width twins of our letters (from some converters), which no maths font has. */
const TWIN: Record<string, string> = { х: "x", у: "y", а: "a", с: "c", е: "e", о: "o", р: "p" };
export const ownLetters = (tex: string) =>
  tex
    .replace(/[хуасеор]/g, (c) => TWIN[c]!)
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

const kids = (el: Element, name?: string) =>
  Array.from(el.children).filter((c) => !name || c.localName === name);
const kid = (el: Element | undefined | null, name: string) => (el ? kids(el, name)[0] : undefined);
const val = (el: Element | undefined) =>
  el ? (el.getAttributeNS(W, "val") ?? el.getAttribute("w:val") ?? el.getAttribute("val")) : null;
const up = (el: Element | null, name: string): Element | null => {
  for (let e = el; e; e = e.parentElement) if (e.localName === name) return e;
  return null;
};

export async function convertDocx(
  input: Uint8Array,
  to: Target,
  o: {
    latex: boolean;
    /** pictures of the formulas, in order (null: could not be drawn); only for MathType */
    draw: (list: Asked[]) => Promise<(Picture | null)[]>;
    onProgress?: (text: string) => void;
  },
): Promise<Result> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(input);
  } catch {
    throw new Error("File này không phải Word .docx, hoặc đã hỏng");
  }
  if (!files["word/document.xml"]) throw new Error("File này không phải Word .docx");
  const result: Result = { file: input, equation: 0, mathtype: 0, latex: 0, failed: 0 };
  const parser = new DOMParser();
  const read = (path: string) => {
    const data = files[path];
    if (!data) return null;
    const doc = parser.parseFromString(strFromU8(data), "application/xml");
    if (doc.getElementsByTagName("parsererror").length)
      throw new Error("Không đọc được nội dung file Word này");
    return doc;
  };
  const base = defaultSize(read("word/styles.xml"));
  const styles = styleSizes(read("word/styles.xml"));

  interface Job extends Asked {
    path: string;
    tree: M;
    /** puts the new formula in; `made` is the MathType run or the Equation */
    place: (made: Element) => void;
    from: "equation" | "mathtype" | "latex";
    doc: Document;
    rPr: string;
  }
  const jobs: Job[] = [];
  const docs = new Map<string, Document>();
  const rels = new Map<string, Document>();
  const relPath = (path: string) => path.replace(/([^/]+)$/, "_rels/$1.rels");
  const parts = Object.keys(files).filter((p) =>
    /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(p),
  );

  for (const path of parts) {
    const doc = read(path)!;
    const links = read(relPath(path)) ?? newRels(parser);
    docs.set(path, doc);
    rels.set(path, links);
    const look = (at: Element) => {
      const p = up(at, "p");
      const r =
        at.localName === "r"
          ? at
          : (at.getElementsByTagNameNS(MATH, "r")[0] ?? neighbour(at) ?? undefined);
      const rPr = r && kids(r).find((c) => c.localName === "rPr" && c.namespaceURI === W);
      const near = neighbour(at);
      const nearPr = near ? kid(near, "rPr") : undefined;
      const style = val(kid(kid(p, "pPr"), "pStyle"));
      const half =
        Number(val(kid(rPr, "sz")) ?? val(kid(nearPr, "sz"))) || styles.get(style ?? "") || base;
      const color = val(kid(rPr, "color"));
      return {
        pt: Math.min(72, Math.max(6, half / 2)),
        color: color && /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : null,
        rPr:
          (color && /^[0-9a-f]{6}$/i.test(color) ? `<w:color w:val="${color}"/>` : "") +
          `<w:sz w:val="${half}"/><w:szCs w:val="${half}"/>`,
      };
    };
    const add = (
      from: Job["from"],
      read: string | null,
      at: Element,
      display: boolean,
      place: Job["place"],
    ) => {
      try {
        if (!read?.trim()) throw new Error();
        const tex = ownLetters(read);
        const tree = texToTree(tex);
        jobs.push({ from, tex, tree, display, place, path, doc, ...look(at) });
      } catch {
        result.failed++;
      }
    };

    if (to === "mathtype")
      for (const eq of Array.from(doc.getElementsByTagNameNS(MATH, "oMath"))) {
        const para = eq.parentElement?.localName === "oMathPara" ? eq.parentElement : null;
        add("equation", ommlToLatex(eq), eq, !!para, (made) => {
          eq.replaceWith(made);
          if (para) unwrap(para);
        });
      }
    else
      for (const obj of Array.from(doc.getElementsByTagNameNS(W, "object"))) {
        const ole = obj.getElementsByTagNameNS(O, "OLEObject")[0];
        if (!ole || !/^(Equation|MathType)/i.test(ole.getAttribute("ProgID") ?? "")) continue;
        const run = up(obj, "r");
        const id = ole.getAttributeNS(R, "id") ?? ole.getAttribute("r:id") ?? "";
        const bin = files[targetOf(links, id, path)];
        let tex: string | null = null;
        try {
          tex = bin ? mathTypeOleToLatex(bin) : null;
        } catch {
          tex = null;
        }
        if (!run) {
          result.failed++;
          continue;
        }
        add("mathtype", tex, run, false, (made) => {
          // the run may hold words beside the object
          run.before(...split(run, obj), made);
          obj.remove();
          if (!kids(run).some((c) => c.localName !== "rPr")) run.remove();
          dropUnused(doc, links, id, obj);
        });
      }
    if (o.latex)
      for (const p of Array.from(doc.getElementsByTagNameNS(W, "p")))
        for (const f of typedFormulas(p)) add("latex", f.tex, f.at, f.display, f.place);
  }

  const drawn = to === "mathtype" ? await o.draw(jobs) : [];
  const types = read("[Content_Types].xml")!;
  let shape = 5000;
  let serial = 1_700_000_000;
  for (const [n, j] of jobs.entries()) {
    try {
      if (to === "equation") {
        j.place(fragment(parser, j.doc, writeOmml(j.tree, j.rPr)));
      } else {
        const pic = drawn[n];
        if (!pic) throw new Error();
        const no = fresh(files, "word/embeddings/oleObject", ".bin");
        const image = fresh(files, "word/media/mathtype", ".png");
        const ole = mathTypeOle(j.tree, j.pt);
        files[`word/embeddings/oleObject${no}.bin`] = ole;
        files[`word/media/mathtype${image}.png`] = pic.png;
        const links = rels.get(j.path)!;
        const a = addRel(links, "image", `media/mathtype${image}.png`);
        const b = addRel(links, "oleObject", `embeddings/oleObject${no}.bin`);
        const id = `_x0000_i${shape++}`;
        const [w, h] = [pic.w, pic.h].map((v) => Math.round(v * 100) / 100) as [number, number];
        const low = Math.round(pic.down * 2);
        j.place(
          fragment(
            parser,
            j.doc,
            `<w:r><w:rPr>${low ? `<w:position w:val="${-low}"/>` : ""}${j.rPr}</w:rPr>` +
              `<w:object w:dxaOrig="${Math.round(w * 20)}" w:dyaOrig="${Math.round(h * 20)}">` +
              `<v:shape id="${id}" type="#_x0000_t75" style="width:${w}pt;height:${h}pt" o:ole=""><v:imagedata r:id="${a}" o:title=""/></v:shape>` +
              `<o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="${id}" DrawAspect="Content" ObjectID="_${serial++}" r:id="${b}"/>` +
              `</w:object></w:r>`,
          ),
        );
      }
      result[j.from]++;
    } catch {
      result.failed++;
    }
    if (n % 50 === 49) {
      o.onProgress?.(`Đang ghi công thức ${n + 1}/${jobs.length}…`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  if (!result.equation && !result.mathtype && !result.latex) return result;

  if (to === "mathtype") {
    contentType(types, "bin", "application/vnd.openxmlformats-officedocument.oleObject");
    contentType(types, "png", "image/png");
    files["[Content_Types].xml"] = write(types);
    for (const [path, doc] of docs) if (jobs.some((j) => j.path === path)) shapeType(parser, doc);
  }
  for (const [path, doc] of docs) {
    if (!jobs.some((j) => j.path === path)) continue;
    files[path] = write(doc);
    files[relPath(path)] = write(rels.get(path)!);
  }
  // objects and pictures nothing points to any more
  if (to === "equation") {
    const used = new Set<string>();
    for (const p of Object.keys(files).filter((x) => x.endsWith(".rels"))) {
      const own = p.replace("_rels/", "").replace(/\.rels$/, "");
      for (const l of Array.from(read(p)!.getElementsByTagName("Relationship")))
        used.add(targetPath(own, l.getAttribute("Target") ?? ""));
    }
    for (const p of Object.keys(files))
      if (
        /^word\/(embeddings\/oleObject|media\/)[^/]*\.(bin|wmf|emf|png)$/i.test(p) &&
        !used.has(p)
      )
        delete files[p];
  }
  const out: Zippable = {};
  // Word wants the list of types first
  for (const p of ["[Content_Types].xml", ...Object.keys(files)])
    if (files[p] && !(p in out))
      out[p] = [files[p], { level: /\.(png|jpe?g|gif)$/i.test(p) ? 0 : 6 }];
  result.file = zipSync(out);
  return result;
}

// ---------- pieces of a Word file ----------

const write = (doc: Document) => {
  const s = new XMLSerializer().serializeToString(doc);
  return strToU8(
    s.startsWith("<?xml") ? s : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${s}`,
  );
};
const newRels = (p: DOMParser) =>
  p.parseFromString(`<Relationships xmlns="${REL}"/>`, "application/xml");
function fragment(p: DOMParser, doc: Document, xml: string): Element {
  const box = p.parseFromString(`<x ${NS}>${xml}</x>`, "application/xml").documentElement;
  return doc.importNode(box.firstElementChild!, true);
}
function targetPath(own: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const out = own.split("/").slice(0, -1);
  for (const x of target.split("/")) {
    if (x === "..") out.pop();
    else if (x && x !== ".") out.push(x);
  }
  return out.join("/");
}
const relOf = (links: Document, id: string) =>
  Array.from(links.getElementsByTagName("Relationship")).find((l) => l.getAttribute("Id") === id);
const targetOf = (links: Document, id: string, own: string) =>
  targetPath(own, relOf(links, id)?.getAttribute("Target") ?? "");
function addRel(links: Document, type: string, target: string): string {
  const had = new Set(
    Array.from(links.getElementsByTagName("Relationship")).map((l) => l.getAttribute("Id")),
  );
  let n = had.size + 1;
  while (had.has(`rIdMt${n}`)) n++;
  const l = links.createElementNS(REL, "Relationship");
  l.setAttribute("Id", `rIdMt${n}`);
  l.setAttribute("Type", `${R}/${type}`);
  l.setAttribute("Target", target);
  links.documentElement.appendChild(l);
  return `rIdMt${n}`;
}
function fresh(files: Record<string, Uint8Array>, before: string, after: string): number {
  let n = counters.get(files)?.[before] ?? 1;
  while (files[`${before}${n}${after}`]) n++;
  counters.set(files, { ...counters.get(files), [before]: n + 1 });
  return n;
}
const counters = new WeakMap<object, Record<string, number>>();

function contentType(types: Document, ext: string, type: string) {
  const list = Array.from(types.getElementsByTagName("Default"));
  if (list.some((d) => d.getAttribute("Extension")?.toLowerCase() === ext)) return;
  const root = types.documentElement;
  const d = types.createElementNS(root.namespaceURI, "Default");
  d.setAttribute("Extension", ext);
  d.setAttribute("ContentType", type);
  root.insertBefore(d, root.firstChild);
}
/** The picture frame every object refers to; Word writes it once, in the first object. */
function shapeType(p: DOMParser, doc: Document) {
  const had = Array.from(doc.getElementsByTagNameNS(V, "shapetype")).some(
    (s) => s.getAttribute("id") === "_x0000_t75",
  );
  const first = doc.getElementsByTagNameNS(W, "object")[0];
  if (had || !first) return;
  first.insertBefore(
    fragment(
      p,
      doc,
      `<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>`,
    ),
    first.firstChild,
  );
}

function defaultSize(styles: Document | null): number {
  const d = styles?.getElementsByTagNameNS(W, "docDefaults")[0];
  const sz = d?.getElementsByTagNameNS(W, "sz")[0];
  const normal = Array.from(styles?.getElementsByTagNameNS(W, "style") ?? []).find(
    (s) => (s.getAttributeNS(W, "default") ?? s.getAttribute("w:default")) === "1",
  );
  return Number(val(kid(kid(normal, "rPr"), "sz")) ?? val(sz)) || 20;
}
function styleSizes(styles: Document | null): Map<string, number> {
  const all = new Map(
    Array.from(styles?.getElementsByTagNameNS(W, "style") ?? []).map((s) => [
      s.getAttributeNS(W, "styleId") ?? s.getAttribute("w:styleId") ?? "",
      s,
    ]),
  );
  const out = new Map<string, number>();
  for (const id of all.keys()) {
    let s = all.get(id);
    for (let guard = 0; s && guard < 12; guard++) {
      const sz = Number(val(kid(kid(s, "rPr"), "sz")));
      if (sz) {
        out.set(id, sz);
        break;
      }
      s = all.get(val(kid(s, "basedOn")) ?? "");
    }
  }
  return out;
}
/** The nearest run of words in the paragraph, for its size. */
function neighbour(at: Element): Element | null {
  const words = (e: Element | null) =>
    !!e && e.localName === "r" && e.namespaceURI === W && !!kid(e, "t");
  for (let e = at.previousElementSibling; e; e = e.previousElementSibling) if (words(e)) return e;
  for (let e = at.nextElementSibling; e; e = e.nextElementSibling) if (words(e)) return e;
  return null;
}
/** A formula on a line of its own: MathType has no such thing, the paragraph is centred. */
function unwrap(para: Element) {
  if (kids(para, "oMath").length) return;
  const p = up(para, "p");
  const jc = kid(kid(para, "oMathParaPr"), "jc");
  const how = jc ? (jc.getAttributeNS(MATH, "val") ?? jc.getAttribute("m:val")) : "centerGroup";
  for (const c of kids(para)) if (c.localName !== "oMathParaPr") para.before(c);
  const alone =
    p && kids(p).every((c) => c === para || c.localName === "pPr" || c.localName === "r");
  const words =
    p && Array.from(p.getElementsByTagNameNS(W, "t")).some((t) => t.textContent?.trim());
  para.remove();
  if (!p || !alone || words) return;
  const doc = p.ownerDocument;
  let pPr = kid(p, "pPr");
  if (!pPr) {
    pPr = doc.createElementNS(W, "w:pPr");
    p.insertBefore(pPr, p.firstChild);
  }
  const at = kid(pPr, "jc") ?? doc.createElementNS(W, "w:jc");
  at.setAttributeNS(W, "w:val", how === "left" ? "left" : how === "right" ? "right" : "center");
  if (!at.parentNode) {
    // its place in the order Word demands
    const after = [
      "textDirection",
      "textAlignment",
      "textboxTightWrap",
      "outlineLvl",
      "divId",
      "cnfStyle",
      "rPr",
      "sectPr",
      "pPrChange",
    ];
    pPr.insertBefore(at, kids(pPr).find((c) => after.includes(c.localName)) ?? null);
  }
}
/** What stands in a run before the object, as a run of its own. */
function split(run: Element, obj: Element): Element[] {
  const before: Element[] = [];
  for (const c of kids(run)) {
    if (c === obj || c.contains(obj)) break;
    if (c.localName !== "rPr") before.push(c);
  }
  if (!before.length) return [];
  const copy = run.cloneNode(false) as Element;
  const rPr = kid(run, "rPr");
  if (rPr) copy.appendChild(rPr.cloneNode(true));
  copy.append(...before);
  return [copy];
}
/** Links of a removed object, unless something else still uses them. */
function dropUnused(doc: Document, links: Document, id: string, obj: Element) {
  const image = obj.getElementsByTagNameNS(V, "imagedata")[0];
  const pic = image?.getAttributeNS(R, "id") ?? image?.getAttribute("r:id");
  for (const x of [id, pic]) {
    if (!x) continue;
    const used = Array.from(doc.getElementsByTagName("*")).some((e) =>
      Array.from(e.attributes).some((a) => a.namespaceURI === R && a.value === x),
    );
    if (!used) relOf(links, x)?.remove();
  }
}

interface Typed {
  tex: string;
  at: Element;
  display: boolean;
  place: (made: Element) => void;
}
/** `$…$`, `$$…$$`, `\(…\)`, `\[…\]` typed as words, possibly over several runs. */
function typedFormulas(p: Element): Typed[] {
  const groups: Element[][] = [[]];
  for (const c of Array.from(p.getElementsByTagNameNS(W, "r"))) {
    if (up(c.parentElement, "p") !== p) continue;
    const plain = kids(c).every((x) => x.localName === "rPr" || x.localName === "t");
    const last = groups[groups.length - 1]!;
    const joined = !last.length || last[last.length - 1]!.nextElementSibling === c;
    if (!plain) groups.push([]);
    else if (joined) last.push(c);
    else groups.push([c]);
  }
  const out: Typed[] = [];
  for (const runs of groups) {
    const text = runs
      .map((r) =>
        kids(r, "t")
          .map((t) => t.textContent)
          .join(""),
      )
      .join("");
    if (!/\$|\\[([]/.test(text)) continue;
    const found = [
      ...text.matchAll(/\$\$([^$]+)\$\$|\$([^$\n]+)\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g),
    ].filter((m) => {
      // "giá 5$ và 7$": money, not a formula
      const s = m[2];
      return s === undefined || (!/^\s|\s$/.test(s) && !/^\d[\d.,]*$/.test(s) && looksLikeMath(s));
    });
    if (!found.length) continue;
    // every run cut at the ends of the formulas, so each formula has runs of its own
    const cuts = found.flatMap((m) => [m.index, m.index + m[0].length]);
    const pieces = cutRuns(runs, cuts);
    for (const m of found) {
      const own = pieces.filter((x) => x.from >= m.index && x.to <= m.index + m[0].length);
      const first = own[0];
      if (!first) continue;
      out.push({
        tex: m[1] ?? m[2] ?? m[3] ?? m[4] ?? "",
        at: first.run,
        display: m[1] !== undefined || m[4] !== undefined,
        place: (made) => {
          first.run.before(made);
          own.forEach((x) => x.run.remove());
        },
      });
    }
  }
  return out;
}
const looksLikeMath = (s: string) => /[\\^_=+<>|(){}/*-]|^[A-Za-z]'*$|^[A-Z]{2,4}$|\d[a-z]/.test(s);
function cutRuns(runs: Element[], cuts: number[]): { run: Element; from: number; to: number }[] {
  const out: { run: Element; from: number; to: number }[] = [];
  let at = 0;
  for (const r of runs) {
    const text = kids(r, "t")
      .map((t) => t.textContent)
      .join("");
    const inner = [...new Set(cuts)]
      .filter((c) => c > at && c < at + text.length)
      .sort((a, b) => a - b);
    const ends = [...inner, at + text.length];
    let from = at;
    for (const [i, to] of ends.entries()) {
      const run = i === ends.length - 1 ? r : (r.cloneNode(false) as Element);
      if (run !== r) {
        const rPr = kid(r, "rPr");
        if (rPr) run.appendChild(rPr.cloneNode(true));
        r.before(run);
      } else kids(r, "t").forEach((t) => t.remove());
      const t = r.ownerDocument.createElementNS(W, "w:t");
      t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
      t.textContent = text.slice(from - at, to - at);
      run.appendChild(t);
      out.push({ run, from, to });
      from = to;
    }
    at += text.length;
  }
  return out;
}
