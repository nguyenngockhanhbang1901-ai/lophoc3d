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

const COMMON: Item[] = [
  ["Hàm hypebol", "m:hyp"],
  ["Đơn vị góc", "m:angle"],
  ["Kí hiệu kĩ thuật", "m:eng"],
];
const EDITOR: Item[] = [
  ["Chèn hàng", "insrow"],
  ["Xóa hết", "clear"],
];
/** what the number on the screen can be turned into */
export interface Can {
  prime: boolean;
  loops: boolean;
  fraction: boolean;
}
export interface Menu {
  title: string;
  items: Item[];
  /** how many stand on each page of the 580; four a page when not told */
  pages?: number[];
  /** columns side by side */
  wide?: number;
  first?: number;
  /** arrows and OK, no numbers, on the 580 too */
  plain?: boolean;
}
/** Menus by name; "m:name" opens one. */
export function menuOf(name: string, st: State, can?: Can): Menu | null {
  const w = st.work;
  const set = st.set;
  const cw = st.model === "880";
  const on = (label: string, act: Act, now: boolean): Item => [`${label}${now ? " ✓" : ""}`, act];
  const mode = w.app === "calc" ? w.mode : "";
  const two = st.stat.kind !== "one";
  const list = (title: string, items: Item[], more: Partial<Menu> = {}): Menu => ({
    title,
    items,
    ...more,
  });
  /** everything on one page */
  const one = (title: string, items: Item[], wide = 1) =>
    list(title, items, { pages: [items.length], wide });
  const from2 = (title: string, items: Item[]) => ({ title, items, first: 2 });
  /** OPTN: its own pages, then the page that every mode has */
  const optn = (...own: Item[][]) =>
    list("OPTN", [...own.flat(), ...COMMON], { pages: [...own.map((p) => p.length), 3] });
  const [head, arg] = name.split("/") as [string, string | undefined];
  switch (head) {
    // ---------- 580 ----------
    case "optn": {
      const again: Item = [
        "Chọn lại dạng",
        w.app === "form" || w.app === "dlist" ? "again" : `app:${st.last}`,
      ];
      if (mode === "cx")
        return optn(
          [
            ["Argument", "ins:Arg("],
            ["Số phức liên hợp", "ins:Conjg("],
            ["Phần thực", "ins:ReP("],
            ["Phần ảo", "ins:ImP("],
          ],
          [
            ["▸r∠θ", "ins:▸r∠θ"],
            ["▸a+bi", "ins:▸a+bi"],
          ],
        );
      if (mode === "base") return list("OPTN", [...LOGIC, ...PREFIX], { pages: [6, 4] });
      const names = (k: string): Item[] => ["A", "B", "C", "D"].map((n) => [k + n, `ins:${k}${n}`]);
      if (mode === "mat")
        return optn(
          [["Đặt ma trận", "m:defmat"], ["Sửa ma trận", "m:editmat"], ...names("Mat")],
          [
            ["MatAns", "ins:MatAns"],
            ["Định thức", "ins:Det("],
            ["Chuyển vị", "ins:Trn("],
            ["Ma trận đơn vị", "ins:Identity("],
          ],
        );
      if (mode === "vec")
        return optn(
          [["Đặt vectơ", "m:defvec"], ["Sửa vectơ", "m:editvec"], ...names("Vct")],
          [
            ["VctAns", "ins:VctAns"],
            ["Tích vô hướng", "ins:•"],
            ["Góc", "ins:Angle("],
            ["Vectơ đơn vị", "ins:UnitV("],
          ],
        );
      if (w.app === "grid")
        return w.name.startsWith("Mat")
          ? optn([
              ["Đặt ma trận", "m:defmat"],
              ["Sửa ma trận", "m:editmat"],
              ["Tính với ma trận", "gridcalc"],
            ])
          : optn([
              ["Đặt vectơ", "m:defvec"],
              ["Sửa vectơ", "m:editvec"],
              ["Tính với vectơ", "gridcalc"],
            ]);
      if (mode === "verify") return optn(COMPARE);
      if (mode === "stat")
        return two
          ? optn(
              [
                ["Chọn loại", "m:stattype"],
                ["Kết quả hai biến", "results"],
                ["Kết quả hồi quy", "reg"],
                ["Số liệu", "editor"],
              ],
              menuOf("statcalc", st)!.items,
            )
          : optn(
              [
                ["Chọn loại", "m:stattype"],
                ["Kết quả một biến", "results"],
                ["Số liệu", "editor"],
              ],
              menuOf("statcalc", st)!.items,
            );
      if (w.app === "stat") return menuOf("stat", st);
      if (w.app === "eq" && w.kind !== "ineq") return optn(menuOf("eq", st)!.items);
      if (w.app === "dlist") return optn([again, ["Bảng nhập", "m:editor"]]);
      if (w.app === "eq" || w.app === "form") return optn([again]);
      return optn();
    }
    case "editor":
      return list("Bảng nhập", EDITOR);
    case "hyp":
      return one("Hàm hypebol", HYP);
    case "angle":
      return list("Đơn vị góc", ANGLES);
    case "eng":
      return cw
        ? list("Kí hiệu kĩ thuật", ENGS)
        : one(
            "Kí hiệu kĩ thuật",
            ENGS.map(([, a]): Item => [a.slice(6), a]),
            3,
          );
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
        ["Ngôn ngữ", "m:lang"],
        ["Độ tương phản", NO_LIGHT],
      ]);
    case "settings":
      return list("SETTINGS", [
        ["Cài đặt tính toán", "m:calcset"],
        ["Cài đặt máy", "m:sysset"],
        ["Đặt lại", "m:reset"],
        ["Bắt đầu sử dụng", "qr"],
      ]);
    case "sysset":
      return list("Cài đặt máy", [
        ["Độ tương phản", NO_LIGHT],
        ["Tự tắt máy", "note:Máy giả lập không tự tắt"],
        ["Ngôn ngữ", "m:lang"],
        ["Mã QR", "qr"],
      ]);
    case "lang":
      return list("Ngôn ngữ", [
        on("English", "set:en:1", set.en),
        on("Tiếng Việt", "set:en:0", !set.en),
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
        ...(cw ? menuOf("norm", st)!.items : ([["Norm", "m:norm"]] as Item[])),
      ]);
    case "norm":
      return list("Norm", [
        on("Norm 1", "set:num:norm1", set.num.k === "norm" && set.num.n === 1),
        on("Norm 2", "set:num:norm2", set.num.k === "norm" && set.num.n === 2),
      ]);
    case "digits": {
      // on the 880 a list to go down, on the 580 a digit to press
      const all = !cw
        ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]
        : arg === "fix"
          ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
          : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      return one(
        `${arg === "fix" ? "Fix" : "Sci"}${cw ? "" : ": chọn 0 đến 9"}`,
        all.map((n): Item => [`${n}`, `set:num:${arg}${n % 10}`]),
        cw ? 1 : 5,
      );
    }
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
        ["Cài đặt", "m:sure/set"],
        ["Bộ nhớ", "m:sure/vars"],
        ["Tất cả", "m:sure/all"],
      ]);
    case "sure":
      return list(
        { set: "Đặt lại cài đặt?", vars: "Xóa bộ nhớ?", all: "Đặt lại tất cả?" }[arg!]!,
        [
          [cw ? "Có" : "[=] Đồng ý", `reset:${arg}`],
          [cw ? "Không" : "[AC] Bỏ qua", "no"],
        ],
        { plain: true },
      );
    case "const":
      return list(
        "Hằng số",
        CONST_GROUPS.map(([t], i): Item => [t, `m:constof/${i}`]),
      );
    case "constof": {
      const [t, all] = CONST_GROUPS[Number(arg)]!;
      return cw
        ? list(
            t,
            all.map(([k, , note]): Item => [`${k}  ${note}`, `ins:k:${k}`]),
          )
        : list(
            t,
            all.map(([k]): Item => [k, `ins:k:${k}`]),
            { pages: all.length > 12 ? [12, all.length - 12] : [all.length], wide: 3 },
          );
    }
    case "conv":
      return list(
        "Đổi đơn vị",
        CONVERT_GROUPS.map(([t], i): Item => [t, `m:convof/${i}`]),
      );
    case "convof": {
      const [t, all] = CONVERT_GROUPS[Number(arg)]!;
      return one(
        t,
        all.map((k): Item => [k, `ins:v:${k}`]),
        cw ? 1 : 2,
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
    // the 880: the four matrices, what each holds, its size
    case "mats":
    case "vecs":
      return list(
        head === "mats" ? "Ma trận" : "Vectơ",
        ["A", "B", "C", "D"].map((n): Item => {
          const m = `${head === "mats" ? "Mat" : "Vct"}${n}`;
          const v = st.mats[m]?.m;
          const size = v && (head === "mats" ? `${v.length}×${v[0]!.length}` : `${v[0]!.length}`);
          return v
            ? [`${m}: ${size}`, `m:matvar/${m}`]
            : [`${m}: chưa có`, head === "mats" ? `m:msize/${m}-2-2` : `m:msize/${m}-1-2`];
        }),
      );
    case "matvar":
      return list(arg!, [
        ["Sửa", `edit:${arg}`],
        ["Đặt mới", `m:msize/${arg}${arg!.startsWith("Mat") ? "-2-2" : "-1-2"}`],
      ]);
    case "msize": {
      const [m, r, k] = arg!.split("-") as [string, string, string];
      const flat = m.startsWith("Vct");
      return list(`${m}: ${flat ? "số chiều?" : "cỡ ma trận?"}`, [
        ...(flat ? [] : ([[`Số hàng: ${r}`, `m:mrows/${arg}`]] as Item[])),
        [`${flat ? "Số chiều" : "Số cột"}: ${k}`, `m:mcols/${arg}`],
        ["Xác nhận", `size:${arg}`],
      ]);
    }
    case "mrows":
    case "mcols": {
      const [m, r, k] = arg!.split("-") as [string, string, string];
      const flat = m.startsWith("Vct");
      return list(
        head === "mrows" ? "Số hàng" : flat ? "Số chiều" : "Số cột",
        (flat ? [2, 3] : [1, 2, 3, 4]).map((n): Item => [
          `${n} ${head === "mrows" ? "hàng" : flat ? "chiều" : "cột"}`,
          head === "mrows" ? `m:msize/${m}-${n}-${k}` : `m:msize/${m}-${r}-${n}`,
        ]),
      );
    }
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
      if (cw)
        return list("Thống kê", [
          [two ? "Kết quả hai biến" : "Kết quả một biến", "results"],
          ...(two ? ([["Kết quả hồi quy", "m:regs"]] as Item[]) : []),
          ["Tính với các số đặc trưng", "statcalc"],
        ]);
      return list("OPTN", [
        ["Chọn loại", "m:stattype"],
        ["Bảng nhập", "m:editor"],
        [two ? "Kết quả hai biến" : "Kết quả một biến", "results"],
        ...(two ? ([["Kết quả hồi quy", "reg"]] as Item[]) : []),
        ["Tính với các số đặc trưng", "statcalc"],
      ]);
    case "regkind":
      return list(
        "Hồi quy",
        REGS.map(([t, k]): Item => on(t, `kind:${k}`, st.stat.kind === k)),
      );
    case "sort": {
      const names: Item[] = [
        ["x", "0"],
        ...(two ? ([["y", "1"]] as Item[]) : []),
        ...(set.freq ? ([["Tần số", "2"]] as Item[]) : []),
      ];
      return list(
        "Sắp xếp",
        names.flatMap(([t, k]): Item[] => [
          [`${t} tăng dần`, `sort:${k}:1`],
          [`${t} giảm dần`, `sort:${k}:-1`],
        ]),
      );
    }
    case "regs":
      return list(
        "Hồi quy",
        REGS.map(([t, k]): Item => [t, `reg:${k}`]),
      );
    case "statcalc":
      return list("Thống kê", [
        ["Tổng Σ", "m:st/sum"],
        [cw ? "Trung bình, phương sai" : "Số đặc trưng", "m:st/var"],
        [two ? "Min, max" : "Min, max, tứ phân vị", "m:st/min"],
        two ? ["Hồi quy", "m:st/reg"] : ["Phân phối chuẩn", "m:st/norm"],
      ]);
    case "st":
      switch (arg) {
        case "sum":
          return one(
            "Tổng",
            two ? s("Σx", "Σx²", "Σy", "Σy²", "Σxy", "Σx³", "Σx²y", "Σx⁴") : s("Σx", "Σx²"),
            two && !cw ? 2 : 1,
          );
        case "var":
          return list(
            "Trung bình, phương sai",
            two
              ? s("x̄", "σ²x", "σx", "s²x", "sx", "n", "ȳ", "σ²y", "σy", "s²y", "sy")
              : s("x̄", "σ²x", "σx", "s²x", "sx", "n"),
            { pages: two ? [8, 3] : [6], wide: cw ? 1 : 2 },
          );
        case "min":
          return one(
            "Min, max",
            two
              ? s("min(x)", "max(x)", "min(y)", "max(y)")
              : s("min(x)", "Q₁", "Med", "Q₃", "max(x)"),
          );
        case "reg":
          return one(
            "Hồi quy",
            st.stat.kind === "quad"
              ? s("a", "b", "c", "x̂₁", "x̂₂", "ŷ")
              : s("a", "b", "r", "x̂", "ŷ"),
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
        ...(can?.prime ? ([["Phân tích thừa số nguyên tố", "form:factor"]] as Item[]) : []),
        ...(can?.loops ? ([["Số thập phân tuần hoàn", "form:rec"]] as Item[]) : []),
        ...(mode === "cx"
          ? ([
              ["Dạng a+bi", "form:rect"],
              ["Dạng r∠θ", "form:polar"],
            ] as Item[])
          : []),
        ...(can?.fraction
          ? ([
              ["Phân số", "form:improper"],
              ["Hỗn số", "form:mixed"],
            ] as Item[])
          : []),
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
          ["Sửa ô", "editcell"],
          ["Bộ nhớ còn lại", "note:Còn đủ chỗ cho cả bảng"],
          ["Cắt và dán", "cut"],
          ["Sao chép và dán", "copy"],
          ["Xóa hết", "clear"],
          ["Tự tính lại", "note:Bảng luôn tự tính lại"],
          ["Ô đang chọn hiện", "m:showcell"],
        ]);
      if (w.app === "table")
        return list("TOOLS", [
          ["Khoảng giá trị x", "range"],
          ["Đặt f(x)/g(x)", "m:defs"],
          ["Kiểu bảng", "m:tabtype"],
          ["Sửa bảng", "m:editor"],
          ["Tính lại", "recalc"],
        ]);
      if (w.app === "stat")
        return list("TOOLS", [
          ["Tần số", "m:yn/freq"],
          ["Sắp xếp", "m:sort"],
          ["Sửa bảng", "m:editor"],
        ]);
      if (w.app === "dlist") return list("TOOLS", [["Sửa bảng", "m:editor"]]);
      if (mode === "stat" && two)
        return list("TOOLS", [
          ["Chọn loại hồi quy", "m:regkind"],
          ["Hoàn tác", "undo"],
        ]);
      if (w.app === "grid")
        return list("TOOLS", [
          w.name.startsWith("Mat") ? ["Đặt ma trận", "m:mats"] : ["Đặt vectơ", "m:vecs"],
        ]);
      if (mode === "mat") return menuOf("mats", st);
      if (mode === "vec") return menuOf("vecs", st);
      if (w.app === "eq" && w.kind === "poly")
        return list("TOOLS", [["Nghiệm phức", "m:yn/roots"]]);
      if (w.app === "box")
        return list("TOOLS", [
          ["Chọn lại", "app:box"],
          ["Bảng tần số tương đối", "freq"],
        ]);
      if (w.app === "calc")
        return list("TOOLS", [
          ...(mode === "calc" ? ([["CALC", "calc"]] as Item[]) : []),
          ["Hoàn tác", "undo"],
          ...(mode === "calc" || mode === "cx"
            ? ([[st.verify ? "Tắt Verify" : "Bật Verify", `verify:${st.verify ? 0 : 1}`]] as Item[])
            : []),
        ]);
      return list("TOOLS", [["Chọn lại dạng", `app:${st.last}`]]);
    case "defs":
      return list("Đặt f(x)/g(x)", [
        ["Đặt f(x)", "def:f"],
        ["Đặt g(x)", "def:g"],
      ]);
    case "tabtype":
      return list("Kiểu bảng", [
        on("f(x)/g(x)", "tab:fg", set.two && !set.only),
        on("f(x)", "tab:f", !set.two && !set.only),
        on("g(x)", "tab:g", set.only),
      ]);
    case "showcell":
      return list("Ô đang chọn hiện", [
        on("Công thức", "set:val:0", !set.val),
        on("Giá trị", "set:val:1", set.val),
      ]);
    case "catalog":
      if (mode === "base")
        return list("CATALOG", [
          ["Tiền tố hệ đếm", "m:cat/prefix"],
          ["Phép toán logic", "m:cat/logic"],
          ["Chữ số hệ 16", "m:cat/hex"],
          ["Khác", "m:cat/etc"],
        ]);
      return list("CATALOG", [
        ...(mode === "mat" ? ([["Ma trận", "m:cat/mat"]] as Item[]) : []),
        ...(mode === "vec" ? ([["Vectơ", "m:cat/vec"]] as Item[]) : []),
        ...(w.app === "sheet" ? ([["Bảng tính", "m:cat/sheet"]] as Item[]) : []),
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
];
const PREFIX: Item[] = [
  ["d (thập phân)", "ins:b:d"],
  ["h (thập lục phân)", "ins:b:h"],
  ["b (nhị phân)", "ins:b:b"],
  ["o (bát phân)", "ins:b:o"],
];
const NO_LIGHT: Act = "note:Máy giả lập không cần chỉnh độ tương phản";
const CATALOG: Record<string, [string, Item[]]> = {
  logic: ["Phép toán logic", LOGIC],
  cmp: ["Dấu so sánh", COMPARE],
  prefix: ["Tiền tố hệ đếm", PREFIX],
  hex: ["Chữ số hệ 16", ["A", "B", "C", "D", "E", "F"].map((v) => [v, `ins:${v}`])],
  sheet: [
    "Bảng tính",
    [
      ["Lấy ô khác (Grab)", "grab"],
      ["Dấu $ (giữ nguyên)", "ins:$"],
      ["Dấu : (từ ô đến ô)", "ins::"],
      ["Nhỏ nhất (Min)", "ins:Min("],
      ["Lớn nhất (Max)", "ins:Max("],
      ["Trung bình (Mean)", "ins:Mean("],
      ["Tổng (Sum)", "ins:Sum("],
    ],
  ],
  mat: [
    "Ma trận",
    [
      ...["MatA", "MatB", "MatC", "MatD", "MatAns"].map((m): Item => [m, `ins:${m}`]),
      ["Phép tính ma trận", "m:cat/matcalc"],
    ],
  ],
  matcalc: [
    "Phép tính ma trận",
    [
      ["Bình phương", "sq"],
      ["Lập phương", "cube"],
      ["Ma trận nghịch đảo", "inv"],
      ["Định thức", "ins:Det("],
      ["Chuyển vị", "ins:Trn("],
      ["Ma trận đơn vị", "ins:Identity("],
    ],
  ],
  vec: [
    "Vectơ",
    [
      ...["VctA", "VctB", "VctC", "VctD", "VctAns"].map((m): Item => [m, `ins:${m}`]),
      ["Phép tính vectơ", "m:cat/veccalc"],
    ],
  ],
  veccalc: [
    "Phép tính vectơ",
    [
      ["Tích vô hướng", "ins:•"],
      ["Tích có hướng", "ins:×"],
      ["Góc", "ins:Angle("],
      ["Vectơ đơn vị", "ins:UnitV("],
    ],
  ],
  cx: [
    "Số phức",
    [
      ["i", "ins:i"],
      ["∠", "ins:∠"],
      ["Số phức liên hợp", "ins:Conjg("],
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
