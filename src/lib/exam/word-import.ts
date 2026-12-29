// Turning a teacher's Word file into questions. Conventions of Vietnamese test papers:
//   "Câu 1." / "Câu 1:" / "Câu 1 (NB)." starts a question; "PHẦN I/II/III" sets the expected kind;
//   options "A. … B. … C. … D. …" (one per line, two per line or all on one line, also in tables);
//   true/false statements "a) … b) … c) … d) …";
//   the right answer is the option (or statement) whose letter or text is underlined and/or red,
//   or given in a line "Đáp án: B" / "Đáp án: ĐSĐS" / "Đáp án: 3,5";
//   "Lời giải" / "Hướng dẫn giải" starts the worked solution;
//   part headings may also read "I. Trắc nghiệm…", "II - Trắc nghiệm đúng sai", "III. Trả lời ngắn";
//   a closing section "ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI" (or "HƯỚNG DẪN GIẢI", "LỜI GIẢI CHI TIẾT",
//   "BẢNG ĐÁP ÁN") holds a key "Đáp án: 1-C; 2-B; …" and "Câu n. Chọn C. …" solutions, which are
//   attached to question n (the n-th "Câu n" of the file when numbering restarts per part).
// Formulas arrive as LaTeX ($…$, \(…\), \[…\]) typed in the text, as Word equations, or as
// MathType / Equation Editor 3.0 objects (converted by mtef.ts).
import type { DocParagraph, DocToken } from "./docx-reader";
import {
  parseAnswerNumber,
  questionGaps,
  type QuestionBody,
  type QuestionKind,
  type QuestionLevel,
} from "./questions";

export interface ImportedQuestion {
  number: number | null;
  level: QuestionLevel | null;
  body: QuestionBody;
  /** picture to attach as the question's figure (path inside the .docx) */
  mediaPath: string | null;
  /** picture of each option / statement (paths inside the .docx), null when none has one */
  optionMediaPaths: (string | null)[] | null;
  /** problems the teacher should look at before saving */
  issues: string[];
  /** the question as read from the file, for side-by-side review */
  source: string;
  /** tự luận: no options, no key, and not under a "trả lời ngắn" heading (or under "Tự luận") */
  essay: boolean;
  /** points written in the file, "Câu 17 (1 điểm)" / "Câu 17. (1,0 điểm)"; null when not said */
  points: number | null;
}

/** A part of the file: the kind its heading names, and whether it says "tự luận"/"trả lời ngắn". */
type Section = { kind: QuestionKind; essay: boolean; short: boolean };

/** "(1 điểm)", "1,5 điểm", "(0.5đ)": the points a question is worth. */
const POINTS =
  /^[ \t\u00a0]*[([]?[ \t]*(\d{1,2}(?:[.,]\d{1,2})?)[ \t]*(?:điểm|đ)[ \t]*[)\]]?[ \t]*[.:]?[ \t]*/i;
function pointsOf(text: string): { points: number; length: number } | null {
  const m = POINTS.exec(text);
  if (!m) return null;
  const points = Number(m[1]!.replace(",", "."));
  return points > 0 && points <= 99 ? { points, length: m[0].length } : null;
}

type Tok =
  | { k: "c"; ch: string; marked: boolean }
  | { k: "m"; tex: string; marked: boolean }
  | { k: "img"; path: string }
  | { k: "bad"; what: "mathtype" | "image-format" };

const MATH = "";
const IMG = "";
const BAD = "";

function toTokens(p: DocParagraph): Tok[] {
  const out: Tok[] = [];
  for (const t of p as DocToken[]) {
    if (t.kind === "text") for (const ch of t.text) out.push({ k: "c", ch, marked: t.marked });
    else if (t.kind === "math") out.push({ k: "m", tex: t.tex, marked: t.marked });
    else if (t.kind === "image") out.push({ k: "img", path: t.path });
    else out.push({ k: "bad", what: t.what });
  }
  return out;
}

function plain(toks: Tok[]): string {
  return toks
    .map((t) => (t.k === "c" ? t.ch : t.k === "m" ? MATH : t.k === "img" ? IMG : BAD))
    .join("");
}

/** LaTeX delimiters typed as text: \( \) → $ $ and \[ \] → $$ $$. */
export function normalizeLatexDelimiters(text: string): string {
  return text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, tex: string) => `$$${tex.trim()}$$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex: string) => `$${tex.trim()}$`);
}

function render(toks: Tok[]): string {
  const raw = toks.map((t) => (t.k === "c" ? t.ch : t.k === "m" ? `$${t.tex}$` : "")).join("");
  return normalizeLatexDelimiters(raw)
    .replace(/\t/g, " ")
    .split("\n")
    .map((l) => l.replace(/[ \u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sourceText(toks: Tok[]): string {
  return toks
    .map((t) =>
      t.k === "c"
        ? t.ch
        : t.k === "m"
          ? `[${t.tex}]`
          : t.k === "img"
            ? "[hình]"
            : "[công thức không đọc được]",
    )
    .join("")
    .replace(/\t/g, " ")
    .trim();
}

const QUESTION_START =
  /^[ \t\u00a0]*Câu[ \t\u00a0]*(\d+)[ \t\u00a0]*(?:[([]([^)\]]{1,20})[)\]])?[ \t\u00a0]*[.:)]?[ \t\u00a0]*/i;
const SECTION = /^[ \t]*PH[ẦA]N[ \t]+(III|II|I|1|2|3)\b/i;
const SOLUTION =
  /^[ \t]*(?:Lời giải(?: chi tiết)?|Hướng dẫn(?: giải)?|HD(?: giải)?|HDG|Giải)[ \t]*[:.]?[ \t]*/i;
const ANSWER = /^[ \t]*(?:Đáp án|ĐA|Đ\/A|Đáp số|Trả lời|Kết quả)[ \t]*[:.]?[ \t]*(.*)$/i;
const CHOOSE = /^[ \t]*Chọn[ \t]*[:.]?[ \t]*([A-D])\b[ \t.]*$/i;

const LEVELS: [RegExp, QuestionLevel][] = [
  [/^(vdc|vận dụng cao)$/i, "vdc"],
  [/^(vd|vận dụng)$/i, "vd"],
  [/^(th|thông hiểu)$/i, "th"],
  [/^(nb|nhận biết)$/i, "nb"],
];
function levelOf(tag: string | undefined): QuestionLevel | null {
  if (!tag) return null;
  const t = tag.trim();
  return LEVELS.find(([re]) => re.test(t))?.[1] ?? null;
}

function sectionKind(m: RegExpExecArray): QuestionKind {
  const n = m[1]!.toUpperCase();
  return n === "I" || n === "1" ? "mcq" : n === "II" || n === "2" ? "tf" : "short";
}

interface Marker {
  start: number;
  end: number;
  letter: string;
  letterAt: number;
  star: boolean;
}

/** Last chain of markers in order (A<B<C<D or a<b<c<d), so an "A." inside the stem is ignored. */
function markerChain(text: string, letters: readonly string[], pattern: RegExp): Marker[] | null {
  const found: Marker[] = [];
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    const lead = m[1] ?? "";
    const star = (m[2] ?? "") === "*";
    const letter = m[3]!;
    const start = m.index + lead.length;
    found.push({
      start,
      end: m.index + m[0].length,
      letter,
      letterAt: start + (star ? 1 : 0),
      star,
    });
    pattern.lastIndex = m.index + Math.max(1, lead.length);
  }
  const chain: Marker[] = [];
  let limit = Infinity;
  for (let i = letters.length - 1; i >= 0; i--) {
    const pick = [...found].reverse().find((f) => f.letter === letters[i] && f.start < limit);
    if (!pick) return null;
    chain.unshift(pick);
    limit = pick.start;
  }
  return chain;
}

const MCQ_PATTERN = () => /(^|[\s(])(\*?)([A-D])[ \t]*[.)](?=[\s$\\(]|$)/g;
const TF_PATTERN = () => /(^|\s)(\*?)([a-d])[ \t]*\)(?=[\s$\\(]|$)/g;

function rangeMarked(toks: Tok[], from: number, to: number): boolean {
  for (let i = from; i < to; i++) {
    const t = toks[i];
    if (!t) continue;
    if ((t.k === "c" && t.marked && t.ch.trim()) || (t.k === "m" && t.marked)) return true;
  }
  return false;
}

function letterMarked(toks: Tok[], m: Marker): boolean {
  const t = toks[m.letterAt];
  return m.star || (t?.k === "c" && t.marked);
}

/** Đúng or Sai at the very end of a statement. */
const VERDICT = /(?:[\s.,;:–-]+|[\s]*[([])(Đúng|Sai|ĐÚNG|SAI)\s*[)\]]?\s*\.?\s*$/u;

function parseTfHint(hint: string): (boolean | null)[] | null {
  const compact = hint.replace(/[^a-zđĐsStTfF]/gi, "");
  const letters = hint.match(/[ĐĐSsTtFf](?:úng|ai)?/g);
  const byLetter: (boolean | null)[] = [null, null, null, null];
  const pairs = hint.matchAll(/([a-d])[ \t]*[).:-]?[ \t]*(Đúng|Sai|Đ|S|T|F)\b/gi);
  let any = false;
  for (const p of pairs) {
    const i = "abcd".indexOf(p[1]!.toLowerCase());
    byLetter[i] = /^(đ|đúng|t)$/i.test(p[2]!);
    any = true;
  }
  if (any) return byLetter;
  if (/^[ĐSTF]{4}$/i.test(compact)) return [...compact].map((c) => /[ĐT]/i.test(c));
  if (letters && letters.length === 4) return letters.map((l) => /^[ĐT]/i.test(l));
  return null;
}

function blockQuestion(
  paragraphs: Tok[][],
  number: number | null,
  tag: string | undefined,
  section: Section | null,
): ImportedQuestion {
  const issues: string[] = [];
  const hintKind = section?.kind ?? null;
  // "Câu 17 (1 điểm)": the tag is points, not a level; "Câu 17. (1 điểm) …": points open the stem
  let points = tag ? (pointsOf(tag)?.points ?? null) : null;
  if (points === null && paragraphs[0]) {
    const lead = pointsOf(plain(paragraphs[0]));
    if (lead) {
      points = lead.points;
      paragraphs = [paragraphs[0].slice(lead.length), ...paragraphs.slice(1)];
    }
  }
  const all = paragraphs.flatMap((p, i) =>
    i ? [{ k: "c", ch: "\n", marked: false } as Tok, ...p] : p,
  );
  const source = sourceText(all);

  // Solution and answer lines come out of the content first.
  let solutionAt = paragraphs.findIndex((p, i) => i > 0 && SOLUTION.test(plain(p)));
  if (solutionAt < 0) solutionAt = paragraphs.length;
  let hint: string | null = null;
  const content: Tok[][] = [];
  paragraphs.slice(0, solutionAt).forEach((p, i) => {
    const text = plain(p);
    const answer = i > 0 ? ANSWER.exec(text) : null;
    const choose = i > 0 ? CHOOSE.exec(text) : null;
    if (answer && answer[1]!.trim()) hint = render(p.slice(text.length - answer[1]!.length));
    else if (choose) hint = choose[1]!;
    else content.push(p);
  });
  const solutionToks = paragraphs
    .slice(solutionAt)
    .flatMap((p, i) => (i ? [{ k: "c", ch: "\n", marked: false } as Tok, ...p] : p));
  const explanation = render(
    solutionToks.slice(SOLUTION.exec(plain(solutionToks))?.[0].length ?? 0),
  );

  const toks = content.flatMap((p, i) =>
    i ? [{ k: "c", ch: "\n", marked: false } as Tok, ...p] : p,
  );
  const text = plain(toks);
  if (toks.some((t) => t.k === "bad" && t.what === "mathtype"))
    issues.push("Có công thức MathType bị hỏng hoặc không đọc được, cần gõ lại bằng $…$");
  if (toks.some((t) => t.k === "bad" && t.what === "image-format"))
    issues.push("Có hình dạng WMF/EMF không hiển thị được trên web, cần chèn lại ảnh PNG/JPG");

  // under "Tự luận" a), b), c), d) are parts of one written question, never đúng/sai statements
  const written = !!section?.essay;
  const mcq = written ? null : markerChain(text, ["A", "B", "C", "D"], MCQ_PATTERN());
  const tf = mcq || written ? null : markerChain(text, ["a", "b", "c", "d"], TF_PATTERN());
  const kind: QuestionKind = mcq ? "mcq" : tf ? "tf" : "short";

  const stemEnd = mcq?.[0]?.start ?? tf?.[0]?.start ?? toks.length;
  const imagesAt = toks.map((t, i) => (t.k === "img" ? i : -1)).filter((i) => i >= 0);
  // Pictures inside the options/statements: each option keeps its own first picture.
  // One exception: a single picture after the last option that also has text is the
  // question's figure placed after the statements (or beside them in a table, read last).
  const markers = mcq ?? tf ?? [];
  const ranges = markers.map((m, i) => [m.end, markers[i + 1]?.start ?? toks.length] as const);
  const inOption = ranges.map(([a, b]) => imagesAt.filter((i) => i >= a && i < b));
  const stemImages = imagesAt.filter((i) => i < stemEnd);
  const optionImages = inOption.flat();
  const last = ranges.length - 1;
  const figureAfter =
    !stemImages.length &&
    optionImages.length === 1 &&
    inOption[last]?.length === 1 &&
    render(toks.slice(ranges[last]![0], ranges[last]![1])) !== "";
  const figureAt = stemImages[0] ?? (figureAfter ? optionImages[0] : undefined);
  const pathAt = (i: number | undefined) =>
    i === undefined ? null : (toks[i] as { path: string }).path;
  const optionMediaPaths = figureAfter ? null : inOption.map((list) => pathAt(list[0]));
  if (stemImages.length > 1) issues.push("Đề có nhiều hình, chỉ lấy hình đầu tiên");
  inOption.forEach((list, i) => {
    if (!figureAfter && list.length > 1)
      issues.push(
        `${mcq ? `Phương án ${"ABCD"[i]}` : `Ý ${"abcd"[i]})`} có nhiều hình, chỉ lấy hình đầu tiên`,
      );
  });
  const stem = render(toks.slice(0, stemEnd));
  const mediaPath = pathAt(figureAt);

  let body: QuestionBody;
  let essay = false;
  if (mcq) {
    const options = mcq.map((m, i) =>
      render(toks.slice(m.end, mcq[i + 1]?.start ?? toks.length)),
    ) as [string, string, string, string];
    const byLetter = mcq.map((m) => letterMarked(toks, m));
    const byText = mcq.map((m, i) => rangeMarked(toks, m.end, mcq[i + 1]?.start ?? toks.length));
    let marked = byLetter.some(Boolean) ? byLetter : byText;
    if (!marked.some(Boolean) && hint) {
      const letter = /^\s*([A-D])\b/i.exec(hint)?.[1]?.toUpperCase();
      if (letter) marked = mcq.map((m) => m.letter === letter);
    }
    const chosen = marked.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    if (chosen.length > 1)
      issues.push(
        `Có ${chosen.length} phương án được đánh dấu (${chosen.map((i) => "ABCD"[i]).join(", ")}), đã lấy ${"ABCD"[chosen[0]!]}`,
      );
    if (!chosen.length)
      issues.push("Không nhận ra đáp án đúng (gạch chân hoặc tô đỏ chữ cái của phương án đúng)");
    body = {
      stem,
      media: null,
      explanation,
      data: { kind: "mcq", options, correct: chosen[0] ?? null },
    };
  } else if (tf) {
    const written = tf.map((m, i) => render(toks.slice(m.end, tf[i + 1]?.start ?? toks.length)));
    // "…= -2 Sai": the verdict typed (often in red) after every statement is the key, and must
    // neither stay where students read it nor count as a red mark for "đúng"
    const verdicts = written.map((s) => VERDICT.exec(s));
    const told = verdicts.every(Boolean);
    const statements = (
      told ? written.map((s, i) => s.slice(0, verdicts[i]!.index).trim()) : written
    ) as [string, string, string, string];
    const marks = tf.map(
      (m, i) => letterMarked(toks, m) || rangeMarked(toks, m.end, tf[i + 1]?.start ?? toks.length),
    );
    let correct: (boolean | null)[] = marks.some(Boolean) ? marks : [null, null, null, null];
    if (told) correct = verdicts.map((v) => /^đ/i.test(v![1]!));
    else if (!marks.some(Boolean) && hint) correct = parseTfHint(hint) ?? correct;
    if (correct.some((c) => c === null))
      issues.push(
        "Không nhận ra ý nào Đúng/Sai (gạch chân hoặc tô đỏ các ý đúng, hoặc ghi “Đáp án: ĐSĐS”)",
      );
    body = {
      stem,
      media: null,
      explanation,
      data: {
        kind: "tf",
        statements,
        correct: correct as [boolean | null, boolean | null, boolean | null, boolean | null],
      },
    };
  } else if (written || (!hint && !section?.short)) {
    // tự luận: marked from the student's writing; an "Đáp số" line joins the solution
    essay = true;
    body = {
      stem,
      media: null,
      explanation: [hint ? `Đáp số: ${hint}` : "", explanation].filter(Boolean).join("\n\n"),
      data: { kind: "short", mode: "number", answers: [""], tolerance: null },
    };
  } else {
    const answers = (hint ?? "")
      .split(/\s*(?:;|\bhoặc\b)\s*/i)
      .map((a) => a.replace(/\$/g, "").trim())
      .filter(Boolean);
    if (!answers.length)
      issues.push(
        "Không thấy phương án A–D hay ý a)–d), và không có dòng “Đáp án: …” — đã để là câu trả lời ngắn",
      );
    const mode =
      answers.length && answers.every((a) => parseAnswerNumber(a) !== null)
        ? "number"
        : answers.length
          ? "text"
          : "number";
    body = {
      stem,
      media: null,
      explanation,
      data: { kind: "short", mode, answers: answers.length ? answers : [""], tolerance: null },
    };
  }

  if (hintKind && hintKind !== kind)
    issues.push(
      `Câu nằm trong phần ${hintKind === "mcq" ? "trắc nghiệm" : hintKind === "tf" ? "đúng/sai" : section?.essay ? "tự luận" : "trả lời ngắn"} nhưng được nhận là ${kind === "mcq" ? "trắc nghiệm" : kind === "tf" ? "đúng/sai" : essay ? "tự luận" : "trả lời ngắn"}`,
    );

  // options holding only a picture are filled (the picture is attached by the importer)
  const pictureFlags = optionMediaPaths?.map((p) =>
    p ? { kind: "image" as const, src: p } : null,
  ) as QuestionBody["optionMedia"];
  for (const gap of questionGaps({ ...body, optionMedia: pictureFlags ?? null }))
    if (!(essay && gap === "Chưa có đáp án") && !issues.some((i) => i.includes(gap))) {
      if (
        gap === "Chưa chọn đáp án đúng" ||
        gap.startsWith("Chưa chọn Đúng/Sai") ||
        gap === "Chưa có đáp án"
      )
        continue;
      issues.push(gap);
    }
  return {
    number,
    level: levelOf(tag),
    body,
    mediaPath,
    optionMediaPaths: optionMediaPaths?.some(Boolean) ? optionMediaPaths : null,
    issues,
    source,
    essay,
    points,
  };
}

/** "I. Trắc nghiệm…", "II - Trắc nghiệm đúng sai", "TRẢ LỜI NGẮN": the kind a part heading names. */
const ROMAN_HEADING = /^[ \t\u00a0]*(III|II|I|[123])[ \t]*[.\-–—:)][ \t]*(.*)$/i;
const WORD_HEADING =
  /^[ \t\u00a0]*(?:(?:dạng|câu hỏi|câu)[ \t]+)?(trắc[ \t]+nghiệm|đúng[ \t]*\/?[ \t]*sai|trả[ \t]+lời[ \t]+ngắn|tự[ \t]+luận)/i;
function headingKind(text: string): QuestionKind | null {
  const t = text.trim();
  if (!t || t.length > 100 || QUESTION_START.test(t)) return null;
  const roman = ROMAN_HEADING.exec(t);
  const words = roman ? roman[2]! : WORD_HEADING.test(t) ? t : "";
  if (!words) return null;
  if (/đúng[ \t]*\/?[ \t]*sai/i.test(words)) return "tf";
  if (/trả[ \t]+lời[ \t]+ngắn|tự[ \t]+luận|điền/i.test(words)) return "short";
  if (/trắc[ \t]+nghiệm/i.test(words)) return "mcq";
  return null;
}

/** What a part heading says about its questions without options: written, or short answers. */
function partWords(text: string): { essay: boolean; short: boolean } {
  return {
    essay: /tự[ \t]+luận/i.test(text),
    short: /trả[ \t]+lời[ \t]+ngắn|điền/i.test(text),
  };
}

/** "ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI", "HƯỚNG DẪN GIẢI", "LỜI GIẢI CHI TIẾT", "BẢNG ĐÁP ÁN" on a line alone. */
const SOLUTIONS_HEADING =
  /^[ \t\u00a0]*(?:PH[ẦA]N[ \t]+)?(?:ĐÁP ÁN VÀ (?:HƯỚNG DẪN GIẢI|LỜI GIẢI)(?: CHI TIẾT)?|HƯỚNG DẪN GIẢI(?: CHI TIẾT)?|LỜI GIẢI(?: CHI TIẾT)?|BẢNG ĐÁP ÁN|ĐÁP ÁN)[ \t]*[:.]?[ \t]*$/;
function solutionsHeading(text: string): boolean {
  const t = text.trim();
  // capitals only, so a question's own "Lời giải" line keeps starting its solution
  return SOLUTIONS_HEADING.test(t) && t === t.toLocaleUpperCase("vi");
}

/** "Đáp án: 1-C; 2-B; 3.D" → number → letter (or Đ/S string) in order of appearance. */
function keyTable(text: string): { number: number; answer: string }[] {
  const body = ANSWER.exec(text)?.[1] ?? text;
  const out: { number: number; answer: string }[] = [];
  for (const m of body.matchAll(/(\d{1,3})[ \t]*[-–.:)][ \t]*([A-D]|[ĐSTF]{4})(?![\p{L}])/giu))
    out.push({ number: Number(m[1]), answer: m[2]!.toUpperCase() });
  return out;
}

const CHOOSE_LEAD = /^[ \t\u00a0]*Chọn[ \t]*[:.]?[ \t]*([A-D])\b[ \t]*[.:,;]?[ \t]*/i;

interface Solution {
  /** "Chọn C" at the start, or the key table's entry */
  answer: string | null;
  text: string;
}

const NO_MCQ_KEY = "Không nhận ra đáp án đúng";
const NO_TF_KEY = "Không nhận ra ý nào Đúng/Sai";

/** Put a solution (and the key it gives) on its question; a different key is left for the teacher. */
function attachSolution(q: ImportedQuestion, sol: Solution): void {
  if (sol.text) {
    q.body.explanation = q.body.explanation ? `${q.body.explanation}\n\n${sol.text}` : sol.text;
    q.source += `\n[Hướng dẫn giải] ${sol.text}`;
  }
  const key = sol.answer;
  if (!key) return;
  const d = q.body.data;
  if (d.kind === "mcq" && /^[A-D]$/.test(key)) {
    const i = "ABCD".indexOf(key);
    if (d.correct === null) {
      d.correct = i as 0 | 1 | 2 | 3;
      q.issues = q.issues.filter((x) => !x.startsWith(NO_MCQ_KEY));
    } else if (d.correct !== i)
      q.issues.push(
        `Đáp án gạch chân/tô đỏ là ${"ABCD"[d.correct]} nhưng phần hướng dẫn giải ghi ${key}, cần xem lại`,
      );
  } else if (d.kind === "tf" && /^[ĐSTF]{4}$/.test(key)) {
    const values = [...key].map((c) => c === "Đ" || c === "T");
    if (d.correct.every((c) => c === null)) {
      d.correct = values as [boolean, boolean, boolean, boolean];
      q.issues = q.issues.filter((x) => !x.startsWith(NO_TF_KEY));
    } else if (d.correct.some((c, j) => c !== values[j]))
      q.issues.push(`Đáp án đánh dấu khác với phần hướng dẫn giải (${key}), cần xem lại`);
  }
}

/** All questions in the file, in order. */
export function splitQuestions(paragraphs: DocParagraph[]): ImportedQuestion[] {
  const questions: ImportedQuestion[] = [];
  let section: Section | null = null;
  let current: {
    number: number;
    tag: string | undefined;
    section: Section | null;
    paragraphs: Tok[][];
  } | null = null;
  // after "ĐÁP ÁN VÀ HƯỚNG DẪN GIẢI": solutions, keyed by number and occurrence of that number
  let inSolutions = false;
  const keys = new Map<string, string>();
  const solutions = new Map<string, Solution>();
  const seenKey = new Map<number, number>();
  const seenSolution = new Map<number, number>();
  let solution: { key: string; paragraphs: Tok[][] } | null = null;
  const occurrence = (seen: Map<number, number>, n: number) => {
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return `${n}#${k}`;
  };
  const flushSolution = () => {
    if (!solution) return;
    const toks = solution.paragraphs.flatMap((p, i) =>
      i ? [{ k: "c", ch: "\n", marked: false } as Tok, ...p] : p,
    );
    const lead = CHOOSE_LEAD.exec(plain(toks));
    solutions.set(solution.key, {
      answer: lead ? lead[1]!.toUpperCase() : null,
      text: render(toks.slice(lead ? lead[0].length : 0)),
    });
    solution = null;
  };
  const flush = () => {
    if (current && current.paragraphs.some((p) => plain(p).trim() || p.some((t) => t.k !== "c")))
      questions.push(
        blockQuestion(current.paragraphs, current.number, current.tag, current.section),
      );
    current = null;
  };
  for (const p of paragraphs) {
    // a line break inside a paragraph counts as a new line for "Câu n" detection
    const pieces: Tok[][] = [[]];
    for (const t of toTokens(p)) {
      if (t.k === "c" && t.ch === "\n") pieces.push([]);
      else pieces[pieces.length - 1]!.push(t);
    }
    for (const toks of pieces) {
      const text = plain(toks);
      if (!inSolutions && solutionsHeading(text)) {
        flush();
        inSolutions = true;
        continue;
      }
      if (inSolutions) {
        const start = QUESTION_START.exec(text);
        if (start) {
          flushSolution();
          solution = {
            key: occurrence(seenSolution, Number(start[1])),
            paragraphs: [toks.slice(start[0].length)],
          };
        } else if (ANSWER.test(text) && keyTable(text).length) {
          flushSolution();
          for (const k of keyTable(text)) keys.set(occurrence(seenKey, k.number), k.answer);
        } else if (headingKind(text) || SECTION.test(text)) flushSolution();
        else if (solution) solution.paragraphs.push(toks);
        continue;
      }
      const sec = SECTION.exec(text);
      if (sec && !QUESTION_START.test(text)) {
        flush();
        section = { kind: sectionKind(sec), ...partWords(text) };
        continue;
      }
      const named = headingKind(text);
      if (named) {
        // "II - Trắc nghiệm đúng sai" is a heading, not the end of the option above it
        flush();
        section = { kind: named, ...partWords(text) };
        continue;
      }
      const start = QUESTION_START.exec(text);
      if (start) {
        flush();
        current = {
          number: Number(start[1]),
          tag: start[2],
          section,
          paragraphs: [toks.slice(start[0].length)],
        };
      } else if (current) current.paragraphs.push(toks);
    }
  }
  flush();
  flushSolution();
  if (solutions.size || keys.size) {
    const seen = new Map<number, number>();
    for (const q of questions) {
      if (q.number === null) continue;
      const k = occurrence(seen, q.number);
      const sol = solutions.get(k);
      const answer = sol?.answer ?? keys.get(k) ?? null;
      if (sol || answer) attachSolution(q, { answer, text: sol?.text ?? "" });
      // the key table and "Chọn X" must agree too
      const table = keys.get(k);
      if (sol?.answer && table && table !== sol.answer)
        q.issues.push(
          `Bảng đáp án ghi ${table} nhưng lời giải ghi “Chọn ${sol.answer}”, cần xem lại`,
        );
    }
  }
  return questions;
}
