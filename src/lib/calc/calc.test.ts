import { describe, expect, it } from "vitest";
import { baseText } from "./basen";
import { english } from "./english";
import { c } from "./expr";
import { PADS, meaning } from "./keys";
import { act, fresh, fmtOf, lineRow, sheetValue, shifted, type Model, type State } from "./machine";
import { show, textOf } from "./show";

/** Keys by name, as a finger presses them. */
function press(keys: string, model: Model = "580", from?: State): State {
  const all = [
    ...PADS[model].head.flat().filter((k) => k !== null),
    ...PADS[model].fn.flat(),
    ...PADS[model].num.flat(),
  ];
  return keys
    .split(" ")
    .filter(Boolean)
    .reduce(
      (s, id) => {
        if (["left", "right", "up", "down", "ok"].includes(id)) return act(s, id);
        const key = all.find((k) => k.id === id);
        if (!key) throw new Error(id);
        return act(s, meaning(key, s));
      },
      from ?? fresh(model),
    );
}
const seen = (s: State) => {
  if (s.lines) return s.lines.all.map((l) => `${l.label}=${textOf(lineRow(l, "std", fmtOf(s)))}`);
  if (!s.res) return "";
  return "err" in s.res ? s.res.err : textOf(show(s.res.val, s.form, fmtOf(s)));
};
const says = (keys: string, model?: Model) => seen(press(keys, model));

const VIETNAMESE = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹấầẩẫậắằẳẵặếềểễệốồổỗộớờởỡợứừửữự]/i;
/** the name of the language itself stays */
const q = (t: string) => t.replace("Tiếng Việt", "");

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
    expect(says("1 frac 3 = S⇔D S⇔D")).toBe("0.3333333333");
    expect(says("7 frac 3 = SHIFT S⇔D")).toBe("2_(1)/(3)");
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
    expect(says("x x² + 1 SHIFT CALC =")).toMatch("Cannot Solve");
  });
  it("solves equations, systems, inequalities", () => {
    const menu = (p: string, rest: string) => says(`MENU 9 ${p} ${rest}`);
    expect(menu("1 2", "1 = 1 = 5 = 1 = (−) 1 = 1 = =")).toEqual(["x=3", "y=2"]);
    expect(menu("1 2", "1 = 1 = 5 = 2 = 2 = 1 = =")).toEqual(["=Vô nghiệm"]);
    expect(menu("2 2", "1 = (−) 3 = 2 = =").slice(0, 2)).toEqual(["x₁=2", "x₂=1"]);
    expect(menu("2 2", "1 = (−) 3 = 2 = =").slice(2)).toEqual([
      "x cực tiểu=(3)/(2)",
      "y cực tiểu=-(1)/(4)",
    ]);
    expect(menu("2 2", "1 = 2 = 5 = =").slice(0, 2)).toEqual(["x₁=-1+2i", "x₂=-1-2i"]);
    expect(menu("2 2", "1 = (−) 2 = (−) 1 = =").slice(0, 2)).toEqual(["x₁=1+√(2)", "x₂=1-√(2)"]);
    expect(menu("2 3", "1 = 0 = (−) 3 = 2 = =")).toEqual([
      "x₁=1",
      "x₂=-2",
      "x cực đại=-1",
      "y cực đại=4",
      "x cực tiểu=1",
      "y cực tiểu=0",
    ]);
    expect(menu("2 4", "1 = 0 = (−) 5 = 0 = 4 = =")).toHaveLength(4);
    expect(says("MENU (−) 2 1 1 = (−) 3 = 2 = =")).toEqual(["=x<1", "=x>2"]);
    expect(says("MENU (−) 2 4 1 = (−) 3 = 2 = =")).toEqual(["=1≤x≤2"]);
    expect(says("MENU (−) 2 4 1 = (−) 2 = 1 = =")).toEqual(["=x=1"]);
    expect(says("MENU (−) 2 3 1 = (−) 2 = 1 = =")).toEqual(["=Mọi số thực x"]);
    expect(says("MENU (−) 2 2 1 = 0 = 1 = =")).toEqual(["=Vô nghiệm"]);
  });
  it("makes a table of values and the numbers of a sample", () => {
    const t = press("MENU 8 x x² = = (−) 1 = 2 = 1 =");
    expect(t.work.app === "table" && t.work.rows?.map((r) => [r.x.n, r.y[0]?.n])).toEqual([
      [-1, 1],
      [0, 0],
      [1, 1],
      [2, 4],
    ]);
    const s = seen(press("MENU 6 1 1 = 2 = 3 = 4 = 5 = OPTN 3")) as string[];
    expect(s).toContain("x̄=3");
    expect(s).toContain("σ²x=2");
    expect(s).toContain("Q₁=(3)/(2)");
    expect(s).toContain("Med=3");
    expect(s).toContain("Q₃=(9)/(2)");
  });
  it("works with the keys of the other model", () => {
    const is = (keys: string) => says(keys, "880");
    expect(is("√ 1 2 EXE")).toBe("2√(3)");
    expect(is("1 frac 3 EXE FORMAT down EXE")).toBe("0.3333333333");
    expect(is("7 EXE VARIABLE EXE down EXE AC SHIFT 4 + 1 EXE")).toBe("8");
    expect(is("FUNCTION down down EXE x x² EXE FUNCTION EXE 3 ) EXE")).toBe("9");
    expect(is("SHIFT x² 1 0 0 ) EXE")).toBe("2");
    // Phương trình, SOLVE
    expect(
      is("HOME right right right right right EXE down down EXE x x² − 4 SHIFT ( 0 EXE 1 EXE"),
    ).toBe("2");
    // TOOLS, CALC
    expect(is("x + 1 TOOLS EXE 4 EXE")).toBe("5");
    // TOOLS, Verify
    expect(is("TOOLS down down EXE 1 + 1 SHIFT ( 2 EXE")).toBe("Đúng");
    expect(is("SHIFT AC 1 EXE")).toBe("");
  });
  it("does not go round for ever when f calls itself", () => {
    expect(
      says(
        "FUNCTION down down down EXE x EXE FUNCTION down down EXE x EXE FUNCTION EXE 1 ) EXE",
        "880",
      ),
    ).toBe("1");
    const s = { ...fresh("880"), fns: { f: [c("f("), c("x"), c(")")], g: [] } };
    expect(seen(press("FUNCTION EXE 1 ) EXE", "880", s))).toBe("Math ERROR");
  });
  it("undoes a shape and keeps what was in it", () => {
    expect(textOf(press("√ 1 2 left left DEL").ed.row)).toBe("12");
    expect(textOf(press("1 2 frac 5 up DEL").ed.row)).toBe("(1)/(5)");
    expect(textOf(press("1 2 DEL ALPHA DEL").ed.row)).toBe("12");
    expect(textOf(press("9 left SHIFT DEL √").ed.row)).toBe("√(9)");
  });
  it("has the second and third meanings of the 580", () => {
    expect(says("1 7 ALPHA frac 5 =")).toBe("3");
    expect(press("1 7 ALPHA frac 5 =").vars["F"]?.n).toBe(2);
    expect(press("SHIFT + 3 SHIFT ) 4 ) =").vars["x"]?.n).toBe(5);
    expect(says("SHIFT frac 2 right 1 right 3 =")).toBe("(7)/(3)");
    expect(says("0 . ALPHA √ 1 8 =")).toBe("(2)/(11)");
    expect(says("ALPHA − (−) 2 . 5 ) =")).toBe("-3");
    expect(says("SHIFT x ALPHA x")).toBe("");
    expect(says("ALPHA x x right 1 right 5 =")).toBe("120");
    expect(says("2 ALPHA ∫ 3 =")).toBe("2");
    expect(says("2 ALPHA ∫ 3 = =")).toBe("3");
    expect(says("5 = 7 = ALPHA Ans + Ans =")).toBe("12");
    expect(says("SHIFT 7 4 2 =")).toBe("96485.33289");
    expect(says("5 SHIFT 8 1 1 =")).toBe("12.7");
    expect(says("1 2 3 4 5 = ENG")).toBe("12.345×10^(3)");
    expect(says("1 2 3 4 5 = ENG ENG")).toBe("12345×10^(0)");
    expect(says("OPTN 1 1 0 ) =")).toBe("0");
    expect(says("1 frac 7 = SHIFT MENU 3 1 3")).toBe("(1)/(7)");
  });
  it("counts with complex numbers", () => {
    expect(says("MENU 2 ( 1 + 2 ENG ) x² =")).toBe("-3+4i");
    expect(says("MENU 2 ( 3 + 4 ENG ) ÷ ( 1 − ENG ) =")).toBe("-(1)/(2)+(7)/(2)i");
    expect(says("MENU 2 √ (−) 4 =")).toBe("2i");
    expect(says("MENU 2 SHIFT ( 3 + 4 ENG =")).toBe("5");
    expect(says("MENU 2 1 + ENG = OPTN down 1 =")).toBe("√(2)∠45");
    expect(says("MENU 2 2 SHIFT ENG 6 0 =")).toBe("1+√(3)i");
  });
  it("counts in other bases", () => {
    const base = (keys: string) => {
      const s = press(`MENU 3 ${keys}`);
      const b = s.work.app === "calc" ? s.work.base : 10;
      return s.res && "val" in s.res ? baseText(s.res.val.n, b) : seen(s);
    };
    expect(base("2 5 5 = x^")).toBe("000000FF");
    expect(base("x^ (−) 1 =")).toBe("000000A1");
    expect(base("log_ 1 0 1 OPTN 3 1 1 0 =")).toBe("0".repeat(29) + "100");
    expect(base("log_ 2 =")).toBe("Syntax ERROR");
    expect(base("1 − 2 = x^")).toBe("FFFFFFFF");
  });
  it("counts with matrices and vectors", () => {
    const A = "MENU 4 1 2 2 1 = 2 = 3 = 4 = AC";
    expect(says(`${A} OPTN down 2 OPTN 3 ) =`)).toBe("-2");
    const inv = press(`${A} OPTN 3 x⁻¹ =`);
    expect(inv.res && "val" in inv.res && inv.res.val.m?.map((r) => r.map((v) => v.n))).toEqual([
      [-2, 1],
      [1.5, -0.5],
    ]);
    const V = "MENU 5 1 3 1 = 2 = 2 = AC";
    expect(says(`${V} SHIFT ( OPTN 3 =`)).toBe("3");
    expect(says(`${V} OPTN 3 OPTN down 2 OPTN 3 =`)).toBe("9");
  });
  it("knows distributions, two variables, true and false, ratios", () => {
    expect(says("MENU 7 4 2 2 = 5 = 0 . 5 =")).toEqual(["p=0.3125"]);
    expect(says("MENU 7 2 (−) 1 = 1 = = =")).toEqual(["p=0.6826894921"]);
    expect(says("MENU 7 3 0 . 9 7 5 = = =")).toEqual(["xInv=1.959963985"]);
    const s = says("MENU 6 2 1 = 2 = 3 = up up up right 3 = 5 = 7 = OPTN 4") as string[];
    expect(s).toEqual(["a=1", "b=2", "r=1"]);
    expect(says("MENU x⁻¹ 1 1 = 2 = 1 0 =")).toEqual(["X=5"]);
    expect(says("MENU °'\" 2 x² OPTN 1 4 =")).toBe("Đúng");
    expect(says("MENU °'\" 1 OPTN 3 2 =")).toBe("Sai");
  });
  it("has a spreadsheet and dice on the 880", () => {
    const sheet = "HOME right right right EXE 1 EXE 2 EXE 3 EXE";
    const s = press(`${sheet} SHIFT ( SHIFT 4 1 + SHIFT 4 3 EXE`, "880");
    expect(sheetValue(s, "A4")).toMatchObject({ n: 4 });
    const sum = press(
      `${sheet} SHIFT ( CATALOG EXE PAGEDOWN down down EXE SHIFT 4 1 CATALOG EXE down down EXE SHIFT 4 3 ) EXE`,
      "880",
    );
    expect(sheetValue(sum, "A4")).toMatchObject({ n: 6 });
    expect(textOf(shifted([c("A"), c("1"), c("+"), c("$"), c("B"), c("$"), c("2")], 2, 1))).toBe(
      "B3+$B$2",
    );
    const dice = press("HOME down down down down EXE EXE down EXE 5 0 EXE", "880");
    expect(dice.work.app === "box" && dice.work.kind === "dice" && dice.work.out.length).toBe(50);
  });
  it("has the lists of the 580 on the same pages, with the same numbers", () => {
    const pages = (keys: string) => {
      const m = press(keys).menu!;
      let from = 0;
      return m.pages.map((k) => m.items.slice(from, (from += k)).map((q) => english(q.label)));
    };
    const common = ["Hyperbolic Func", "Angle Unit", "Engineer Symbol"];
    expect(pages("OPTN")).toEqual([common]);
    expect(pages("MENU 2 OPTN")).toEqual([
      ["Argument", "Conjugate", "Real Part", "Imaginary Part"],
      ["▸r∠θ", "▸a+bi"],
      common,
    ]);
    expect(pages("MENU 4 1 2 2 AC OPTN")).toEqual([
      ["Define Matrix", "Edit Matrix", "MatA", "MatB", "MatC", "MatD"],
      ["MatAns", "Determinant", "Transposition", "Identity"],
      common,
    ]);
    expect(pages("MENU 6 2 1 = 2 = AC OPTN")).toEqual([
      ["Select Type", "2-Variable Calc", "Regression Calc", "Data"],
      ["Summation", "Variable", "Min/Max", "Regression"],
      common,
    ]);
    expect(pages("MENU 6 1 OPTN")[0]).toEqual([
      "Select Type",
      "Editor",
      "1-Variable Calc",
      "Statistics Calc",
    ]);
    expect(pages("SHIFT MENU").map((p) => p.length)).toEqual([4, 4, 4, 2]);
    expect(pages("SHIFT 8").map((p) => p.length)).toEqual([4, 4, 1]);
    expect(pages("SHIFT 8 down 3")[0]).toEqual(["kgf·m▸J", "J▸kgf·m", "J▸cal", "cal▸J"]);
    expect(pages("SHIFT 7 3").map((p) => p.length)).toEqual([12, 5]);
  });
  it("turns the pages of the 580 round and round", () => {
    // ▲ from the first page: the hyperbolic functions stand on the last
    expect(says("MENU 2 OPTN up 1 1 0 ) =")).toBe("0");
    expect(says("SHIFT 7 4 down up 3 =")).toBe("6.022140857×10^(23)");
    // 10 to 12 are A, B, C
    expect(says("1 SHIFT 8 1 (−) =")).toBe("5.399568035×10^(-4)");
    expect(press("SHIFT MENU up 1 1").set.en).toBe(true);
    expect(press("SHIFT MENU 3 3 2").set.num).toEqual({ k: "norm", n: 2 });
    expect(press("SHIFT MENU 3 1 0").set.num).toEqual({ k: "fix", n: 0 });
    expect(press("OPTN =").menu).not.toBeNull();
    const dirty = press("7 STO (−) SHIFT 9 2");
    expect(dirty.vars["A"]?.n).toBe(7);
    expect(press("=", "580", dirty).vars["A"]).toBeUndefined();
    expect(press("AC", "580", dirty).vars["A"]?.n).toBe(7);
  });
  it("follows the 580 in statistics, Verify and ratios", () => {
    expect(says("MENU 6 1 1 = 2 = 6 = AC OPTN down 2 1 =")).toBe("3");
    expect(press("MENU 6 1 1 = 2 = up OPTN 2 1").stat.cells).toHaveLength(4);
    const on = press("MENU °'\" 4 OPTN 1 √ 1 6 = =");
    expect(textOf(on.ed.row)).toBe("√(16)=");
    expect(says("MENU °'\" 1 OPTN 4 2 OPTN 3 1 =")).toBe("Syntax ERROR");
    expect(says("MENU x⁻¹ 1 3 = 5 = 2 = AC AC = = =")).toEqual(["X=1"]);
  });
  it("has the lists of the 880", () => {
    const names = (keys: string) =>
      press(keys, "880").menu!.items.map((q) => english(q.label.replace(" ✓", "")));
    expect(names("TOOLS")).toEqual(["CALC", "Undo", "Verify ON"]);
    expect(names("HOME right right right right EXE TOOLS")).toEqual([
      "Table Range",
      "Define f(x)/g(x)",
      "Table Type",
      "Edit",
      "Recalculate",
    ]);
    expect(names("SETTINGS")).toEqual(["Calc Settings", "System Settings", "Reset", "Get Started"]);
    // what a number cannot be turned into is not offered
    expect(names("1 2 EXE FORMAT")).toEqual([
      "Standard",
      "Decimal",
      "Prime Factor",
      "ENG Notation",
      "Sexagesimal",
    ]);
    expect(names("7 frac 3 EXE FORMAT")).toContain("Recurring Decimal");
    const mat = "HOME down down down EXE TOOLS EXE";
    expect(names(mat)).toEqual(["Rows: 2", "Columns: 2", "Confirm"]);
    const grid = press(`${mat} down EXE down down EXE`, "880");
    expect(grid.menu?.items[1]!.label).toBe("Số cột: 3");
    const made = press("down down EXE", "880", grid).work;
    expect(made.app === "grid" && made.cells[0]!.length).toBe(3);
  });
  it("moves and copies cells", () => {
    const sheet = "HOME right right right EXE 5 EXE SHIFT ( SHIFT 4 1 + 1 EXE up";
    const at = (s: State, n: string) => (sheetValue(s, n) as { n: number } | null)?.n;
    const copied = press(`${sheet} TOOLS PAGEDOWN down EXE down EXE`, "880");
    expect([at(copied, "A2"), at(copied, "A3")]).toEqual([6, 7]);
    const moved = press(`${sheet} TOOLS PAGEDOWN EXE down EXE`, "880");
    expect([at(moved, "A2"), at(moved, "A3")]).toEqual([undefined, 6]);
  });
  it("opens every menu item without breaking, and has each in English", () => {
    for (const model of ["580", "880"] as const) {
      const seenActs = new Set<string>();
      const go = (s: State, deep: number) => {
        s.menu?.items.forEach((m, i) => {
          expect(english(q(m.label))).not.toMatch(VIETNAMESE);
          const id = `${s.work.app}|${s.work.app === "calc" ? s.work.mode : ""}|${m.act}`;
          if (seenActs.has(id)) return;
          seenActs.add(id);
          const t = act(s, `pick:${i}`);
          if (m.act.startsWith("m:")) expect([m.act, t.menu !== s.menu]).toEqual([m.act, true]);
          for (const a of ["ins:5", "eq", "eq", "eq", "down", "sd", "ac"]) act(t, a);
          if (deep < 5) {
            go(t, deep + 1);
            for (const a of ["m:optn", "m:tools", "m:catalog", "m:function"])
              go(act({ ...t, menu: null }, a), deep + 1);
          }
        });
      };
      go(act(fresh(model), "home"), 0);
      for (const a of ["m:setup", "m:settings", "m:const", "m:conv", "m:reset"])
        go(act(fresh(model), a), 0);
      expect(seenActs.size).toBeGreaterThan(200);
    }
  });
});
