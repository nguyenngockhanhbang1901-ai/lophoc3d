// Mixing: a plan for every code (which question goes where, which option gets which letter), the
// Word files made from the plans, and a second reading of those files to make sure of the key.
import { strFromU8, strToU8, zipSync } from "fflate";
import {
  questionsOf,
  readPaper,
  relsOf,
  type Kind,
  type Paper,
  type Question,
  type Unit,
} from "./paper";
import {
  atomsOf,
  flatten,
  kid,
  kids,
  make,
  markRight,
  paragraphsIn,
  R,
  range,
  setProperty,
  setText,
  textOf,
  textRun,
  W,
} from "./xml";

export interface MixOptions {
  questions: boolean;
  options: boolean;
  statements: boolean;
  /** questions that keep their place, options that keep their letters */
  stay: ReadonlySet<number>;
  keep: ReadonlySet<number>;
}
export interface Plan {
  code: string;
  /** units of each part, in their new order */
  parts: Unit[][];
  /** for each question: which option stands at A, B, C, D */
  order: Map<number, number[]>;
}

const NATURAL = [0, 1, 2, 3];
const shuffled = <T>(list: readonly T[], random: () => number): T[] => {
  const l = [...list];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [l[i], l[j]] = [l[j]!, l[i]!];
  }
  return l;
};
const unitKind = (u: Unit): Kind | null => u.questions[0]?.kind ?? null;
export const canTurn = (q: Question, o: MixOptions) =>
  !q.locked &&
  !o.keep.has(q.id) &&
  ((q.kind === "mcq" && o.options) || (q.kind === "tf" && o.statements));
/** Letter (or ĐSĐS, or the answer) of a question in a code. */
export function keyOf(q: Question, order: number[]): string {
  if (q.kind === "mcq") return q.correct === null ? "?" : "ABCD"[order.indexOf(q.correct)]!;
  if (q.kind === "tf")
    return order
      .map((k) => (q.truths?.[k] === true ? "Đ" : q.truths?.[k] === false ? "S" : "?"))
      .join("");
  return q.kind === "short" ? q.answer || "?" : "";
}

function onePlan(paper: Paper, code: string, o: MixOptions, random: () => number): Plan {
  const parts = paper.parts.map((p) => {
    if (!o.questions) return p.units;
    const out: Unit[] = [];
    // only questions of the same kind change places
    for (let i = 0; i < p.units.length;) {
      let j = i;
      while (j < p.units.length && unitKind(p.units[j]!) === unitKind(p.units[i]!)) j++;
      const run = p.units.slice(i, j);
      const still = (u: Unit) => !u.questions.length || u.questions.some((q) => o.stay.has(q.id));
      const free = shuffled(
        run.filter((u) => !still(u)),
        random,
      );
      run.forEach((u) => out.push(still(u) ? u : free.shift()!));
      i = j;
    }
    return out;
  });
  const order = new Map<number, number[]>();
  // A, B, C and D are right equally often
  const turning = parts
    .flat()
    .flatMap((u) => u.questions)
    .filter((q) => q.kind === "mcq" && q.correct !== null && canTurn(q, o));
  let letters: number[] = [];
  while (letters.length < turning.length) letters = letters.concat(shuffled(NATURAL, random));
  letters = shuffled(letters.slice(0, turning.length), random);
  turning.forEach((q, i) => {
    const rest = shuffled(
      NATURAL.filter((k) => k !== q.correct),
      random,
    );
    rest.splice(letters[i]!, 0, q.correct!);
    order.set(q.id, rest);
  });
  for (const q of questionsOf(paper))
    if (!order.has(q.id)) order.set(q.id, canTurn(q, o) ? shuffled(NATURAL, random) : NATURAL);
  return { code, parts, order };
}
const sequence = (p: Plan) => p.parts.flat().flatMap((u) => u.questions);

/** Of many tries the one least like the codes before it: neighbours have nothing to copy. */
export function makePlans(
  paper: Paper,
  codes: readonly string[],
  o: MixOptions,
  random: () => number = Math.random,
): Plan[] {
  const done: Plan[] = [];
  for (const code of codes) {
    let best: Plan | null = null;
    let least = Infinity;
    for (let n = 0; n < 60; n++) {
      const plan = onePlan(paper, code, o, random);
      const seq = sequence(plan);
      let score = 0;
      for (const other of done) {
        const was = sequence(other);
        seq.forEach((q, i) => {
          const r = was[i]!;
          if (r.id === q.id) score += 3;
          if (
            q.kind === "mcq" &&
            keyOf(q, plan.order.get(q.id)!) === keyOf(r, other.order.get(r.id)!)
          )
            score += 1;
        });
      }
      const keys = seq.map((q) => (q.kind === "mcq" ? keyOf(q, plan.order.get(q.id)!) : ""));
      keys.forEach((k, i) => {
        if (k && k === keys[i - 1] && k === keys[i - 2]) score += 2;
      });
      if (score < least) [best, least] = [plan, score];
    }
    done.push(best!);
  }
  return done;
}

/** "101, 102" as typed, or a number of codes from the first one on. */
export function codeList(first: string, count: number): string[] {
  const typed = first.split(/[,;\s]+/).filter(Boolean);
  if (typed.length > 1) return [...new Set(typed)];
  const one = typed[0] ?? "101";
  const m = /^(.*?)(\d+)$/.exec(one);
  if (!m) return Array.from({ length: count }, (_, i) => (count > 1 ? `${one}${i + 1}` : one));
  return Array.from(
    { length: count },
    (_, i) => m[1]! + `${Number(m[2]) + i}`.padStart(m[2]!.length, "0"),
  );
}

export interface KeyRow {
  part: number;
  title: string;
  kind: Kind;
  number: number;
  /** one for each code */
  keys: string[];
}
export function keyTable(paper: Paper, plans: readonly Plan[]): KeyRow[] {
  const rows: KeyRow[] = [];
  paper.parts.forEach((p, part) => {
    const numbers = p.units.flatMap((u) => u.questions);
    const lists = plans.map((plan) => plan.parts[part]!.flatMap((u) => u.questions));
    numbers.forEach((q, i) =>
      rows.push({
        part,
        title: p.title,
        kind: q.kind,
        number: q.number,
        keys: plans.map((plan, k) => keyOf(lists[k]![i]!, plan.order.get(lists[k]![i]!.id)!)),
      }),
    );
  });
  return rows;
}

// ---------- writing ----------
const CODE =
  /mã\s*đề(?:\s*(?:thi|số|gốc))?\s*[:.\-–]?\s*(?:([0-9A-Z]{1,8})(?![\p{L}\d])|([.…_]{2,}))?/iu;
/** Puts the code after the words "Mã đề", in place of what stood there. */
function writeCode(root: Element, code: string): boolean {
  let hit = false;
  for (const p of Array.from(root.getElementsByTagNameNS(W, "p"))) {
    if (!/đ/i.test(p.textContent ?? "")) continue;
    flatten(p);
    const text = textOf(p);
    const m = CODE.exec(text);
    if (!m) continue;
    const old = m[1] ?? m[2];
    const end = m.index + m[0].length;
    if (old) {
      const runs = range(p, end - old.length, end);
      const t = textRun(p.ownerDocument, code, kid(runs[0], "rPr"));
      runs[0]!.before(t);
      runs.forEach((r) => r.remove());
    } else {
      const runs = range(p, m.index, end);
      const gap = /\s$/.test(m[0]) ? "" : /[:.\-–]$/.test(m[0]) ? " " : ": ";
      runs.at(-1)!.after(textRun(p.ownerDocument, gap + code, kid(runs.at(-1), "rPr")));
    }
    hit = true;
  }
  return hit;
}

const copy = (els: readonly Element[]) => els.map((e) => e.cloneNode(true) as Element);

function writeQuestion(q: Question, number: number, order: number[], teacher: boolean): Element[] {
  const box = q.box.cloneNode(true) as Element;
  const all = paragraphsIn(box);
  for (const p of all)
    for (const a of atomsOf(p)) {
      const what = a.getAttribute("mix");
      if (!what) continue;
      const k = Number(a.getAttribute("k"));
      a.removeAttribute("mix");
      a.removeAttribute("k");
      if (what === "num") setText(a, `${number}`);
      else if (what === "letter") {
        const right = q.kind === "mcq" ? order[k] === q.correct : q.truths?.[order[k]!] === true;
        if (teacher && right) markRight(a);
      } else if (what === "slot") {
        const inline = copy(q.options[order[k]!]!.inline);
        a.replaceWith(...inline);
      }
    }
  for (const p of all) {
    if (p.getAttribute("mix") !== "more") continue;
    const more = copy(q.options[order[Number(p.getAttribute("k"))]!]!.more);
    const cell = p.parentElement;
    p.replaceWith(...more);
    if (cell?.localName === "tc" && kids(cell).at(-1)?.localName !== "p")
      cell.append(make(p.ownerDocument, "p"));
  }
  const out = kids(box);
  // a short question is not torn by the end of a page
  if (out.length <= 9 && out.every((e) => e.localName === "p") && q.kind !== "essay") {
    const full = out.filter((e) => textOf(e).trim());
    full.slice(0, -1).forEach((p) => setProperty(p, make(p.ownerDocument, "keepNext")));
  }
  if (teacher) {
    const doc = q.box.ownerDocument;
    if (q.kind === "short" && q.answer) {
      const p = make(doc, "p");
      const rPr = make(doc, "rPr");
      rPr.append(make(doc, "b"), make(doc, "color", { val: "FF0000" }));
      p.append(textRun(doc, `Đáp án: ${q.answer}`, rPr));
      out.push(p);
    }
    if (q.solution) {
      const s = q.solution.cloneNode(true) as Element;
      for (const p of paragraphsIn(s))
        for (const a of atomsOf(p)) {
          if (a.getAttribute("mix") !== "ref") continue;
          const at = order.indexOf(Number(a.getAttribute("k")));
          setText(a, (q.kind === "mcq" ? "ABCD" : "abcd")[at]!);
          a.removeAttribute("mix");
          a.removeAttribute("k");
        }
      out.push(...kids(s));
    }
  }
  return out;
}

function writeBody(paper: Paper, plan: Plan, teacher: boolean): { els: Element[]; coded: boolean } {
  const doc = paper.xml;
  const holder = doc.createElementNS(W, "question");
  holder.append(...copy(paper.head));
  const coded = writeCode(holder, plan.code);
  const els = kids(holder);
  paper.parts.forEach((p, i) => {
    const heading = copy(p.heading);
    heading
      .flatMap((e) => (e.localName === "p" ? [e] : []))
      .forEach((e) => setProperty(e, make(doc, "keepNext")));
    els.push(...heading);
    const numbers = p.units.flatMap((u) => u.questions).map((q) => q.number);
    let at = 0;
    for (const u of plan.parts[i]!) {
      if (u.lead) {
        const lead = u.lead.cloneNode(true) as Element;
        const from = numbers[at] ?? 0;
        for (const x of paragraphsIn(lead))
          for (const a of atomsOf(x)) {
            const what = a.getAttribute("mix");
            if (!what) continue;
            if (u.questions.length)
              setText(a, `${what === "first" ? from : numbers[at + u.questions.length - 1]}`);
            a.removeAttribute("mix");
          }
        els.push(...kids(lead));
      }
      for (const q of u.questions)
        els.push(...writeQuestion(q, numbers[at++]!, plan.order.get(q.id)!, teacher));
    }
  });
  els.push(...copy(paper.tail));
  return { els, coded };
}

const serialise = (doc: Document) =>
  strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      new XMLSerializer().serializeToString(doc.documentElement),
  );
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const parse = (b: Uint8Array) => new DOMParser().parseFromString(strFromU8(b), "application/xml");

/** One Word file: a single code, or all of them one after the other. */
export function writeMix(paper: Paper, plans: readonly Plan[], teacher: boolean): Uint8Array {
  const files = { ...paper.files };
  const doc = paper.xml.cloneNode(true) as Document;
  const body = doc.getElementsByTagNameNS(W, "body")[0]!;
  const rels = parse(
    files["word/_rels/document.xml.rels"] ?? strToU8(`<Relationships xmlns="${REL}"/>`),
  );
  const types = parse(files["[Content_Types].xml"]!);
  const targets = relsOf(files);
  const addPart = (name: string, kind: "header" | "footer", data: Uint8Array, id: string) => {
    files[`word/${name}`] = data;
    const r = rels.createElementNS(REL, "Relationship");
    r.setAttribute("Id", id);
    r.setAttribute("Type", `${OFFICE}/${kind}`);
    r.setAttribute("Target", name);
    rels.documentElement.append(r);
    const o = types.createElementNS(CT, "Override");
    o.setAttribute("PartName", `/word/${name}`);
    o.setAttribute(
      "ContentType",
      `application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml`,
    );
    types.documentElement.append(o);
  };

  plans.forEach((plan, n) => {
    const { els, coded } = writeBody(paper, plan, teacher);
    const nodes = els.map((e) => doc.importNode(e, true) as Element);
    let end = paper.sectPr ? (doc.importNode(paper.sectPr, true) as Element) : make(doc, "sectPr");
    if (!paper.sectPr)
      end.append(
        make(doc, "pgSz", { w: "11906", h: "16838" }),
        make(doc, "pgMar", {
          top: "1134",
          right: "1134",
          bottom: "1134",
          left: "1134",
          header: "567",
          footer: "567",
          gutter: "0",
        }),
      );
    const sections = [
      ...nodes.flatMap(paragraphsIn).flatMap((p) => kid(kid(p, "pPr"), "sectPr") ?? []),
      end,
    ];
    // the code in the page headers and footers: each code has its own
    let printed = coded;
    const made = new Map<string, string>();
    let anyFooter = false;
    for (const s of sections)
      for (const ref of kids(s).filter((c) => /^(header|footer)Reference$/.test(c.localName))) {
        const kind = ref.localName === "headerReference" ? "header" : "footer";
        const id = ref.getAttributeNS(R, "id") ?? "";
        const path = targets.get(id);
        const data = path ? files[path] : undefined;
        if (!path || !data) continue;
        const part = parse(data);
        if (kind === "footer" && (part.documentElement.textContent ?? "").trim()) anyFooter = true;
        if (!made.has(id)) {
          if (!writeCode(part.documentElement, plan.code)) made.set(id, id);
          else {
            printed = true;
            const name = `${kind}Mix${n + 1}_${made.size + 1}.xml`;
            const fresh = `rIdMix${n + 1}_${made.size + 1}`;
            addPart(name, kind, serialise(part), fresh);
            const own = path.replace(/^word\//, "word/_rels/") + ".rels";
            if (files[own]) files[`word/_rels/${name}.rels`] = files[own]!;
            made.set(id, fresh);
          }
        }
        ref.setAttributeNS(R, "r:id", made.get(id)!);
      }
    if (!anyFooter) {
      const name = `footerCode${n + 1}.xml`;
      const id = `rIdCode${n + 1}`;
      const field =
        '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>';
      addPart(
        name,
        "footer",
        strToU8(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="${W}"><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t xml:space="preserve">Trang </w:t></w:r>${field}<w:r><w:t xml:space="preserve"> - Mã đề ${plan.code}</w:t></w:r></w:p></w:ftr>`,
        ),
        id,
      );
      for (const s of sections) {
        kids(s)
          .filter((c) => c.localName === "footerReference")
          .forEach((c) => c.remove());
        const ref = make(doc, "footerReference", { type: "default" });
        ref.setAttributeNS(R, "r:id", id);
        const after = kids(s)
          .filter((c) => c.localName === "headerReference")
          .at(-1);
        if (after) after.after(ref);
        else s.prepend(ref);
      }
    }
    if (!printed || (!coded && !anyFooter)) {
      const p = make(doc, "p");
      const pPr = make(doc, "pPr");
      pPr.append(make(doc, "jc", { val: "right" }));
      const rPr = make(doc, "rPr");
      rPr.append(make(doc, "b"));
      p.append(pPr, textRun(doc, `Mã đề: ${plan.code}`, rPr));
      const table = nodes
        .slice(0, Math.max(paper.head.length, 1))
        .findIndex((e) => e.localName === "tbl");
      nodes.splice(table + 1, 0, p);
    }
    if (plans.length > 1) {
      const first = sections[0]!;
      const set = (el: Element, before: string[]) => {
        kid(first, el.localName)?.remove();
        const next = kids(first).find((c) => before.includes(c.localName));
        if (next) next.before(el);
        else first.append(el);
      };
      const late = [
        "cols",
        "formProt",
        "vAlign",
        "noEndnote",
        "titlePg",
        "textDirection",
        "bidi",
        "rtlGutter",
        "docGrid",
        "printerSettings",
      ];
      const size = ["pgSz", "pgMar", "paperSrc", "pgBorders", "lnNumType", "pgNumType", ...late];
      set(make(doc, "type", { val: "nextPage" }), size);
      set(make(doc, "pgNumType", { start: "1" }), late);
    }
    body.append(...nodes);
    if (n < plans.length - 1) {
      const p = make(doc, "p");
      const pPr = make(doc, "pPr");
      pPr.append(
        make(doc, "spacing", { before: "0", after: "0", line: "20", lineRule: "exact" }),
        end,
      );
      p.append(pPr);
      body.append(p);
      end = p;
    } else body.append(end);
  });

  // pictures and MathType objects are named once in a file
  let next = 1;
  for (const e of Array.from(doc.getElementsByTagNameNS("*", "docPr")))
    e.setAttribute("id", `${next++}`);
  files["word/document.xml"] = serialise(doc);
  if (plans.length > 1) {
    let s = strFromU8(files["word/document.xml"]);
    const count = new Map<string, number>();
    // an object's shape has its name once as id and once as ShapeID
    s = s.replace(/<(?:\w+:)?object\b[\s\S]*?<\/(?:\w+:)?object>/g, (o) => {
      const id = /ShapeID="([^"]+)"/.exec(o)?.[1];
      if (!id) return o;
      const k = (count.get(id) ?? 0) + 1;
      count.set(id, k);
      if (k === 1) return o;
      const fresh = `${id}_${k}`;
      return o.replaceAll(`"${id}"`, `"${fresh}"`);
    });
    files["word/document.xml"] = strToU8(s);
  }
  files["word/_rels/document.xml.rels"] = serialise(rels);
  files["[Content_Types].xml"] = serialise(types);
  const { "[Content_Types].xml": first, ...rest } = files;
  return zipSync({ "[Content_Types].xml": first!, ...rest }, { level: 6 });
}

// ---------- reading the result again ----------
const same = (s: string) => s.replace(/\s+/g, " ").trim();
/** What is wrong with a file just written; empty when every question, option and key is right. */
export function checkMix(
  paper: Paper,
  plan: Plan,
  students: Uint8Array,
  teachers: Uint8Array,
): string[] {
  const wrong: string[] = [];
  const want = sequence(plan);
  const [plain, key] = [readPaper(students), readPaper(teachers)].map(questionsOf) as [
    Question[],
    Question[],
  ];
  const numbers = questionsOf(paper).map((q) => q.number);
  if (plain.length !== want.length || key.length !== want.length)
    return [`Mã ${plan.code}: số câu đọc lại không khớp`];
  want.forEach((q, i) => {
    const name = `Mã ${plan.code}, câu ${numbers[i]}`;
    const [a, b] = [plain[i]!, key[i]!];
    const order = plan.order.get(q.id)!;
    if (a.number !== numbers[i]) wrong.push(`${name}: sai số câu`);
    if (same(a.text) !== same(q.text)) wrong.push(`${name}: đề khác bản gốc`);
    if (!q.options.length) return;
    order.forEach((k, j) => {
      if (same(a.options[j]?.text ?? "") !== same(q.options[k]!.text))
        wrong.push(`${name}: phương án ${"ABCD"[j]} khác bản gốc`);
    });
    if (q.kind === "mcq") {
      if (q.correct !== null && a.correct !== null) wrong.push(`${name}: bản học sinh lộ đáp án`);
      if (q.correct !== null && b.correct !== order.indexOf(q.correct))
        wrong.push(`${name}: đáp án sai chỗ`);
    } else if (q.kind === "tf") {
      if (a.truths?.some((t) => t !== null)) wrong.push(`${name}: bản học sinh lộ đáp án`);
      if (
        q.truths?.some(Boolean) &&
        order.some((k, j) => (b.truths?.[j] ?? false) !== q.truths![k])
      )
        wrong.push(`${name}: đáp án sai chỗ`);
    }
  });
  return wrong;
}
