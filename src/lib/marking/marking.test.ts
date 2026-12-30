import { describe, expect, it } from "vitest";
import {
  asFormula,
  applyReply,
  byHand,
  confirmKey,
  guessStudent,
  manyPapers,
  paperBatches,
  splitReply,
  jobSchema,
  keyProblem,
  newPaper,
  onStroke,
  outOfTen,
  paperSchema,
  paperTotal,
  parseRubric,
  recheck,
  setScore,
  turnPage,
  aboutMark,
  movedMark,
  markSchema,
  pointsBeside,
  essayKey,
  outdated,
  rubricText,
  setStep,
  shareByKey,
  sheetFor,
  sheetProblem,
  totalOf,
  type Item,
  type Sheet,
} from "./marking";
import { MARGIN, PHOTO, WIDTH, layoutPaper } from "./layout";
import { askMarking } from "./ai";

const it1 = (kind: Item["kind"], key: string, max = 1, id = "I.1"): Item => ({
  id,
  kind,
  key,
  max,
  guide: "",
});
const sheet: Sheet = {
  code: "104",
  items: [
    it1("mcq", "D", 0.25, "I.1"),
    it1("mcq", "B", 0.25, "I.2"),
    it1("tf", "ĐSĐĐ", 1, "II.1"),
    it1("short", "43,2", 0.5, "III.1"),
    it1("essay", "S = 300√3", 1, "IV.1"),
  ],
};
const paper = () =>
  newPaper(
    "aaaaaaaa-0000-4000-8000-000000000001",
    [
      { path: "a", w: 1000, h: 1400 },
      { path: "b", w: 1000, h: 1400 },
    ],
    1,
  );
const reply = (cau: unknown[], more = {}) =>
  JSON.stringify({ ma_de: "104", ho_ten: "Nguyễn Văn An", cau, loi_phe: "Em làm tốt.", ...more });

describe("comparing answers with the key", () => {
  it("multiple choice", () => {
    expect(shareByKey(it1("mcq", "D"), "d")).toBe(1);
    expect(shareByKey(it1("mcq", "D"), "A")).toBe(0);
    // two letters written: no choice was made
    expect(shareByKey(it1("mcq", "D"), "A D")).toBe(0);
    expect(shareByKey(it1("mcq", ""), "A")).toBeNull();
  });
  it("đúng/sai by the national shares, however it is written", () => {
    const k = it1("tf", "ĐSĐĐ");
    expect(shareByKey(k, "Đ-S-Đ-Đ")).toBe(1);
    expect(shareByKey(k, "Đúng, sai, đúng, đúng")).toBe(1);
    expect(shareByKey(k, "ĐSĐS")).toBe(0.5);
    // the third left blank: the fourth is still the fourth
    expect(shareByKey(k, "ĐS-Đ")).toBe(0.5);
    expect(shareByKey(k, "")).toBe(0);
  });
  it("short answers by value", () => {
    const k = it1("short", "43,2");
    expect(shareByKey(k, "43.20")).toBe(1);
    expect(shareByKey(k, "x = 43,2 m")).toBe(1);
    expect(shareByKey(k, "-43,2")).toBe(0);
    expect(shareByKey(it1("short", "0,5"), "1/2")).toBe(1);
  });
});

describe("the AI's reply", () => {
  it("counts by the key, not by what the AI gave, and keeps written marks in range", () => {
    const p = applyReply(
      paper(),
      [sheet],
      "```json\n" +
        reply([
          {
            id: "I.1",
            doc: "D",
            diem: 0,
            vi_tri: [{ trang: 1, box: [100, 100, 130, 200], loai: "sai" }],
          },
          { id: "I.2", doc: "C", diem: 0.25, nhan_xet: "", vi_tri: [] },
          { id: "II.1", doc: "ĐSĐS", diem: 1 },
          { id: "Phần III câu 1", doc: "43,2", diem: 0 },
          {
            id: "IV.1",
            doc: "300√3",
            diem: 7,
            chac: false,
            nhan_xet: "Thiếu đơn vị.",
            vi_tri: [
              { trang: 2, box: [500, 900, 540, 300], loai: "dung" },
              { trang: 9, box: [0, 0, 1, 1], loai: "sai" },
            ],
          },
        ]) +
        "\n```",
    )!;
    expect(p.status).toBe("done");
    expect(p.results.map((r) => r.score)).toEqual([0.25, 0, 0.5, 0.5, 1]);
    expect(p.results[1]!.note).toContain("Đáp án B");
    expect(p.results[4]!.sure).toBe(false);
    expect(p.marks.map((m) => [m.item, m.page, m.kind])).toEqual([
      ["I.1", 0, "check"],
      ["IV.1", 1, "check"],
    ]);
    expect(p.marks[1]!.x0).toBeLessThan(p.marks[1]!.x1);
    expect(totalOf(p.results, sheet.items)).toEqual({ got: 2.25, max: 3 });
    expect(outOfTen({ got: 2.25, max: 3 })).toBe(7.5);
    expect(paperSchema.safeParse(p).success).toBe(true);
  });
  it("a question the AI forgot is nought and asks for a look", () => {
    const p = applyReply(paper(), [sheet], reply([{ id: "I.1", doc: "D" }]))!;
    expect(p.results).toHaveLength(5);
    expect(p.results[4]).toMatchObject({ score: 0, sure: false });
  });
  it("takes the sheet of the paper's code, and says so when there is none", () => {
    const other = { ...sheet, code: "101", items: [it1("mcq", "A", 0.25, "I.1")] };
    expect(
      applyReply(paper(), [other, sheet], reply([{ id: "I.1", doc: "D" }]))!.results,
    ).toHaveLength(5);
    expect(sheetFor([other, sheet], "Mã đề 0101")).toBe(other);
    const p = applyReply(
      paper(),
      [other, sheet],
      reply([{ id: "I.1", doc: "D" }], { ma_de: "999" }),
    )!;
    expect(p.status).toBe("error");
    expect(p.error).toContain("999");
  });
  it("reads a reply without its object, or with single strokes in formulas", () => {
    const one = { id: "I.1", doc: "D", vi_tri: [] };
    for (const t of [
      JSON.stringify([one]),
      JSON.stringify([{ ma_de: "104", cau: [one] }]),
      String.raw`{"ma_de":"104","cau":[{"id":"I.1","doc":"D","nhan_xet":"$\sqrt{2}$"}]}`.replace(
        "\\\\",
        "\\",
      ),
    ])
      expect(applyReply(paper(), [sheet], t)?.results[0]).toMatchObject({ got: "D", score: 0.25 });
  });
  it("several papers in one reply: each gets its own, with the places on its own pages", () => {
    const s: Sheet = { code: "", items: [it1("short", "5", 10, "1")] };
    const two = [
      { pages: [1, 2], code: "" },
      { pages: [1, 2], code: "" },
      { pages: [1], code: "" },
    ];
    expect(manyPapers(two)).toContain("BÀI 2: ảnh 3 đến ảnh 4");
    const cau = (doc: string, trang: number) => [
      { id: "1", doc, vi_tri: [{ trang, box: [1, 1, 9, 9] }] },
    ];
    const got = (bai: unknown) =>
      splitReply(two, [s], JSON.stringify({ bai })).map((t) => t && JSON.parse(t).cau[0]);
    const r = got([
      { so: 2, cau: cau("6", 4) },
      { so: 1, cau: cau("5", 2) },
      { so: 3, cau: [] },
    ]);
    expect(r[0]).toMatchObject({ doc: "5", vi_tri: [{ trang: 2 }] });
    expect(r[1]).toMatchObject({ doc: "6", vi_tri: [{ trang: 2 }] });
    expect(r[2]).toBeNull();
    // the lines read on the second paper's photos are counted on its own pages
    const withLines = splitReply(
      two,
      [s],
      JSON.stringify({
        bai: [{ so: 2, cau: cau("6", 4), dong: [{ trang: 4, box: [1, 1, 50, 50], chu: "x" }] }],
      }),
    )[1];
    expect(JSON.parse(withLines!).dong).toMatchObject([{ trang: 2 }]);
    // counted within the paper; told twice
    expect(got([{ so: 2, cau: cau("6", 1) }])[1]).toMatchObject({ vi_tri: [{ trang: 1 }] });
    expect(
      got([
        { so: 1, cau: cau("5", 1) },
        { so: 1, cau: cau("6", 1) },
      ])[0],
    ).toBeNull();
    const pages = (n: number) => ({ pages: Array(n).fill(0) });
    expect(paperBatches([1, 1, 1, 1, 5, 4].map(pages)).map((b) => b.length)).toEqual([3, 2, 1]);
  });
  it("nothing usable", () => {
    expect(applyReply(paper(), [sheet], "xin lỗi")).toBeNull();
    expect(applyReply(paper(), [sheet], '{"cau":[]}')).toBeNull();
  });
  it("a changed key counts again without touching written answers", () => {
    const p = applyReply(
      paper(),
      [sheet],
      reply([
        { id: "I.2", doc: "C" },
        { id: "IV.1", doc: "", diem: 0.75 },
      ]),
    )!;
    const items = sheet.items.map((i) => (i.id === "I.2" ? { ...i, key: "C" } : i));
    expect(recheck(p, items).results.map((r) => r.score)).toEqual([0, 0.25, 0, 0, 0.75]);
  });
});

it("reads the key the AI wrote down", () => {
  const s = parseRubric(
    '{"de":[{"ma":104,"cau":[{"id":"i.1","loai":"tn","diem":"0,25","dap_an":"D"},{"id":"I.1","loai":"tn"},{"id":"IV-2","loai":"tl","diem":0.5,"dap_an":"3/5","huong_dan":"a"}]}]}',
  );
  expect(s).toEqual([
    {
      code: "104",
      items: [
        { id: "I.1", kind: "mcq", max: 0.25, key: "D", guide: "", from: "ai" },
        { id: "IV.2", kind: "essay", max: 0.5, key: "3/5", guide: "a", from: "ai" },
      ],
    },
  ]);
  expect(sheetProblem({ code: "", items: [it1("tf", "ĐS")] })).toContain("I.1");
});

it("shows where the AI's own answer differs, and marks nothing before the teacher confirms", () => {
  const q = (id: string, loai: string, dap_an: string, ai_dap_an: string) => ({
    id,
    loai,
    diem: 1,
    dap_an,
    ai_dap_an,
    nguon: "file",
    loi_giai: "Vì…",
  });
  const sheets = parseRubric(
    JSON.stringify({
      de: [
        {
          ma: "",
          cau: [
            q("I.1", "tn", "D", "C"),
            q("I.2", "tn", "D", "D."),
            q("II.1", "ds", "ĐSĐĐ", "Đ-S-Đ-Đ"),
            q("III.1", "tln", "0,5", "1/2"),
            q("IV.1", "tl", "S = 300√3", "S=300√3."),
          ],
        },
      ],
    }),
  );
  expect(sheets[0]!.items.map((i) => i.other)).toEqual([
    "C",
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expect(sheets[0]!.items[0]).toMatchObject({ key: "D", from: "file", solution: "Vì…" });
  const job = { title: "a", classId: null, wishes: "", model: "careful" as const, sheets };
  expect(keyProblem(job)).toBe("Chưa xác nhận đáp án");
  expect(keyProblem(confirmKey(job))).toBe("");
  expect(jobSchema.safeParse(confirmKey(job)).success).toBe(true);
});

it("finds the student by the written name", () => {
  const l = ["Nguyễn Văn An", "Nguyễn Văn Anh", "Trần Thị Bình", "Lê Bình"].map((fullName, i) => ({
    id: String(i),
    fullName,
  }));
  expect(guessStudent("nguyen van an", l)).toBe("0");
  expect(guessStudent("Trần Thị Bính", l)).toBe("2");
  expect(guessStudent("Bình", l)).toBeNull();
  expect(guessStudent("Trần Thị Bình", l, new Set(["2"]))).toBeNull();
  expect(guessStudent("", l)).toBeNull();
});

it("lays remarks in the margin, one under another", () => {
  const p = applyReply(
    paper(),
    [sheet],
    reply([
      {
        id: "I.1",
        doc: "A",
        nhan_xet: "Nhầm dấu khi tính tích vô hướng nên kết quả sai.",
        vi_tri: [{ trang: 1, box: [100, 100, 130, 200] }],
      },
      {
        id: "I.2",
        doc: "C",
        nhan_xet: "Xem lại miền nghiệm của bất phương trình.",
        vi_tri: [{ trang: 1, box: [100, 300, 130, 400] }],
      },
    ]),
  )!;
  const m = (s: string, size: number) => s.length * size * 0.5;
  const [one, two] = layoutPaper(p, sheet.items, { title: "Cuối kì 1", name: "An", date: "" }, m);
  expect(one!.head).toBeGreaterThan(100);
  expect(two!.head).toBe(0);
  const words = one!.shapes.filter((s) => s.t === "text" && s.x > PHOTO && s.y > one!.head);
  const ys = [...new Set(words.map((s) => (s.t === "text" ? s.y : 0)))];
  expect(ys).toEqual([...ys].sort((a, b) => a - b));
  for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThan(20);
  for (const s of words)
    if (s.t === "text") expect(s.x + m(s.s, s.size)).toBeLessThan(PHOTO + MARGIN + 20);
  expect(WIDTH).toBe(PHOTO + MARGIN);
});

it("never sends the key back and says when to wait", async () => {
  const r = await askMarking(
    { apiKey: "AIzaSecret", task: "paper", model: "careful", prompt: "x", images: [] },
    async () =>
      new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 }),
  );
  expect(r.busy).toBe(true);
  expect(JSON.stringify(r)).not.toContain("AIzaSecret");
});

describe("written solutions, step by step", () => {
  const steps = [
    { text: "S = ½ab·sin120° = (√3/4)ab", points: 0.25 },
    { text: "Định lí côsin: a² + b² + ab = 3600", points: 0.25 },
    { text: "a² + b² ≥ 2ab nên ab ≤ 1200, S ≤ 300√3", points: 0.5 },
  ];
  const sheets = parseRubric(
    JSON.stringify({
      de: [
        {
          ma: "",
          cau: [
            {
              id: "Câu 3",
              loai: "tl",
              diem: 5,
              dap_an: "300√3",
              buoc: steps.map((s) => ({ noi_dung: s.text, diem: s.points })),
            },
          ],
        },
      ],
    }),
  );
  const item = sheets[0]!.items[0]!;
  const at = (y: number) => [{ trang: 1, box: [y, 100, y + 30, 400] }];
  const said = (buoc: unknown[]) => JSON.stringify({ cau: [{ id: "3", doc: "", diem: 1, buoc }] });
  const marked = applyReply(
    paper(),
    sheets,
    said([
      { doc: "S = √3/4 ab", diem: 0.25, vi_tri: at(300) },
      { doc: "a² + b² − ab = 3600", diem: 0.9, nhan_xet: "", vi_tri: at(400) },
      { doc: "", diem: 0, nhan_xet: "Chưa dùng bất đẳng thức.", vi_tri: at(500) },
    ]),
  )!;
  it("a question is worth its steps", () => {
    expect(item).toMatchObject({ id: "3", kind: "essay", max: 1, steps });
    expect(rubricText(sheets, "")).toContain("bước 3 (0,5)");
  });
  it("every step is marked on its own and never above its points", () => {
    const r = marked.results[0]!;
    expect(r.steps!.map((s) => s.score)).toEqual([0.25, 0.25, 0]);
    expect(r.score).toBe(0.5);
    expect(marked.marks.map((m) => [m.step, m.kind])).toEqual([
      [0, "check"],
      [1, "check"],
      [2, "ask"],
    ]);
    const words = layoutPaper(
      marked,
      sheets[0]!.items,
      { title: "", name: "", date: "" },
      (s, z) => s.length * z * 0.5,
    ).flatMap((p) => p.shapes.flatMap((s) => (s.t === "text" ? [s.s] : [])));
    expect(words.filter((w) => w === "0,25")).toHaveLength(2);
    expect(words).toContain("Câu 3");
    expect(words.join(" ")).toContain("(−0,5)");
  });
  it("the teacher's correction of a step changes the total and the sign", () => {
    const up = setStep(marked, item, 2, { score: 0.5 });
    expect(up.results[0]).toMatchObject({ score: 1, sure: true });
    expect(up.results[0]!.steps![2]!.note).toBe("");
    expect(up.marks[2]!.kind).toBe("check");
    const down = setStep(up, item, 0, { score: 0 });
    expect(down.results[0]!.score).toBe(0.75);
    expect(down.marks[0]!.kind).toBe("cross");
    expect(paperSchema.safeParse(down).success).toBe(true);
  });
  it("blank, or steps left out", () => {
    const none = applyReply(paper(), sheets, said([]))!;
    expect(none.results[0]).toMatchObject({ score: 0, note: "Chưa làm." });
    expect(none.marks).toEqual([]);
    expect(applyReply(paper(), sheets, said([{ doc: "S", diem: 0.25 }]))!.results[0]!.sure).toBe(
      false,
    );
  });
});

describe("the teacher's pen and the AI on one paper", () => {
  const ink = [{ page: 0, color: "#c81e2b", w: 4, p: [100, 100, 300, 100] }];
  const stamp = {
    id: "m",
    item: "",
    page: 0,
    kind: "check" as const,
    x0: 0.5,
    x1: 0.5,
    y0: 0.5,
    y1: 0.5,
  };
  it("without a key: stamped points add up out of ten, a written mark wins", () => {
    const p = {
      ...paper(),
      marks: [
        { ...stamp, points: 0.5 },
        { ...stamp, id: "n", points: -0.25 },
      ],
    };
    expect(paperTotal(p, [])).toEqual({ got: 0.25, max: 10 });
    expect(paperTotal({ ...p, own: 7.5 }, [])).toEqual({ got: 7.5, max: 10 });
    expect(paperTotal({ ...p, own: 40 }, []).got).toBe(10);
    expect(byHand(p)).toBe(true);
    expect(byHand(paper())).toBe(false);
  });
  it("a paper that came with a mark: corrections are added to it", () => {
    const p = { ...paper(), scan: true, base: 9, marks: [{ ...stamp, points: 0.25 }] };
    expect(paperTotal(p, sheet.items)).toEqual({ got: 9.25, max: 10 });
    expect(paperTotal({ ...p, own: 9.5 }, sheet.items).got).toBe(9.5);
    // nothing is written in the margin: the page keeps its width
    const m = () => 10;
    const h = { title: "", name: "", date: "" };
    expect(layoutPaper(p, sheet.items, h, m)[0]!.w).toBe(PHOTO);
    const done = applyReply(p, [sheet], reply([{ id: "I.1", doc: "D" }]))!;
    expect(paperTotal(done, sheet.items)).toEqual({ got: 0.25, max: 3 });
    expect(layoutPaper(done, sheet.items, h, m)[0]!.w).toBe(WIDTH);
  });
  it("the AI marking afterwards keeps the writing and pays nothing twice", () => {
    const p = applyReply(
      { ...paper(), ink, own: 2, marks: [{ ...stamp, points: 0.5 }] },
      [sheet],
      reply([{ id: "I.1", doc: "D" }]),
    )!;
    expect(p.ink).toEqual(ink);
    expect(p.own).toBe(2);
    expect(p.marks[0]).toEqual(stamp);
    expect(paperTotal({ ...p, own: undefined }, sheet.items).got).toBe(0.25);
    expect(paperSchema.safeParse(p).success).toBe(true);
  });
  it("the writing is drawn with the paper and can be rubbed out", () => {
    const [one, two] = layoutPaper(
      { ...paper(), ink },
      [],
      { title: "", name: "", date: "" },
      () => 10,
    );
    expect(one!.shapes.filter((s) => s.t === "path" && s.w === 4)).toHaveLength(1);
    expect(two!.shapes.filter((s) => s.t === "path" && s.w === 4)).toHaveLength(0);
    expect(onStroke(ink[0]!, 200, 108)).toBe(true);
    expect(onStroke(ink[0]!, 200, 140)).toBe(false);
  });
});

describe("points put right by hand", () => {
  const steps = [0.25, 0.5, 0.25].map((points) => ({ text: "b", points }));
  const essay: Item = { ...it1("essay", "x = 2", 1, "IV.1"), steps };
  const with_ = (scores: number[]) => ({
    ...paper(),
    status: "done" as const,
    results: [
      {
        id: "IV.1",
        got: "",
        score: scores.reduce((a, b) => a + b, 0),
        note: "",
        sure: false,
        steps: scores.map((score) => ({ got: "", score, note: "n" })),
      },
    ],
  });
  it("a written question: its steps add up to what was given", () => {
    const of = (from: number[], to: number) => {
      const r = setScore(with_(from), essay, to).results[0]!;
      return [r.score, ...r.steps!.map((s) => s.score)];
    };
    expect(of([0.25, 0, 0], 0.5)).toEqual([0.5, 0.25, 0.25, 0]);
    expect(of([0.25, 0.5, 0.25], 0.6)).toEqual([0.6, 0.25, 0.35, 0]);
    expect(of([0, 0.5, 0], 9)).toEqual([1, 0.25, 0.5, 0.25]);
    expect(of([0.25, 0.5, 0], 0)).toEqual([0, 0, 0, 0]);
  });
  it("another question keeps nothing against a full mark", () => {
    const p = setScore({ ...paper(), results: [] }, it1("mcq", "D", 0.25), 1);
    expect(p.results).toEqual([{ id: "I.1", got: "", score: 0.25, note: "", sure: true }]);
  });
  it("knows papers marked by a written key that has changed, not by a changed letter", () => {
    const sh: Sheet = { code: "", items: [it1("mcq", "D"), essay] };
    const job = { title: "a", classId: null, wishes: "", model: "careful" as const, sheets: [sh] };
    const p = { ...with_([0, 0, 0]), keyed: essayKey(sh, "") };
    expect(outdated(p, job)).toBe(false);
    const change = (items: Item[]) => ({ ...job, sheets: [{ ...sh, items }] });
    expect(outdated(p, change([it1("mcq", "A"), essay]))).toBe(false);
    expect(outdated(p, change([it1("mcq", "D"), { ...essay, key: "x = 3" }]))).toBe(true);
    expect(outdated({ ...p, keyed: undefined }, change([{ ...essay, key: "x = 3" }]))).toBe(false);
  });
});

describe("a photo turned round", () => {
  const p: ReturnType<typeof newPaper> = {
    ...newPaper(
      paper().id,
      [
        { path: "a", w: 800, h: 400 },
        { path: "b", w: 1, h: 1 },
      ],
      1,
    ),
    marks: [
      { id: "m", item: "1", page: 0, kind: "check", x0: 0.1, x1: 0.2, y0: 0.7, y1: 0.9 },
      { id: "n", item: "2", page: 1, kind: "check", x0: 0.1, x1: 0.2, y0: 0.7, y1: 0.9 },
    ],
    ink: [{ page: 0, color: "#c81e2b", w: 4, p: [0, 500, 1000, 0] }],
  };
  it("signs and strokes stay on what they are about, other pages as they were", () => {
    const t = turnPage(p, 0, 1, { path: "c", w: 400, h: 800 });
    const { x0, x1, y0, y1 } = t.marks[0]!;
    [x0, x1, y0, y1].forEach((v, i) => expect(v).toBeCloseTo([0.1, 0.3, 0.1, 0.2][i]!));
    // bottom left goes to the top left, top right to the bottom right
    expect(t.ink![0]).toMatchObject({ p: [0, 0, 1000, 2000], w: 8 });
    expect(t.marks[1]).toEqual(p.marks[1]);
    expect(t.pages.map((x) => x.path)).toEqual(["c", "b"]);
  });
  it("four quarters, or right and left again, change nothing", () => {
    const back = turnPage(turnPage(p, 0, 1, { path: "c", w: 400, h: 800 }), 0, 3, p.pages[0]!);
    expect(back.ink).toEqual(p.ink);
    expect(back.marks[0]!.x0).toBeCloseTo(0.1);
    expect(back.marks[0]!.y1).toBeCloseTo(0.9);
  });
});

describe("a remark for every sign", () => {
  const steps = [0.5, 0.5].map((points) => ({ text: "b", points }));
  const s: Sheet = { code: "", items: [{ ...it1("essay", "2", 1, "1"), steps }] };
  const m = (t: string) => t.length * 10;
  const head = { title: "", name: "", date: "" };
  it("asks for and keeps what was done well, in green beside it", () => {
    expect(rubricText([s], "", true)).toContain("CŨNG ghi nhan_xet");
    expect(rubricText([s], "")).not.toContain("CŨNG ghi");
    const at = [{ trang: 1, box: [100, 100, 130, 200] }];
    const buoc = [
      { doc: "a", diem: 0.5, nhan_xet: "Đặt ẩn đúng", vi_tri: at },
      { doc: "b", diem: 0, nhan_xet: "Sai dấu", vi_tri: at },
    ];
    const p = applyReply(paper(), [s], reply([{ id: "1", diem: 0.5, buoc }]))!;
    const words = layoutPaper(p, s.items, head, m)[0]!.shapes;
    const of = (t: string) => words.find((x) => x.t === "text" && x.s.startsWith(t))!;
    expect(of("Đặt").color).not.toBe(of("Sai").color);
    expect(aboutMark(p, p.marks[1]!)).toEqual({ item: "1", step: 1 });
  });
  it("a sign of the teacher's own has its own words, also on a paper sent as it is", () => {
    const mark = { id: "m", item: "", page: 0, kind: "check" as const, x0: 0, x1: 0, y0: 0, y1: 0 };
    const p = { ...paper(), scan: true, marks: [mark] };
    expect(aboutMark(p, mark)).toEqual({ mark: "m" });
    const draw = (note?: string) =>
      layoutPaper({ ...p, marks: [{ ...mark, ...(note ? { note } : {}) }] }, [], head, m)[0]!;
    expect(draw().w).toBe(PHOTO);
    expect(draw("Vẽ hình đẹp").w).toBe(WIDTH);
    expect(draw("Vẽ hình đẹp").shapes).toContainEqual(
      expect.objectContaining({ s: "Vẽ hình đẹp", about: { mark: "m" } }),
    );
  });
});

describe("signs", () => {
  it("one pulled off the photo does not keep the paper from being saved", () => {
    const m = { id: "m", item: "", page: 0, kind: "cross", x0: -0.7, x1: 0.1, y0: 0.5, y1: 9 };
    expect(markSchema.parse(m)).toMatchObject({ x0: -0.2, y1: 1.2 });
  });
  it("a tick always tells its points, a cross only what is left", () => {
    const at = { page: 0, x0: 0.1, x1: 0.3, y0: 0.5, y1: 0.5 };
    const tick = { id: "a", item: "I.1", kind: "check" as const, ...at };
    const none = { id: "b", item: "1", step: 0, kind: "cross" as const, ...at };
    const p = {
      ...paper(),
      marks: [tick, none],
      results: [
        { id: "I.1", got: "D", score: 0.25, note: "", sure: true },
        {
          id: "1",
          got: "",
          score: 0,
          note: "",
          sure: true,
          steps: [{ got: "", score: 0, note: "" }],
        },
      ],
    };
    expect(pointsBeside(p, tick)).toBe(0.25);
    expect(pointsBeside(p, none)).toBeNull();
    expect(pointsBeside(p, { ...none, kind: "check" })).toBe(0);
  });
});

describe("pulling a sign", () => {
  const wide = { id: "a", item: "1", page: 0, x0: 0.05, x1: 0.9, y0: 0.2, y1: 0.6 };
  it("a tick goes anywhere, whatever box the AI gave it", () => {
    const m = { ...wide, kind: "check" as const };
    for (const [x, y] of [
      [0.1, 0.05],
      [1, 1],
      [0, 0],
      [0.5, 0.95],
    ] as const) {
      const to = movedMark(m, x - 0.9, y - 0.4);
      expect(to.x1).toBeCloseTo(x);
      expect((to.y0 + to.y1) / 2).toBeCloseTo(y);
    }
  });
  it("an underlined cross too: at the edge its line gets shorter", () => {
    const to = movedMark({ ...wide, kind: "cross" }, -0.5, 0);
    expect(to.x1).toBeCloseTo(0.4);
    expect(to.x0).toBe(0);
  });
});

describe("asFormula", () => {
  it("draws a step written as plain TeX", () => {
    expect(asFormula("= lim_{x -> 3} [(x - 3)(x + 3/4)] / (x - 3)")).toBe(
      "$= \\lim_{x \\to 3} [(x - 3)(x + 3/4)] / (x - 3)$",
    );
    expect(asFormula("= lim_{x → 3} 4(x + 3/4)")).toBe("$= \\lim_{x \\to 3} 4(x + 3/4)$");
  });
  it("leaves words, formulas already marked, and plain numbers as they are", () => {
    for (const t of ["Vậy SO = (SAC) ∩ (SBD)", "$x^2$", "x = 3", "S thuộc (SAC)", ""])
      expect(asFormula(t)).toBe(t);
  });
});
