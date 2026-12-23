import { describe, expect, it } from "vitest";
import { parseTime, readGeoGebra, readVideo, showTime, videoFrame } from "./embeds";
import { stepLine } from "./steps";
import { radTex, snapAngle, trigTex } from "./trig";
import { addX, cellTex, layTable, newVarTable, removeX, varTableSchema } from "./var-table";

describe("films and GeoGebra", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s", { id: "dQw4w9WgXcQ", start: 90 }],
    ["youtu.be/dQw4w9WgXcQ?t=42", { id: "dQw4w9WgXcQ", start: 42 }],
    ["https://m.youtube.com/shorts/dQw4w9WgXcQ", { id: "dQw4w9WgXcQ" }],
    ["https://evil.com/watch?v=dQw4w9WgXcQ", null],
    ["https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", null],
    ["xin chào", null],
  ])("reads %s", (t, v) => expect(readVideo(t)).toEqual(v));
  it("plays only the part wanted", () => {
    expect(videoFrame({ id: "dQw4w9WgXcQ", start: 5, end: 65 })).toMatch(
      /embed\/dQw4w9WgXcQ\?.*start=5&end=65/,
    );
    expect([parseTime("1:05"), parseTime("1:02:03"), parseTime("abc"), showTime(3723)]).toEqual([
      65,
      3723,
      null,
      "1:02:03",
    ]);
  });
  it.each([
    ["https://www.geogebra.org/m/abcd1234", "abcd1234"],
    ["geogebra.org/classic/xYz12345", "xYz12345"],
    ["https://www.geogebra.org/material/show/id/QQ112233", "QQ112233"],
    ["abcd1234", "abcd1234"],
    ["https://geogebra.org.evil.com/m/abcd1234", undefined],
    ["https://www.geogebra.org/", undefined],
  ])("reads GeoGebra %s", (t, id) => expect(readGeoGebra(t)?.id).toBe(id));
});

describe("unit circle", () => {
  it("gives exact values at special angles", () => {
    expect(trigTex("sin", 30)).toBe("\\frac{1}{2}");
    expect(trigTex("cos", 135)).toBe("-\\frac{\\sqrt2}{2}");
    expect(trigTex("tan", 240)).toBe("\\sqrt3");
    expect(trigTex("cot", 120)).toBe("-\\frac{\\sqrt3}{3}");
    expect(trigTex("tan", 90)).toContain("không xác định");
    expect(trigTex("cos", 90)).toBe("0");
    expect(trigTex("sin", 20)).toBe("\\approx 0{,}342");
  });
  it("snaps and writes radians", () => {
    expect([snapAngle(43), snapAngle(358), snapAngle(-88), snapAngle(20.4)]).toEqual([
      45, 0, 270, 20,
    ]);
    expect([radTex(150), radTex(180), radTex(-45), radTex(0), radTex(360)]).toEqual([
      "\\frac{5\\pi}{6}",
      "\\pi",
      "-\\frac{\\pi}{4}",
      "0",
      "2\\pi",
    ]);
  });
});

describe("bảng biến thiên", () => {
  const value = (t: ReturnType<typeof newVarTable>) =>
    layTable(t).labels.filter((l) => l.kind === "value");
  it("puts values high and low as the arrows go", () => {
    const l = layTable(newVarTable("variation"));
    const [a, b, c] = l.labels.filter((x) => x.kind === "value");
    expect(a!.y).toBeLessThan(b!.y);
    expect(c!.y).toBe(a!.y);
    expect(l.arrows).toHaveLength(2);
    expect(l.arrows[0]![3]).toBeGreaterThan(l.arrows[0]![1]);
    expect(a!.tex).toBe("+\\infty ");
  });
  it("shares one climb between two arrows the same way, and starts again after ||", () => {
    const t = newVarTable("variation");
    t.rows[0]!.signs = ["+", "+"];
    const [a, b, c] = value(t);
    expect(b!.y).toBeCloseTo((a!.y + c!.y) / 2);
    t.rows[0]!.marks = ["", "||", ""];
    t.fn!.values[1] = { v: "+oo", r: "-oo" };
    const v = value(t);
    expect(v).toHaveLength(4);
    expect(v[1]!.y).toBeLessThan(v[2]!.y);
    expect(v[1]!.x).toBeLessThan(v[2]!.x);
  });
  it("keeps rows in step when an x comes or goes", () => {
    let t = addX(newVarTable("variation"), 0);
    expect([
      t.xs.length,
      t.rows[0]!.signs.length,
      t.rows[0]!.marks.length,
      t.fn!.values.length,
    ]).toEqual([4, 3, 4, 4]);
    expect(varTableSchema.safeParse(t).success).toBe(true);
    t = removeX(removeX(t, 1), 2);
    expect([t.xs.length, t.rows[0]!.signs.length]).toEqual([2, 1]);
    expect(removeX(t, 0)).toBe(t);
  });
  it("leaves an undefined interval without an arrow", () => {
    const t = newVarTable("variation");
    t.rows[0]!.signs = ["x", "+"];
    const l = layTable(t);
    expect(l.arrows).toHaveLength(1);
    expect(l.hatched).toHaveLength(2);
  });
  it.each([
    ["-oo", "-\\infty "],
    ["1/2", "\\frac{1}{2}"],
    ["sqrt(2)", "\\sqrt{2}"],
    ["\\frac{a}{b}", "\\frac{a}{b}"],
    ["y'", "y'"],
  ])("%s", (a, b) => expect(cellTex(a)).toBe(b));
});

describe("worked solutions", () => {
  it.each([
    ["x^2 - 4 = 0", { left: "x^{2}-4", sign: "=", right: "0", note: "" }],
    [
      "= (x-2)(x+2) // hằng đẳng thức",
      { left: "", sign: "=", right: "(x-2)(x+2)", note: "hằng đẳng thức" },
    ],
    ["<=> x = 2", { left: "", sign: "\\Leftrightarrow", right: "x=2", note: "" }],
    ["=> x <= 2", { left: "", sign: "\\Rightarrow", right: "x\\le 2", note: "" }],
    [
      "\\left(a+b\\right)^2 \\le 4",
      { left: "\\left(a+b\\right)^2", sign: "\\le", right: "4", note: "" },
    ],
    ["Vậy nghiệm là $x=2$.", { words: "Vậy nghiệm là $x=2$." }],
    ["=> x = 1 hoặc $x=3$", { words: "$\\Rightarrow$ x = 1 hoặc $x=3$" }],
    ["Điều kiện: x khác 1", { words: "Điều kiện: x khác 1" }],
  ])("%s", (t, r) => expect(stepLine(t)).toEqual(r));
});
