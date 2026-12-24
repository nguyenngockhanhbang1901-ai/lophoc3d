import { describe, expect, it } from "vitest";
import { slideContentSchema } from "@/lib/slides/types";
import { mistakeLesson } from "@/lib/slides/mistake-slides";
import { byPlace, lossesOf, mistakesPrompt, places, readMistakes, students } from "./mistakes";
import { newPaper, type Item, type Job, type Paper, type Result } from "./marking";

const uid = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
const essay: Item = {
  id: "2",
  kind: "essay",
  max: 1,
  key: "x = 2",
  guide: "",
  steps: [
    { text: "Điều kiện $x \\ge 1$", points: 0.5 },
    { text: "Giải được $x = 2$", points: 0.5 },
  ],
};
const mcq: Item = { id: "I.1", kind: "mcq", max: 0.25, key: "B", guide: "" };
const job: Job = {
  title: "Kiểm tra 15 phút",
  classId: null,
  wishes: "",
  model: "careful",
  sheets: [{ code: "", items: [mcq, essay] }],
};
const paper = (n: number, choice: string, first: number, note = ""): Paper => {
  const results: Result[] = [
    { id: "I.1", got: choice, score: choice === "B" ? 0.25 : 0, note: "", sure: true },
    {
      id: "2",
      got: "",
      score: first + 0.5,
      note: "",
      sure: true,
      steps: [
        { got: "", score: first, note },
        { got: "x = 2", score: 0.5, note: "" },
      ],
    },
  ];
  return {
    ...newPaper(uid(n), [{ path: "p", w: 10, h: 10 }], n),
    status: "done",
    name: `Em Số ${n}`,
    results,
  };
};
const papers = [
  paper(1, "B", 0, "Quên điều kiện"),
  paper(2, "C", 0, "quên điều kiện."),
  paper(3, "C", 0.25, "Điều kiện sai dấu"),
  paper(4, "B", 0.5),
  // photographed, not marked yet
  newPaper(uid(5), [{ path: "p", w: 10, h: 10 }], 5),
];

describe("Lỗi của lớp", () => {
  const losses = lossesOf(job, papers);
  it("finds every place that cost points, marked papers only", () => {
    expect(losses.map((l) => [l.item.id, l.step, l.lost])).toEqual([
      ["2", 0, 0.5],
      ["I.1", null, 0.25],
      ["2", 0, 0.5],
      ["I.1", null, 0.25],
      ["2", 0, 0.25],
    ]);
  });
  it("without the AI: one per place, most students first, same remarks told once", () => {
    const l = byPlace(losses);
    expect(l.map((m) => [m.title, students(m)])).toEqual([
      ["Câu 2, bước 1", 3],
      ["Phần I, câu 1", 2],
    ]);
    expect(l[0]!.why).toBe("Quên điều kiện\nĐiều kiện sai dấu");
    expect(l[0]!.right).toContain("x \\ge 1");
    expect(l[1]!.why).toBe("Hay trả lời: C (2 em)");
    expect(l[1]!.right).toBe("Đáp án: B");
  });
  it("the AI gets no names, and only groups: students are counted from the papers", () => {
    const q = mistakesPrompt(losses);
    expect(q).not.toContain("Em Số");
    expect(q.split("\n")).toHaveLength(5);
    const got = readMistakes(
      'Đây: {"loi":[{"ten":"Chọn nhầm","giai_thich":"a","cach_dung":"$\\frac{1}{2}$","dong":[2,4,4,99]},' +
        '{"ten":"Quên điều kiện","giai_thich":"b","cach_dung":"c","dong":[1,3,"5",2]},{"ten":"","dong":[1]}]}',
      losses,
    );
    expect(got.map((m) => [m.title, students(m)])).toEqual([
      ["Quên điều kiện", 3],
      ["Chọn nhầm", 2],
    ]);
    expect(got[1]!.right).toBe("$\\frac{1}{2}$");
    expect(places(got[0]!)).toBe("Câu 2");
    expect(readMistakes("xin lỗi", losses)).toEqual([]);
  });
  it("makes a lesson the editor can open", () => {
    const c = mistakeLesson(
      "Kiểm tra 15 phút",
      byPlace(losses).map((m) => ({
        title: m.title,
        why: m.why,
        right: m.right,
        count: `${students(m)}/4 em · ${places(m)}`,
        picture: { src: "https://x/y.jpg", ratio: 0.2 },
      })),
      [{ title: "Câu 2", lines: ["a", "", "b"] }],
      () => 5,
    );
    expect(slideContentSchema.safeParse(c).success).toBe(true);
    expect(c.activities.map((a) => a.slides.length)).toEqual([4, 1]);
    const one = c.activities[0]!.slides[2]!;
    expect(one.elements.filter((e) => e.anim === "enter").map((e) => e.text)).toEqual(["Làm đúng"]);
    expect(one.elements.every((e) => e.y + e.h <= 100.01)).toBe(true);
    expect(JSON.stringify(c)).not.toContain("Em Số");
  });
});
