import { describe, expect, it } from "vitest";
import {
  approveGraded,
  approveRest,
  dongOf,
  fromGrading,
  inkSchema,
  fromMatch,
  matchRead,
  oldReads,
  linesOf,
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

describe("lines read while marking", () => {
  const dong = [
    { trang: 2, box: [100, 50, 140, 600], chu: "$x=2$" },
    { trang: 1, box: [300, 50, 340, 600], chu: "Vậy" },
    { trang: 1, box: [100, 50, 140, 600], chu: "Ta có" },
    { trang: 5, box: [100, 50, 140, 600], chu: "bài khác" },
    { hinh: 1, box: [1, 2, 3], chu: "hỏng" },
  ];
  it("sorts them by photo and reading order, leaving out other papers' photos", () => {
    const by = linesOf(dong, 2);
    expect([...by.keys()].sort()).toEqual([0, 1]);
    expect(by.get(0)!.map((l) => l.text)).toEqual(["Ta có", "Vậy"]);
    expect(by.get(1)![0]).toMatchObject({ text: "$x=2$", math: true, state: "new" });
    // a paper whose photos start after two others
    expect(linesOf([{ trang: 3, box: [1, 1, 50, 50], chu: "a" }], 1, 2).get(0)).toHaveLength(1);
  });
  it("reads the dong of a reply, LaTeX backslashes and all", () => {
    const text = String.raw`{"cau":[],"dong":[{"trang":1,"box":[10,10,60,900],"chu":"$\frac{1}{2}$"}]}`;
    expect(linesOf(dongOf(text), 1).get(0)![0]!.text).toBe(String.raw`$\frac{1}{2}$`);
  });
  it("keeps what the teacher looked at and approves the rest with the marks", () => {
    const lines = linesOf(dong, 2).get(0)!;
    const base = { src: "mark" as const, path: "o/j/img/a.jpg", title: "T", by: "m" };
    const fresh = fromGrading(null, base, lines, 5)!;
    expect(fresh.via).toBe("grading");
    const looked = editLine(fresh, "l1", { state: "skip" });
    expect(fromGrading(looked, base, lines, 6)).toBeNull();
    expect(fromGrading(fresh, base, lines, 6)).not.toBeNull();
    expect(fromGrading(null, base, [], 6)).toBeNull();
    const ok = approveGraded(looked)!;
    expect(ok.lines.map((l) => l.state)).toEqual(["skip", "ok"]);
    expect(approveGraded(ok)).toBeNull();
    expect(approveGraded({ ...fresh, via: "read" })).toBeNull();
  });
});

describe("older readings laid over the lines found", () => {
  const found: [number, number, number, number][] = [
    [100, 50, 140, 300],
    [100, 500, 140, 700], // the same row of writing, after a gap
    [200, 50, 240, 600],
  ];
  it("lays one line on each row when the counts agree, every line waiting", () => {
    const rows = matchRead("Câu 1:\n$u_{10}-u_9=11$", found)!;
    expect(rows.map((r) => r.box)).toEqual([
      [100, 50, 140, 700],
      [200, 50, 240, 600],
    ]);
    expect(rows.map((r) => [r.text, r.math, r.state])).toEqual([
      ["Câu 1:", false, "new"],
      ["$u_{10}-u_9=11$", true, "new"],
    ]);
  });
  it("lays nothing when the counts differ, on one line, or when the copy may be cut", () => {
    expect(matchRead("a\nb\nc", found)).toBeNull();
    expect(matchRead("một dòng", found.slice(2))).toBeNull();
    expect(matchRead(`${"chữ ".repeat(140)}\nx`, found)).toBeNull();
  });
  it("keeps only what the teacher said fits, as approved", () => {
    const rows = matchRead("a\n$b$", found)!;
    const base = { src: "hw" as const, path: "o/p.jpg", title: "T", by: "chấm bài" };
    expect(fromMatch(base, rows, new Set(), 1)).toBeNull();
    const kept = fromMatch(base, rows, new Set(["l2"]), 1)!;
    expect(kept.via).toBe("match");
    expect(kept.lines.map((l) => [l.id, l.state])).toEqual([["l2", "ok"]]);
    expect(inkSchema.safeParse(kept).success).toBe(true);
  });
  it("counts what could be used", () => {
    expect(
      oldReads([
        { read: "", photos: 1 },
        { read: "tóm tắt một dòng", photos: 1 },
        { read: "a\nb\nc", photos: 2 },
        { read: "a\nb", photos: 1 },
      ]),
    ).toEqual({ answers: 3, byLine: 2, onePhoto: 1, lines: 2 });
  });
});
