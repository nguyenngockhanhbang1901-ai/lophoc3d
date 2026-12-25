import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readDocx } from "@/lib/exam/docx-reader";
import { splitQuestions } from "@/lib/exam/word-import";
import type { QuestionBody } from "@/lib/exam/questions";
import { ommlToLatex } from "@/lib/exam/omml";
import { writeDocx } from "./docx";
import { examBlocks } from "./exam-doc";
import { collectMacros, expand, withoutComments } from "./macros";
import {
  colorOf,
  columnSpec,
  figuresIn,
  marker,
  parseLatex,
  readyMath,
  type Block,
  type ParseOptions,
} from "./parse";
import { aroundVietnamese, texJob, texProblem, wordOf } from "./tikz";

const words = (l: Block[]): string =>
  l
    .map((b) =>
      b.k === "p"
        ? [...(b.mark ?? []), ...b.inl]
            .map((x) =>
              x.t === "text" ? x.s : x.t === "math" ? `<${x.tex}>` : x.t === "fig" ? "[hình]" : "/",
            )
            .join("")
        : b.k === "table"
          ? b.rows.map((r) => r.map((c) => words(c.blocks)).join("|")).join("//")
          : b.k === "side"
            ? b.cells.map(words).join(" || ")
            : b.k === "choices"
              ? b.options.map((o) => (o.right ? "*" : "") + words(o.blocks)).join(";")
              : "--",
    )
    .join("\n");
const read = (s: string, o?: ParseOptions) => words(parseLatex(s, o).blocks);
const xmlOf = (s: string) =>
  strFromU8(unzipSync(writeDocx(parseLatex(s).blocks).file)["word/document.xml"]!);

describe("reading LaTeX", () => {
  it("leaves comments and the preamble out, writes own commands out", () => {
    expect(withoutComments("a% b\nc 50\\% d\n% x\ne")).toBe("ac 50\\% d\ne");
    const m = collectMacros(
      "\\newcommand{\\vt}[1]{\\vec{#1}}\\def\\R{\\mathbb{R}}$\\vt{a}\\in\\R$",
    );
    expect(expand(m.text, m.macros)).toBe("$\\vec{a}\\in\\mathbb{R}$");
    const d = collectMacros("\\newcommand{\\k}[2][x]{#1+#2}\\k{1} \\k[y]{2}");
    expect(expand(d.text, d.macros)).toBe("x+1 y+2");
    // a command that calls itself is left alone rather than running forever
    const l = collectMacros("\\newcommand{\\a}{\\b}\\newcommand{\\b}{\\a}\\a");
    expect(expand(l.text, l.macros)).toMatch(/^\\[ab]$/);
    expect(
      read("\\documentclass{article}\\usepackage{x}\\begin{document}Chào $x$.\\end{document}hết"),
    ).toBe("Chào <x>.");
  });
  it("paragraphs, looks, signs and old accents", () => {
    expect(read("Một\nhai\n\nba\\par bốn")).toBe("Một hai\nba\nbốn");
    expect(read("``A'' -- B~C 50\\% \\& \\ldots")).toBe("“A” – B\u00a0C 50% & …");
    expect(read("Vi\\d{\\^e}t, \\'{\\^e}, \\dj, \\h{a}")).toBe("Việt, ế, đ, ả");
    const p = parseLatex("\\textbf{a \\textit{b}} {\\color{red} c} d").blocks[0]!;
    expect(p.k === "p" && p.inl).toEqual([
      { t: "text", s: "a ", b: true },
      { t: "text", s: "b", b: true, i: true },
      { t: "text", s: " " },
      { t: "text", s: "c", color: "FF0000" },
      { t: "text", s: " d" },
    ]);
  });
  it("formulas in every form; lines that stand under each other keep their sign", () => {
    expect(read("$a$ \\(b\\) \\[c\\] $$d$$ \\begin{equation*}e\\end{equation*}")).toBe(
      "<a> <b>\n<c>\n<d>\n<e>",
    );
    expect(readyMath("\\begin{align*}a&=b\\\\&=c\\label{x}\\end{align*}")).toBe(
      "\\begin{gathered}a \\& =b \\\\  \\& =c\\end{gathered}",
    );
    expect(read("$\\heva{&x=1\\\\&y=2}$")).toBe(
      "<\\left\\{\\begin{gathered}x=1 \\\\ y=2\\end{gathered}\\right.>",
    );
    expect(read("giá \\$5 và $\\text{a $b$}$")).toBe("giá $5 và <\\text{a $b$}>");
  });
  it("tables: column lines, joined cells, \\cline, a table written as an array", () => {
    expect(columnSpec("|l|*{2}{c|}p{2cm}")).toMatchObject({
      columns: [{ align: "left" }, { align: "center" }, { align: "center" }, { width: 56.7 }],
      lines: [true, true, true, true, false],
    });
    const t = parseLatex(
      "\\begin{tabular}{|c|c|c|}\\hline\\multirow{2}{*}{A}&\\multicolumn{2}{c|}{B}\\\\\\cline{2-3}&$1$&2\\\\\\hline\\end{tabular}",
    ).blocks[0]!;
    if (t.k !== "table") throw new Error();
    expect(t.rows.map((r) => r.map((c) => [c.span, c.rows, c.covered, c.top, c.bottom]))).toEqual([
      [
        [1, 2, false, true, false],
        [2, 1, false, true, true],
      ],
      [
        [1, 1, true, false, true],
        [1, 1, false, true, true],
        [1, 1, false, true, true],
      ],
    ]);
    expect(read("$$\\begin{array}{|c|c|}\\hline x&1\\\\\\hline\\end{array}$$")).toBe("<x>|<1>");
    // an ampersand of a formula inside a cell does not cut it
    expect(read("\\begin{tabular}{cc}$\\begin{matrix}1&2\\end{matrix}$&b\\end{tabular}")).toBe(
      "<\\begin{matrix}1&2\\end{matrix}>|b",
    );
  });
  it("lists with the marks asked for", () => {
    expect(marker("\\alph*)", 2, 0)).toBe("b)");
    expect(marker("a)", 3, 0)).toBe("c)");
    expect(marker("Bài 1.", 4, 0)).toBe("Bài 4.");
    expect(marker(null, 2, 1)).toBe("b)");
    expect(
      read(
        "\\begin{enumerate}[label=\\alph*), leftmargin=1cm]\\item một\\item hai \\begin{itemize}\\item x\\end{itemize}\\end{enumerate}",
      ),
    ).toBe("a)một\nb)hai\n–x");
  });
  it("questions of ex_test, with or without solutions", () => {
    const s =
      "\\begin{ex}Hỏi?\\choice{\\True $1$}{2}{3}{4}\\loigiai{Vì thế.}\\end{ex}\\begin{ex}Ý\\choiceTF{\\True a}{b}{\\True c}{d}\\shortans{$5$}\\end{ex}";
    expect(read(s)).toBe(
      "Câu 1. Hỏi?\n*<1>;2;3;4\nLời giải\nVì thế.\nCâu 2. Ý\n*a;b;*c;d\nĐáp án: <5>",
    );
    expect(read(s, { solutions: false })).not.toContain("Vì thế");
    expect(read("\\begin{ex}\\immini{Đề}{\\begin{tikzpicture}\\end{tikzpicture}}\\end{ex}")).toBe(
      "Câu 1. Đề || [hình]",
    );
  });
  it("pictures keep what they need; files are put in; unknown commands are named", () => {
    const p = parseLatex(
      "\\definecolor{xanh}{RGB}{0,0,255}\\tikzset{a/.style={red}}\\begin{document}\\input{phan1}\\la{chữ}\\includegraphics[width=0.5\\textwidth]{img/h1.png}\\end{document}",
      { files: new Map([["phan1", "\\begin{tikzpicture}\\draw(0,0);\\end{tikzpicture}"]]) },
    );
    expect(p.unknown).toEqual(["\\la"]);
    expect(p.figures).toMatchObject([
      { kind: "tikz", preamble: "\\definecolor{xanh}{RGB}{0,0,255}\n\\tikzset{a/.style={red}}" },
      { kind: "file", name: "img/h1.png", width: 241 },
    ]);
    expect(figuresIn(p.blocks)).toEqual(p.figures);
    expect(colorOf("red!50", new Map())).toBe("FF8080");
  });
  it("minipages stand side by side, broken input ends", () => {
    expect(
      read(
        "\\begin{minipage}{0.5\\textwidth}A\\end{minipage}\\hfill\\begin{minipage}{0.4\\textwidth}B\\end{minipage}",
      ),
    ).toBe("A || B");
    for (const s of [
      "$a",
      "{b",
      "\\begin{ex}c",
      "\\frac",
      "\\textbf",
      "}",
      "\\begin{tabular}",
      "\\",
    ])
      expect(() => writeDocx(parseLatex(s).blocks)).not.toThrow();
  });
});

describe("TikZ for the browser", () => {
  it("takes Vietnamese words around TeX and loads what is used", () => {
    const t = aroundVietnamese("\\node{Mặt đáy $S$};");
    expect(t).toMatch(/^\\node\{\\VNw\{Mat\}\{004d1eb70074\} \\VNw\{day\}\{[0-9a-f]+\} \$S\$\};$/);
    expect(wordOf(/day\}\{([0-9a-f]+)/.exec(t)![1]!)).toBe("đáy");
    const j = texJob({
      kind: "tikz",
      code: "\\usetikzlibrary{hobby,khongco}\\tkzTabInit{}{}\\tkzDefPoint(0,0){A}",
      preamble: "",
    });
    expect(Object.keys(JSON.parse(j.options.texPackages))).toEqual([
      "tkz-tab",
      "tkz-euclide",
      "amsmath",
      "amssymb",
    ]);
    expect(j.options.tikzLibraries).toContain("hobby");
    expect(j.options.tikzLibraries).not.toContain("khongco");
    expect(j.code).not.toContain("usetikzlibrary");
    expect(texProblem("x\n! Undefined control sequence.\nl.9 \\draw \\foo\n  bar")).toBe(
      "lệnh \\foo chưa được định nghĩa",
    );
  });
});

describe("the Word file", () => {
  it("formulas are Equation, tables are tables; a formula nobody can read stays, in red", () => {
    const r = writeDocx(parseLatex("$\\frac{1}{2}$ và $\\khong{x}$").blocks);
    expect([r.formulas, r.failed]).toEqual([1, ["\\khong{x}"]]);
    const xml = strFromU8(unzipSync(r.file)["word/document.xml"]!);
    expect(xml).toContain("<m:f>");
    expect(xml).toContain("$\\khong{x}$");
    const table = xmlOf(
      "\\begin{tabular}{|c|c|}\\hline\\multicolumn{2}{|c|}{a<b}\\\\\\hline\\end{tabular}",
    );
    expect(table).toContain('<w:gridSpan w:val="2"/>');
    expect(table).toContain("a&lt;b");
    const doc = new DOMParser().parseFromString(table, "application/xml");
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
  });
  it("short options share a line, long ones do not", () => {
    const rows = (o: string[]) =>
      xmlOf(`\\choice${o.map((x) => `{${x}}`).join("")}`).split("<w:p>").length - 1;
    expect(rows(["$1$", "$2$", "$3$", "$4$"])).toBe(1);
    expect(rows(Array(4).fill("một phương án vừa phải"))).toBe(2);
    expect(rows(Array(4).fill("một phương án rất dài, dài hơn hẳn nửa dòng của trang giấy"))).toBe(
      4,
    );
  });
  it("questions of the site come back through the importer with their keys", () => {
    const bodies: QuestionBody[] = [
      {
        stem: "Tính $\\dfrac{1}{2}+x$?",
        media: null,
        explanation: "",
        data: { kind: "mcq", options: ["$1$", "$2$", "$3$", "$4$"], correct: 2 },
      },
      {
        stem: "Xét",
        media: null,
        explanation: "Dễ.",
        data: { kind: "tf", statements: ["p", "q", "r", "s"], correct: [true, false, false, true] },
      },
      {
        stem: "Đếm",
        media: null,
        explanation: "",
        data: { kind: "short", mode: "number", answers: ["2,5"], tolerance: null },
      },
    ];
    const file = writeDocx(examBlocks("Đề", bodies, true).blocks).file;
    const text = strFromU8(unzipSync(file)["word/document.xml"]!);
    expect(text).toContain("ĐSSĐ");
    const back = splitQuestions(readDocx(file).paragraphs);
    expect(back.map((q) => q.body.data)).toMatchObject([
      { kind: "mcq", correct: 2 },
      { kind: "tf", correct: [true, false, false, true] },
      { kind: "short", answers: ["2,5"] },
    ]);
    const plain = writeDocx(examBlocks("Đề", bodies, false).blocks, { marks: false }).file;
    expect(strFromU8(unzipSync(plain)["word/document.xml"]!)).not.toMatch(/FF0000|Đáp án|Dễ/);
    const math = new DOMParser()
      .parseFromString(text, "application/xml")
      .getElementsByTagNameNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/math",
        "oMath",
      );
    expect(ommlToLatex(math[0]!)).toContain("\\frac{1}{2}");
  });
});
