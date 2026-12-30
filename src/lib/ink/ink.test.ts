import { describe, expect, it } from "vitest";
import {
  approveRest,
  cropOf,
  editLine,
  keyOf,
  keySchema,
  labelsOf,
  parseRead,
  stageOf,
  sumOf,
  totals,
  type InkPhoto,
} from "./ink";

const photo = (lines: InkPhoto["lines"]): InkPhoto => ({
  src: "hw",
  path: "o/h/s/q/a.jpg",
  title: "Bài 1 · Câu 2",
  at: 1,
  by: "gemini-3.6-flash",
  lines,
  note: "",
});

describe("parseRead", () => {
  it("keeps lines in reading order, with formulas marked", () => {
    const r = parseRead(
      JSON.stringify({
        lines: [
          { box_2d: [300, 100, 340, 600], text: "Vậy $x = 2$" },
          { box_2d: [100, 500, 140, 900], text: "b) sai", math: false },
          { box_2d: [102, 50, 140, 400], text: "a) Ta có $x^2=4$", math: true },
        ],
        note: "",
      }),
    );
    expect(r.lines.map((l) => l.text)).toEqual(["a) Ta có $x^2=4$", "b) sai", "Vậy $x = 2$"]);
    expect(r.lines.map((l) => l.id)).toEqual(["l1", "l2", "l3"]);
    expect(r.lines[2]!.math).toBe(true);
    expect(r.lines.every((l) => l.state === "new")).toBe(true);
  });
  it("drops what cannot be used and puts boxes right", () => {
    const r = parseRead(
      '```json\n{"lines":[{"box_2d":[500,900,400,100],"text":"x"},{"box_2d":[1,2,3],"text":"y"},{"box_2d":[0,0,500,500],"text":"  "},{"box_2d":[10,10,12,500],"text":"thin"}],"note":"mờ"}\n```',
    );
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.box).toEqual([400, 100, 500, 900]);
    expect(r.note).toBe("mờ");
  });
  it("refuses an answer that is not JSON", () => {
    expect(() => parseRead("xin lỗi")).toThrow(/không đúng dạng/);
  });
});

describe("checking lines", () => {
  const p = photo(
    parseRead(
      '{"lines":[{"box_2d":[0,0,100,500],"text":"a"},{"box_2d":[200,0,300,500],"text":"b"}]}',
    ).lines,
  );
  it("marks a corrected text and counts the stages", () => {
    const q = editLine(p, "l1", { text: "$a+1$", state: "ok" });
    expect(q.lines[0]).toMatchObject({ text: "$a+1$", math: true, fixed: true, state: "ok" });
    expect(stageOf(sumOf(q))).toBe("waiting");
    const r = approveRest(editLine(q, "l2", { state: "skip" }));
    expect(sumOf(r)).toMatchObject({ n: 2, ok: 1, skip: 1 });
    expect(stageOf(sumOf(r))).toBe("done");
    expect(stageOf(undefined)).toBe("unread");
  });
  it("only checked lines become labels", () => {
    const q = approveRest(editLine(p, "l2", { state: "skip" }));
    expect(labelsOf("hw-abc", q)).toEqual([
      { image: "lines/hw-abc-l1.png", text: "a", math: false, src: "hw", fixed: false },
    ]);
  });
  it("adds up what is known", () => {
    const items = [
      { key: "a", src: "hw" as const, path: "", title: "", sub: "", at: 0 },
      { key: "b", src: "hw" as const, path: "", title: "", sub: "", at: 0 },
    ];
    expect(totals(items, { a: { n: 3, ok: 2, skip: 1, at: 0 } })).toEqual({
      photos: 2,
      read: 1,
      done: 1,
      lines: 3,
      ok: 2,
    });
  });
});

describe("keys and crops", () => {
  it("gives a photo always the same file name", () => {
    expect(keyOf("hw", "a/b.jpg")).toBe(keyOf("hw", "a/b.jpg"));
    expect(keyOf("hw", "a/b.jpg")).not.toBe(keyOf("mark", "a/b.jpg"));
    expect(keySchema.safeParse(keyOf("mark", "x/y/z.jpg")).success).toBe(true);
    expect(keySchema.safeParse("../x").success).toBe(false);
  });
  it("cuts a line with room around it, inside the photo", () => {
    expect(cropOf([100, 0, 200, 1000], 1000, 2000)).toEqual({ x: 0, y: 175, w: 1000, h: 250 });
  });
});
