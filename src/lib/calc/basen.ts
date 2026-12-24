// "Hệ đếm": whole numbers of 32 bits in base 10, 16, 2, 8, with and, or, xor, xnor, Not, Neg.
import { mathError, syntaxError } from "./exact";
import type { Row } from "./expr";

export type Base = 10 | 16 | 2 | 8;
const PREFIX: Record<string, Base> = { "b:d": 10, "b:h": 16, "b:b": 2, "b:o": 8 };
const LOW = -(2n ** 31n);
const HIGH = 2n ** 31n - 1n;
const fit = (n: bigint) => {
  if (n < LOW || n > HIGH) throw mathError();
  return n;
};
/** bits told as they stand, a high first bit means below zero */
function read(t: string, base: Base): bigint {
  let n = 0n;
  for (const ch of t) {
    const d = parseInt(ch, 16);
    if (d >= base) throw syntaxError();
    n = n * BigInt(base) + BigInt(d);
  }
  if (base === 10) return fit(n);
  if (n >= 2n ** 32n) throw mathError();
  return BigInt.asIntN(32, n);
}
export function baseValue(row: Row, base: Base, ans: number): number {
  const t = row.map((n) => {
    if (n.k !== "c") throw syntaxError();
    return n.v;
  });
  let i = 0;
  const digit = (v: string | undefined) => !!v && /^[0-9A-F]$/.test(v);
  const chain =
    (next: () => bigint, ops: Record<string, (a: bigint, b: bigint) => bigint>) => (): bigint => {
      let l = next();
      while (ops[t[i] ?? ""]) {
        const op = ops[t[i++]!]!;
        l = fit(op(l, next()));
      }
      return l;
    };
  const atom = (): bigint => {
    const v = t[i];
    if (v === "neg" || v === "-") {
      i++;
      return fit(-atom());
    }
    if (v === "Not(" || v === "Neg(" || v === "(") {
      i++;
      const a = any();
      if (t[i] === ")") i++;
      else if (i < t.length) throw syntaxError();
      return v === "Not(" ? ~a : v === "Neg(" ? fit(-a) : a;
    }
    if (v === "Ans") {
      i++;
      return BigInt(Math.trunc(ans));
    }
    let own = base;
    if (v && PREFIX[v]) {
      own = PREFIX[v]!;
      i++;
    }
    let s = "";
    while (digit(t[i])) s += t[i++];
    if (!s) throw syntaxError();
    return read(s, own);
  };
  const product = chain(atom, {
    "×": (a, b) => a * b,
    "÷": (a, b) => {
      if (!b) throw mathError();
      return a / b;
    },
  });
  const sum = chain(product, { "+": (a, b) => a + b, "-": (a, b) => a - b });
  const and = chain(sum, { and: (a, b) => a & b });
  const any = chain(and, {
    or: (a, b) => a | b,
    xor: (a, b) => a ^ b,
    xnor: (a, b) => ~(a ^ b),
  });
  const v = any();
  if (i < t.length) throw syntaxError();
  return Number(v);
}
export function baseText(n: number, base: Base): string {
  if (base === 10) return `${n}`.replace("-", "−");
  const s = (n >>> 0).toString(base).toUpperCase();
  return s.padStart({ 16: 8, 2: 32, 8: 11 }[base], "0");
}
