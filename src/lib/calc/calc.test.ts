import { describe, expect, it } from "vitest";
import { PADS, meaning } from "./keys";
import { act, fresh, lineRow, type Model, type State } from "./machine";
import { show, textOf } from "./show";

/** Keys by name, as a finger presses them. */
function press(keys: string, model: Model = "580", from?: State): State {
  const all = [...PADS[model].top.flat(), ...PADS[model].fn.flat(), ...PADS[model].num.flat()];
  return keys
    .split(" ")
    .filter(Boolean)
    .reduce(
      (s, id) => {
        if (["left", "right", "up", "down", "ok"].includes(id)) return act(s, id);
        const key = all.find((k) => k.id === id);
        if (!key) throw new Error(id);
        return act(s, meaning(key, s.mod));
      },
      from ?? fresh(model),
    );
}
const seen = (s: State) => {
  if (s.lines) return s.lines.all.map((l) => `${l.label}=${textOf(lineRow(l, "std", s.fix))}`);
  if (!s.res) return "";
  return "err" in s.res ? s.res.err : textOf(show(s.res.val, s.form, s.fix));
};
const says = (keys: string, model?: Model) => seen(press(keys, model));

describe("pocket calculator", () => {
  it("knows the order of operations", () => {
    expect(says("1 + 2 × 3 =")).toBe("7");
    expect(says("6 ÷ 2 ( 1 + 2 ) =")).toBe("1");
    expect(says("(−) 3 x² =")).toBe("-9");
    expect(says("2 x^ 3 right + 1 =")).toBe("9");
    expect(says("5 − (−) 2 =")).toBe("7");
    expect(says("2 x^ 3 x^ 2 =")).toBe("512");
    expect(says("0 . 1 + 0 . 2 =")).toBe("(3)/(10)");
    expect(says("( 1 + 2 =")).toBe("3");
  });
  it("gives fractions, roots and π as they are", () => {
    expect(says("1 frac 3 right + 1 frac 6 =")).toBe("(1)/(2)");
    expect(says("√ 8 =")).toBe("2√(2)");
    expect(says("√ 1 2 right + √ 3 =")).toBe("3√(3)");
    expect(says("1 frac √ 2 right right =")).toBe("(√(2))/(2)");
    expect(says("√ 4 + 2 √ 3 =")).toBe("1+√(3)");
    expect(says("SHIFT ×10ˣ ÷ 6 =")).toBe("(1)/(6)π");
    expect(says("sin 6 0 ) =")).toBe("(√(3))/(2)");
    expect(says("cos 1 5 ) =")).toBe("(√(2)+√(6))/(4)");
    expect(says("tan 9 0 ) =")).toBe("Math ERROR");
    expect(says("SHIFT sin 0 . 5 ) =")).toBe("30");
    expect(says("8 x^ 2 frac 3 =")).toBe("4");
    expect(says("SHIFT √ 2 7 =")).toBe("3");
  });
  it("turns the result with S⇔D, FACT, degrees", () => {
    expect(says("1 frac 3 = S⇔D")).toBe("0.3333333333");
    expect(says("7 frac 3 = SHIFT S⇔D")).toBe("2(1)/(3)");
    expect(says("3 6 0 = SHIFT °'\"")).toBe("2^(3)×3^(2)×5");
    expect(says("2 . 5 = °'\"")).toBe("2°30'0\"");
    expect(says("1 ×10ˣ 2 0 =")).toBe("1×10^(20)");
    expect(says("1 ÷ 0 =")).toBe("Math ERROR");
    expect(says("1 + =")).toBe("Syntax ERROR");
  });
  it("counts, and does integrals, derivatives, sums, logarithms", () => {
    expect(says("1 0 SHIFT ÷ 3 =")).toBe("120");
    expect(says("5 SHIFT × 2 =")).toBe("20");
    expect(says("5 SHIFT x⁻¹ =")).toBe("120");
    expect(says("∫ x x² right 0 right 1 right =".replace("right 0", "right 0"))).toBe("(1)/(3)");
    expect(says("SHIFT ∫ x SHIFT x² right 2 right =")).toBe("12");
    expect(says("SHIFT x x right 1 right 1 0 0 =")).toBe("5050");
    expect(says("log_ 2 right 8 =")).toBe("3");
    expect(says("ALPHA × 1 2 SHIFT ) 1 8 ) =")).toBe("6");
  });
  it("keeps Ans, letters and the past", () => {
    const s = press("5 = × 2 =");
    expect(seen(s)).toBe("10");
    expect(textOf(s.ed.row)).toBe("Ans×2");
    expect(seen(press("7 = STO (−) AC ALPHA (−) + 1 ="))).toBe("8");
    const back = press("1 + 1 = 2 + 2 = up");
    expect(textOf(back.ed.row)).toBe("1+1");
    expect(seen(press("5 M+ 3 M+ AC ALPHA M+ ="))).toBe("8");
    expect(textOf(press("1 2 + 3 DEL DEL").ed.row)).toBe("12");
  });
  it("puts numbers for letters, and looks for a root", () => {
    expect(says("x x² + 1 CALC 3 =")).toBe("10");
    expect(says("x x² − 2 SHIFT CALC 1 =")).toBe("1.414213562");
    expect(says("2 x + 1 ALPHA CALC 7 SHIFT CALC =")).toBe("3");
    expect(says("x x² + 1 SHIFT CALC =")).toBe("Không tìm được nghiệm");
  });
  it("solves equations, systems, inequalities", () => {
    const menu = (p: string, rest: string) => says(`MENU 3 ${p} ${rest}`);
    expect(menu("1", "1 = 1 = 5 = 1 = (−) 1 = 1 = =")).toEqual(["x=3", "y=2"]);
    expect(menu("1", "1 = 1 = 5 = 2 = 2 = 1 = =")).toEqual(["=Hệ vô nghiệm"]);
    expect(menu("4", "1 = (−) 3 = 2 = =").slice(0, 2)).toEqual(["x₁=2", "x₂=1"]);
    expect(menu("4", "1 = (−) 3 = 2 = =").slice(2)).toEqual([
      "x để y nhỏ nhất=(3)/(2)",
      "y nhỏ nhất=(-1)/(4)".replace("(-1)/(4)", "-(1)/(4)"),
    ]);
    expect(menu("4", "1 = 2 = 5 = =").slice(0, 2)).toEqual(["x₁=-1+2i", "x₂=-1-2i"]);
    expect(menu("4", "1 = (−) 2 = (−) 1 = =").slice(0, 2)).toEqual(["x₁=1+√(2)", "x₂=1-√(2)"]);
    expect(menu("5", "1 = 0 = (−) 3 = 2 = =")).toEqual([
      "x₁=1",
      "x₂=-2",
      "x cực đại=-1",
      "y cực đại=4",
      "x cực tiểu=1",
      "y cực tiểu=0",
    ]);
    expect(menu("6", "1 = 0 = (−) 5 = 0 = 4 = =")).toHaveLength(4);
    expect(says("MENU 4 1 1 1 = (−) 3 = 2 = =")).toEqual(["=x<1", "=x>2"]);
    expect(says("MENU 4 1 4 1 = (−) 3 = 2 = =")).toEqual(["=1≤x≤2"]);
    expect(says("MENU 4 1 4 1 = (−) 2 = 1 = =")).toEqual(["=x=1"]);
    expect(says("MENU 4 1 3 1 = (−) 2 = 1 = =")).toEqual(["=Mọi số thực x"]);
    expect(says("MENU 4 1 2 1 = 0 = 1 = =")).toEqual(["=Vô nghiệm"]);
  });
  it("makes a table of values and the numbers of a sample", () => {
    const t = press("MENU 2 x x² = = (−) 1 = 2 = 1 =");
    expect(t.work.app === "table" && t.work.rows?.map((r) => [r.x.n, r.y[0]?.n])).toEqual([
      [-1, 1],
      [0, 0],
      [1, 1],
      [2, 4],
    ]);
    const s = seen(press("MENU 5 1 = 2 = 3 = 4 = 5 = =")) as string[];
    expect(s).toContain("x̄=3");
    expect(s).toContain("σ²x=2");
    expect(s).toContain("Q₁=(3)/(2)");
    expect(s).toContain("Med=3");
    expect(s).toContain("Q₃=(9)/(2)");
  });
  it("works with the keys of the other model", () => {
    expect(says("√ 1 2 EXE", "880")).toBe("2√(3)");
    expect(says("1 frac 3 EXE FORMAT 2", "880")).toBe("0.3333333333");
    expect(says("7 EXE VARIABLE 1 2 AC SHIFT 4 + 1 EXE", "880")).toBe("8");
    expect(says("FUNCTION 3 x x² EXE FUNCTION 1 3 ) EXE", "880")).toBe("9");
    expect(says("x x² − 4 TOOLS 2 1 EXE", "880")).toBe("2");
    expect(says("SHIFT ON 1 EXE", "880")).toBe("");
  });
  it("does not go round for ever when f calls itself", () => {
    expect(says("FUNCTION 3 FUNCTION 1 x ) EXE FUNCTION 1 1 ) EXE", "880")).toBe("Math ERROR");
  });
  it("undoes a shape and keeps what was in it", () => {
    expect(textOf(press("√ 1 2 left left DEL").ed.row)).toBe("12");
    expect(textOf(press("1 2 frac 5 up DEL").ed.row)).toBe("(1)/(5)");
  });
});
