// Questions written by an AI as LaTeX in the manner of the ex_test package, compiled into questions
// of the site (pure). LaTeX instead of JSON: no backslash is lost on the way, and of a reply that
// was cut off every whole \begin{ex}…\end{ex} can still be used.
import { argument, skipSpace } from "@/lib/latex/macros";
import { fromLatex } from "@/lib/latex/site-text";
import {
  questionBodySchema,
  questionGaps,
  type QuestionBody,
  type QuestionKind,
} from "./questions";

export const TEX_FORMAT =
  "Trả lời bằng LaTeX thuần, không JSON, không Markdown, không lời dẫn. Mỗi câu là một khối đúng mẫu sau:\n" +
  "\\begin{ex}\n\\muc{1}\n\\dang{tên dạng toán cụ thể}\nNội dung đề bài.\n" +
  "\\choice{phương án}{\\True phương án đúng}{phương án}{phương án}\n\\loigiai{Lời giải.}\n\\end{ex}\n" +
  "\\muc là số của mục được giao. Trắc nghiệm: \\choice có đúng 4 nhóm ngoặc, đúng một nhóm bắt đầu bằng \\True, không ghi A. B. C. D. " +
  "Đúng sai: thay \\choice bằng \\choiceTF{ý a}{ý b}{ý c}{ý d}, ý đúng bắt đầu bằng \\True, không ghi a) b), không viết chữ Đúng hay Sai vào ý. " +
  "Trả lời ngắn: thay bằng \\shortans{đáp số}, là một số tối đa 4 kí tự kể cả dấu phẩy và dấu trừ. " +
  "Mọi công thức đặt giữa hai dấu $, số thập phân viết $2{,}5$, hệ phương trình và hàm nhiều công thức dùng \\begin{cases}, bảng số liệu dùng \\begin{tabular}. " +
  "Muốn xuống dòng thì để một dòng trống. Không dùng tikz, không tự định nghĩa lệnh, mọi ngoặc { } phải đóng đủ. ";

export interface TexQuestion {
  no: number;
  kind: QuestionKind;
  /** the dạng toán as the AI names it */
  type: string;
  body: QuestionBody;
  /** says it uses the sample's picture; `body.media` is for the caller to fill in */
  figure: boolean;
}

/** The commands of one question taken out of its text. */
function take(s: string, name: string, groups: number): { args: string[]; rest: string } | null {
  const m = new RegExp(`\\\\${name}(?![A-Za-z])`).exec(s);
  if (!m) return null;
  let at = m.index + m[0].length;
  // \choice[2], \shortans[oly]
  const o = skipSpace(s, at);
  if (s[o] === "[") at = s.indexOf("]", o) + 1 || at;
  const args: string[] = [];
  for (let i = 0; i < groups; i++) {
    if (s[skipSpace(s, at)] !== "{") return null;
    const [a, next] = argument(s, at);
    args.push(a);
    at = next;
  }
  return { args, rest: s.slice(0, m.index) + "\n\n" + s.slice(at) };
}
const TRUE = /^\s*\\True(?![A-Za-z])\s*/;
const label = (s: string, mark: RegExp) => fromLatex(s.replace(TRUE, "")).replace(mark, "");
/** "Đúng"/"Sai" left at the end of a statement would tell the answer. */
const NO_VERDICT = /[\s.,;:–-]*[([]?\s*(?:Đúng|Sai|ĐÚNG|SAI)\s*[)\]]?\s*\.?$/u;

function readOne(source: string, index: number): TexQuestion | null {
  let s = source.replace(/^\s*(?:\[[^\]]*\]|%[^\n]*\n)/, "");
  const pull = (name: string, groups = 1) => {
    const got = take(s, name, groups);
    if (got) s = got.rest;
    return got?.args ?? null;
  };
  // the solution first: it may hold anything
  const solution = pull("loigiai")?.[0] ?? "";
  const no = Number(pull("muc")?.[0]) || index + 1;
  const type = fromLatex(pull("dang")?.[0] ?? "").slice(0, 200);
  const figure = /\\hinhmau(?![A-Za-z])/.test(s);
  s = s.replace(/\\hinhmau(?![A-Za-z])(?:\{\})?/g, "");
  if (/\\begin\{tikzpicture\}|\\includegraphics/.test(s)) return null;
  const tf = pull("choiceTF[ntb]?", 4);
  const mcq = tf ? null : pull("choice", 4);
  const short = tf || mcq ? null : pull("shortans");
  let data: unknown;
  if (tf)
    data = {
      kind: "tf",
      statements: tf.map((x) => label(x, /^[a-d][.)]\s*/).replace(NO_VERDICT, "")),
      correct: tf.map((x) => TRUE.test(x)),
    };
  else if (mcq) {
    const options = mcq.map((x) => label(x, /^[A-D][.)]\s*/));
    const right = mcq.flatMap((x, i) => (TRUE.test(x) ? [i] : []));
    if (right.length !== 1 || new Set(options).size !== 4) return null;
    data = { kind: "mcq", options, correct: right[0] };
  } else if (short) {
    const n = short[0]!.replace(/[$\s{}~]|\\[,;!]/g, "").replace("−", "-");
    if (!/^-?\d+(?:[.,]\d+)?$/.test(n)) return null;
    data = { kind: "short", mode: "number", answers: [n.replace(".", ",")], tolerance: null };
  } else return null;
  const body = questionBodySchema.safeParse({
    stem: fromLatex(s),
    media: null,
    explanation: fromLatex(solution),
    data,
  });
  if (!body.success || questionGaps(body.data).length) return null;
  return { no, kind: body.data.data.kind, type, body: body.data, figure };
}

/** Every whole question of a reply, in its order. */
export function readTexQuestions(text: string): TexQuestion[] {
  const out: TexQuestion[] = [];
  const re = /\\begin\{ex\}([\s\S]*?)\\end\{ex\}/g;
  let i = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const q = readOne(m[1]!, i++);
    if (q) out.push(q);
  }
  return out;
}
