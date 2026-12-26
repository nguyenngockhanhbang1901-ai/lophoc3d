// The pages of a "Sổ chủ nhiệm" (pure), in the order and wording of the teacher's template. The
// PDF and the Word file are both made from this list.
import {
  AGE_COLUMNS,
  AGES,
  LEVEL_NAMES,
  MOMENTS,
  percent,
  type BookMonth,
  type BookWeek,
  type HomeBook,
  type Quality,
} from "./book";
import { displayDay } from "./periods";

export interface Bit {
  s: string;
  b?: boolean;
  i?: boolean;
}
export interface DocCell {
  t: string;
  b?: boolean;
  i?: boolean;
  a?: "left" | "center";
  span?: number;
  rows?: number;
}
export type DocNode =
  | {
      k: "p";
      t: Bit[];
      a?: "left" | "center" | "right" | "both";
      /** first line set in */
      first?: boolean;
      /** points above */
      gap?: number;
      size?: number;
      /** stays with what follows */
      head?: boolean;
    }
  /** null: covered by a cell that spans */
  | { k: "table"; widths: number[]; head: number; rows: (DocCell | null)[][]; tall?: number }
  | { k: "space"; lines: number }
  | { k: "break" };

export type Scope =
  | { kind: "all" }
  | { kind: "upto"; month: string }
  | { kind: "month"; month: string }
  | { kind: "week"; month: string; week: string };
export interface DocOptions {
  /** leave out weeks nothing was written for; otherwise room is kept to write by hand */
  skipEmpty: boolean;
}

const p = (
  s: string,
  o: Partial<Extract<DocNode, { k: "p" }>> & { b?: boolean; i?: boolean } = {},
): DocNode => {
  const { b, i, ...rest } = o;
  return { k: "p", t: [{ s, ...(b ? { b } : {}), ...(i ? { i } : {}) }], ...rest };
};
const h = (s: string, gap = 4): DocNode => p(s, { b: true, head: true, gap });
const h1 = (s: string): DocNode => p(s, { b: true, head: true, a: "center", gap: 6 });
const c = (t: string, o: Partial<DocCell> = {}): DocCell => ({ t, a: "center", ...o });
const l = (t: string): DocCell => ({ t, a: "left" });

/** Text as typed: one paragraph a line; "Mục tiêu:" and numbered lines are bold. */
export function lines(text: string, room = 0): DocNode[] {
  const list = text
    .split("\n")
    .map((x) => x.trimEnd())
    .filter((x) => x.trim());
  if (!list.length) return room ? [{ k: "space", lines: room }] : [];
  return list.map((x): DocNode => {
    const t = x.trim();
    if (/^\d+(?:\.\d+)*\.\s/.test(t) && t.length < 80) return p(t, { b: true, head: true });
    const m = /^(Mục tiêu|Hoạt động)\s*:\s*(.*)$/.exec(t);
    if (m)
      return {
        k: "p",
        t: [{ s: `${m[1]}:`, b: true }, ...(m[2] ? [{ s: ` ${m[2]}` }] : [])],
        a: "both",
        first: true,
      };
    return p(t, { a: "both", first: true });
  });
}

function qualityTable(names: readonly string[], list: readonly Quality[]): DocNode {
  const row = (
    q: Quality,
    v: readonly string[],
    what: string,
    first: DocCell[],
  ): (DocCell | null)[] => [
    ...(first.length ? first : [null, null]),
    c(what, { i: true }),
    ...v.flatMap((n) => [c(n), c(percent(n, q.total), { i: true })]),
  ];
  return {
    k: "table",
    widths: [13, 11, 9, ...Array(8).fill(8.4)],
    head: 2,
    rows: [
      [
        c("Thời điểm", { b: true, rows: 2 }),
        c("TSHS", { b: true, rows: 2 }),
        c("Kết quả", { b: true, rows: 2 }),
        ...LEVEL_NAMES.flatMap((x) => [c(x, { b: true, span: 2 }), null]),
      ],
      [null, null, null, ...LEVEL_NAMES.flatMap(() => [c("SL", { b: true }), c("%", { b: true })])],
      ...list.flatMap((q, i) => [
        row(q, q.rl, "RL", [c(names[i]!, { b: true, i: true, rows: 2 }), c(q.total, { rows: 2 })]),
        row(q, q.ht, "HT", []),
      ]),
    ],
  };
}

function frontPages(b: HomeBook): DocNode[] {
  const out: DocNode[] = [
    p(b.department.toUpperCase(), { a: "center", size: 14 }),
    p(b.school.toUpperCase(), { a: "center", b: true, size: 14 }),
    { k: "space", lines: 11 },
    p("SỔ CHỦ NHIỆM", { a: "center", b: true, size: 32 }),
    { k: "space", lines: 3 },
    p(`LỚP: ${b.className}`, { a: "center", b: true, size: 14 }),
    { k: "space", lines: 1 },
    p(`GIÁO VIÊN CHỦ NHIỆM: ${b.teacher.toLocaleUpperCase("vi")}`, {
      a: "center",
      b: true,
      size: 14,
    }),
    { k: "space", lines: 11 },
    p(`NĂM HỌC ${b.schoolYear}`, { a: "center", b: true, size: 14 }),
    { k: "break" },
    h1("PHẦN I: GIÁO VIÊN CHỦ NHIỆM CẦN LÀM"),
    ...lines(b.duties),
    { k: "break" },
    h1("PHẦN II: KẾ HOẠCH CHỦ NHIỆM"),
    h("I. SỐ LIỆU CƠ BẢN"),
    h("1. Tình hình học sinh"),
    {
      k: "table",
      widths: [11, 11, 11, 10, 10, 10, 10, 10, 17],
      head: 1,
      rows: [
        [
          c("Thời điểm", { b: true }),
          c("Độ tuổi", { b: true }),
          ...AGE_COLUMNS.map((x) => c(x, { b: true })),
        ],
        ...b.ages.flatMap((block, i) =>
          block.map((r, j): (DocCell | null)[] => [
            j ? null : c(MOMENTS[i]!, { b: true, i: true, rows: 6 }),
            c([...AGES, "Cộng"][j]!, { i: true, b: j === 5 }),
            ...r.map((x) => c(x)),
          ]),
        ),
      ],
    },
    h("2. Chất lượng giáo dục", 8),
    qualityTable(["Đầu năm", "Cuối HKI", "Cuối năm"], b.quality),
    h("3. Biên chế lớp", 8),
    ...b.staff
      .filter((x) => x.role.trim())
      .map((x) => p(`- ${x.role}: ${x.name}`, { first: true })),
    ...(b.groups.length ? [p("- Các tổ:", { first: true })] : []),
    ...b.groups.map((x) => p(`+ ${x.group}: Tổ trưởng: ${x.leader}`, { first: true })),
    h("4. Danh sách học sinh", 8),
    {
      k: "table",
      widths: [6, 27, 6, 33, 15, 13],
      head: 1,
      rows: [
        ["TT", "Họ và tên", "Nữ", "Địa chỉ (Ấp, xã)", "Điện thoại", "Ghi chú"].map((x) =>
          c(x, { b: true }),
        ),
        ...b.students.map((x, i) => [
          c(`${i + 1}`),
          l(x.name),
          c(x.female ? "X" : ""),
          l(x.address),
          c(x.phone),
          l(x.note),
        ]),
      ],
    },
    h("II. ĐẶC ĐIỂM TÌNH HÌNH", 10),
    h("1. Thuận lợi"),
    ...lines(b.good),
    h("2. Khó khăn"),
    ...lines(b.hard),
    h("III. CHỈ TIÊU VÀ BIỆN PHÁP", 8),
    h("1. Chỉ tiêu"),
    ...lines(b.targets),
    p("- Xếp loại hai mặt:", { first: true, head: true }),
    qualityTable(["Học kì I", "Cuối năm"], b.targetTable),
    h("2. Biện pháp", 8),
    p("2.1. Giáo dục đạo đức", { i: true, head: true }),
    ...lines(b.moral),
    p("2.2. Giáo dục học tập", { i: true, head: true }),
    ...lines(b.study),
    h("IV. THEO DÕI CHẤT LƯỢNG GIÁO DỤC", 8),
    {
      k: "table",
      widths: [6, 32, 6, 7, 7, 7, 7, 7, 7, 14],
      head: 2,
      rows: [
        [
          c("TT", { b: true, rows: 2 }),
          c("Họ và tên", { b: true, rows: 2 }),
          c("Nữ", { b: true, rows: 2 }),
          c("Đầu năm", { b: true, span: 2 }),
          null,
          c("HKI", { b: true, span: 2 }),
          null,
          c("CN", { b: true, span: 2 }),
          null,
          c("Ghi chú", { b: true, rows: 2 }),
        ],
        [
          null,
          null,
          null,
          ...["RL", "HT", "RL", "HT", "RL", "HT"].map((x) => c(x, { i: true })),
          null,
        ],
        ...b.students.map((x, i) => [
          c(`${i + 1}`),
          l(x.name),
          c(x.female ? "X" : ""),
          ...x.marks.map((m) => c(m)),
          l(x.followNote),
        ]),
      ],
    },
  ];
  return out;
}

const short = (d: string) => (d ? displayDay(d) : "…………………");
export const weekWritten = (w: BookWeek) =>
  !!(w.review.trim() || w.limits.trim() || w.rank.trim() || w.plan.trim() || w.rows.length);
export const monthWritten = (m: BookMonth) =>
  !!(m.review.trim() || m.plan.trim() || m.weeks.some(weekWritten));

function weekNodes(w: BookWeek, room: number): DocNode[] {
  return [
    p(`* Tuần thứ: ${w.no || "………"}; Từ ngày ${short(w.from)} đến ngày ${short(w.to)}.`, {
      i: true,
      head: true,
      gap: 8,
    }),
    h(`1. Đánh giá hoạt động tuần ${w.reviewNo || "……"}`),
    ...lines(w.review, w.limits.trim() || w.rank.trim() || w.rows.length ? 0 : room),
    ...(w.limits.trim() ? [p("* Hạn chế:", { first: true, head: true }), ...lines(w.limits)] : []),
    ...(w.rows.length
      ? [
          p("* Theo dõi học sinh trong tuần:", { first: true, head: true }),
          {
            k: "table" as const,
            widths: [6, 24, 21, 19, 17, 13],
            head: 1,
            rows: [
              ["TT", "Họ và tên", "Điểm cộng", "Điểm trừ", "Vi phạm", "Vắng, trễ"].map((x) =>
                c(x, { b: true }),
              ),
              ...w.rows.map((r, i) => [
                c(`${i + 1}`),
                l(r.name),
                l(r.plus),
                l(r.minus),
                l(r.faults),
                l(r.absent),
              ]),
            ],
          },
        ]
      : []),
    ...(w.rank.trim()
      ? [p(/hạng/i.test(w.rank) ? `→ ${w.rank}` : `→ Hạng ${w.rank}`, { b: true, first: true })]
      : []),
    h(`2. Kế hoạch tuần ${w.no || "……"}`),
    ...lines(w.plan, room),
  ];
}
const monthTitle = (m: BookMonth) => `KẾ HOẠCH HOẠT ĐỘNG THÁNG ${m.m || "……"}`;
function monthNodes(m: BookMonth, o: DocOptions): DocNode[] {
  const room = o.skipEmpty ? 0 : 6;
  const weeks = o.skipEmpty ? m.weeks.filter(weekWritten) : m.weeks;
  return [
    h1(monthTitle(m)),
    p(`Từ ngày ${short(m.from)} đến ngày ${short(m.to)}`, { a: "center", i: true, head: true }),
    h("I. KẾ HOẠCH THÁNG", 8),
    h(`1. Đánh giá hoạt động ${m.reviewOf || "tháng … năm 20…"}`),
    ...lines(m.review, room),
    h(`2. Kế hoạch ${m.planOf || "tháng … năm 20…"}`),
    ...lines(m.plan, room),
    ...(weeks.length
      ? [h("II. KẾ HOẠCH TUẦN", 8), ...weeks.flatMap((w) => weekNodes(w, room))]
      : []),
  ];
}

function backPages(b: HomeBook, o: DocOptions): DocNode[] {
  const list = (
    title: string,
    form: string,
    rows: HomeBook["rewards"],
    blank: number,
  ): DocNode[] => {
    const filled = rows.filter((x) => x.name.trim() || x.form.trim());
    const free = o.skipEmpty ? 2 : Math.max(2, blank - filled.length);
    return [
      p(title, { b: true, a: "center", head: true, gap: 14 }),
      {
        k: "table",
        widths: [7, 36, 38, 19],
        head: 1,
        rows: [
          ["TT", "Họ và tên", form, "Ghi chú"].map((x) => c(x, { b: true })),
          ...filled.map((x, i) => [c(`${i + 1}`), l(x.name), l(x.form), l(x.note)]),
          ...Array.from({ length: free }, () => [c(" "), l(""), l(""), l("")]),
        ],
      },
    ];
  };
  return [
    ...list("DANH SÁCH HỌC SINH KHEN THƯỞNG", "Hình thức khen thưởng", b.rewards, 22),
    ...list("DANH SÁCH HỌC SINH BỊ KỶ LUẬT", "Hình thức kỷ luật", b.punished, 5),
    p("PHẦN GHI CHÉP THÊM", { b: true, a: "center", head: true, gap: 14 }),
    ...lines(b.extra, o.skipEmpty ? 3 : 16),
    p("PHẦN KIỂM TRA, KÝ DUYỆT CỦA LÃNH ĐẠO", { b: true, a: "center", head: true, gap: 14 }),
    {
      k: "table",
      widths: [16, 47, 37],
      head: 1,
      tall: 58,
      rows: [
        ["Thời điểm", "Nhận xét", "Ký tên và đóng dấu"].map((x) => c(x, { b: true })),
        ...b.checks.map((x) => [c(x.when), l(x.comment), c("")]),
      ],
    },
  ];
}

const broken = (parts: DocNode[][]): DocNode[] =>
  parts.filter((x) => x.length).flatMap((x, i): DocNode[] => (i ? [{ k: "break" }, ...x] : x));

export function bookDoc(b: HomeBook, scope: Scope, o: DocOptions): DocNode[] {
  if (scope.kind === "all" || scope.kind === "upto") {
    const last =
      scope.kind === "upto" ? b.months.findIndex((m) => m.id === scope.month) : b.months.length - 1;
    const months = b.months.slice(0, last + 1).filter((m) => !o.skipEmpty || monthWritten(m));
    return broken([frontPages(b), ...months.map((m) => monthNodes(m, o)), backPages(b, o)]);
  }
  const m = b.months.find((x) => x.id === scope.month);
  if (!m) return [];
  const w = scope.kind === "week" ? m.weeks.find((x) => x.id === scope.week) : undefined;
  return [
    p(b.school.toUpperCase(), { b: true }),
    p(`Lớp: ${b.className}    Năm học: ${b.schoolYear}`, {}),
    p("SỔ CHỦ NHIỆM", { a: "center", b: true, size: 16, gap: 8 }),
    ...(w ? [h1(monthTitle(m)), ...weekNodes(w, o.skipEmpty ? 0 : 6)] : monthNodes(m, o)),
    p("Giáo viên chủ nhiệm", { a: "right", b: true, gap: 8, head: true }),
    { k: "space", lines: 2 },
    p(b.teacher, { a: "right", b: true }),
  ];
}
export function scopeName(b: HomeBook, s: Scope): string {
  const m = s.kind === "all" ? undefined : b.months.find((x) => x.id === s.month);
  const w = s.kind === "week" ? m?.weeks.find((x) => x.id === s.week) : undefined;
  return [
    "so-chu-nhiem",
    b.className,
    s.kind === "all"
      ? b.schoolYear
      : s.kind === "upto"
        ? `den-thang-${m?.m ?? ""}`
        : `thang-${m?.m ?? ""}`,
    w ? `tuan-${w.no}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
