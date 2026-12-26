// Reading an exam in Word so that it can be mixed: where each question begins and ends, its
// options, its right answer and its solution. Everything stays the file's own XML, so formulas
// (Equation or MathType), pictures and tables come out exactly as they went in.
import { strFromU8, unzipSync } from "fflate";
import { Numbering } from "@/lib/exam/docx-reader";
import { mathTypeOleToLatex } from "@/lib/exam/mtef";
import { ommlToLatex } from "@/lib/exam/omml";
import {
  atomsOf,
  atomText,
  cut,
  flatten,
  isMarked,
  kid,
  kids,
  make,
  MATH,
  paragraphsIn,
  PIC,
  R,
  range,
  setProperty,
  textOf,
  textRun,
  unmark,
  val,
  W,
} from "./xml";

export type Kind = "mcq" | "tf" | "short" | "essay";
export const KIND_NAME: Record<Kind, string> = {
  mcq: "Trắc nghiệm",
  tf: "Đúng/sai",
  short: "Trả lời ngắn",
  essay: "Tự luận",
};

export interface Question {
  id: number;
  kind: Kind;
  /** its number in the file */
  number: number;
  /** <question> holding its blocks: number, letters and options are marked by the attribute "mix" */
  box: Element;
  solution: Element | null;
  /** what goes in the place of each option */
  options: { inline: Element[]; more: Element[]; text: string }[];
  /** mcq: index; tf: one value for each statement; short: the answer as text */
  correct: number | null;
  truths: (boolean | null)[] | null;
  answer: string;
  text: string;
  /** options cannot change places, and why */
  locked: string;
  issues: string[];
}
/** Moves as one piece: a question, or several that share a text. */
export interface Unit {
  lead: Element | null;
  questions: Question[];
}
export interface Part {
  heading: Element[];
  title: string;
  kind: Kind | null;
  units: Unit[];
}
export interface Paper {
  files: Record<string, Uint8Array>;
  xml: Document;
  head: Element[];
  parts: Part[];
  tail: Element[];
  sectPr: Element | null;
  issues: string[];
}
export const questionsOf = (p: Paper) =>
  p.parts.flatMap((x) => x.units.flatMap((u) => u.questions));

const S = "[ \\t\\u00a0]*";
const START = new RegExp(
  `^${S}(?:(?:Câu|Question)${S}(\\d{1,3})(?!\\d)|Bài${S}(\\d{1,3})(?=${S}[.:(]))${S}(?:[(\\[]([^)\\]]{1,25})[)\\]])?${S}[.:)]?${S}`,
  "i",
);
const PART = /^\s*PH[ẦA]N\s+(IV|III|II|I|V|\d|[A-D])\b/i;
const NAMED =
  /^\s*(?:(?:[A-D]|[IVX]+|\d)\s*[.\-–—:)/]\s*)?(?:PH[ẦA]N\s+)?(?:(?:dạng|câu hỏi|câu|bài tập)\s+)?(trắc\s+nghiệm|đúng\s*\/?\s*sai|trả\s+lời\s+ngắn|tự\s+luận)/i;
const LEAD =
  /(?:câu|bài|question)s?(?:\s+hỏi)?\s*(?:từ\s+)?(?:câu\s+)?(\d{1,3})\s*(?:đến|tới|và|,|-|–|to|and)\s*(?:câu\s+)?(\d{1,3})/i;
const LEAD_WORD = /(?:dùng|sử dụng|dựa|trả lời|dữ kiện|đọc|cho các|chung|questions?)/i;
const END = /^[\s\-–—_=*.]*H[ẾE]T[\s\-–—_=*.]*$/i;
const SOLVE =
  /^\s*(?:Lời giải(?: chi tiết)?|Hướng dẫn giải(?: chi tiết)?|(?:Hướng dẫn|HD giải|HDG|HD|Giải)(?=\s*(?:[:.]|$)))\s*[:.]?\s*/i;
const ANSWER = /^\s*(?:Đáp án|ĐA|Đ\/A|Đáp số|Trả lời|Kết quả)(?:\s+đúng)?\s*(?:là)?\s*[:.]?\s*/i;
const CHOOSE = /^\s*Chọn\s*[:.]?\s*([A-D])(?![\p{L}\d])[\s.]*$/iu;
const BLANK = /^[\s.…_\-–—:]*$/;
const SOLUTIONS =
  /^\s*(?:PH[ẦA]N\s+)?(?:BẢNG ĐÁP ÁN|ĐÁP ÁN(?: VÀ (?:HƯỚNG DẪN GIẢI|HƯỚNG DẪN CHẤM|LỜI GIẢI|THANG ĐIỂM))?|HƯỚNG DẪN (?:GIẢI|CHẤM)|LỜI GIẢI)(?: CHI TIẾT)?\s*[:.]?\s*$/;
const LEVEL = /^\s*(?:nb|th|vd|vdc|nhận biết|thông hiểu|vận dụng(?: cao)?)\s*$/i;
const FIXED =
  /(?:cả|tất cả|không có|không|hai|ba)\s[^.]{0,40}(?:(?:ở |bên |nêu )?trên\b|[A-D]\s*(?:,|và|hoặc)\s*[A-D](?![\p{L}])|(?:phương án|đáp án)\s+[A-D](?![\p{L}])|đều (?:đúng|sai))/iu;
const REFERS = /(?<!\p{L})(?:ý|câu|mệnh đề|khẳng định)\s+[a-d](?:\)|\s|,|\.|$)/iu;

function headingOf(text: string): { kind: Kind | null } | null {
  const t = text.trim();
  const part = PART.exec(t);
  if (!part && !(NAMED.test(t) && t.length <= 160)) return null;
  if (/đúng\s*(?:\/|hoặc|,)?\s*sai/i.test(t)) return { kind: "tf" };
  if (/trả\s+lời\s+ngắn|điền/i.test(t)) return { kind: "short" };
  if (/tự\s+luận/i.test(t)) return { kind: "essay" };
  if (/trắc\s+nghiệm|lựa\s+chọn|phương\s+án/i.test(t)) return { kind: "mcq" };
  const n = part?.[1]?.toUpperCase();
  return {
    kind:
      n === "I" || n === "1"
        ? "mcq"
        : n === "II" || n === "2"
          ? "tf"
          : n === "III" || n === "3"
            ? "short"
            : n === "IV" || n === "4"
              ? "essay"
              : null,
  };
}

// ---------- what a teacher reads on the screen ----------
type Media = { rels: Map<string, string>; files: Record<string, Uint8Array> };
function atomPreview(a: Element, m: Media): string {
  const t = atomText(a);
  if (t === PIC) return " [hình] ";
  if (t !== MATH) return t;
  if (a.localName !== "r") {
    try {
      const tex = ommlToLatex(a);
      return tex ? `$${tex}$` : "";
    } catch {
      return " [công thức] ";
    }
  }
  const ole = a.getElementsByTagNameNS("*", "OLEObject")[0];
  const bytes = m.files[m.rels.get(ole?.getAttributeNS(R, "id") ?? "") ?? ""];
  let tex: string | null = null;
  try {
    tex = bytes ? mathTypeOleToLatex(bytes) : null;
  } catch {
    /* shown as a word */
  }
  return tex ? `$${tex}$` : " [công thức] ";
}
const preview = (els: Element[], m: Media): string =>
  els
    .map((e) =>
      e.localName === "p"
        ? atomsOf(e)
            .map((a) => atomPreview(a, m))
            .join("")
        : paragraphsIn(e)
            .map((p) => preview([p], m))
            .filter(Boolean)
            .join(" | "),
    )
    .join("\n")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();
const inlinePreview = (atoms: Element[], m: Media) =>
  atoms
    .map((a) => atomPreview(a, m))
    .join("")
    .replace(/[ \t\u00a0]+/g, " ")
    .trim();

export function relsOf(files: Record<string, Uint8Array>, part = "document.xml") {
  const out = new Map<string, string>();
  const f = files[`word/_rels/${part}.rels`];
  if (!f) return out;
  const doc = new DOMParser().parseFromString(strFromU8(f), "application/xml");
  for (const r of Array.from(doc.getElementsByTagName("Relationship"))) {
    const target = r.getAttribute("Target") ?? "";
    out.set(
      r.getAttribute("Id") ?? "",
      target.startsWith("/") ? target.slice(1) : `word/${target}`.replace(/[^/]+\/\.\.\//g, ""),
    );
  }
  return out;
}

// ---------- numbers and letters Word writes by itself ----------
/** Turns automatic "Câu 1.", "A.", "a)" into text: mixed questions must not be counted again. */
function writeLabels(files: Record<string, Uint8Array>, paragraphs: Element[]) {
  const parse = (name: string) =>
    files[name]
      ? new DOMParser().parseFromString(strFromU8(files[name]!), "application/xml")
      : null;
  const xml = parse("word/numbering.xml");
  if (!xml) return;
  const numbering = new Numbering(xml);
  const all = (n: string) => Array.from(xml.getElementsByTagNameNS(W, n));
  const lists = new Map(all("abstractNum").map((a) => [val(a, "abstractNumId"), a]));
  const nums = new Map(all("num").map((n) => [val(n, "numId"), val(kid(n, "abstractNumId"))]));
  const levelOf = (id: string, l: number) =>
    kids(lists.get(nums.get(id) ?? null) ?? xml.createElement("x")).find(
      (c) => c.localName === "lvl" && Number(val(c, "ilvl")) === l,
    );
  const styles = parse("word/styles.xml");
  const byStyle = new Map(
    Array.from(styles?.getElementsByTagNameNS(W, "style") ?? []).map((s) => [val(s, "styleId"), s]),
  );
  const ofStyle = (id: string | null, depth = 0): Element | undefined => {
    const s = id ? byStyle.get(id) : undefined;
    if (!s || depth > 8) return undefined;
    return kid(kid(s, "pPr"), "numPr") ?? ofStyle(val(kid(s, "basedOn")), depth + 1);
  };
  for (const p of paragraphs) {
    const pPr = kid(p, "pPr");
    const numPr = kid(pPr, "numPr") ?? ofStyle(val(kid(pPr, "pStyle")));
    const id = val(kid(numPr, "numId"));
    if (!id || id === "0") continue;
    const level = Number(val(kid(numPr, "ilvl"))) || 0;
    const label = numbering.label(id, level);
    if (!label) continue;
    const doc = p.ownerDocument;
    const lvl = levelOf(id, level);
    const look = make(doc, "rPr");
    const own = [...kids(kid(lvl, "rPr") ?? look), ...kids(kid(pPr, "rPr") ?? look)];
    for (const x of own)
      if (!kid(look, x.localName) && !["ins", "del", "rPrChange"].includes(x.localName))
        look.appendChild(doc.importNode(x, true));
    const off = make(doc, "numPr");
    off.append(make(doc, "ilvl", { val: "0" }), make(doc, "numId", { val: "0" }));
    setProperty(p, off);
    const ind = kid(kid(lvl, "pPr"), "ind");
    if (ind && !kid(kid(p, "pPr"), "ind")) setProperty(p, doc.importNode(ind, true) as Element);
    const suffix = val(kid(lvl, "suff"));
    const first = atomsOf(p)[0];
    const runs = [
      textRun(doc, label, look),
      ...(suffix === "nothing" ? [] : [textRun(doc, suffix === "space" ? " " : "\t", look)]),
    ];
    if (first) first.before(...runs);
    else p.append(...runs);
  }
}

/** "Câu 2" after a line break inside a paragraph begins a paragraph of its own. */
function split(p: Element): Element[] {
  const text = textOf(p);
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) {
    const rest = text.slice(at + 1);
    if (!START.test(rest) && !headingOf(rest.split("\n")[0]!)) continue;
    const next = make(p.ownerDocument, "p");
    const pPr = kid(p, "pPr");
    if (pPr) next.appendChild(pPr.cloneNode(true));
    const moved = range(p, at + 1, text.length);
    range(p, at, at + 1).forEach((a) => a.remove());
    next.append(...moved);
    return [p, ...split(next)];
  }
  return [p];
}

// ---------- one question ----------
interface Marker {
  p: Element;
  letter: number;
  from: number;
  star: boolean;
  next: { p: Element; at: number } | null;
}
/** The four letters in order: the ones at the start of a line or after a tab are believed first. */
function markers(paras: Element[], letters: string, close: string): Marker[] | null {
  const texts = paras.map(textOf);
  const all = texts.join("\n");
  const re = new RegExp(`(\\*?)([${letters}])${S}[${close}]`, "g");
  const found: { at: number; end: number; k: number; star: boolean; strong: boolean }[] = [];
  for (let m = re.exec(all); m; m = re.exec(all)) {
    const before = all.slice(0, m.index);
    const strong = /(?:^|[\n\t]|[ \u00a0]{2,}|\ue011[ \u00a0]*)$/.test(before);
    const loose = /[\s\ue010\ue011;(]$/.test(before);
    const after = all[m.index + m[0].length] ?? " ";
    if (strong || (loose && /[\s$\\(\ue010\ue011]/.test(after)))
      found.push({
        at: m.index,
        end: m.index + m[0].length,
        k: letters.indexOf(m[2]!),
        star: !!m[1],
        strong,
      });
  }
  const forward = (list: typeof found, first: (typeof found)[number]) => {
    const chain = [first];
    for (let k = 1; k < 4; k++) {
      const n = list.find((f) => f.k === k && f.at > chain[k - 1]!.at);
      if (!n) return null;
      chain.push(n);
    }
    return chain;
  };
  const strong = found.filter((f) => f.strong);
  const starts = (l: typeof found) => l.filter((f) => f.k === 0).reverse();
  const chain =
    starts(strong)
      .map((a) => forward(strong, a))
      .find(Boolean) ??
    [...starts(strong), ...starts(found)].map((a) => forward(found, a)).find(Boolean);
  if (!chain) return null;
  const where = (at: number) => {
    let i = 0;
    while (at > texts[i]!.length) at -= texts[i++]!.length + 1;
    return { p: paras[i]!, at };
  };
  return chain.map((c, i) => {
    const w = where(c.at + (c.star ? 1 : 0));
    const next = chain[i + 1];
    return {
      p: w.p,
      letter: w.at,
      from: w.at + (c.end - c.at) - (c.star ? 1 : 0),
      star: c.star,
      next: next ? where(next.at) : null,
    };
  });
}

/** Marks a character so that the writer can change it. */
function tag(p: Element, at: number, length: number, name: string, value?: string | number) {
  const run = range(p, at, at + length)[0];
  if (!run) return null;
  run.setAttribute("mix", name);
  if (value !== undefined) run.setAttribute("k", `${value}`);
  return run;
}

function readTruths(hint: string): (boolean | null)[] | null {
  const pairs = [...hint.matchAll(/([a-d])\s*[).:-]?\s*(Đúng|Sai|Đ|S)(?![\p{L}])/giu)];
  if (pairs.length === 4) {
    const out: (boolean | null)[] = [null, null, null, null];
    for (const m of pairs) out["abcd".indexOf(m[1]!.toLowerCase())] = /^đ/i.test(m[2]!);
    return out;
  }
  const letters = hint.match(/(?<!\p{L})(?:Đúng|Sai|[ĐS])(?!\p{L})|[ĐS](?=[ĐS]*(?!\p{L}))/giu);
  return letters?.length === 4 ? letters.map((l) => /^đ/i.test(l)) : null;
}

/** "Chọn C", "phương án B sai": letters in a solution that must follow the options. */
function tagReferences(box: Element, kind: Kind) {
  for (const p of paragraphsIn(box)) {
    const text = textOf(p);
    const hits: { at: number; k: number }[] = [];
    const re =
      kind === "mcq"
        ? /(?:chọn|đáp án|phương án|đáp số)\s*(?:đúng\s*)?(?:là\s*)?[:.]?\s*([A-D])(?![\p{L}\d])/giu
        : /(?:^|\n)\s*(?:ý\s+)?([a-d])(?=\s*[).:])/g;
    for (const m of text.matchAll(re)) {
      const at = m.index + m[0].length - 1;
      hits.push({ at, k: "ABCDabcd".indexOf(m[1]!) % 4 });
    }
    hits.reverse().forEach((h) => tag(p, h.at, 1, "ref", h.k));
  }
}

function readQuestion(els: Element[], id: number, hint: Kind | null, media: Media): Question {
  const doc = els[0]!.ownerDocument;
  const issues: string[] = [];
  const box = doc.createElementNS(W, "question");
  const first = els[0]!;
  const lead = START.exec(textOf(first))!;
  const number = Number(lead[1] ?? lead[2]);

  // solution and answer lines come out first
  let body = els;
  let solution: Element | null = null;
  const from = els.findIndex(
    (e, i) =>
      i > 0 &&
      e.localName === "p" &&
      SOLVE.test(textOf(e)) &&
      !BLANK.test(
        els
          .slice(i)
          .flatMap((x) => paragraphsIn(x).map(textOf))
          .join("")
          .replace(SOLVE, ""),
      ),
  );
  if (from > 0) {
    body = els.slice(0, from);
    solution = doc.createElementNS(W, "question");
    solution.append(...els.slice(from));
  }
  let told = "";
  for (const e of body.slice(1)) {
    if (e.localName !== "p") continue;
    const t = textOf(e);
    const m = ANSWER.exec(t);
    const rest = m ? inlinePreview(atomsOf(e), media).replace(ANSWER, "") : "";
    if (m && !BLANK.test(rest)) told = rest;
    else if (CHOOSE.test(t)) told = CHOOSE.exec(t)![1]!;
    else continue;
    body = body.filter((x) => x !== e);
  }
  box.append(...body);
  for (const p of paragraphsIn(box)) {
    const s = kid(kid(p, "pPr"), "sectPr");
    if (s) {
      s.remove();
      issues.push("Có ngắt phần (section) giữa câu, đã bỏ để đảo được chỗ");
    }
    kid(kid(p, "pPr"), "pageBreakBefore")?.remove();
  }

  if (lead[3] && LEVEL.test(lead[3])) {
    const at = lead[0].indexOf(lead[3]) - 1;
    range(first, at, at + lead[3].length + 2).forEach((a) => a.remove());
  }
  const at = lead[0].indexOf(lead[1] ?? lead[2]!);
  tag(first, at, `${lead[1] ?? lead[2]}`.length, "num");

  const paras = paragraphsIn(box);
  const found =
    hint === "essay" || hint === "short"
      ? null
      : hint === "tf"
        ? markers(paras, "abcd", ").")
        : markers(paras, "ABCD", ".):");
  let marks = found;
  let kind: Kind = hint === "essay" ? "essay" : "short";
  if (found) kind = hint === "tf" ? "tf" : "mcq";
  else if (hint !== "essay" && hint !== "short") {
    marks = hint === "tf" ? markers(paras, "ABCD", ".):") : markers(paras, "abcd", ")");
    if (marks) kind = hint === "tf" ? "mcq" : "tf";
  }
  const options: Question["options"] = [];
  let correct: number | null = null;
  let truths: Question["truths"] = null;
  let answer = "";
  let locked = "";

  if (marks) {
    const byLetter: boolean[] = [];
    const letters: Element[] = [];
    /** the dot or bracket after each letter: often underlined with it */
    const dots: Element[][] = [];
    // from the last to the first, so that places in a shared line stay right
    for (let i = 3; i >= 0; i--) {
      const m = marks[i]!;
      const text = textOf(m.p);
      let end = m.next?.p === m.p ? m.next.at : text.length;
      while (end > m.from && /\s/.test(text[end - 1]!)) end--;
      let start = m.from;
      while (start < end && /[ \u00a0\t]/.test(text[start]!)) start++;
      const inline = range(m.p, start, end);
      const slot = make(doc, "r");
      slot.setAttribute("mix", "slot");
      slot.setAttribute("k", `${i}`);
      if (inline.length) inline[0]!.before(slot);
      else {
        const next = cut(m.p, start);
        if (next) next.before(slot);
        else m.p.append(slot);
      }
      inline.forEach((a) => a.remove());
      const letter = tag(m.p, m.letter, 1, "letter", i)!;
      if (m.star) range(m.p, m.letter - 1, m.letter).forEach((a) => a.remove());
      const between = atomsOf(m.p);
      dots[i] = between.slice(between.indexOf(letter) + 1, between.indexOf(slot));
      byLetter[i] = m.star || [letter, ...dots[i]!].some(isMarked);
      letters[i] = letter;
      options[i] = { inline, more: [], text: "" };
    }
    // one letter in a colour of its own is the key too
    const look = (l: Element) =>
      ["color", "b", "shd"]
        .map((n) => {
          const e = kid(kid(l, "rPr"), n);
          return e ? `${val(e)}${val(e, "fill")}` : "";
        })
        .join();
    const odd = letters.filter((l) => letters.filter((x) => look(x) === look(l)).length === 1);
    if (!byLetter.some(Boolean) && odd.length === 1 && new Set(letters.map(look)).size === 2) {
      const i = letters.indexOf(odd[0]!);
      byLetter[i] = true;
      issues.push(`Chữ ${"ABCD"[i]} có màu hoặc nét đậm khác các chữ còn lại, đã coi là đáp án`);
    }
    // blocks below a letter, up to the next one, belong to it
    marks.forEach((m, i) => {
      if (m.next?.p === m.p) return;
      const last = i === 3;
      if (last && !options.slice(0, 3).some((o) => o.more.length) && m.p.parentNode === box) return;
      const more: Element[] = [];
      for (let e = m.p.nextElementSibling; e; e = e.nextElementSibling) {
        if (m.next && paragraphsIn(e).includes(m.next.p)) break;
        more.push(e);
      }
      while (more.length && more.at(-1)!.localName === "p" && !textOf(more.at(-1)!).trim())
        more.pop();
      more.forEach((e) => e.remove());
      options[i]!.more = more;
      const slot = make(doc, "p");
      slot.setAttribute("mix", "more");
      slot.setAttribute("k", `${i}`);
      if (more.length) m.p.after(slot);
    });
    // pictures in one row of a table and their letters in the next, or in the cell beside
    if (options.every((o) => !o.inline.length && !o.more.length)) {
      const cells = marks.map((m): Element => m.p.parentElement!);
      const letterCells = new Set<Element>(cells);
      const at = (tc: Element, row: number, col: number) => {
        const tr = tc.parentElement;
        const rows = tr?.parentElement
          ? kids(tr.parentElement).filter((r) => r.localName === "tr")
          : [];
        const own = (r: Element | undefined) =>
          r ? kids(r).filter((c) => c.localName === "tc") : [];
        const i = own(tr ?? undefined).indexOf(tc);
        return i < 0 ? undefined : own(rows[rows.indexOf(tr!) + row])[i + col];
      };
      for (const [row, col] of [
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        const near = cells.map((c) => (c.localName === "tc" ? at(c, row, col) : undefined));
        if (
          new Set(near).size < 4 ||
          !near.every((c) => c && !letterCells.has(c) && preview(kids(c), media))
        )
          continue;
        near.forEach((c, i) => {
          options[i]!.more = kids(c!).filter((e) => e.localName !== "tcPr");
          options[i]!.more.forEach((e) => e.remove());
          const slot = make(doc, "p");
          slot.setAttribute("mix", "more");
          slot.setAttribute("k", `${i}`);
          c!.append(slot);
        });
        break;
      }
    }
    // every place needs somewhere to put what stands below another letter
    if (options.some((o) => o.more.length)) {
      const shared = marks.some((m) => m.next?.p === m.p);
      if (shared) locked = "các phương án xếp không đều hàng";
      else
        marks.forEach((m, i) => {
          if (options[i]!.more.length) return;
          const slot = make(doc, "p");
          slot.setAttribute("mix", "more");
          slot.setAttribute("k", `${i}`);
          m.p.after(slot);
        });
    }

    // a verdict typed after every statement is the key
    if (kind === "tf") {
      const verdict = /(?:[\s.,;:–-]+|\s*[([])(Đúng|Sai|ĐÚNG|SAI)\s*[)\]]?\s*\.?\s*$/u;
      const said = options.map((o) => verdict.exec(o.inline.map(atomText).join("")));
      if (said.every(Boolean)) {
        truths = said.map((v) => /^đ/i.test(v![1]!));
        options.forEach((o, i) => {
          const p = make(doc, "p");
          p.append(...o.inline);
          range(p, said[i]!.index, textOf(p).length).forEach((a) => a.remove());
          o.inline = atomsOf(p);
        });
      }
    }
    const inText = options.map((o) =>
      [...o.inline, ...o.more.flatMap(paragraphsIn).flatMap(atomsOf)].some(isMarked),
    );
    const count = (l: boolean[]) => l.filter(Boolean).length;
    if (kind === "mcq") {
      const by = [byLetter, inText].find((l) => count(l) > 0 && count(l) < 4);
      if (by) {
        correct = by.indexOf(true);
        if (count(by) > 1)
          issues.push(
            `Có ${count(by)} phương án được đánh dấu, đã lấy ${"ABCD"[correct]}. Hãy kiểm tra lại`,
          );
      } else if (/^\s*[A-D](?![\p{L}\d])/iu.test(told))
        correct = "ABCD".indexOf(told.trim()[0]!.toUpperCase());
    } else {
      const by = [byLetter, inText].find((l) => count(l) > 0);
      if (!truths) truths = by ? [...by] : told ? readTruths(told) : null;
      truths ??= [null, null, null, null];
    }
    // the students' copy shows nothing of this
    const plain = letters.findIndex((_, i) => !byLetter[i]);
    const dress = (a: Element, like: Element | undefined) => {
      unmark(a);
      if (!like) return;
      kid(a, "rPr")?.remove();
      const rPr = kid(like, "rPr");
      if (rPr) a.prepend(rPr.cloneNode(true));
    };
    letters.forEach((l, i) => {
      if (!byLetter[i]) return;
      dress(l, letters[plain]);
      dots[i]!.forEach((d) => dress(d, dots[plain]?.[0]));
    });
    if (count(inText) < 4 || kind === "tf")
      options.forEach((o, i) => {
        if (inText[i] && (byLetter[i] || !count(byLetter) || correct === i || truths?.[i]))
          [...o.inline, ...o.more.flatMap(paragraphsIn).flatMap(atomsOf)].forEach(unmark);
      });
    for (const o of options)
      o.text = [inlinePreview(o.inline, media), preview(o.more, media)].filter(Boolean).join("\n");
    if (options.some((o) => !o.text)) {
      locked = "có phương án trống, có thể hình của phương án nằm ở ô khác";
      issues.push("Có phương án không thấy nội dung, giữ nguyên thứ tự phương án của câu này");
    } else if (kind === "mcq" && options.some((o) => FIXED.test(o.text)))
      locked = "có phương án nhắc tới phương án khác";
    else if (kind === "tf" && options.some((o) => REFERS.test(o.text)))
      locked = "có ý nhắc tới ý khác";
    tidyTabs(marks);
  } else {
    answer = told;
    if (hint === "mcq" || hint === "tf")
      issues.push(
        `Không nhận ra đủ bốn ${hint === "mcq" ? "phương án A, B, C, D" : "ý a), b), c), d)"}`,
      );
    if (!hint && !told) kind = "essay";
  }
  if (solution && (kind === "mcq" || kind === "tf")) tagReferences(solution, kind);
  if (kind === "mcq" && correct === null) {
    const m =
      solution &&
      /(?:chọn|đáp án)\s*(?:đúng\s*)?(?:là\s*)?[:.]?\s*([A-D])(?![\p{L}\d])/iu.exec(
        paragraphsIn(solution).map(textOf).join("\n"),
      );
    if (m) correct = "ABCD".indexOf(m[1]!.toUpperCase());
  }
  const stem = box.cloneNode(true) as Element;
  const lines = paragraphsIn(stem);
  const cutAt = lines.findIndex((p) => atomsOf(p).some((a) => a.getAttribute("mix") === "letter"));
  if (cutAt >= 0) {
    const p = lines[cutAt]!;
    const a = atomsOf(p);
    a.slice(a.findIndex((x) => x.getAttribute("mix") === "letter")).forEach((x) => x.remove());
    lines.slice(cutAt + 1).forEach((x) => kids(x).forEach((y) => y.remove()));
  }
  return {
    id,
    kind,
    number,
    box,
    solution,
    options,
    correct,
    truths,
    answer: answer.replace(/\$/g, "").trim(),
    text: preview(kids(stem), media).replace(START, "").trim(),
    locked,
    issues,
  };
}

/** Options on one line spaced out by several tabs or blanks: one tab and even stops instead. */
function tidyTabs(marks: Marker[]) {
  const lines = new Map<Element, number>();
  for (const m of marks) lines.set(m.p, (lines.get(m.p) ?? 0) + 1);
  for (const [p, n] of lines) {
    if (n < 2 || kid(kid(p, "pPr"), "tabs")) continue;
    const doc = p.ownerDocument;
    const gaps: Element[][] = [];
    let run: Element[] = [];
    for (const a of atomsOf(p)) {
      if (a.getAttribute("mix") === "letter") {
        if (gaps.length || run.length) gaps.push(run);
        else gaps.push([]);
        run = [];
      } else if (a.getAttribute("mix") === "slot") run = [];
      else if (!atomText(a).trim()) run.push(a);
      else run = [];
    }
    const between = gaps.slice(1);
    const text = (g: Element[]) => g.map(atomText).join("");
    if (between.some((g) => /\n/.test(text(g)))) continue;
    if (between.every((g) => text(g) === "\t")) continue;
    for (const g of between) {
      const tab = textRun(doc, "\t");
      if (!g.length) continue;
      g[0]!.before(tab);
      g.forEach((a) => a.remove());
    }
    const tabs = make(doc, "tabs");
    const columns = n === 2 ? 2 : 4;
    for (let i = 1; i < columns; i++)
      tabs.append(make(doc, "tab", { val: "left", pos: `${Math.round((9640 / columns) * i)}` }));
    setProperty(p, tabs);
  }
}

// ---------- the key at the end of the file ----------
interface Key {
  letter: string;
}
function readKeys(els: Element[]): { n: number; key: Key }[] {
  const out: { n: number; key: Key }[] = [];
  const add = (n: string, letter: string) => out.push({ n: Number(n), key: { letter } });
  const pair = /(\d{1,3})\s*[-–.:)]?\s*([A-D]|[ĐS]{4})(?![\p{L}])/gu;
  for (const e of els) {
    if (e.localName === "p") {
      const t = textOf(e);
      if (START.test(t)) continue;
      const hits = [...t.matchAll(pair)];
      if (hits.length > 1 || (hits.length && ANSWER.test(t)))
        hits.forEach((m) => add(m[1]!, m[2]!));
      continue;
    }
    const rows = kids(e)
      .filter((r) => r.localName === "tr")
      .map((r) =>
        kids(r)
          .filter((c) => c.localName === "tc")
          .map((c) => paragraphsIn(c).map(textOf).join(" ").trim()),
      );
    rows.forEach((row, i) => {
      const below = rows[i + 1];
      row.forEach((c, j) => {
        const both = /^(?:Câu\s*)?(\d{1,3})\s*[-–.:)]?\s*([A-D]|[ĐS]{4})$/iu.exec(c);
        if (both) add(both[1]!, both[2]!.toUpperCase());
        const n = /^(?:Câu\s*)?(\d{1,3})\s*[.:]?$/i.exec(c);
        const under = below?.[j]?.trim() ?? "";
        const right = row[j + 1]?.trim() ?? "";
        if (n && /^(?:[A-D]|[ĐS]{4})$/.test(under)) add(n[1]!, under);
        else if (n && /^(?:[A-D]|[ĐS]{4})$/.test(right)) add(n[1]!, right);
      });
    });
  }
  return out;
}

export function readPaper(bytes: Uint8Array): Paper {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error(
      "Không mở được file. Hãy dùng file Word .docx; file .doc cũ hãy mở bằng Word rồi Lưu thành .docx.",
    );
  }
  const source = files["word/document.xml"];
  if (!source) throw new Error("File này không phải tài liệu Word .docx.");
  const xml = new DOMParser().parseFromString(strFromU8(source), "application/xml");
  const body = xml.getElementsByTagNameNS(W, "body")[0];
  if (!body) throw new Error("File Word không có nội dung.");
  const media: Media = { files, rels: relsOf(files) };
  const issues: string[] = [];

  const open = (list: Element[]): Element[] =>
    list.flatMap((e) => {
      if (e.localName === "sdt") return open(kids(kid(e, "sdtContent") ?? e));
      if (e.localName === "customXml") return open(kids(e));
      return e.localName === "p" || e.localName === "tbl" ? [e] : [];
    });
  const sectPr = kids(body).find((e) => e.localName === "sectPr") ?? null;
  let blocks = open(kids(body));
  while (body.firstChild) body.removeChild(body.firstChild);
  const every = blocks.flatMap(paragraphsIn);
  every.forEach(flatten);
  writeLabels(files, every);
  blocks = blocks.flatMap((b) => (b.localName === "p" ? split(b) : [b]));

  // cut into parts, groups and questions
  const head: Element[] = [];
  const tail: Element[] = [];
  const last: Element[] = [];
  const parts: Part[] = [];
  let part: Part | null = null;
  let unit: Unit | null = null;
  let shared: { lead: Element; to: number } | null = null;
  let current: Element[] | null = null;
  let mode: "head" | "heading" | "question" | "tail" | "solutions" = "head";
  let id = 0;
  const close = () => {
    if (current && part && unit) unit.questions.push(readQuestion(current, id++, part.kind, media));
    current = null;
  };
  let inTables = 0;
  for (const b of blocks) {
    const text = b.localName === "p" ? textOf(b) : "";
    const t = text.trim();
    if (mode === "solutions") {
      last.push(b);
      continue;
    }
    if (SOLUTIONS.test(t) && t === t.toLocaleUpperCase("vi") && (current || mode === "tail")) {
      close();
      mode = "solutions";
      continue;
    }
    if (mode === "tail") {
      tail.push(b);
      continue;
    }
    if (current && END.test(t)) {
      close();
      mode = "tail";
      tail.push(b);
      continue;
    }
    if (b.localName === "tbl")
      inTables += paragraphsIn(b).filter(
        (p) => START.test(textOf(p)) && textOf(p).length > 14,
      ).length;
    const start = START.exec(text);
    const heading = !start && t ? headingOf(text) : null;
    const group = LEAD_WORD.test(t) && mode === "question" ? LEAD.exec(t) : null;
    if (heading) {
      close();
      shared = null;
      if (mode === "heading" && part) {
        part.heading.push(b);
        part.kind = heading.kind ?? part.kind;
        part.title = t;
      } else {
        part = { heading: [b], title: t, kind: heading.kind, units: [] };
        parts.push(part);
      }
      mode = "heading";
    } else if (
      group &&
      Number(group[2]) > Number(group[1]) &&
      !(start && Number(start[1]) !== Number(group[1]))
    ) {
      close();
      const lead = xml.createElementNS(W, "question");
      lead.append(b);
      const base = group.index + group[0].length - group[2]!.length;
      tag(b, base, group[2]!.length, "last");
      const one = group.index + group[0].indexOf(group[1]!);
      tag(b, one, group[1]!.length, "first");
      shared = { lead, to: Number(group[2]) };
      unit = { lead, questions: [] };
      part!.units.push(unit);
    } else if (start) {
      close();
      if (!part) {
        part = { heading: [], title: "", kind: null, units: [] };
        parts.push(part);
      }
      const n = Number(start[1] ?? start[2]);
      if (shared && n <= shared.to) {
        if (n === shared.to) shared = null;
      } else {
        shared = null;
        unit = { lead: null, questions: [] };
        part.units.push(unit);
      }
      current = [b];
      mode = "question";
    } else if (current) current.push(b);
    else if (shared) shared.lead.append(b);
    else if (mode === "heading") part!.heading.push(b);
    else head.push(b);
  }
  close();
  // a text for "câu 3 và 4" that no question followed stays where it is
  for (const p of parts) p.units = p.units.filter((u) => u.questions.length || u.lead);
  const paper: Paper = {
    files,
    xml,
    head,
    parts: parts.filter((p) => p.units.length || p.heading.length),
    tail,
    sectPr,
    issues,
  };
  const all = questionsOf(paper);
  if (!all.length)
    throw new Error(
      'Không thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1.", "Câu 2."… ở đầu dòng.' +
        (inTables ? " Các câu trong file này nằm trong bảng, hãy đưa ra ngoài bảng." : ""),
    );
  if (inTables)
    issues.push(`Có ${inTables} câu nằm trong bảng nên không đảo được, hãy đưa ra ngoài bảng.`);

  // the key and solutions at the end
  const seen = new Map<string, number>();
  const nth = (kind: string, n: number) => {
    const k = `${kind}${n}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
    return all.filter((q) => q.number === n)[seen.get(k)! - 1];
  };
  const give = (q: Question, letter: string) => {
    if (q.kind === "mcq" && /^[A-D]$/i.test(letter)) {
      const i = "ABCD".indexOf(letter.toUpperCase());
      if (q.correct === null) q.correct = i;
      else if (q.correct !== i)
        q.issues.push(
          `Trong câu đánh dấu ${"ABCD"[q.correct]} nhưng đáp án cuối file ghi ${letter}. Hãy kiểm tra lại`,
        );
    } else if (q.kind === "tf" && /^[ĐS]{4}$/.test(letter)) {
      const v = [...letter].map((c) => c === "Đ");
      if (!q.truths || q.truths.some((x) => x === null)) q.truths = v;
      else if (q.truths.some((x, i) => x !== v[i]))
        q.issues.push(`Trong câu đánh dấu khác đáp án cuối file (${letter}). Hãy kiểm tra lại`);
    }
  };
  for (const k of readKeys(last)) {
    const q = nth("k", k.n);
    if (q) give(q, k.key.letter);
  }
  let box: Element | null = null;
  let owner: Question | undefined;
  for (const e of last) {
    const t = e.localName === "p" ? textOf(e) : "";
    const s = START.exec(t);
    if (s) {
      owner = nth("s", Number(s[1] ?? s[2]));
      box = owner && !owner.solution ? xml.createElementNS(W, "question") : null;
      if (owner && box) {
        owner.solution = box;
        range(e, 0, s[0].length).forEach((a) => a.remove());
        const m = /^\s*(?:Chọn|Đáp án)\s*(?:đúng\s*)?(?:là\s*)?[:.]?\s*([A-D])(?![\p{L}\d])/iu.exec(
          textOf(e),
        );
        if (m) give(owner, m[1]!.toUpperCase());
        const p = make(xml, "p");
        const bold = make(xml, "rPr");
        bold.append(make(xml, "b"));
        p.append(textRun(xml, "Lời giải", bold));
        box.append(p);
      }
    } else if (t && headingOf(t)) box = null;
    if (box) box.append(e);
  }
  for (const q of all)
    if (q.solution && last.some((e) => q.solution!.contains(e))) tagReferences(q.solution, q.kind);
  if (last.some((e) => e.localName === "tbl" && !readKeys([e]).length))
    issues.push("Bảng hướng dẫn chấm ở cuối file không đưa vào bản đáp án, vì số câu đã đổi.");
  for (const q of all) {
    if (q.kind === "mcq" && q.correct === null) q.issues.push("Chưa nhận ra đáp án đúng");
    if (q.kind === "tf" && q.truths?.some((x) => x === null))
      q.issues.push("Chưa nhận ra ý đúng, ý sai");
    if (q.kind === "short" && !q.answer) q.issues.push("Chưa có đáp án");
  }
  return paper;
}
