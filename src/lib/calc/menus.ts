// The lists of the two calculators, in the order of the real ones. An item is a word and what it
// does (an act of machine.ts).
import { DISTS, REGS } from "./dist";
import { ATOMS, CONST_GROUPS, CONVERT_GROUPS, UNITS } from "./tables";
import type { Act, Model, State } from "./machine";

export type Item = [string, Act];
export const APPS: Record<Model, Item[]> = {
  "580": [
    ["Tính toán", "app:calc"],
    ["Số phức", "app:cx"],
    ["Hệ đếm", "app:base"],
    ["Ma trận", "app:mat"],
    ["Vectơ", "app:vec"],
    ["Thống kê", "app:stat"],
    ["Phân phối", "app:dist"],
    ["Bảng giá trị", "app:table"],
    ["Phương trình", "app:eq"],
    ["Bất phương trình", "app:ineq"],
    ["Kiểm tra", "app:verify"],
    ["Tỉ lệ", "app:ratio"],
  ],
  "880": [
    ["Tính toán", "app:calc"],
    ["Thống kê", "app:stat"],
    ["Phân phối", "app:dist"],
    ["Bảng tính", "app:sheet"],
    ["Bảng giá trị", "app:table"],
    ["Phương trình", "app:eq"],
    ["Bất phương trình", "app:ineq"],
    ["Số phức", "app:cx"],
    ["Hệ đếm", "app:base"],
    ["Ma trận", "app:mat"],
    ["Vectơ", "app:vec"],
    ["Tỉ lệ", "app:ratio"],
    ["Hộp toán học", "app:box"],
  ],
};
const HYP: Item[] = [
  ["sinh", "ins:sinh("],
  ["cosh", "ins:cosh("],
  ["tanh", "ins:tanh("],
  ["sinh⁻¹", "ins:sinh⁻¹("],
  ["cosh⁻¹", "ins:cosh⁻¹("],
  ["tanh⁻¹", "ins:tanh⁻¹("],
];
const ANGLES: Item[] = [
  ["Độ (°)", "ins:°ʹ"],
  ["Radian (r)", "ins:ʳ"],
  ["Grad (g)", "ins:ᵍ"],
];
const ENGS: Item[] = ["m", "μ", "n", "p", "f", "k", "M", "G", "T", "P", "E"].map((u) => [
  `${u}  (10^${UNITS[u]})`.replace("-", "−"),
  `ins:u:${u}`,
]);
const COMPARE: Item[] = ["=", "≠", ">", "<", "≥", "≤"].map((v) => [v, `ins:${v}`]);
const TYPES: Item[] = [["Một biến", "stat:one"], ...REGS.map(([t, k]): Item => [t, `stat:${k}`])];
const s = (...names: string[]): Item[] => names.map((n) => [n, `ins:s:${n}`]);

/** Menus by name; "m:name" opens one. */
export function menuOf(
  name: string,
  st: State,
): { title: string; items: Item[]; per?: number; first?: number } | null {
  const w = st.work;
  const set = st.set;
  const on = (label: string, act: Act, now: boolean): Item => [`${label}${now ? " ✓" : ""}`, act];
  const mode = w.app === "calc" ? w.mode : "";
  const two = st.stat.kind !== "one";
  const list = (title: string, items: Item[], per?: number) => ({
    title,
    items,
    ...(per && { per }),
  });
  const from2 = (title: string, items: Item[]) => ({ title, items, first: 2 });
  const [head, arg] = name.split("/") as [string, string | undefined];
  switch (head) {
    // ---------- 580 ----------
    case "optn": {
      const common: Item[] = [
        ["Hàm hypebol", "m:hyp"],
        ["Đơn vị góc", "m:angle"],
        ["Kí hiệu kĩ thuật", "m:eng"],
      ];
      if (mode === "cx")
        return list("OPTN", [
          ["Argument", "ins:Arg("],
          ["Số phức liên hợp", "ins:Conjg("],
          ["Phần thực", "ins:ReP("],
          ["Phần ảo", "ins:ImP("],
          ["▸r∠θ", "form:polar"],
          ["▸a+bi", "form:rect"],
          ...common,
        ]);
      if (mode === "base") return list("OPTN", LOGIC, 6);
      if (mode === "mat")
        return list("OPTN", [
          ["Đặt ma trận", "m:defmat"],
          ["Sửa ma trận", "m:editmat"],
          ...["MatA", "MatB", "MatC", "MatD", "MatAns"].map((m): Item => [m, `ins:${m}`]),
          ["Định thức", "ins:Det("],
          ["Chuyển vị", "ins:Trn("],
          ["Ma trận đơn vị", "ins:Identity("],
          ...common,
        ]);
      if (mode === "vec")
        return list("OPTN", [
          ["Đặt vectơ", "m:defvec"],
          ["Sửa vectơ", "m:editvec"],
          ...["VctA", "VctB", "VctC", "VctD", "VctAns"].map((m): Item => [m, `ins:${m}`]),
          ["Tích vô hướng", "ins:•"],
          ["Góc", "ins:Angle("],
          ["Vectơ đơn vị", "ins:UnitV("],
          ...common,
        ]);
      if (mode === "verify") return list("OPTN", COMPARE, 6);
      if (mode === "stat")
        return list("OPTN", [
          ...menuOf("statcalc", st)!.items,
          ["Nhập số liệu", "editor"],
          ...common,
        ]);
      if (w.app === "stat") return menuOf("stat", st);
      if (w.app === "table")
        return list("OPTN", [
          ["Chỉ f(x)", "set:two:0"],
          ["f(x) và g(x)", "set:two:1"],
        ]);
      if (w.app === "calc") return list("OPTN", common);
      return list("OPTN", [
        ["Chọn lại dạng", w.app === "form" || w.app === "grid" ? "again" : `app:${st.last}`],
      ]);
    }
    case "hyp":
      return list("Hàm hypebol", HYP, 6);
    case "angle":
      return list("Đơn vị góc", ANGLES);
    case "eng":
      return list("Kí hiệu kĩ thuật", ENGS, 9);
    case "setup":
      return list("SETUP", [
        ["Nhập/Xuất", "m:io"],
        ["Đơn vị góc", "m:unit"],
        ["Dạng số", "m:num"],
        ["Kí hiệu kĩ thuật", "m:yn/eng"],
        ["Kết quả phân số", "m:fracset"],
        ["Số phức", "m:cxset"],
        ["Thống kê (tần số)", "m:yn/freq"],
        ["Phương trình (nghiệm phức)", "m:yn/roots"],
        ["Bảng giá trị", "m:tabset"],
        ["Số thập phân tuần hoàn", "m:yn/rec"],
        ["Dấu thập phân", "m:mark"],
        ["Dấu tách hàng nghìn", "m:yn/sep"],
      ]);
    case "settings":
      return list("SETTINGS", [
        ["Cài đặt tính toán", "m:calcset"],
        ["Đặt lại", "m:reset"],
      ]);
    case "calcset":
      return list("Cài đặt tính toán", [
        ["Nhập/Xuất", "m:io"],
        ["Đơn vị góc", "m:unit"],
        ["Dạng số", "m:num"],
        ["Kí hiệu kĩ thuật", "m:yn/eng"],
        ["Kết quả phân số", "m:fracset"],
        ["Kết quả số phức", "m:cxset"],
        ["Dấu thập phân", "m:mark"],
        ["Dấu tách hàng nghìn", "m:yn/sep"],
      ]);
    case "io":
      return list(
        "Nhập/Xuất",
        ["MathI/MathO", "MathI/DecimalO", "LineI/LineO", "LineI/DecimalO"].map((t, i) =>
          on(t, `set:io:${i}`, set.io === i),
        ),
      );
    case "unit":
      return list("Đơn vị góc", [
        on("Độ", "set:unit:d", set.unit === "d"),
        on("Radian", "set:unit:r", set.unit === "r"),
        on("Grad", "set:unit:g", set.unit === "g"),
      ]);
    case "num":
      return list("Dạng số", [
        ["Fix (số chữ số sau dấu phẩy)", "m:digits/fix"],
        ["Sci (số chữ số có nghĩa)", "m:digits/sci"],
        on("Norm 1", "set:num:norm1", set.num.k === "norm" && set.num.n === 1),
        on("Norm 2", "set:num:norm2", set.num.k === "norm" && set.num.n === 2),
      ]);
    case "digits":
      return list(
        arg === "fix" ? "Fix: chọn 0 đến 9" : "Sci: chọn 0 đến 9",
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n): Item => [`${n}`, `set:num:${arg}${n}`]),
        10,
      );
    case "yn": {
      const now = set[arg as "eng"];
      return list(
        {
          eng: "Kí hiệu kĩ thuật",
          freq: "Tần số",
          roots: "Nghiệm phức",
          rec: "Tuần hoàn",
          sep: "Dấu tách",
        }[arg!]!,
        [on("Bật", `set:${arg}:1`, now), on("Tắt", `set:${arg}:0`, !now)],
      );
    }
    case "fracset":
      return list("Kết quả phân số", [
        on("Hỗn số", "set:mixed:1", set.mixed),
        on("Phân số", "set:mixed:0", !set.mixed),
      ]);
    case "cxset":
      return list("Số phức", [
        on("a+bi", "set:polar:0", !set.polar),
        on("r∠θ", "set:polar:1", set.polar),
      ]);
    case "tabset":
      return list("Bảng giá trị", [
        on("Chỉ f(x)", "set:two:0", !set.two),
        on("f(x) và g(x)", "set:two:1", set.two),
      ]);
    case "mark":
      return list("Dấu thập phân", [
        on("Dấu chấm", "set:comma:0", !set.comma),
        on("Dấu phẩy", "set:comma:1", set.comma),
      ]);
    case "reset":
      return list("Đặt lại", [
        ["Cài đặt", "reset:set"],
        ["Bộ nhớ", "reset:vars"],
        ["Tất cả", "reset:all"],
      ]);
    case "const":
      return list(
        "Hằng số",
        CONST_GROUPS.map(([t], i): Item => [t, `m:constof/${i}`]),
      );
    case "constof": {
      const g = CONST_GROUPS[Number(arg)]!;
      return list(
        g[0],
        g[1].map(([k, , note]): Item => [`${k}  ${note}`, `ins:k:${k}`]),
        9,
      );
    }
    case "conv":
      return list(
        "Đổi đơn vị",
        CONVERT_GROUPS.map(([t], i): Item => [t, `m:convof/${i}`]),
      );
    case "convof": {
      const g = CONVERT_GROUPS[Number(arg)]!;
      return list(
        g[0],
        g[1].map((k): Item => [k, `ins:v:${k}`]),
        9,
      );
    }
    case "atoms":
      return list(
        "Bảng nguyên tử khối",
        Object.entries(ATOMS).map(([k, v]): Item => [
          `${k}  ${String(v).replace(".", set.comma ? "," : ".")}`,
          `ins:w:${k}`,
        ]),
      );
    // ---------- both ----------
    case "eq":
      return list("Phương trình", [
        ["Hệ phương trình", "m:sys"],
        ["Phương trình đa thức", "m:poly"],
        ...(st.model === "880" ? ([["SOLVE (dò nghiệm)", "app:solver"]] as Item[]) : []),
      ]);
    case "sys":
      return from2(
        "Hệ: số ẩn? Chọn 2 đến 4",
        [2, 3, 4].map((n): Item => [`${n} ẩn`, `sys:${n}`]),
      );
    case "poly":
      return from2(
        "Bậc? Chọn 2 đến 4",
        [2, 3, 4].map((n): Item => [
          `${["", "", "ax²+bx+c", "ax³+bx²+cx+d", "ax⁴+bx³+cx²+dx+e"][n]}`,
          `poly:${n}`,
        ]),
      );
    case "ineq":
      return from2(
        "Bậc? Chọn 2 đến 4",
        [2, 3, 4].map((n): Item => [
          `${["", "", "ax²+bx+c", "ax³+bx²+cx+d", "ax⁴+bx³+cx²+dx+e"][n]}`,
          `m:sign/${n}`,
        ]),
      );
    case "sign": {
      const f = { "2": "ax²+bx+c", "3": "ax³+bx²+cx+d", "4": "ax⁴+…+e" }[arg!];
      return list(
        "Bất phương trình",
        [">", "<", "≥", "≤"].map((q): Item => [`${f} ${q} 0`, `ineq:${arg}:${q}`]),
      );
    }
    case "ratio":
      return list("Tỉ lệ", [
        ["A:B = X:D", "ask:ratio:1"],
        ["A:B = C:X", "ask:ratio:2"],
      ]);
    case "dist": {
      const order =
        st.model === "580"
          ? ["npd", "ncd", "inv", "bpd", "bcd", "ppd", "pcd"]
          : ["bpd", "bcd", "npd", "ncd", "inv", "ppd", "pcd"];
      return list(
        "Phân phối",
        order.map((k): Item => [
          DISTS[k]!.name,
          DISTS[k]!.list ? `m:distin/${k}` : `ask:dist:${k}`,
        ]),
      );
    }
    case "distin":
      return list(DISTS[arg!]!.name, [
        ["Danh sách x", `ask:dlist:${arg}`],
        ["Một giá trị x", `ask:dist:${arg}`],
      ]);
    case "defmat":
    case "editmat":
      return list(
        head === "defmat" ? "Đặt ma trận" : "Sửa ma trận",
        ["MatA", "MatB", "MatC", "MatD"].map((m): Item => [
          m,
          head === "defmat" ? `m:rows/${m}` : `edit:${m}`,
        ]),
      );
    case "rows":
      return list(
        `${arg}: số hàng?`,
        [1, 2, 3, 4].map((n): Item => [`${n} hàng`, `m:cols/${arg}-${n}`]),
      );
    case "cols":
      return list(
        "Số cột?",
        [1, 2, 3, 4].map((n): Item => [`${n} cột`, `size:${arg}-${n}`]),
      );
    case "defvec":
    case "editvec":
      return list(
        head === "defvec" ? "Đặt vectơ" : "Sửa vectơ",
        ["VctA", "VctB", "VctC", "VctD"].map((m): Item => [
          m,
          head === "defvec" ? `m:dim/${m}` : `edit:${m}`,
        ]),
      );
    case "dim":
      return from2(
        `${arg}: số chiều? Chọn 2 hoặc 3`,
        [2, 3].map((n): Item => [`${n} chiều`, `size:${arg}-1-${n}`]),
      );
    case "stattype":
      return list(
        "Thống kê",
        st.model === "880"
          ? [
              ["Một biến", "stat:one"],
              ["Hai biến", "stat:lin"],
            ]
          : TYPES,
      );
    case "stat":
      return list(st.model === "580" ? "OPTN" : "Thống kê", [
        ...(st.model === "580" ? ([["Chọn loại", "m:stattype"]] as Item[]) : []),
        [two ? "Kết quả hai biến" : "Kết quả một biến", "results"],
        ...(two ? ([["Kết quả hồi quy", st.model === "880" ? "m:regs" : "reg"]] as Item[]) : []),
        ["Tính với các số đặc trưng", "statcalc"],
        ...(st.model === "880"
          ? ([["Tần số: bật/tắt", `set:freq:${set.freq ? 0 : 1}`]] as Item[])
          : []),
        ["Xóa hết số liệu", `stat:${st.stat.kind}`],
      ]);
    case "regs":
      return list(
        "Hồi quy",
        REGS.map(([t, k]): Item => [t, `reg:${k}`]),
      );
    case "statcalc":
      return list("Thống kê", [
        ["Tổng Σ", "m:st/sum"],
        ["Trung bình, phương sai", "m:st/var"],
        [two ? "Min, max" : "Min, max, tứ phân vị", "m:st/min"],
        two ? ["Hồi quy", "m:st/reg"] : ["Phân phối chuẩn", "m:st/norm"],
      ]);
    case "st":
      switch (arg) {
        case "sum":
          return list(
            "Tổng",
            two ? s("Σx", "Σx²", "Σy", "Σy²", "Σxy", "Σx³", "Σx²y", "Σx⁴") : s("Σx", "Σx²"),
            8,
          );
        case "var":
          return list(
            "Trung bình, phương sai",
            two
              ? s("x̄", "σ²x", "σx", "s²x", "sx", "n", "ȳ", "σ²y", "σy", "s²y", "sy")
              : s("x̄", "σ²x", "σx", "s²x", "sx", "n"),
            6,
          );
        case "min":
          return list(
            "Min, max",
            two
              ? s("min(x)", "max(x)", "min(y)", "max(y)")
              : s("min(x)", "Q₁", "Med", "Q₃", "max(x)"),
            5,
          );
        case "reg":
          return list(
            "Hồi quy",
            st.stat.kind === "quad"
              ? s("a", "b", "c", "x̂₁", "x̂₂", "ŷ")
              : s("a", "b", "r", "x̂", "ŷ"),
            6,
          );
        default:
          return list("Phân phối chuẩn", s("P(", "Q(", "R(", "▸t"));
      }
    // ---------- 880 ----------
    case "format":
      if (mode === "base")
        return list("FORMAT", [
          ["Thập phân", "base:10"],
          ["Thập lục phân", "base:16"],
          ["Nhị phân", "base:2"],
          ["Bát phân", "base:8"],
        ]);
      return list("FORMAT", [
        ["Chuẩn", "form:std"],
        ["Số thập phân", "form:dec"],
        ["Phân tích thừa số nguyên tố", "form:factor"],
        ["Số thập phân tuần hoàn", "form:rec"],
        ...(mode === "cx"
          ? ([
              ["Dạng a+bi", "form:rect"],
              ["Dạng r∠θ", "form:polar"],
            ] as Item[])
          : []),
        ["Phân số", "form:improper"],
        ["Hỗn số", "form:mixed"],
        ["Dạng ×10ⁿ (ENG)", "eng"],
        ["Độ, phút, giây", "form:dms"],
      ]);
    case "function":
      return list("Hàm số", [
        ...(st.define || w.app === "table"
          ? []
          : ([
              ["f(x)", "ins:f("],
              ["g(x)", "ins:g("],
            ] as Item[])),
        ["Đặt f(x)", "def:f"],
        ["Đặt g(x)", "def:g"],
      ]);
    case "tools":
      if (w.app === "sheet")
        return list("TOOLS", [
          ["Điền công thức", "fill:f"],
          ["Điền giá trị", "fill:v"],
          ["Lấy ô khác (Grab)", "grab"],
          ["Sao chép ô", "copy"],
          ["Dán", "paste"],
          ["Tính tổng Sum(", "ins:Sum("],
          ["Trung bình Mean(", "ins:Mean("],
          ["Nhỏ nhất Min(", "ins:Min("],
          ["Lớn nhất Max(", "ins:Max("],
          ["Dấu : (từ ô đến ô)", "ins::"],
          ["Dấu $ (giữ nguyên)", "ins:$"],
          ["Xóa cả bảng", "app:sheet"],
        ]);
      if (w.app === "table")
        return list("TOOLS", [
          ["Khoảng giá trị x", "range"],
          ["f(x) và g(x)", "set:two:1"],
          ["Chỉ f(x)", "set:two:0"],
        ]);
      if (w.app === "stat") return menuOf("stat", st);
      if (mode === "stat")
        return list("TOOLS", [
          ["Nhập số liệu", "editor"],
          ["Hoàn tác", "undo"],
        ]);
      if (mode === "mat")
        return list("TOOLS", [
          ...["MatA", "MatB", "MatC", "MatD"].map((m): Item => [
            m,
            st.mats[m] ? `edit:${m}` : `m:rows/${m}`,
          ]),
          ["Đặt lại cỡ ma trận", "m:defmat"],
          ["Hoàn tác", "undo"],
        ]);
      if (mode === "vec")
        return list("TOOLS", [
          ...["VctA", "VctB", "VctC", "VctD"].map((m): Item => [
            m,
            st.mats[m] ? `edit:${m}` : `m:dim/${m}`,
          ]),
          ["Đặt lại số chiều", "m:defvec"],
          ["Hoàn tác", "undo"],
        ]);
      if (mode === "base")
        return list("TOOLS", [...menuOf("format", st)!.items, ["Hoàn tác", "undo"]]);
      if (w.app === "box")
        return list("TOOLS", [
          ["Chọn lại", "app:box"],
          ["Bảng tần số tương đối", "freq"],
        ]);
      if (w.app === "calc")
        return list("TOOLS", [
          ...(mode === "calc" || mode === "cx"
            ? ([
                ["CALC", "calc"],
                on("Kiểm tra đúng/sai (Verify)", `verify:${st.verify ? 0 : 1}`, st.verify),
              ] as Item[])
            : []),
          ["Hoàn tác", "undo"],
        ]);
      return list("TOOLS", [["Chọn lại dạng", `app:${st.last}`]]);
    case "catalog":
      return list("CATALOG", [
        ...(mode === "base" ? ([["Phép toán logic", "m:cat/logic"]] as Item[]) : []),
        ...(mode === "mat" ? ([["Phép tính ma trận", "m:cat/mat"]] as Item[]) : []),
        ...(mode === "vec" ? ([["Phép tính vectơ", "m:cat/vec"]] as Item[]) : []),
        ...(mode === "cx" ? ([["Số phức", "m:cat/cx"]] as Item[]) : []),
        ...(mode === "stat" ? ([["Thống kê", "m:statcalc"]] as Item[]) : []),
        ...(st.verify ? ([["Dấu so sánh", "m:cat/cmp"]] as Item[]) : []),
        ["Phân tích hàm số", "m:cat/func"],
        ["Xác suất", "m:cat/prob"],
        ["Tính toán số", "m:cat/num"],
        ["Góc, tọa độ, độ phút giây", "m:cat/ang"],
        ["Hypebol, lượng giác", "m:cat/trig"],
        ["Kí hiệu kĩ thuật", "m:eng"],
        ["Hằng số khoa học", "m:const"],
        ["Đổi đơn vị", "m:conv"],
        ["Bảng nguyên tử khối", "m:atoms"],
        ["Khác", "m:cat/etc"],
      ]);
    case "cat": {
      const c = CATALOG[arg!]!;
      return list(c[0], c[1]);
    }
    case "box":
      return list("Hộp toán học", [
        ["Gieo xúc xắc", "m:pieces/dice"],
        ["Tung đồng xu", "m:pieces/coin"],
        ["Trục số", "m:sets/new"],
        ["Đường tròn", "m:circle"],
      ]);
    case "pieces":
      return list(
        arg === "dice" ? "Mấy xúc xắc?" : "Mấy đồng xu?",
        [1, 2, 3].map((n): Item => [
          `${n} ${arg === "dice" ? "xúc xắc" : "đồng xu"}`,
          `ask:${arg}:${n}`,
        ]),
      );
    case "sets":
      return list(
        "Tập hợp trên trục số",
        ["x<a", "x≤a", "x=a", "x>a", "x≥a", "a<x<b", "a≤x<b", "a<x≤b", "a≤x≤b"].map(
          (t, i): Item => [t, `ask:line:${i}${arg === "new" ? "n" : ""}`],
        ),
        9,
      );
    case "circle":
      return list("Đường tròn", [
        ["Đường tròn đơn vị", "ask:circle:unit"],
        ["Nửa đường tròn", "ask:circle:half"],
        ["Mặt đồng hồ", "ask:circle:clock"],
      ]);
    default:
      return null;
  }
}
const LOGIC: Item[] = [
  ["Neg", "ins:Neg("],
  ["Not", "ins:Not("],
  ["and", "ins:and"],
  ["or", "ins:or"],
  ["xor", "ins:xor"],
  ["xnor", "ins:xnor"],
  ["d (thập phân)", "ins:b:d"],
  ["h (thập lục phân)", "ins:b:h"],
  ["b (nhị phân)", "ins:b:b"],
  ["o (bát phân)", "ins:b:o"],
];
const CATALOG: Record<string, [string, Item[]]> = {
  logic: ["Phép toán logic", LOGIC],
  cmp: ["Dấu so sánh", COMPARE],
  mat: [
    "Phép tính ma trận",
    [
      ...["MatA", "MatB", "MatC", "MatD", "MatAns"].map((m): Item => [m, `ins:${m}`]),
      ["Bình phương", "sq"],
      ["Lập phương", "cube"],
      ["Ma trận nghịch đảo", "inv"],
      ["Định thức", "ins:Det("],
      ["Chuyển vị", "ins:Trn("],
      ["Ma trận đơn vị", "ins:Identity("],
    ],
  ],
  vec: [
    "Phép tính vectơ",
    [
      ...["VctA", "VctB", "VctC", "VctD", "VctAns"].map((m): Item => [m, `ins:${m}`]),
      ["Tích vô hướng", "ins:•"],
      ["Tích có hướng", "ins:×"],
      ["Góc", "ins:Angle("],
      ["Vectơ đơn vị", "ins:UnitV("],
    ],
  ],
  cx: [
    "Số phức",
    [
      ["Số phức liên hợp", "ins:Conjg("],
      ["∠", "ins:∠"],
      ["Argument", "ins:Arg("],
      ["Phần thực", "ins:ReP("],
      ["Phần ảo", "ins:ImP("],
    ],
  ],
  func: [
    "Phân tích hàm số",
    [
      ["Đạo hàm (d/dx)", "diff"],
      ["Tích phân (∫)", "int"],
      ["Tổng (Σ)", "sum"],
      ["Tích (Π)", "prod"],
      ["Chia có dư (÷R)", "ins:÷R"],
      ["Logarit (logₐb)", "logb"],
      ["Logarit (log)", "ins:log("],
      ["Logarit tự nhiên (ln)", "ins:ln("],
    ],
  ],
  prob: [
    "Xác suất",
    [
      ["%", "ins:%"],
      ["Giai thừa (!)", "ins:!"],
      ["Chỉnh hợp (P)", "ins:P"],
      ["Tổ hợp (C)", "ins:C'"],
      ["Số ngẫu nhiên (Ran#)", "ins:Ran#"],
      ["Số nguyên ngẫu nhiên (RanInt#)", "ins:RanInt#("],
    ],
  ],
  num: [
    "Tính toán số",
    [
      ["ƯCLN (GCD)", "ins:GCD("],
      ["BCNN (LCM)", "ins:LCM("],
      ["Giá trị tuyệt đối", "abs"],
      ["Số thập phân tuần hoàn", "rec"],
      ["Phần nguyên (Int)", "ins:Int("],
      ["Làm tròn (Rnd)", "ins:Rnd("],
      ["Số nguyên lớn nhất (Intg)", "ins:Intg("],
    ],
  ],
  ang: [
    "Góc, tọa độ, độ phút giây",
    [
      ...ANGLES,
      ["Đổi sang tọa độ cực (Pol)", "ins:Pol("],
      ["Đổi sang tọa độ vuông góc (Rec)", "ins:Rec("],
      ["Độ phút giây", "ins:°"],
    ],
  ],
  trig: [
    "Hypebol, lượng giác",
    [
      ...HYP,
      ["sin", "ins:sin("],
      ["cos", "ins:cos("],
      ["tan", "ins:tan("],
      ["sin⁻¹", "ins:sin⁻¹("],
      ["cos⁻¹", "ins:cos⁻¹("],
      ["tan⁻¹", "ins:tan⁻¹("],
    ],
  ],
  etc: [
    "Khác",
    [
      ["Ans", "ins:Ans"],
      ["PreAns", "ins:PreAns"],
      ["π", "ins:π"],
      ["e", "ins:e"],
      ["√", "sqrt"],
      ["ⁿ√", "root"],
      ["Nghịch đảo", "inv"],
      ["Bình phương", "sq"],
      ["Lũy thừa", "pow"],
      ["(−)", "ins:neg"],
      ["Dấu ngăn cách", "ins:,"],
      ["(", "ins:("],
      [")", "ins:)"],
    ],
  ],
};
