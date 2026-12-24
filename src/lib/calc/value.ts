// The four operations over everything the calculator knows: real numbers, complex numbers, matrices
// and vectors. A real number stays the plain Val of exact.ts.
import {
  CalcError,
  abs,
  add,
  div,
  int,
  isZero,
  made,
  mathError,
  mul,
  neg,
  pow,
  root,
  sqrt,
  sub,
  whole,
  type Val,
} from "./exact";

export const dimError = () => new CalcError("Dimension ERROR");
/** Only a real number may stand here. */
export function re(v: Val): Val {
  if (v.im || v.m || v.t !== undefined) throw mathError();
  return v;
}
const part = (v: Val): Val => ({ n: v.n, x: v.x });
const im = (v: Val): Val => v.im ?? int(0);
export const complex = (a: Val, b: Val): Val =>
  isZero(b) ? part(a) : { n: a.n, x: a.x, im: part(b) };
export const matrix = (m: Val[][], vec = false): Val => ({
  n: NaN,
  x: null,
  m,
  ...(vec && { vec }),
});
const same = (a: Val, b: Val) =>
  a.m!.length === b.m!.length && a.m![0]!.length === b.m![0]!.length && !!a.vec === !!b.vec;

export function gAdd(a: Val, b: Val): Val {
  if (a.m || b.m) {
    if (!a.m || !b.m) throw mathError();
    if (!same(a, b)) throw dimError();
    return matrix(
      a.m.map((r, i) => r.map((v, j) => add(v, b.m![i]![j]!))),
      a.vec,
    );
  }
  return a.im || b.im ? complex(add(part(a), part(b)), add(im(a), im(b))) : add(a, b);
}
export function gNeg(a: Val): Val {
  if (a.m)
    return matrix(
      a.m.map((r) => r.map(neg)),
      a.vec,
    );
  return a.im ? complex(neg(part(a)), neg(a.im)) : neg(a);
}
export const gSub = (a: Val, b: Val) => gAdd(a, gNeg(b));
export function gMul(a: Val, b: Val): Val {
  if (a.m && b.m) {
    if (a.vec && b.vec) return cross(a, b);
    if (a.vec || b.vec) throw mathError();
    const [p, q] = [a.m, b.m];
    if (p[0]!.length !== q.length) throw dimError();
    return matrix(
      p.map((r) => q[0]!.map((_, j) => r.reduce((s, v, k) => add(s, mul(v, q[k]![j]!)), int(0)))),
    );
  }
  if (a.m || b.m) {
    const [m, k] = a.m ? [a, re(b)] : [b, re(a)];
    return matrix(
      m.m!.map((r) => r.map((v) => mul(v, k))),
      m.vec,
    );
  }
  if (!a.im && !b.im) return mul(a, b);
  const [p, q, r, s] = [part(a), im(a), part(b), im(b)];
  return complex(sub(mul(p, r), mul(q, s)), add(mul(p, s), mul(q, r)));
}
export function gDiv(a: Val, b: Val): Val {
  if (b.m) throw mathError();
  if (a.m)
    return matrix(
      a.m.map((r) => r.map((v) => div(v, re(b)))),
      a.vec,
    );
  if (!b.im) return a.im ? complex(div(part(a), b), div(a.im, b)) : div(a, b);
  const size = add(mul(part(b), part(b)), mul(b.im, b.im));
  const top = gMul(a, complex(part(b), neg(b.im)));
  return complex(div(part(top), size), div(im(top), size));
}
export function gAbs(a: Val): Val {
  if (a.m) {
    if (a.vec) return sqrt(a.m[0]!.reduce((s, v) => add(s, mul(v, v)), int(0)));
    return matrix(a.m.map((r) => r.map(abs)));
  }
  return a.im ? sqrt(add(mul(part(a), part(a)), mul(a.im, a.im))) : abs(a);
}
/** in radians, from −π to π */
export const argument = (a: Val) => Math.atan2(im(a).n, a.n);
export function gPow(a: Val, b: Val, cx: boolean): Val {
  if (b.m || b.im) throw mathError();
  if (a.m) {
    if (a.vec) throw mathError();
    if (b.n === -1) return inverse(a);
    if (b.n === 2) return gMul(a, a);
    if (b.n === 3) return gMul(gMul(a, a), a);
    throw mathError();
  }
  if (!a.im && !(cx && a.n < 0 && whole(b) === null)) return pow(a, b);
  const k = whole(b);
  if (k !== null && Math.abs(k) <= 100) {
    let v: Val = int(1);
    for (let i = 0; i < Math.abs(k); i++) v = gMul(v, a);
    return k < 0 ? gDiv(int(1), v) : v;
  }
  if (b.n === 0.5) return gSqrt(a, true);
  const [r, t] = [Math.pow(gAbs(a).n, b.n), argument(a) * b.n];
  return complex(made(r * Math.cos(t), null), made(r * Math.sin(t), null));
}
export function gSqrt(a: Val, cx: boolean): Val {
  if (a.m) throw mathError();
  if (a.im) {
    // √(a+bi) = √((r+a)/2) ± √((r−a)/2) i
    const r = gAbs(a);
    const p = sqrt(div(add(r, part(a)), int(2)));
    const q = sqrt(div(sub(r, part(a)), int(2)));
    return complex(p, a.im.n < 0 ? neg(q) : q);
  }
  return a.n < 0 && cx ? complex(int(0), sqrt(neg(a))) : sqrt(a);
}
export const gRoot = (a: Val, k: Val, cx: boolean) =>
  k.n === 2 ? gSqrt(a, cx) : root(re(a), re(k));

// ---------- matrices ----------
export function determinant(a: Val): Val {
  const m = a.m?.map((r) => [...r]);
  if (!m || a.vec) throw mathError();
  if (m.length !== m[0]!.length) throw dimError();
  let d = int(1);
  for (let c = 0; c < m.length; c++) {
    let p = c;
    for (let i = c; i < m.length; i++) if (Math.abs(m[i]![c]!.n) > Math.abs(m[p]![c]!.n)) p = i;
    if (isZero(m[p]![c]!)) return int(0);
    if (p !== c) {
      [m[p], m[c]] = [m[c]!, m[p]!];
      d = neg(d);
    }
    d = mul(d, m[c]![c]!);
    for (let i = c + 1; i < m.length; i++) {
      const k = div(m[i]![c]!, m[c]![c]!);
      m[i] = m[i]!.map((v, j) => sub(v, mul(k, m[c]![j]!)));
    }
  }
  return d;
}
function inverse(a: Val): Val {
  if (isZero(determinant(a))) throw mathError();
  const n = a.m!.length;
  const m = a.m!.map((r, i) => [
    ...r,
    ...Array.from({ length: n }, (_, j) => int(i === j ? 1 : 0)),
  ]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c; i < n; i++) if (Math.abs(m[i]![c]!.n) > Math.abs(m[p]![c]!.n)) p = i;
    [m[p], m[c]] = [m[c]!, m[p]!];
    const lead = m[c]![c]!;
    m[c] = m[c]!.map((v) => div(v, lead));
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const k = m[i]![c]!;
      m[i] = m[i]!.map((v, j) => sub(v, mul(k, m[c]![j]!)));
    }
  }
  return matrix(m.map((r) => r.slice(n)));
}
export const transpose = (a: Val): Val => {
  if (!a.m || a.vec) throw mathError();
  return matrix(a.m[0]!.map((_, j) => a.m!.map((r) => r[j]!)));
};
export const identity = (n: Val): Val => {
  const k = whole(re(n));
  if (!k || k < 1 || k > 4) throw mathError();
  return matrix(
    Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => int(i === j ? 1 : 0))),
  );
};
// ---------- vectors ----------
const pair = (a: Val, b: Val): [Val[], Val[]] => {
  if (!a.vec || !b.vec) throw mathError();
  if (a.m![0]!.length !== b.m![0]!.length) throw dimError();
  return [a.m![0]!, b.m![0]!];
};
export const dot = (a: Val, b: Val): Val => {
  const [p, q] = pair(a, b);
  return p.reduce((s, v, i) => add(s, mul(v, q[i]!)), int(0));
};
function cross(a: Val, b: Val): Val {
  const [p, q] = pair(a, b);
  const three = (v: Val[]) => (v.length === 3 ? v : [...v, int(0)]) as [Val, Val, Val];
  const [x, y] = [three(p), three(q)];
  const at = (i: number, j: number) => sub(mul(x[i]!, y[j]!), mul(x[j]!, y[i]!));
  return matrix([[at(1, 2), at(2, 0), at(0, 1)]], true);
}
export const unit = (a: Val) => gDiv(a, gAbs(a));
