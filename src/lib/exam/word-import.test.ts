import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readDocx, isRedColor } from "./docx-reader";
import { splitQuestions, normalizeLatexDelimiters } from "./word-import";

const file = new Uint8Array(
  readFileSync(resolve(process.cwd(), "src/lib/exam/__fixtures__/de-mau.docx")),
);

describe("Word import", () => {
  const doc = readDocx(file);
  const qs = splitQuestions(doc.paragraphs);

  it("Đúng / Sai typed after each statement is the key and does not stay in the question", () => {
    const xml = [
      ["Câu 1. Xét tính đúng sai:", ""],
      ["a) 1 + 1 = 2 ", "Đúng"],
      ["b) 1 + 1 = 3 ", "Sai"],
      ["c) 2 > 1. ", "Đúng"],
      ["d) 2 = 1 ", "Sai"],
    ]
      .map(
        ([t, v]) =>
          `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r>${v ? `<w:r><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t>${v}</w:t></w:r>` : ""}</w:p>`,
      )
      .join("");
    const bytes = zipSync({
      "word/document.xml": strToU8(
        `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${xml}</w:body></w:document>`,
      ),
    });
    const [q] = splitQuestions(readDocx(bytes).paragraphs);
    expect(q!.body.data).toEqual({
      kind: "tf",
      statements: ["1 + 1 = 2", "1 + 1 = 3", "2 > 1", "2 = 1"],
      correct: [true, false, true, false],
    });
    expect(q!.issues).toEqual([]);
  });

  it("finds every question", () => {
    expect(qs.map((q) => q.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(qs.map((q) => q.body.data.kind)).toEqual([
      "mcq",
      "mcq",
      "mcq",
      "mcq",
      "tf",
      "short",
      "short",
    ]);
  });

  it("reads underlined answers and Word equations", () => {
    const q = qs[0]!;
    expect(q.body.data).toMatchObject({ kind: "mcq", correct: 0 });
    expect(q.body.stem).toContain("$x=\\frac{1}{2}+\\sqrt{3}$");
    expect(q.body.data.kind === "mcq" && q.body.data.options).toEqual([
      "AB // (SCD)",
      "AB cắt (SCD)",
      "AB ⊂ (SCD)",
      "AB ⊥ (SCD)",
    ]);
    expect(q.issues).toEqual([]);
  });

  it("reads red answers from options on one line and ignores 'điểm A.' in the stem", () => {
    const q = qs[1]!;
    expect(q.body.stem).toBe(
      "Cho điểm A. Đường thẳng d đi qua A và song song với $\\Delta$. Giá trị của $2^3$ là",
    );
    expect(q.body.data).toMatchObject({ kind: "mcq", options: ["6", "8", "9", "12"], correct: 1 });
  });

  it("reads options in a table, \\( \\) formulas, level tag and the figure", () => {
    const q = qs[2]!;
    expect(q.level).toBe("th");
    expect(q.body.stem).toBe("Cho hình vẽ. Vectơ $\\overrightarrow{AB}$ bằng");
    expect(q.body.data).toMatchObject({ kind: "mcq", correct: 2 });
    expect(q.body.data.kind === "mcq" && q.body.data.options[2]).toBe("$\\overrightarrow{DC}$");
    expect(q.mediaPath).toMatch(/^word\/media\//);
    expect(doc.media.has(q.mediaPath!)).toBe(true);
  });

  it("uses 'Đáp án:' lines and keeps the solution", () => {
    const q = qs[3]!;
    expect(q.body.data).toMatchObject({ kind: "mcq", correct: 1 });
    expect(q.body.stem).toBe("Rút gọn ${\\left(a+b\\right)}^{2}$");
    expect(q.body.explanation).toBe("Ta có $(a+b)^2 = a^2 + 2ab + b^2$.");
  });

  it("reads true/false statements from underlined letters", () => {
    const q = qs[4]!;
    expect(q.body.data).toMatchObject({ kind: "tf", correct: [true, true, false, true] });
    expect(q.body.data.kind === "tf" && q.body.data.statements[0]).toBe(
      "SO là giao tuyến của (SAC) và (SBD)",
    );
  });

  it("reads short answers by number or by words", () => {
    expect(qs[5]!.body.data).toMatchObject({ kind: "short", mode: "number", answers: ["3,5"] });
    expect(qs[6]!.body.data).toMatchObject({ kind: "short", mode: "text", answers: ["song song"] });
  });

  it("produces formulas KaTeX can typeset", async () => {
    const katex = (await import("katex")).default;
    const { mathLines } = await import("./math-text");
    const texts = qs.flatMap((q) => [
      q.body.stem,
      q.body.explanation,
      ...(q.body.data.kind === "mcq"
        ? q.body.data.options
        : q.body.data.kind === "tf"
          ? q.body.data.statements
          : []),
    ]);
    let formulas = 0;
    for (const t of texts)
      for (const p of mathLines(t).flat())
        if (p.type !== "text") {
          formulas++;
          expect(() =>
            katex.renderToString(p.tex, {
              throwOnError: true,
              macros: { "\\ss": "\\mathrel{/\\mkern-5mu/}" },
            }),
          ).not.toThrow();
        }
    expect(formulas).toBeGreaterThan(8);
  });

  it("helpers", () => {
    expect(isRedColor("FF0000")).toBe(true);
    expect(isRedColor("C00000")).toBe(true);
    expect(isRedColor("000000")).toBe(false);
    expect(isRedColor("auto")).toBe(false);
    expect(normalizeLatexDelimiters("a \\(x^2\\) và \\[y\\]")).toBe("a $x^2$ và $$y$$");
  });

  it("rejects files that are not .docx", () => {
    expect(() => readDocx(new Uint8Array([1, 2, 3]))).toThrow(/docx/);
  });
});

// MathType objects in this fixture are sample equations from the MIT-licensed `mathtype` gem
// (github.com/jure/mathtype, spec/fixtures), embedded the way Word stores them.
describe("Word import with MathType equations", () => {
  const doc = readDocx(
    new Uint8Array(
      readFileSync(resolve(process.cwd(), "src/lib/exam/__fixtures__/de-mathtype.docx")),
    ),
  );
  const qs = splitQuestions(doc.paragraphs);

  it("converts MathType 4–7 equations in the stem", () => {
    const q = qs[0]!;
    expect(q.body.stem).toContain("$\\frac{-b\\pm \\sqrt{b^{2}-4ac}}{2a}$");
    expect(q.body.stem).toContain("$\\sqrt[3]{27}$");
    expect(q.body.data).toMatchObject({ kind: "mcq", correct: 1 });
    expect(q.issues).toEqual([]);
  });

  it("converts Equation Editor 3.0 equations in the options", () => {
    const q = qs[1]!;
    expect(q.body.data.kind === "mcq" && q.body.data.options).toEqual([
      "$\\sigma_{t}=\\sqrt{\\sigma_{R}^{2}+\\sigma_{P}^{2}}$",
      "$D=\\left| K1-K2 \\right|$",
      "$\\frac{2\\,\\text{d}}{204\\,\\text{d}}\\cdot 100\\,\\%=0{,}98\\,\\%$",
      "$A=\\lim_{\\begin{array}{l}n\\to \\infty \\\\ \\Delta x_{k}\\to 0\\end{array}} \\sum_{k=1}^{n} f({\\tilde{x}}_{k})\\Delta x_{k}$",
    ]);
    expect(q.body.data).toMatchObject({ correct: 0 });
  });

  it("flags an equation it cannot read instead of dropping it", () => {
    expect(qs[2]!.issues.some((i) => i.includes("MathType"))).toBe(true);
  });
});

describe("solutions section and part headings", () => {
  // a line of text; "*x*" marks x as underlined/red
  const line = (s: string) =>
    s
      .split(/(\*[^*]+\*)/)
      .filter(Boolean)
      .map((part) =>
        part.startsWith("*")
          ? { kind: "text" as const, text: part.slice(1, -1), marked: true }
          : { kind: "text" as const, text: part, marked: false },
      );

  it("reads the teacher's sample: 8 questions with keys and worked solutions", () => {
    const doc = readDocx(
      new Uint8Array(
        readFileSync(resolve(process.cwd(), "src/lib/exam/__fixtures__/de-co-huong-dan-giai.docx")),
      ),
    );
    const qs = splitQuestions(doc.paragraphs);
    expect(qs.map((q) => q.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(qs.every((q) => q.body.data.kind === "mcq")).toBe(true);
    expect(qs.map((q) => (q.body.data.kind === "mcq" ? "ABCD"[q.body.data.correct!] : ""))).toEqual(
      ["C", "B", "B", "B", "B", "B", "D", "D"],
    );
    expect(qs.flatMap((q) => q.issues)).toEqual([]);
    expect(qs[0]!.body.explanation).toMatch(/^Có \$4\$ cách xác định một mặt phẳng/);
    expect(qs[0]!.body.explanation).not.toMatch(/Chọn/);
  });

  it("keeps a part heading out of the option above it and uses it as the part's kind", () => {
    const qs = splitQuestions([
      line("I. TRẮC NGHIỆM NHIỀU LỰA CHỌN"),
      line("Câu 1. Chọn số chẵn"),
      line("*A.* 2"),
      line("B. 3"),
      line("C. 5"),
      line("D. 7"),
      line("II - Trắc nghiệm đúng sai"),
      line("Câu 1. Cho hàm số"),
      line("*a)* Ý một"),
      line("b) Ý hai"),
      line("*c)* Ý ba"),
      line("d) Ý bốn"),
      line("III. Trả lời ngắn"),
      line("Câu 1. Tính 2+3"),
      line("Đáp án: 5"),
    ]);
    expect(qs.map((q) => q.body.data.kind)).toEqual(["mcq", "tf", "short"]);
    const d = qs[0]!.body.data;
    expect(d.kind === "mcq" && d.options[3]).toBe("7");
    expect(qs.flatMap((q) => q.issues)).toEqual([]);
  });

  it("matches solutions when numbering restarts per part, and flags a disagreeing key", () => {
    const qs = splitQuestions([
      line("PHẦN I"),
      line("Câu 1. Một"),
      line("A. 1"),
      line("B. 2"),
      line("C. 3"),
      line("D. 4"),
      line("Câu 2. Hai"),
      line("*A.* 1"),
      line("B. 2"),
      line("C. 3"),
      line("D. 4"),
      line("PHẦN II"),
      line("Câu 1. Ba"),
      line("a) x"),
      line("b) y"),
      line("c) z"),
      line("d) t"),
      line("HƯỚNG DẪN GIẢI"),
      line("Đáp án: 1-D; 2-B"),
      line("Câu 1. Chọn D. Vì bốn."),
      line("Câu 2. Chọn B. Vì hai."),
      line("Câu 1. Đáp án ĐSĐS. Vì vậy."),
    ]);
    expect(qs).toHaveLength(3);
    expect(qs[0]!.body.data).toMatchObject({ kind: "mcq", correct: 3 });
    expect(qs[0]!.body.explanation).toBe("Vì bốn.");
    expect(qs[0]!.issues).toEqual([]);
    // marked A, but the solution says B
    expect(qs[1]!.issues.some((i) => /hướng dẫn giải ghi B/.test(i))).toBe(true);
    expect(qs[2]!.body.explanation).toBe("Đáp án ĐSĐS. Vì vậy.");
  });

  it("keeps a question's own mixed-case “Lời giải” line as its solution", () => {
    const qs = splitQuestions([
      line("Câu 1. Một"),
      line("*A.* 1"),
      line("B. 2"),
      line("C. 3"),
      line("D. 4"),
      line("Lời giải"),
      line("Vì một."),
      line("Câu 2. Hai"),
      line("*A.* 1"),
      line("B. 2"),
      line("C. 3"),
      line("D. 4"),
    ]);
    expect(qs).toHaveLength(2);
    expect(qs[0]!.body.explanation).toBe("Vì một.");
  });
});

describe("figures placed after the options", () => {
  const t = (text: string, marked = false) => ({ kind: "text" as const, text, marked });
  const img = (path: string) => ({ kind: "image" as const, path });

  it("takes a picture after the đúng/sai statements as the figure", () => {
    const [q] = splitQuestions([
      [t("Câu 1. Cho hình chóp S.ABCD có đáy là hình bình hành.")],
      [t("a) "), t("SA ⊥ (ABCD)", true)],
      [t("b) AB // (SCD)")],
      [t("c) "), t("SC cắt BD", true)],
      [t("d) AC ⊥ BD")],
      [img("word/media/image1.png")],
      [t("Lời giải")],
      [t("Vì AB // CD.")],
    ]);
    expect(q!.body.data.kind).toBe("tf");
    expect(q!.mediaPath).toBe("word/media/image1.png");
    expect(q!.issues).toEqual([]);
    expect(q!.body.data.kind === "tf" && q!.body.data.statements[3]).toBe("AC ⊥ BD");
  });

  it("takes a picture from a table cell beside the statements (same paragraph)", () => {
    const [q] = splitQuestions([
      [t("Câu 2. Cho hình lập phương.")],
      [
        t("a) "),
        t("Đúng một", true),
        t(" b) Sai hai c) Sai ba d) Sai bốn "),
        img("word/media/image2.png"),
      ],
    ]);
    expect(q!.mediaPath).toBe("word/media/image2.png");
    expect(q!.issues).toEqual([]);
  });

  it("keeps one picture per option when the options are pictures", () => {
    const [q] = splitQuestions([
      [t("Câu 3. Hình nào là hình chóp tứ giác?")],
      [t("A. "), img("word/media/a.png")],
      [t("B. "), img("word/media/b.png")],
      [t("C. "), img("word/media/c.png")],
      [t("D. "), img("word/media/d.png")],
      [t("Đáp án: B")],
    ]);
    expect(q!.mediaPath).toBeNull();
    expect(q!.optionMediaPaths).toEqual([
      "word/media/a.png",
      "word/media/b.png",
      "word/media/c.png",
      "word/media/d.png",
    ]);
    expect(q!.issues).toEqual([]);
  });

  it("keeps the picture of each đúng/sai statement, besides the question's figure", () => {
    const [q] = splitQuestions([
      [t("Câu 4. Cho hình chóp S.ABCD như hình."), img("word/media/fig.png")],
      [t("a) "), t("Hình 1 là hình chóp", true), img("word/media/1.png")],
      [t("b) Hình 2 là lăng trụ"), img("word/media/2.png")],
      [t("c) "), t("Hình 3 là hộp", true), img("word/media/3.png")],
      [t("d) Hình 4 là tứ diện đều"), img("word/media/4.png")],
    ]);
    expect(q!.body.data.kind).toBe("tf");
    expect(q!.mediaPath).toBe("word/media/fig.png");
    expect(q!.optionMediaPaths).toEqual([
      "word/media/1.png",
      "word/media/2.png",
      "word/media/3.png",
      "word/media/4.png",
    ]);
    expect(q!.issues).toEqual([]);
  });

  it("keeps pictures of only some statements", () => {
    const [q] = splitQuestions([
      [t("Câu 5. Xét các hình sau.")],
      [t("a) "), t("Ý một", true), img("word/media/1.png")],
      [t("b) Ý hai")],
      [t("c) Ý ba"), img("word/media/3.png")],
      [t("d) Ý bốn")],
      [t("Đáp án: ĐSSS")],
    ]);
    expect(q!.mediaPath).toBeNull();
    expect(q!.optionMediaPaths).toEqual(["word/media/1.png", null, "word/media/3.png", null]);
  });
});

describe("Word import: tự luận", () => {
  const docOf = (lines: string[]) =>
    readDocx(
      zipSync({
        "word/document.xml": strToU8(
          `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines
            .map(
              (t) =>
                `<w:p>${t
                  .split("|")
                  .map((part, i) =>
                    i % 2
                      ? `<w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${part}</w:t></w:r>`
                      : `<w:r><w:t xml:space="preserve">${part}</w:t></w:r>`,
                  )
                  .join("")}</w:p>`,
            )
            .join("")}</w:body></w:document>`,
        ),
      }),
    ).paragraphs;

  it("reads Phần III Tự luận as written questions, a)–b) parts and points included", () => {
    const qs = splitQuestions(
      docOf([
        "PHẦN I. TRẮC NGHIỆM",
        "Câu 1. 1 + 1 bằng",
        "|A.| 2 B. 3 C. 4 D. 5",
        "PHẦN II. ĐÚNG SAI",
        "Câu 1. Xét các mệnh đề",
        "|a)| 1 &lt; 2 b) 2 &lt; 1 |c)| 3 &gt; 2 d) 0 &gt; 1",
        "PHẦN III. TỰ LUẬN",
        "Câu 1 (1 điểm). Cho hình chóp S.ABCD.",
        "a) Tìm giao tuyến của (SAC) và (SBD).",
        "b) Tìm giao tuyến của (SAB) và (SCD).",
        "Lời giải",
        "a) SO với O là giao điểm của AC và BD.",
        "Câu 2. (0,5 điểm) Tính giới hạn của dãy số.",
        "Đáp số: 2",
      ]),
    );
    expect(qs.map((q) => [q.body.data.kind, q.essay])).toEqual([
      ["mcq", false],
      ["tf", false],
      ["short", true],
      ["short", true],
    ]);
    const [, , a, b] = qs;
    expect(a!.points).toBe(1);
    expect(a!.body.stem).toBe(
      "Cho hình chóp S.ABCD.\na) Tìm giao tuyến của (SAC) và (SBD).\nb) Tìm giao tuyến của (SAB) và (SCD).",
    );
    expect(a!.body.explanation).toContain("SO với O");
    expect(a!.issues).toEqual([]);
    expect(b!.points).toBe(0.5);
    expect(b!.body.stem).toBe("Tính giới hạn của dãy số.");
    expect(b!.body.explanation).toBe("Đáp số: 2");
    expect(b!.issues).toEqual([]);
  });

  it("four parts a)–d) under Tự luận stay one written question, not đúng/sai", () => {
    const [q] = splitQuestions(
      docOf(["III. Tự luận", "Câu 17. Giải: a) x+1=0 b) x-1=0 c) 2x=0 d) x^2=0"]),
    );
    expect(q!.essay).toBe(true);
    expect(q!.body.data.kind).toBe("short");
  });

  it("a question without options or key outside a short-answer part is tự luận; with a key it is not", () => {
    const qs = splitQuestions(
      docOf([
        "Câu 1. Chứng minh rằng tổng ba góc của tam giác bằng 180 độ.",
        "PHẦN III. TRẢ LỜI NGẮN",
        "Câu 1. Tính 2 + 3.",
        "Đáp án: 5",
        "Câu 2. Tính 2 + 4.",
      ]),
    );
    expect(qs.map((q) => q.essay)).toEqual([true, false, false]);
    expect(qs[1]!.body.data).toMatchObject({ kind: "short", answers: ["5"] });
    // a short answer still waiting for its key is not taken for an essay
    expect(qs[2]!.issues.join(" ")).toContain("Không thấy phương án");
  });
});
