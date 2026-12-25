import { describe, expect, it } from "vitest";
import { QuotaError, type FreeQuestion } from "@/lib/ai/gemini-free";
import type { QuestionBody } from "@/lib/exam/questions";
import {
  levelsOf,
  NATIONAL,
  newItem,
  readMade,
  requestsFor,
  specsFromRequest,
  specsFromSamples,
  wantedOf,
  wantedTotal,
  wholeRows,
  writeBatches,
  writePrompt,
  type Item,
  type Job,
} from "./gen";
import { runJob } from "./run";

const sample: QuestionBody = {
  stem: "Tính $1+1$",
  media: { kind: "image", src: "data:image/png;base64,AAAA" },
  explanation: "",
  data: { kind: "mcq", options: ["2", "3", "4", "5"], correct: 0 },
};
const row = (so: number, over: object = {}) => ({
  so,
  de: `Câu mới ${so} ${JSON.stringify(over).length}`,
  phuong_an: ["a", "b", "c", "d"],
  menh_de: ["p", "q", "r", "s"],
  dap_an: "B",
  loi_giai: "",
  hinh: false,
  ...over,
});

describe("Sinh đề bằng AI", () => {
  it("the national exam needs few requests and lessons take turns", () => {
    expect(wantedTotal(NATIONAL)).toBe(22);
    const specs = specsFromRequest(NATIONAL, ["Bài 1", "Bài 2"]);
    expect(specs).toHaveLength(22);
    expect(specs.filter((s) => s.lesson === "Bài 1")).toHaveLength(11);
    const batches = writeBatches(specs);
    expect(batches.flat()).toEqual(specs);
    // far below the twenty requests a day of Flash
    expect(requestsFor(specs)).toEqual({ write: 4, check: 3 });
  });
  it("any number of questions can be asked for", () => {
    expect(wantedOf(22)).toEqual(NATIONAL);
    for (const n of [1, 5, 10, 17, 40]) expect(wantedTotal(wantedOf(n))).toBe(n);
    expect(levelsOf("mcq", 7)).toEqual({ nb: 4, th: 2, vd: 1, vdc: 0 });
    const list = ["a", "b", "c"].map((stem) => ({
      body: { ...sample, stem },
      level: "th" as const,
    }));
    expect(specsFromSamples(list, 5).map((s) => s.sample!.stem)).toEqual(["a", "b", "c", "a", "b"]);
    expect(specsFromSamples(list, 2)).toHaveLength(2);
    expect(specsFromSamples([], 4)).toEqual([]);
  });
  it("a sample comes with its key and its picture's number", () => {
    const specs = specsFromSamples([{ body: sample, level: "th" }], 2);
    const p = writePrompt(specs, { grade: "11", wishes: "thực tế" }, [sample]);
    expect(p).toContain("MỤC 2: trắc nghiệm 4 phương án, mức thông hiểu");
    expect(p).toContain("CÂU MẪU (hình 2)");
    expect(p).toContain("Đáp án: A");
    expect(p).toContain("thực tế");
    expect(p).toContain("đừng ra câu giống");
  });
  it("keeps whole questions of a reply that was cut off", () => {
    const text = JSON.stringify({ cau: [row(1), row(2, { de: 'Có "}" trong đề' }), row(3)] });
    expect(wholeRows(text)).toHaveLength(3);
    expect(wholeRows(text.slice(0, -40)).map((r) => r["so"])).toEqual([1, 2]);
    expect(wholeRows("hỏng")).toEqual([]);
  });
  it("refuses the wrong kind, the sample itself and repeats", () => {
    const [a, b] = specsFromSamples([{ body: sample, level: "th" }], 2) as [never, never];
    const same = row(1, { de: "Tính $1+1$", phuong_an: ["2", "3", "4", "5"], dap_an: "A" });
    expect(readMade(JSON.stringify({ cau: [same, row(2)] }), [a, b])[0]).toBeNull();
    const twin = { ...row(1), de: "X" };
    const got = readMade(JSON.stringify({ cau: [twin, { ...twin, so: 2 }] }), [a, b]);
    expect([!!got[0], !!got[1]]).toEqual([true, false]);
    expect(readMade(JSON.stringify({ cau: [row(1, { dap_an: "?" })] }), [a])).toEqual([null]);
  });
});

const job = (items: Item[]): Job => ({
  title: "Đề",
  grade: "11",
  wishes: "",
  writer: null,
  checker: null,
  fallback: true,
  items,
});
function setup(answer: (q: FreeQuestion, n: number) => string) {
  const asked: FreeQuestion[] = [];
  const saved: Item[][] = [];
  return {
    asked,
    saved,
    options: {
      ask: async (q: FreeQuestion) => {
        asked.push(q);
        return { text: answer(q, asked.length), model: "gemini-3.8-flash" as const };
      },
      picture: async () => "x".repeat(200),
      onItems: (l: Item[]) => void saved.push(l),
      onStatus: () => undefined,
      stopped: () => false,
    },
  };
}
const written = (q: FreeQuestion, n: number, skip: number[] = []) =>
  JSON.stringify({
    cau: [...q.prompt.matchAll(/MỤC (\d+): ([^,]+)/g)]
      .filter((m) => !skip.includes(Number(m[1])))
      .map((m) =>
        row(Number(m[1]), {
          de: `Lần ${n} câu ${m[1]}`,
          dap_an: m[2]!.startsWith("đúng") ? "ĐSĐS" : m[2]!.startsWith("trả") ? "2,5" : "B",
        }),
      ),
  });
const solved = (q: FreeQuestion) =>
  JSON.stringify({
    cau: [...q.prompt.matchAll(/CÂU (\d+) \(([^)]+)/g)].map((m) => ({
      so: Number(m[1]),
      dap_an: m[2]!.startsWith("đúng") ? "ĐSĐS" : m[2]!.startsWith("trả") ? "2,5" : "C",
    })),
  });

describe("working through a job", () => {
  it("writes everything, asks once more for what is missing, ticks only what agrees", async () => {
    const s = setup((q, n) => (q.task === "check" ? solved(q) : written(q, n, n === 1 ? [3] : [])));
    const done = await runJob(job(specsFromRequest(NATIONAL, []).map(newItem)), s.options);
    expect(done.every((i) => i.made)).toBe(true);
    expect(s.asked.filter((q) => q.task === "write")).toHaveLength(5);
    // the second solving says C for every multiple choice, the key says B
    expect(done.filter((i) => i.keep).map((i) => i.spec.kind)).not.toContain("mcq");
    expect(done.filter((i) => i.keep)).toHaveLength(10);
    expect(
      s.asked.filter((q) => q.task === "check").every((q) => !q.prompt.includes("Đáp án")),
    ).toBe(true);
  });
  it("what is there when the day's requests end is saved, and only the rest is asked for later", async () => {
    const s = setup((q, n) => {
      if (n === 3) throw new QuotaError(0);
      return written(q, n);
    });
    await expect(
      runJob(job(specsFromRequest(NATIONAL, []).map(newItem)), s.options),
    ).rejects.toThrow(QuotaError);
    const half = s.saved.at(-1)!;
    const there = half.filter((i) => i.made).length;
    expect(there).toBeGreaterThan(8);
    const t = setup((q, n) => (q.task === "check" ? solved(q) : written(q, n + 100)));
    const done = await runJob(job(half), t.options);
    expect(done.every((i) => i.made && i.made.check.kind !== "unchecked")).toBe(true);
    expect(
      done.filter((i, k) => half[k]!.made && i.made!.body === half[k]!.made!.body),
    ).toHaveLength(there);
  });
  it("sends a sample's picture, also to the second solving when the new question uses it", async () => {
    const s = setup((q) =>
      q.task === "check" ? solved(q) : JSON.stringify({ cau: [row(1, { hinh: true })] }),
    );
    const done = await runJob(
      job(specsFromSamples([{ body: sample, level: "th" }]).map(newItem)),
      s.options,
    );
    expect(done[0]!.made).toMatchObject({ figure: true, body: { media: sample.media } });
    expect(s.asked.map((q) => q.images!.length)).toEqual([1, 1]);
    expect(s.asked[1]!.prompt).toContain("Câu 1 dùng hình 1.");
  });
});
