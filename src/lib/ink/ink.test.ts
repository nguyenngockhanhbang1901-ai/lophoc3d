import { describe, expect, it } from "vitest";
import {
  approveGraded,
  approveRest,
  dongOf,
  fromGrading,
  likeness,
  pickTurn,
  onEnd,
  turnBox,
  turnInk,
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

describe("photos turned after they were read", () => {
  // a line across the top of a portrait photo
  const line: [number, number, number, number] = [100, 200, 150, 800];
  it("turns a box with the photo, a quarter at a time, and back again", () => {
    expect(turnBox(line, 1)).toEqual([200, 850, 800, 900]); // now down the right side
    expect(turnBox(line, 2)).toEqual([850, 200, 900, 800]); // now across the bottom
    expect(turnBox(line, 3)).toEqual([200, 100, 800, 150]); // now down the left side
    expect(turnBox(line, 4)).toEqual(line);
    expect(turnBox(turnBox(line, 1), 3)).toEqual(line);
    expect(turnBox(line, -1)).toEqual(turnBox(line, 3));
  });
  it("keeps the text and the teacher's work, on the new photo", () => {
    const p = {
      src: "mark" as const,
      path: "o/j/img/a-1.jpg",
      title: "T",
      at: 1,
      by: "x",
      note: "",
      via: "grading" as const,
      lines: [{ id: "l1", box: line, text: "$x$", math: true, state: "ok" as const, fixed: true }],
    };
    const t = turnInk(p, 1, "o/j/img/a-2.jpg");
    expect(t.path).toBe("o/j/img/a-2.jpg");
    expect(t.lines[0]).toEqual({ ...p.lines[0], box: [200, 850, 800, 900] });
  });
  it("takes back an approval given to a line that could not be read on its end", () => {
    const sideways = {
      src: "mark" as const,
      path: "o/j/img/a-1.jpg",
      title: "T",
      at: 1,
      by: "x",
      note: "",
      lines: [
        { id: "l1", box: turnBox(line, 1), text: "a", math: false, state: "ok" as const },
        {
          id: "l2",
          box: turnBox(line, 1),
          text: "b",
          math: false,
          state: "ok" as const,
          fixed: true,
        },
        { id: "l3", box: turnBox(line, 1), text: "c", math: false, state: "skip" as const },
      ],
    };
    const up = turnInk(sideways, 3, "o/j/img/a-2.jpg", { w: 1400, h: 1000 });
    expect(up.lines.map((l) => [l.state, l.box])).toEqual([
      ["new", line],
      ["ok", line],
      ["skip", line],
    ]);
  });
  it("tells a line standing on its end", () => {
    expect(onEnd(line, 1000, 1400)).toBe(false);
    expect(onEnd(turnBox(line, 1), 1400, 1000)).toBe(true);
  });
});

describe("finding how an older photo was turned", () => {
  it("measures likeness", () => {
    expect(likeness([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1);
    expect(likeness([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1);
    expect(likeness([1, 1], [1, 2])).toBe(0);
  });
  it("picks a turn only when it is plainly the one", () => {
    expect(pickTurn([0.2, 0.95, 0.3, 0.1])).toBe(1);
    expect(pickTurn([0.9, 0.1, 0.85, 0.1])).toBeNull(); // two alike
    expect(pickTurn([0.5, 0.6, 0.4, 0.3])).toBeNull(); // none alike enough
  });
});

describe("a sideways photo turned in each of the four ways", () => {
  // a made-up page, W × H, white with dark lines of "writing" and a mark in one corner
  const W = 60;
  const H = 80;
  const page = new Float32Array(W * H).fill(255);
  const ink = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) page[y * W + x] = 20;
  };
  ink(6, 10, 50, 14); // line 1
  ink(6, 30, 40, 34); // line 2
  ink(2, 70, 8, 78); // a mark
  /** the picture turned clockwise `k` quarters, as a canvas would draw it */
  const turned = (src: Float32Array, w: number, h: number, k: number) => {
    let [a, aw, ah] = [src, w, h];
    for (let n = 0; n < k; n++) {
      const b = new Float32Array(aw * ah);
      for (let y = 0; y < ah; y++)
        for (let x = 0; x < aw; x++) b[x * ah + (ah - 1 - y)] = a[y * aw + x]!;
      [a, aw, ah] = [b, ah, aw];
    }
    return { px: a, w: aw, h: ah };
  };
  /** squeezed into 20 × 20, the way the photos are compared */
  const small = (t: { px: Float32Array; w: number; h: number }) => {
    const out = new Float32Array(400);
    for (let j = 0; j < 20; j++)
      for (let i = 0; i < 20; i++) {
        let sum = 0;
        let n = 0;
        for (let y = Math.floor((j * t.h) / 20); y < Math.floor(((j + 1) * t.h) / 20); y++)
          for (let x = Math.floor((i * t.w) / 20); x < Math.floor(((i + 1) * t.w) / 20); x++) {
            sum += t.px[y * t.w + x]!;
            n++;
          }
        out[j * 20 + i] = n ? sum / n : 255;
      }
    return out;
  };
  const line1: [number, number, number, number] = [
    (10 / H) * 1000,
    (6 / W) * 1000,
    (14 / H) * 1000,
    (50 / W) * 1000,
  ];
  for (const k of [0, 1, 2, 3]) {
    it(`finds a turn of ${k} quarters and puts the line where it went`, () => {
      const now = turned(page, W, H, k);
      const scores = [0, 1, 2, 3].map((q) => likeness(small(turned(page, W, H, q)), small(now)));
      expect(pickTurn(scores)).toBe(k);
      // the turned box covers the line's dark dots on the turned photo
      const [y0, x0, y1, x1] = turnBox(line1, k);
      const at = (fy: number, fx: number) =>
        now.px[Math.floor((fy / 1000) * now.h) * now.w + Math.floor((fx / 1000) * now.w)]!;
      expect(at((y0 + y1) / 2, (x0 + x1) / 2)).toBe(20);
      expect(onEnd([y0, x0, y1, x1], now.w, now.h)).toBe(k % 2 === 1);
    });
  }
});
