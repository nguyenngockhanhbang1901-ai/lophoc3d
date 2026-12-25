// Questions of the site as a Word exam (pure): Phần I, II, III as in the real exam, numbered from 1
// in each part, formulas as Equation. The same marks the Word importer reads, so a file that was
// downloaded can be edited and brought back.
import type { QuestionBody, QuestionKind } from "@/lib/exam/questions";
import { emptyPara } from "./docx";
import { readyMath, type Block, type Figure, type Inline, type Look, type Para } from "./parse";

/** "Tính $x$ biết…": the site keeps formulas as TeX between dollars. */
export function siteText(s: string, look: Look = {}): Inline[] {
  const out: Inline[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$((?:\\.|[^$\\])+)\$/g;
  let from = 0;
  const words = (t: string) =>
    t.split("\n").forEach((line, i) => {
      if (i) out.push({ t: "br" });
      if (line) out.push({ t: "text", s: line, ...look });
    });
  for (let m = re.exec(s); m; m = re.exec(s)) {
    words(s.slice(from, m.index));
    out.push({ t: "math", tex: readyMath(m[1] ?? m[2]!), display: false });
    from = m.index + m[0].length;
  }
  words(s.slice(from));
  return out;
}

const PART: Record<QuestionKind, string> = {
  mcq: "Câu trắc nghiệm nhiều phương án lựa chọn",
  tf: "Câu trắc nghiệm đúng sai",
  short: "Câu trắc nghiệm trả lời ngắn",
};
const HOW: Record<QuestionKind, string> = {
  mcq: "Mỗi câu hỏi thí sinh chỉ chọn một phương án.",
  tf: "Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.",
  short: "Thí sinh trả lời đáp án của mỗi câu.",
};

export interface ExamDoc {
  blocks: Block[];
  /** the figure of each question that has a picture, for writeDocx */
  pictures: { figure: Figure; src: string }[];
}
export function examBlocks(
  title: string,
  bodies: readonly QuestionBody[],
  /** answers marked, short answers and solutions written out */
  key: boolean,
): ExamDoc {
  const pictures: ExamDoc["pictures"] = [];
  const p = (inl: Inline[], more: Partial<Para> = {}): Para => ({
    ...emptyPara,
    align: "both",
    inl,
    ...more,
  });
  const blocks: Block[] = [p([{ t: "text", s: title }], { style: "title", align: "center" })];
  let part = 0;
  for (const kind of ["mcq", "tf", "short"] as const) {
    const list = bodies.filter((b) => b.data.kind === kind);
    if (!list.length) continue;
    blocks.push(
      p(
        [
          { t: "text", s: `PHẦN ${["I", "II", "III"][part++]}. ${PART[kind]}. `, b: true },
          { t: "text", s: `Thí sinh trả lời từ câu 1 đến câu ${list.length}. ${HOW[kind]}` },
        ],
        {},
      ),
    );
    list.forEach((b, n) => {
      blocks.push(p([{ t: "text", s: `Câu ${n + 1}. `, b: true }, ...siteText(b.stem)]));
      const src = b.media?.kind === "image" ? b.media.src : null;
      if (src) {
        const figure: Figure = { kind: "file", name: `${kind}-${n + 1}` };
        pictures.push({ figure, src });
        blocks.push(p([{ t: "fig", fig: figure }], { align: "center" }));
      }
      const d = b.data;
      const option = (s: string): Block[] => [p(siteText(s), { align: "left" })];
      if (d.kind === "mcq")
        blocks.push({
          k: "choices",
          tf: false,
          options: d.options.map((o, i) => ({ blocks: option(o), right: d.correct === i })),
        });
      else if (d.kind === "tf")
        blocks.push({
          k: "choices",
          tf: true,
          options: d.statements.map((o, i) => ({ blocks: option(o), right: !!d.correct[i] })),
        });
      if (!key) return;
      if (d.kind === "short")
        blocks.push(p([{ t: "text", s: "Đáp án: ", b: true }, ...siteText(d.answers[0] ?? "")]));
      else if (d.kind === "tf")
        blocks.push(
          p([
            { t: "text", s: "Đáp án: ", b: true },
            { t: "text", s: d.correct.map((c) => (c ? "Đ" : "S")).join("") },
          ]),
        );
      if (b.explanation.trim()) {
        blocks.push(p([{ t: "text", s: "Lời giải", b: true }], { align: "center" }));
        blocks.push(p(siteText(b.explanation.trim())));
      }
    });
  }
  blocks.push(p([{ t: "text", s: "---------- HẾT ----------", b: true }], { align: "center" }));
  return { blocks, pictures };
}
