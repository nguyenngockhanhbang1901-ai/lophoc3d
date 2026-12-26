// Thu chi of a homeroom class (pure). Every change is a small operation that the page applies at
// once and the server applies again to what is stored, so a tick shows without waiting.
import { z } from "zod";

const id = z.string().regex(/^[a-z0-9-]{4,40}$/i);
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** đồng, whole */
const money = z.number().int().min(0).max(1_000_000_000);

export const feeSchema = z.object({
  id,
  name: z.string().trim().min(1).max(80),
  amount: money,
  due: day.nullable(),
  note: z.string().trim().max(300),
});
export type Fee = z.infer<typeof feeSchema>;

export const paySchema = z.object({
  paid: money,
  /** let off: the whole amount means "miễn" */
  cut: money,
  /** when the money came, or when the reduction was given */
  at: z.string().datetime(),
  note: z.string().trim().max(300),
});
export type Pay = z.infer<typeof paySchema>;

export const spendSchema = z.object({
  id,
  day,
  name: z.string().trim().min(1).max(120),
  amount: money,
  /** the fee it is taken from; null: not said */
  fee: id.nullable(),
  note: z.string().trim().max(300),
});
export type Spend = z.infer<typeof spendSchema>;

export const bookSchema = z.object({
  rev: z.number().int().default(0),
  /** tells one write from another */
  stamp: z.string().default(""),
  fees: z.array(feeSchema).default([]),
  pays: z.record(z.string(), z.record(z.string(), paySchema)).default({}),
  spends: z.array(spendSchema).default([]),
});
export type FeeBook = z.infer<typeof bookSchema>;
export const emptyBook = (): FeeBook => bookSchema.parse({});

export const opSchema = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("pay"),
    fee: id,
    /** null takes the record away */
    set: z.record(uuid, paySchema.nullable()),
  }),
  z.object({
    t: z.literal("fee"),
    fee: feeSchema,
    /** those who had paid in full stay so when the amount changes */
    follow: z.boolean(),
  }),
  z.object({ t: z.literal("unfee"), id }),
  z.object({ t: z.literal("spend"), spend: spendSchema }),
  z.object({ t: z.literal("unspend"), id }),
]);
export type Op = z.infer<typeof opSchema>;

export function apply(b: FeeBook, op: Op): FeeBook {
  switch (op.t) {
    case "pay": {
      if (!b.fees.some((f) => f.id === op.fee)) return b;
      const mine = { ...b.pays[op.fee] };
      for (const [s, p] of Object.entries(op.set))
        if (p) mine[s] = p;
        else delete mine[s];
      return { ...b, pays: { ...b.pays, [op.fee]: mine } };
    }
    case "fee": {
      const old = b.fees.find((f) => f.id === op.fee.id);
      if (!old) return { ...b, fees: [...b.fees, op.fee] };
      const fees = b.fees.map((f) => (f.id === op.fee.id ? op.fee : f));
      if (!op.follow || old.amount === op.fee.amount) return { ...b, fees };
      const mine = Object.fromEntries(
        Object.entries(b.pays[old.id] ?? {}).map(([s, p]) => {
          if (p.cut >= old.amount) return [s, { ...p, cut: op.fee.amount }];
          if (p.paid > 0 && p.paid >= old.amount - p.cut)
            return [s, { ...p, paid: Math.max(0, op.fee.amount - p.cut) }];
          return [s, p];
        }),
      );
      return { ...b, fees, pays: { ...b.pays, [old.id]: mine } };
    }
    case "unfee": {
      const { [op.id]: _, ...pays } = b.pays;
      return {
        ...b,
        fees: b.fees.filter((f) => f.id !== op.id),
        pays,
        spends: b.spends.map((s) => (s.fee === op.id ? { ...s, fee: null } : s)),
      };
    }
    case "spend":
      return {
        ...b,
        spends: b.spends.some((s) => s.id === op.spend.id)
          ? b.spends.map((s) => (s.id === op.spend.id ? op.spend : s))
          : [...b.spends, op.spend],
      };
    case "unspend":
      return { ...b, spends: b.spends.filter((s) => s.id !== op.id) };
  }
}

export type CellState = "none" | "part" | "done" | "free";
export interface FeeCell {
  state: CellState;
  /** what this student has to pay */
  due: number;
  paid: number;
  left: number;
}
export function cellOf(fee: Fee, p: Pay | undefined): FeeCell {
  const due = Math.max(0, fee.amount - (p?.cut ?? 0));
  const paid = p?.paid ?? 0;
  const left = Math.max(0, due - paid);
  const state: CellState =
    p && p.cut >= fee.amount && p.cut > 0
      ? "free"
      : p && left === 0 && (paid > 0 || fee.amount === 0)
        ? "done"
        : paid > 0
          ? "part"
          : "none";
  return { state, due, paid, left };
}
/** The tick: the rest is paid now. */
export const paidNow = (fee: Fee, had: Pay | undefined, now: string): Pay => ({
  paid: Math.max(0, fee.amount - (had?.cut ?? 0)),
  cut: had?.cut ?? 0,
  at: now,
  note: had?.note ?? "",
});
/** The tick taken away: a reduction stays, the money goes. */
export const unpaid = (had: Pay): Pay | null => (had.cut || had.note ? { ...had, paid: 0 } : null);

export interface Owing {
  studentId: string;
  items: { fee: Fee; left: number; late: boolean }[];
  left: number;
  late: boolean;
}
/** Who still owes, those past a due day first. */
export function owing(b: FeeBook, ids: readonly string[], today: string): Owing[] {
  return ids
    .map((studentId) => {
      const items = b.fees
        .map((fee) => ({
          fee,
          cell: cellOf(fee, b.pays[fee.id]?.[studentId]),
          late: !!fee.due && fee.due < today,
        }))
        .filter((x) => x.cell.state === "none" || x.cell.state === "part")
        .map((x) => ({ fee: x.fee, left: x.cell.left, late: x.late }));
      return {
        studentId,
        items,
        left: items.reduce((n, x) => n + x.left, 0),
        late: items.some((x) => x.late),
      };
    })
    .filter((o) => o.items.length)
    .sort((a, b2) => Number(b2.late) - Number(a.late));
}
export interface Totals {
  due: number;
  paid: number;
  left: number;
  cut: number;
  spent: number;
}
/** Money that came from students no longer in the class still counts as received. */
export function totals(b: FeeBook, ids: readonly string[]): Totals {
  const here = new Set(ids);
  const t: Totals = { due: 0, paid: 0, left: 0, cut: 0, spent: 0 };
  for (const f of b.fees) {
    for (const s of ids) {
      const p = b.pays[f.id]?.[s];
      const c = cellOf(f, p);
      t.due += c.due;
      t.paid += c.paid;
      t.left += c.left;
      t.cut += Math.min(f.amount, p?.cut ?? 0);
    }
    for (const [s, p] of Object.entries(b.pays[f.id] ?? {})) if (!here.has(s)) t.paid += p.paid;
  }
  t.spent = b.spends.reduce((n, s) => n + s.amount, 0);
  return t;
}

export const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;
/** "150.000", "150k", "1tr2" → đồng; null when it is not an amount */
export function readMoney(text: string): number | null {
  const s = text.toLowerCase().replace(/[\s_]|đ|vnd|đồng/g, "");
  if (!s) return null;
  const m = /^(\d+)(?:tr|triệu)(\d{1,3})?$/.exec(s);
  if (m) return Number(m[1]) * 1_000_000 + Number((m[2] ?? "").padEnd(3, "0") || 0) * 1000;
  const k = /^(\d+(?:[.,]\d+)?)(k|nghìn|ngàn)$/.exec(s);
  if (k) return Math.round(Number(k[1]!.replace(",", ".")) * 1000);
  const n = s.replace(/[.,]/g, "");
  return /^\d{1,10}$/.test(n) ? Number(n) : null;
}
export const newId = () => crypto.randomUUID();
const PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const parts = (iso: string) =>
  Object.fromEntries(PARTS.formatToParts(new Date(iso)).map((p) => [p.type, p.value])) as Record<
    string,
    string
  >;
/** "26/12/2026 08:20" in Vietnam */
export function whenText(iso: string): string {
  const p = parts(iso);
  return `${p["day"]}/${p["month"]}/${p["year"]} ${p["hour"]}:${p["minute"]}`;
}
/** For an input of type datetime-local, and back. */
export function toLocal(iso: string): string {
  const p = parts(iso);
  return `${p["year"]}-${p["month"]}-${p["day"]}T${p["hour"]}:${p["minute"]}`;
}
export const fromLocal = (s: string): string | null => {
  const d = new Date(`${s}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
/** What a teacher sends to parents: no reasons, no reductions. */
export function reminderText(name: string, o: Owing): string {
  return (
    `Thông báo khoản cần đóng của em ${name}:\n` +
    o.items
      .map(
        (x) =>
          `- ${x.fee.name}: ${vnd(x.left)}${x.fee.due ? ` (hạn ${x.fee.due.split("-").reverse().join("/")})` : ""}`,
      )
      .join("\n") +
    `\nTổng cộng: ${vnd(o.left)}.`
  );
}
