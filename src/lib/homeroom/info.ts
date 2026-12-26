// "Thu thập thông tin" (pure): what the teacher asks for, what a student may type, and what is
// still missing.
import { z } from "zod";

export const KINDS = {
  text: "Chữ ngắn",
  long: "Chữ dài",
  phone: "Số điện thoại",
  digits: "Dãy số",
  date: "Ngày",
  choice: "Chọn một",
  photo: "Ảnh chân dung",
} as const;
export type FieldKind = keyof typeof KINDS;

export const fieldSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{2,40}$/i),
  label: z.string().trim().min(1).max(80),
  kind: z.enum(["text", "long", "phone", "digits", "date", "choice", "photo"]),
  required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
});
export type Field = z.infer<typeof fieldSchema>;
export const formSchema = z
  .object({
    note: z.string().trim().max(500),
    open: z.boolean(),
    /** last day a student can write */
    until: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    fields: z.array(fieldSchema).min(1).max(40),
  })
  .refine((f) => new Set(f.fields.map((x) => x.id)).size === f.fields.length, "Mục bị trùng")
  .refine((f) => f.fields.filter((x) => x.kind === "photo").length <= 1, "Chỉ một mục ảnh")
  .refine(
    (f) => f.fields.every((x) => x.kind !== "choice" || x.options.length >= 2),
    "Mục chọn cần ít nhất hai lựa chọn",
  );
export type InfoForm = z.infer<typeof formSchema>;

const picture = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);
export const thumbSchema = picture(40_000);
export const photoSchema = picture(600_000);
export const answerSchema = z.object({
  values: z.record(z.string(), z.string().max(500)).default({}),
  /** small portrait; the large one is kept apart */
  photo: z.string().nullable().default(null),
  at: z.string().default(""),
  /** the teacher filled it in */
  byTeacher: z.boolean().default(false),
});
export type InfoAnswer = z.infer<typeof answerSchema>;

const f = (id: string, label: string, kind: FieldKind = "text", options: string[] = []): Field => ({
  id,
  label,
  kind,
  required: true,
  options,
});
export const COMMON: { field: Field; on: boolean }[] = [
  { field: f("photo", "Ảnh chân dung", "photo"), on: true },
  { field: f("gender", "Giới tính", "choice", ["Nam", "Nữ"]), on: true },
  { field: f("hometown", "Quê quán"), on: true },
  { field: f("birthplace", "Nơi sinh"), on: false },
  { field: f("ethnicity", "Dân tộc"), on: true },
  { field: f("religion", "Tôn giáo"), on: false },
  { field: f("permanent", "Địa chỉ thường trú", "long"), on: true },
  { field: f("current", "Chỗ ở hiện nay", "long"), on: true },
  { field: f("phone", "Số điện thoại của em", "phone"), on: false },
  { field: f("idno", "Số CCCD / định danh", "digits"), on: false },
  { field: f("insurance", "Số thẻ BHYT"), on: false },
  { field: f("father", "Họ tên cha"), on: true },
  { field: f("father_job", "Nghề nghiệp cha"), on: false },
  { field: f("father_phone", "Số điện thoại cha", "phone"), on: true },
  { field: f("mother", "Họ tên mẹ"), on: true },
  { field: f("mother_job", "Nghề nghiệp mẹ"), on: false },
  { field: f("mother_phone", "Số điện thoại mẹ", "phone"), on: true },
  { field: { ...f("guardian", "Người giám hộ khác (nếu có)"), required: false }, on: false },
  {
    field: { ...f("guardian_phone", "Số điện thoại người giám hộ", "phone"), required: false },
    on: false,
  },
  { field: { ...f("health", "Sức khỏe cần lưu ý", "long"), required: false }, on: false },
];
export const newForm = (): InfoForm => ({
  note: "",
  open: true,
  until: null,
  fields: COMMON.filter((c) => c.on).map((c) => c.field),
});

/** What is wrong with a value; empty when it is right or not filled in. */
export function problemOf(x: Field, value: string): string {
  const v = value.trim();
  if (!v) return "";
  switch (x.kind) {
    case "phone":
      return /^(?:0|\+84)\d{9}$/.test(v.replace(/[\s.-]/g, ""))
        ? ""
        : "Số điện thoại gồm 10 số, bắt đầu bằng 0";
    case "digits":
      if (!/^\d+$/.test(v.replace(/\s/g, ""))) return "Chỉ nhập số";
      return x.id === "idno" && v.replace(/\s/g, "").length !== 12 ? "Số định danh gồm 12 số" : "";
    case "date": {
      const d = new Date(`${v}T00:00:00Z`);
      return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) ? "" : "Ngày chưa đúng";
    }
    case "choice":
      return x.options.includes(v) ? "" : "Hãy chọn một mục";
    default:
      return "";
  }
}
const has = (x: Field, a: InfoAnswer | null) =>
  x.kind === "photo" ? !!a?.photo : !!a?.values[x.id]?.trim() && !problemOf(x, a.values[x.id]!);

/** The names of what is asked for and not there yet. */
export const missing = (form: InfoForm, a: InfoAnswer | null): string[] =>
  form.fields.filter((x) => x.required && !has(x, a)).map((x) => x.label);

export type InfoState = "none" | "part" | "done";
export function stateOf(form: InfoForm, a: InfoAnswer | null): InfoState {
  if (!form.fields.some((x) => has(x, a))) return "none";
  return missing(form, a).length ? "part" : "done";
}
export const noteOf = (form: InfoForm, a: InfoAnswer | null): string => {
  const s = stateOf(form, a);
  return s === "none"
    ? "Chưa nhập thông tin"
    : s === "part"
      ? `Thiếu: ${missing(form, a).join(", ")}`
      : "";
};
export const canWrite = (form: InfoForm, today: string) =>
  form.open && (!form.until || form.until >= today);

/** As it stands in the list: a date the Vietnamese way. */
export const shown = (x: Field, a: InfoAnswer | null): string => {
  const v = a?.values[x.id]?.trim() ?? "";
  return x.kind === "date" && /^\d{4}-/.test(v) ? v.split("-").reverse().join("/") : v;
};

/** Keeps what the form asks for; a value that is wrong is refused by name. */
export function cleanValues(
  form: InfoForm,
  values: Record<string, string>,
): { values: Record<string, string>; wrong: string[] } {
  const out: Record<string, string> = {};
  const wrong: string[] = [];
  for (const x of form.fields) {
    if (x.kind === "photo") continue;
    let v = (values[x.id] ?? "").trim().slice(0, x.kind === "long" ? 500 : 200);
    if (!v) continue;
    const p = problemOf(x, v);
    if (p) {
      wrong.push(`${x.label}: ${p}`);
      continue;
    }
    if (x.kind === "phone") v = v.replace(/[\s.-]/g, "").replace(/^\+84/, "0");
    if (x.kind === "digits") v = v.replace(/\s/g, "");
    out[x.id] = v;
  }
  return { values: out, wrong };
}
export const reminder = (names: { name: string; note: string }[]) =>
  `Các em sau chưa nhập đủ thông tin trên web Lớp Học Số (đăng nhập, mục Thông tin cá nhân):\n${names
    .map((n, i) => `${i + 1}. ${n.name}: ${n.note.charAt(0).toLowerCase()}${n.note.slice(1)}`)
    .join("\n")}`;
