// "Sổ chủ nhiệm" (pure): the book of a class for one school year, made from a template the
// teacher can change; what the site knows about the students comes in as a proposal that the
// teacher edits and confirms, never by itself.
import { z } from "zod";
import type { BehaviorKind } from "@/lib/gradebook/scores";
import { isGood, labelOf } from "@/lib/gradebook/scores";
import type { AbsenceRecord } from "./attendance";
import { WORDS } from "./book-words";
import type { Level } from "./evaluation";
import { addDays, weekday, type Range } from "./periods";
import { weekScore, type WeeklyRule } from "./weekly";

const s = (max: number) => z.string().max(max).default("");
const long = s(12_000);
const uid = z.string().min(1).max(60);
const dayOr = z.string().regex(/^(?:\d{4}-\d{2}-\d{2})?$/);

export const AGES = ["15", "16", "17", "18", "Tr-18"] as const;
/** TS/nữ, DT/nữ, CS/nữ, NG/nữ, MC/nữ, ĐV/nữ, Ghi chú */
export const AGE_COLUMNS = ["TS/nữ", "DT/nữ", "CS/nữ", "NG/nữ", "MC/nữ", "ĐV/nữ", "Ghi chú"];
export const MOMENTS = ["Đầu năm", "Cuối kì I", "Cuối năm"] as const;
export const LEVEL_NAMES = ["Tốt", "Khá", "Đạt", "Chưa đạt"] as const;
export const MARKS = ["T", "K", "Đ", "CĐ"] as const;

const ageBlock = z.array(z.array(s(40)).length(7)).length(6);
const quality = z.object({ total: s(6), rl: z.array(s(6)).length(4), ht: z.array(s(6)).length(4) });
export type Quality = z.infer<typeof quality>;

export const weekSchema = z.object({
  id: uid,
  no: s(12),
  from: dayOr,
  to: dayOr,
  /** the week looked back on, as it is named in the book */
  reviewNo: s(20),
  review: long,
  limits: long,
  rank: s(40),
  plan: long,
  rows: z
    .array(z.object({ name: s(100), plus: s(200), minus: s(200), faults: s(400), absent: s(200) }))
    .max(80)
    .default([]),
});
export type BookWeek = z.infer<typeof weekSchema>;
export type WeekRow = BookWeek["rows"][number];
export const monthSchema = z.object({
  id: uid,
  /** "9"; empty: the spare month of the template */
  m: s(4),
  from: dayOr,
  to: dayOr,
  reviewOf: s(60),
  review: long,
  planOf: s(60),
  plan: long,
  weeks: z.array(weekSchema).max(8),
});
export type BookMonth = z.infer<typeof monthSchema>;
export const bookStudentSchema = z.object({
  id: z.string().max(60).nullable(),
  name: s(100),
  female: z.boolean(),
  address: s(300),
  phone: s(40),
  note: s(200),
  /** RL, HT at the start, after HKI, at the end */
  marks: z.array(s(6)).length(6),
  followNote: s(200),
});
export type BookStudent = z.infer<typeof bookStudentSchema>;
const listed = z.array(z.object({ name: s(100), form: s(300), note: s(300) })).max(120);

export const bookSchema = z.object({
  id: uid,
  rev: z.number().int().min(0),
  name: s(120),
  /** the class the numbers come from */
  classId: z.string().uuid().nullable(),
  department: s(150),
  school: s(150),
  className: s(40),
  teacher: s(100),
  schoolYear: s(20),
  /** which week "Đánh giá hoạt động tuần" looks at */
  looksAt: z.enum(["truoc", "nay"]),
  duties: long,
  ages: z.array(ageBlock).length(3),
  quality: z.array(quality).length(3),
  staff: z.array(z.object({ role: s(80), name: s(100) })).max(40),
  groups: z.array(z.object({ group: s(40), leader: s(100) })).max(20),
  students: z.array(bookStudentSchema).max(80),
  good: long,
  hard: long,
  targets: long,
  targetTable: z.array(quality).length(2),
  moral: long,
  study: long,
  months: z.array(monthSchema).max(14),
  rewards: listed,
  punished: listed,
  extra: long,
  checks: z.array(z.object({ when: s(20), comment: s(1000) })).max(20),
  updatedAt: s(40),
});
export type HomeBook = z.infer<typeof bookSchema>;
export const TEMPLATE_ID = "mau";

const emptyQuality = (): Quality => ({ total: "", rl: ["", "", "", ""], ht: ["", "", "", ""] });
const emptyAges = () =>
  Array.from({ length: 3 }, () => Array.from({ length: 6 }, () => Array(7).fill("") as string[]));
export const emptyWeek = (id: string, no: string): BookWeek => ({
  id,
  no,
  from: "",
  to: "",
  reviewNo: "",
  review: "",
  limits: "",
  rank: "",
  plan: "",
  rows: [],
});

/** The template as the teacher sent it. */
export function firstTemplate(): HomeBook {
  const lines = (l: readonly string[]) => l.join("\n");
  const month = (m: number | null, plan: string, weeks: string[]): BookMonth => ({
    id: `thang-${m ?? "them"}`,
    m: m ? `${m}` : "",
    from: "",
    to: "",
    reviewOf: "",
    review: "",
    planOf: "",
    plan,
    weeks: Array.from({ length: Math.max(4, weeks.length) }, (_, i) => ({
      ...emptyWeek(`t${m ?? 0}-${i + 1}`, `0${i + 1}`),
      plan: weeks[i] ?? "",
    })),
  });
  return {
    id: TEMPLATE_ID,
    rev: 0,
    name: "Sổ mẫu",
    classId: null,
    department: "SỞ GIÁO DỤC VÀ ĐÀO TẠO CÀ MAU",
    school: "TRƯỜNG THPT TRẦN VĂN BẢY",
    className: "",
    teacher: "",
    schoolYear: "",
    looksAt: "truoc",
    duties: lines(WORDS.duties),
    ages: emptyAges(),
    quality: [emptyQuality(), emptyQuality(), emptyQuality()],
    staff: [
      "Bí thư Chi đoàn",
      "Lớp trưởng",
      "Lớp phó học tập",
      "Lớp phó phong trào",
      "Lớp phó lao động",
      "Lớp phó văn nghệ",
      "Sao đỏ nội",
      "Sao đỏ ngoại",
      "Thủ quỹ",
    ].map((role) => ({ role, name: "" })),
    groups: [1, 2, 3, 4].map((n) => ({ group: `Tổ ${n}`, leader: "" })),
    students: [],
    good: lines(WORDS.good),
    hard: lines(WORDS.hard),
    targets:
      "- Danh hiệu lớp: Tiên tiến xuất sắc.\n- Danh hiệu chi đoàn: Xuất sắc.\n- Duy trì sĩ số: 100%.\n- Chuyên cần:",
    targetTable: [emptyQuality(), emptyQuality()],
    moral: lines(WORDS.moral),
    study: lines(WORDS.study),
    months: [
      ...WORDS.months.map((x) => month(x.m, lines(x.plan), x.weeks.map(lines))),
      month(null, "", []),
    ],
    rewards: [],
    punished: [],
    extra: "",
    checks: [],
    updatedAt: "",
  };
}

const two = (n: number) => `${n}`.padStart(2, "0");
export const yearsOf = (schoolYear: string): [number, number] | null => {
  const m = /(20\d{2})\D+(20\d{2})/.exec(schoolYear);
  return m && Number(m[2]) === Number(m[1]) + 1 ? [Number(m[1]), Number(m[2])] : null;
};
/** Weeks Monday to Saturday; a week belongs to the month most of its days are in. */
export function weeksOfMonth(year: number, m: number, from: string, to: string): Range[] {
  const first = `${year}-${two(m)}-01`;
  let monday = addDays(first, 1 - weekday(first));
  const out: Range[] = [];
  for (let i = 0; i < 6; i++, monday = addDays(monday, 7)) {
    const middle = addDays(monday, 3);
    if (Number(middle.slice(5, 7)) !== m || Number(middle.slice(0, 4)) !== year) continue;
    const sat = addDays(monday, 5);
    if (sat < from || monday > to) continue;
    out.push({ from: monday, to: sat });
  }
  return out;
}

/** Lines for the last year of school only. */
const SENIOR = /tốt nghiệp|TN THPT|tuyển sinh từ các trường|xét tuyển vào các trường đại học/i;

/** A new book: the template's words with the class, the years and real dates put in. */
export function bookFrom(
  tpl: HomeBook,
  o: {
    id: string;
    classId: string | null;
    className: string;
    schoolYear: string;
    teacher: string;
    name: string;
    from: string;
    to: string;
  },
): HomeBook {
  const years = yearsOf(o.schoolYear);
  if (!years) throw new Error("Năm học ghi dạng 2026-2027");
  const senior = /^\s*12/.test(o.className);
  const fill = (t: string) =>
    t
      .split("\n")
      .filter((l) => senior || !SENIOR.test(l))
      .join("\n")
      .replaceAll("{NH}", `${years[0]}-${years[1]}`)
      .replaceAll("{N1}", `${years[0]}`)
      .replaceAll("{N2}", `${years[1]}`)
      .replaceAll("{LOP}", o.className);
  let before = "";
  const months = tpl.months.map((mo): BookMonth => {
    const m = Number(mo.m);
    if (!m) return { ...mo, id: `${o.id}-${mo.id}`, plan: fill(mo.plan) };
    const y = m >= 8 ? years[0] : years[1];
    const pm = m === 1 ? 12 : m - 1;
    const py = m === 1 ? y - 1 : y;
    const real = weeksOfMonth(y, m, o.from, o.to);
    const count = real.length || mo.weeks.length;
    const weeks = Array.from({ length: count }, (_, i): BookWeek => {
      const w = mo.weeks[i];
      const no = two(i + 1);
      const out: BookWeek = {
        ...emptyWeek(`${o.id}-${m}-${i + 1}`, no),
        from: real[i]?.from ?? "",
        to: real[i]?.to ?? "",
        reviewNo: tpl.looksAt === "nay" ? no : before || "00",
        plan: fill(w?.plan ?? ""),
        review: fill(w?.review ?? ""),
      };
      before = i === count - 1 ? `${no}/${m}` : no;
      return out;
    });
    const last = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${two(m + 1)}-01`, -1);
    return {
      ...mo,
      id: `${o.id}-${m}`,
      from: `${y}-${two(m)}-01`,
      to: last,
      reviewOf: `tháng ${pm} năm ${py}`,
      review: fill(mo.review),
      planOf: `tháng ${m} năm ${y}`,
      plan: fill(mo.plan),
      weeks,
    };
  });
  return {
    ...tpl,
    ...o,
    schoolYear: `${years[0]} - ${years[1]}`,
    rev: 0,
    duties: fill(tpl.duties),
    good: fill(tpl.good),
    hard: fill(tpl.hard),
    targets: fill(tpl.targets),
    moral: fill(tpl.moral),
    study: fill(tpl.study),
    extra: fill(tpl.extra),
    months,
    checks: tpl.checks.length
      ? tpl.checks
      : months.flatMap((m) => (m.m ? [{ when: `${m.m}/${m.from.slice(0, 4)}`, comment: "" }] : [])),
    updatedAt: "",
  };
}

/** A book as the template of the next ones: no names, numbers, dates or looks back. */
export function templateFrom(b: HomeBook): HomeBook {
  const first = firstTemplate();
  const y = yearsOf(b.schoolYear);
  const open = (t: string) => {
    let out = t;
    if (y)
      out = out
        .replace(new RegExp(`${y[0]}\\s*[-–]\\s*${y[1]}`, "g"), "{NH}")
        .replaceAll(`${y[1]}`, "{N2}")
        .replaceAll(`${y[0]}`, "{N1}");
    return b.className.trim().length > 2 ? out.replaceAll(b.className.trim(), "{LOP}") : out;
  };
  return {
    ...first,
    rev: 0,
    department: b.department,
    school: b.school,
    teacher: b.teacher,
    looksAt: b.looksAt,
    duties: open(b.duties),
    good: open(b.good),
    hard: open(b.hard),
    targets: open(b.targets),
    moral: open(b.moral),
    study: open(b.study),
    staff: b.staff.map((x) => ({ role: x.role, name: "" })),
    groups: b.groups.map((x) => ({ group: x.group, leader: "" })),
    months: b.months.map((m, i) => ({
      ...m,
      id: `thang-${m.m || "them"}-${i}`,
      from: "",
      to: "",
      reviewOf: "",
      review: "",
      planOf: "",
      plan: open(m.plan),
      weeks: m.weeks.map((w, j) => ({
        ...emptyWeek(`t${m.m || 0}-${i}-${j + 1}`, two(j + 1)),
        plan: open(w.plan),
      })),
    })),
  };
}

export const percent = (n: string, total: string): string => {
  const [a, b] = [Number(n), Number(total)];
  if (n.trim() === "" || !b || Number.isNaN(a)) return "";
  return `${Math.round((a / b) * 10_000) / 100}`.replace(".", ",");
};
/** "42/23" + "1/0" */
export function addPairs(list: readonly string[]): string {
  const p = list.map((x) => /^\s*(\d+)\s*(?:\/\s*(\d+))?\s*$/.exec(x)).filter((m) => !!m);
  if (!p.length) return "";
  const sum = (i: number) => p.reduce((n, m) => n + Number(m[i] ?? 0), 0);
  return p.some((m) => m[2] !== undefined) ? `${sum(1)}/${sum(2)}` : `${sum(1)}`;
}

// ---------- what the site knows about the students ----------
export interface Known {
  id: string;
  name: string;
  birthDate: string | null;
  female: boolean | null;
  ethnicity: string;
  address: string;
  phone: string;
  role: string;
  group: string;
  here: boolean;
  /** RL, HT of HKI and of the whole year */
  marks: [string, string, string, string];
}
export const MARK_OF: Record<Level, string> = { tot: "T", kha: "K", dat: "Đ", chua_dat: "CĐ" };

export interface Change {
  key: string;
  group: "Học sinh mới" | "Thay đổi" | "Không còn trong lớp" | "Biên chế lớp" | "Xếp loại";
  /** "Nguyễn Văn An: điện thoại" */
  label: string;
  from: string;
  to: string;
  /** ticked when the list opens: it fills an empty place */
  on: boolean;
}
type Field = "name" | "female" | "address" | "phone" | "note";
const FIELD: Record<Field, string> = {
  name: "họ tên",
  female: "nữ",
  address: "địa chỉ",
  phone: "điện thoại",
  note: "ghi chú",
};
const valueOf = (k: Known, f: Field): string =>
  f === "female" ? (k.female === null ? "" : k.female ? "X" : "-") : f === "note" ? k.role : k[f];
const MARK_AT = ["RL học kỳ I", "HT học kỳ I", "RL cuối năm", "HT cuối năm"];
const staffIs = (role: string, mine: string) => {
  const c = (x: string) =>
    x
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase()
      .replace(/\b(chi doan|lop pho|lp)\b/g, (y) => (y === "lp" ? "lop pho" : y))
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const [a, b] = [c(role), c(mine)];
  return !!b && (a === b || (b === "bi thu" && a === "bi thu chi doan"));
};
const groupNo = (x: string) => /\d+/.exec(x)?.[0] ?? "";

export function changesFrom(b: HomeBook, known: readonly Known[]): Change[] {
  const out: Change[] = [];
  const had = new Map(b.students.flatMap((x) => (x.id ? [[x.id, x] as const] : [])));
  for (const k of known.filter((x) => x.here)) {
    const o = had.get(k.id);
    if (!o) {
      out.push({
        key: `new:${k.id}`,
        group: "Học sinh mới",
        label: k.name,
        from: "",
        to: [k.female ? "Nữ" : "", k.address, k.phone, k.role].filter(Boolean).join(" · "),
        on: true,
      });
    } else
      for (const f of Object.keys(FIELD) as Field[]) {
        const next = valueOf(k, f);
        const now = f === "female" ? (o.female ? "X" : "-") : o[f];
        if (!next || next === now) continue;
        const show = (v: string) => (f === "female" ? (v === "X" ? "Nữ" : "Nam") : v);
        out.push({
          key: `${f}:${k.id}`,
          group: "Thay đổi",
          label: `${o.name}: ${FIELD[f]}`,
          from: show(now),
          to: show(next),
          on: !now || f === "female",
        });
      }
    k.marks.forEach((mark, i) => {
      const now = o?.marks[i + 2] ?? "";
      if (mark && mark !== now)
        out.push({
          key: `mark${i}:${k.id}`,
          group: "Xếp loại",
          label: `${k.name}: ${MARK_AT[i]}`,
          from: now,
          to: mark,
          on: !now,
        });
    });
  }
  const here = new Set(known.filter((x) => x.here).map((x) => x.id));
  for (const o of b.students)
    if (o.id && !here.has(o.id))
      out.push({
        key: `gone:${o.id}`,
        group: "Không còn trong lớp",
        label: o.name,
        from: "",
        to: "Bỏ khỏi danh sách",
        on: false,
      });
  b.staff.forEach((x, i) => {
    const k = known.find((y) => y.here && staffIs(x.role, y.role));
    if (k && k.name !== x.name)
      out.push({
        key: `staff:${i}`,
        group: "Biên chế lớp",
        label: x.role,
        from: x.name,
        to: k.name,
        on: !x.name,
      });
  });
  b.groups.forEach((x, i) => {
    const n = groupNo(x.group);
    const k = known.find(
      (y) =>
        y.here && /tổ trưởng/i.test(y.role) && n && (groupNo(y.role) || groupNo(y.group)) === n,
    );
    if (k && k.name !== x.leader)
      out.push({
        key: `lead:${i}`,
        group: "Biên chế lớp",
        label: `Tổ trưởng ${x.group}`,
        from: x.leader,
        to: k.name,
        on: !x.leader,
      });
  });
  return out;
}

export function applyChanges(
  b: HomeBook,
  known: readonly Known[],
  keys: ReadonlySet<string>,
): HomeBook {
  const by = new Map(known.map((k) => [k.id, k]));
  let students = b.students.filter((x) => !x.id || !keys.has(`gone:${x.id}`));
  const fresh = known.filter((k) => keys.has(`new:${k.id}`));
  if (fresh.length) {
    const place = new Map(known.map((k, i) => [k.id, i]));
    students = [
      ...students,
      ...fresh.map((k): BookStudent => ({
        id: k.id,
        name: k.name,
        female: !!k.female,
        address: k.address,
        phone: k.phone,
        note: k.role,
        marks: ["", "", "", "", "", ""],
        followNote: "",
      })),
    ];
    // the class list's own order; those typed by hand stay at the end
    students.sort((x, y) => (place.get(x.id ?? "") ?? 999) - (place.get(y.id ?? "") ?? 999));
  }
  students = students.map((x) => {
    const k = x.id ? by.get(x.id) : undefined;
    if (!k) return x;
    const next = { ...x, marks: [...x.marks] };
    if (keys.has(`name:${k.id}`)) next.name = k.name;
    if (keys.has(`female:${k.id}`)) next.female = !!k.female;
    if (keys.has(`address:${k.id}`)) next.address = k.address;
    if (keys.has(`phone:${k.id}`)) next.phone = k.phone;
    if (keys.has(`note:${k.id}`)) next.note = k.role;
    k.marks.forEach((m, i) => {
      if (keys.has(`mark${i}:${k.id}`)) next.marks[i + 2] = m;
    });
    return next;
  });
  const here = known.filter((k) => k.here);
  return {
    ...b,
    students,
    staff: b.staff.map((x, i) =>
      keys.has(`staff:${i}`)
        ? { ...x, name: here.find((k) => staffIs(x.role, k.role))?.name ?? x.name }
        : x,
    ),
    groups: b.groups.map((x, i) =>
      keys.has(`lead:${i}`)
        ? {
            ...x,
            leader:
              here.find(
                (k) =>
                  /tổ trưởng/i.test(k.role) &&
                  (groupNo(k.role) || groupNo(k.group)) === groupNo(x.group),
              )?.name ?? x.leader,
          }
        : x,
    ),
  };
}

/** Ages by year of birth in the first year of the school year; whoever has none is left out. */
export function agesFrom(
  known: readonly Known[],
  schoolYear: string,
): { block: string[][]; without: number } | null {
  const y = yearsOf(schoolYear);
  if (!y) return null;
  const here = known.filter((k) => k.here);
  const block = Array.from({ length: 6 }, () => Array(7).fill("") as string[]);
  let without = 0;
  const count = AGES.map(() => ({ ts: 0, nu: 0, dt: 0, dtNu: 0 }));
  for (const k of here) {
    if (!k.birthDate) {
      without++;
      continue;
    }
    const age = y[0] - Number(k.birthDate.slice(0, 4));
    const c = count[Math.min(4, Math.max(0, age - 15))]!;
    c.ts++;
    if (k.female) c.nu++;
    if (k.ethnicity && !/^\s*kinh\s*$/i.test(k.ethnicity)) {
      c.dt++;
      if (k.female) c.dtNu++;
    }
  }
  count.forEach((c, i) => {
    if (!c.ts) return;
    block[i]![0] = `${c.ts}/${c.nu}`;
    block[i]![1] = `${c.dt}/${c.dtNu}`;
  });
  for (let k = 0; k < 6; k++) block[5]![k] = addPairs(block.slice(0, 5).map((r) => r[k]!));
  return { block, without };
}
/** Counts of T, K, Đ, CĐ in the follow-up table: 0 đầu năm, 1 HKI, 2 cả năm. */
export function qualityFrom(b: HomeBook, moment: number): Quality {
  const count = (at: number) =>
    MARKS.map((m) => {
      const l = b.students.map((x) => x.marks[at]!.trim().toUpperCase());
      return l.some(Boolean) ? `${l.filter((x) => x === m).length}` : "";
    });
  return {
    total: b.students.length ? `${b.students.length}` : "",
    rl: count(moment * 2),
    ht: count(moment * 2 + 1),
  };
}

// ---------- a week or a month looked back on ----------
export interface Facts {
  students: { id: string; name: string }[];
  events: { studentId: string; day: string; kind: BehaviorKind; label?: string }[];
  absences: AbsenceRecord[];
  incidents: {
    studentId: string;
    day: string;
    type: "khen" | "vi_pham";
    content: string;
    points: number;
  }[];
  rule: WeeklyRule;
}
export interface Draft {
  good: string[];
  limits: string[];
  rows: WeekRow[];
}
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`).replace("-", "−");
const lower = (t: string) => t.charAt(0).toLocaleLowerCase("vi") + t.slice(1);

export function draftOf(f: Facts, range: Range, names: boolean): Draft {
  const inR = (d: string) => d >= range.from && d <= range.to;
  const nameOf = new Map(f.students.map((x) => [x.id, x.name]));
  const known = <T extends { studentId: string; day: string }>(l: T[]) =>
    l.filter((x) => inR(x.day) && nameOf.has(x.studentId));
  const [events, absences, incidents] = [known(f.events), known(f.absences), known(f.incidents)];
  const who = (l: { studentId: string }[]) => {
    const n = new Map<string, number>();
    for (const x of l) n.set(x.studentId, (n.get(x.studentId) ?? 0) + 1);
    const list = f.students.filter((x) => n.has(x.id));
    return {
      count: list.length,
      text:
        names && list.length
          ? ` (${list.map((x) => (n.get(x.id)! > 1 ? `${x.name} ${n.get(x.id)} lần` : x.name)).join(", ")})`
          : "",
    };
  };
  const good: string[] = [];
  const limits: string[] = [];
  const kinds = new Map<string, typeof events>();
  for (const e of events) {
    const k = `${isGood(e.kind) ? "+" : "-"}${e.label ?? labelOf(e.kind)}`;
    kinds.set(k, [...(kinds.get(k) ?? []), e]);
  }
  for (const [k, l] of kinds) {
    const label = k.slice(1);
    const w = who(l);
    if (k[0] === "+")
      good.push(
        l[0]!.kind === "phat_bieu"
          ? `- ${l.length} lượt phát biểu xây dựng bài, ${two(w.count)} em tham gia.`
          : `- ${label}: ${l.length} lượt, ${two(w.count)} em${w.text}.`,
      );
    else limits.push(`- ${two(w.count)} em ${lower(label)}${w.text}.`);
  }
  for (const x of incidents.filter((i) => i.type === "khen"))
    good.push(`- Khen${names ? ` ${nameOf.get(x.studentId)}` : " 01 em"}: ${x.content}.`);
  for (const [kind, text] of [
    ["co_phep", "vắng có phép"],
    ["khong_phep", "vắng không phép"],
    ["di_muon", "đi trễ"],
  ] as const) {
    const w = who(absences.filter((a) => a.kind === kind));
    if (w.count) limits.push(`- ${two(w.count)} em ${text}${w.text}.`);
  }
  const faults = new Map<string, typeof incidents>();
  for (const x of incidents.filter((i) => i.type === "vi_pham"))
    faults.set(x.content, [...(faults.get(x.content) ?? []), x]);
  for (const [content, l] of faults) {
    const w = who(l);
    limits.push(`- ${two(w.count)} em ${lower(content)}${w.text}.`);
  }

  const rows = f.students.flatMap((st): WeekRow[] => {
    const mine = <T extends { studentId: string }>(l: T[]) =>
      l.filter((x) => x.studentId === st.id);
    const [e, a, i] = [mine(events), mine(absences), mine(incidents)];
    if (!e.length && !a.length && !i.length) return [];
    // the points of the class's own weekly rule; the teacher's own items count without points
    const lines = weekScore(
      e.map((x) => x.kind),
      [],
      i,
      f.rule,
    ).lines;
    const own = new Map<string, { good: boolean; n: number }>();
    for (const x of e)
      if (/^(cong|tru)_/.test(x.kind)) {
        const label = x.label ?? labelOf(x.kind);
        own.set(label, { good: isGood(x.kind), n: (own.get(label)?.n ?? 0) + 1 });
      }
    const side = (up: boolean) => {
      const l = lines.filter((x) => (up ? x.points > 0 : x.points < 0));
      const total = l.reduce((n, x) => n + x.points, 0);
      const parts = [
        ...l
          .filter((x) => !/^(Khen|Vi phạm): /.test(x.label) || up)
          .map((x) => `${x.label.replace(/^Khen: /, "")}${x.count > 1 ? ` ×${x.count}` : ""}`),
        ...[...own]
          .filter(([, x]) => x.good === up)
          .map(([label, x]) => `${label}${x.n > 1 ? ` ×${x.n}` : ""}`),
      ];
      return [total ? signed(total) : "", parts.join(", ")].filter(Boolean).join(": ");
    };
    const abs = (kind: string, text: string) => {
      const n = a.filter((x) => x.kind === kind).length;
      return n ? `${text} ${n}` : "";
    };
    return [
      {
        name: st.name,
        plus: side(true).slice(0, 200),
        minus: side(false).slice(0, 200),
        faults: i
          .filter((x) => x.type === "vi_pham")
          .map((x) => x.content)
          .join("; ")
          .slice(0, 400),
        absent: [
          abs("co_phep", "Có phép"),
          abs("khong_phep", "Không phép"),
          abs("di_muon", "Đi trễ"),
        ]
          .filter(Boolean)
          .join(", "),
      },
    ];
  });
  return { good, limits, rows };
}

/** The days "Đánh giá hoạt động tuần" of a week looks at. */
export const lookedAt = (b: HomeBook, w: BookWeek): Range | null =>
  !w.from || !w.to
    ? null
    : b.looksAt === "nay"
      ? { from: w.from, to: w.to }
      : { from: addDays(w.from, -7), to: addDays(w.from, -1) };
export const monthBefore = (m: BookMonth): Range | null => {
  if (!m.from) return null;
  const to = addDays(`${m.from.slice(0, 7)}-01`, -1);
  return { from: `${to.slice(0, 7)}-01`, to };
};
/** New lines under what is there; a line that is there already is not added again. */
export function addLines(had: string, lines: readonly string[]): string {
  const now = new Set(had.split("\n").map((l) => l.trim()));
  return [had.trimEnd(), ...lines.map((l) => l.trim()).filter((l) => l && !now.has(l))]
    .filter(Boolean)
    .join("\n");
}
