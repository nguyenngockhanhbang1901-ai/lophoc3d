import { describe, expect, it } from "vitest";
import { curveOf, formulaTex, newGraph, paramsFor, parseFormula, tickStep } from "./graph";

const value = (s: string, x: number, more = {}) => {
  const p = parseFormula(s);
  if (!p.ok) throw new Error(p.error);
  return p.at({ x, ...more });
};
const view = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 };
const curve = (s: string, fn = {}, more = {}) => {
  const p = parseFormula(s);
  if (!p.ok) throw new Error(p.error);
  return curveOf(p.at, fn, view, more);
};

describe("parseFormula", () => {
  it.each([
    ["2x^2 - 3x + 1", 2, 3],
    ["y = -x^2", 3, -9],
    ["f(x) = (x+1)(x-2)", 3, 4],
    ["x² + 2x³", 1, 3],
    ["2,5x", 2, 5],
    ["1/2x", 4, 2],
    ["|x-3|", 1, 2],
    ["|x|x", -2, -4],
    ["2|x+1|", -3, 4],
    ["√(x+1)", 8, 3],
    ["x^-1", 4, 0.25],
    ["2^x", 3, 8],
    ["sin^2 x + cos²x", 0.7, 1],
    ["sin 2x", Math.PI / 4, 1],
    ["sinx cosx", Math.PI / 4, 0.5],
    ["ln e", 1, 1],
    ["3cos(πx)", 1, -3],
  ])("%s at %d is %d", (s, x, y) => expect(value(s, x)).toBeCloseTo(y, 9));
  it("takes other letters as parameters", () => {
    expect(value("mx + n", 2, { m: 3, n: 1 })).toBe(7);
    expect(
      paramsFor([{ expr: "ax^2" }, { expr: "x + m" }], [{ name: "m", min: 0, max: 9, value: 4 }]),
    ).toEqual([
      { name: "a", min: -5, max: 5, value: 1 },
      { name: "m", min: 0, max: 9, value: 4 },
    ]);
  });
  it.each(["", "2x +", "(x+1", "|x", "x)", "x $ 2", "sin", "*x"])(
    "refuses %j with a reason",
    (s) => {
      const p = parseFormula(s);
      expect(p.ok).toBe(false);
      if (!p.ok) expect(p.error.length).toBeGreaterThan(5);
    },
  );
  it("never runs what is typed", () => {
    expect(parseFormula("constructor").ok && value("constructor", 1)).toBeFalsy();
    expect(parseFormula("alert(1)").ok).toBe(false);
  });
});

describe("curveOf", () => {
  it("draws an ordinary function in one piece, however steep", () => {
    for (const s of ["x^2 - 2x", "x^3", "10sin(3x)", "2^x", "|x|"]) {
      const c = curve(s);
      expect(c.pieces, s).toHaveLength(1);
      expect(c.dots, s).toEqual([]);
    }
  });
  it("cuts at poles and jumps", () => {
    expect(curve("1/x").pieces).toHaveLength(2);
    expect(curve("1/(x-0.37)").pieces).toHaveLength(2);
    expect(curve("1/(x^2-4)").pieces).toHaveLength(3);
    expect(curve("tan x").pieces.length).toBeGreaterThanOrEqual(4);
    expect(curve("|x-0.3|/(x-0.3)").pieces).toHaveLength(2);
  });
  it("puts a hollow dot where only the value is missing", () => {
    const c = curve("(x^2-1)/(x-1)");
    expect(c.pieces).toHaveLength(1);
    expect(c.dots).toHaveLength(1);
    expect(c.dots[0]).toMatchObject({ x: 1, open: true });
    expect(c.dots[0]!.y).toBeCloseTo(2, 4);
  });
  it("stays inside from … to and marks both ends", () => {
    const c = curve("x + m", { from: 0, to: 2, openTo: true }, { m: 1 });
    const xs = c.pieces[0]!.map((p) => p[0]);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 2]);
    expect(c.dots).toEqual([
      { x: 0, y: 1, open: false },
      { x: 2, y: 3, open: true },
    ]);
    expect(curve("sqrt(x)").pieces[0]![0]![0]).toBe(0);
  });
});

it("spaces the marks of an axis sensibly", () => {
  expect([10, 20, 3, 100].map(tickStep)).toEqual([2, 5, 0.5, 20]);
  expect(newGraph().fns).toHaveLength(1);
});

it.each([
  ["(x^2-1)/(x-1)", "\\frac{x^{2}-1}{x-1}"],
  ["2^(x+1)", "2^{x+1}"],
  ["sqrt(x+1)", "\\sqrt{x+1}"],
  ["y = sin(2x) + pi", "\\sin (2x)+\\pi "],
  ["2.5x*m", "2{,}5x\\cdot m"],
  ["1/x^2", "\\frac{1}{x^{2}}"],
])("writes %s as TeX", (s, tex) => expect(formulaTex(s)).toBe(tex));
