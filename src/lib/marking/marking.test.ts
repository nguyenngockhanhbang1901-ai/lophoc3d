import { describe, expect, it } from "vitest";
import {
  applyReply,
  confirmKey,
  guessStudent,
  jobSchema,
  keyProblem,
  newPaper,
  outOfTen,
  paperSchema,
  parseRubric,
  recheck,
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
