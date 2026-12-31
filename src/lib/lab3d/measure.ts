// Questions about the figure (pure): lengths, angles, distances, areas, volumes and how two things
// lie, always from the exact points, with the few steps a student would write. What helps to see
// the answer (feet of perpendiculars, right angles) is drawn until the next question.
import {
  abs,
  add,
  angleOf,
  cross,
  degTex,
  div,
  dot,
  equals,
  int,
  isNull,
  isZero,
  LabError,
  middle,
  minus,
  mul,
  nameTex,
  near,
  neat,
  norm,
  norm2,
  ONE,
  parallel,
  PI,
  plus,
  samePoint,
  sqrt,
  sub,
  tex,
  times,
  tuple,
  ZERO,
  type P3,
  type Val,
} from "./num";
import {
  areaOf,
  basePlane,
  between,
  footLine,
  footPlane,
  freeName,
  meetLines,
  meetPlane,
  meetPlanes,
  nameAt,
  offPlane,
  onLine,
  onPlane,
  point,
  ref,
  volumeOf,
  type BallRef,
  type LineRef,
  type PlaneRef,
  type PtRef,
  type Ref,
  type Scene,
} from "./scene";
import { namesIn } from "./solids";

export interface Answer {
  /** the result, TeX between $ */
  title: string;
  steps: string[];
}
export interface Asked {
  answer: Answer;
  extra: Scene["extra"];
}
const none = (): Scene["extra"] => ({ segs: [], marks: [], points: {} });
/** "(≈ 0,87)" beside an exact value */
const about = (v: Val, unit = "", power = 0) =>
  near(v)
    ? `\\;(\\approx ${near(v)}${unit && power ? (power === 1 ? unit : `${unit}^${power}`) : ""})`
    : "";
const N = nameTex;
const vec = (t: string) => `\\vec{${t}}`;
/** the plane's normal and equation, whole numbers when it can */
export function planeEquation(pl: { p: P3; n: P3 }): { n: P3; d: Val; text: string } {
  const n = neat(pl.n);
  const d = sub(ZERO, dot(n, pl.p));
  return { n, d, text: `${linear(n, ["x", "y", "z"], d)}=0` };
}
/** 2x − y + 3 */
export function linear(k: readonly Val[], names: string[], rest: Val): string {
  let out = "";
  const put = (v: Val, name: string) => {
    if (isZero(v)) return;
    const minusSign = v.n < 0;
    const size = tex(abs(v));
    out += `${minusSign ? "-" : out ? "+" : ""}${size === "1" && name ? "" : size}${name}`;
  };
  k.forEach((v, i) => put(v, names[i]!));
  put(rest, "");
  return out || "0";
}

/** A name for the foot of a perpendicular; the point is put into `extra` when it is new. */
function named(s: Scene, extra: Scene["extra"], p: P3, ...wanted: string[]): string {
  const had = nameAt({ ...s, extra }, p) ?? (s.oxyz && isNull(p) ? "O" : undefined);
  if (had) return had;
  const n = freeName({ ...s, extra }, ...wanted);
  extra.points[n] = { p, dot: true };
  return n;
}
const thin = (extra: Scene["extra"], a: P3, b: P3, tone: "second" | "third" = "second") => {
  if (!samePoint(a, b)) extra.segs.push({ a, b, tone });
};
const square = (extra: Scene["extra"], at: P3, a: P3, b: P3) => {
  if (!samePoint(at, a) && !samePoint(at, b)) extra.marks.push({ at, a, b, right: true });
};
const arc = (extra: Scene["extra"], at: P3, a: P3, b: P3) => {
  if (!samePoint(at, a) && !samePoint(at, b)) extra.marks.push({ at, a, b, right: false });
};
/** a point of the plane that is not `p`, for the right angle at a foot */
const inPlane = (pl: PlaneRef, s: Scene, p: P3): P3 => {
  for (const n of pl.names ?? []) {
    const q = point(s, n);
    if (!samePoint(q, p)) return q;
  }
  const u = cross(pl.n, isZero(pl.n[0]) && isZero(pl.n[1]) ? [ONE, ZERO, ZERO] : [ZERO, ZERO, ONE]);
  return plus(p, times(u, div(ONE, { n: norm(u).n, x: null })));
};

// ── distance ──

function pointPlane(s: Scene, a: PtRef, pl: PlaneRef, why: string[] = []): Asked {
  const extra = none();
  const u = s.unit;
  const d = div(abs(offPlane(a.p, pl)), norm(pl.n));
  const title = `$d(${N(a.name)},${pl.tex})${equals(d, u, 1)}${about(d, u, 1)}$`;
  if (isZero(d))
    return {
      answer: { title, steps: [`$${N(a.name)}$ nằm trên $${pl.tex}$`] },
      extra,
    };
  const h = footPlane(a.p, pl);
  const name = named(s, extra, h, "H", "K");
  thin(extra, a.p, h);
  square(extra, h, a.p, inPlane(pl, s, h));
  const steps = [
    ...why,
    `$${N(name)}$ là hình chiếu vuông góc của $${N(a.name)}$ lên $${pl.tex}$, $d=${N(a.name)}${N(name)}$`,
  ];
  if (s.oxyz) {
    const e = planeEquation(pl);
    const top = abs(add(dot(e.n, a.p), e.d));
    steps.push(
      `$${pl.tex}:\\;${e.text}$`,
      `$d=\\dfrac{|${plug(e.n, a.p, e.d)}|}{\\sqrt{${squares(e.n)}}}=\\dfrac{${tex(top)}}{${tex(norm(e.n))}}$`,
    );
  } else if ((pl.names?.length ?? 0) >= 3) {
    const [b, c, e] = pl.names!.slice(0, 3) as [string, string, string];
    const ps = [b, c, e].map((n) => point(s, n));
    const area = areaOf(ps);
    const v = div(mul(area, d), int(3));
    const t = `${N(b)}${N(c)}${N(e)}`;
    steps.push(
      `$V_{${N(a.name)}.${t}}${equals(v, u, 3)}$, $S_{${t}}${equals(area, u, 2)}$`,
      `$d=\\dfrac{3V}{S}${equals(d, u, 1)}$`,
    );
  }
  return { answer: { title, steps }, extra };
}
/** 2·1 − 1·3 + … with the numbers put in */
function plug(n: P3, p: P3, d: Val): string {
  const parts = n.map((k, i) => `${tex(k)}\\cdot${wrap(p[i]!)}`);
  return `${parts.join("+")}${isZero(d) ? "" : d.n < 0 ? tex(d) : `+${tex(d)}`}`.replace(
    /\+-/g,
    "-",
  );
}
const wrap = (v: Val) => (v.n < 0 ? `(${tex(v)})` : tex(v));
const squares = (v: P3) => v.map((c) => `${wrap(c)}^2`).join("+");

function pointLine(s: Scene, a: PtRef, l: LineRef, why: string[] = []): Asked {
  const extra = none();
  const u = s.unit;
  const h = footLine(a.p, l);
  const d = norm(minus(a.p, h));
  const title = `$d(${N(a.name)},${l.tex})${equals(d, u, 1)}${about(d, u, 1)}$`;
  if (isZero(d)) return { answer: { title, steps: [`$${N(a.name)}$ nằm trên $${l.tex}$`] }, extra };
  const name = named(s, extra, h, "H", "K");
  thin(extra, a.p, h);
  square(extra, h, a.p, samePoint(h, l.a) ? plus(l.a, l.u) : l.a);
  const steps = [...why, `Kẻ $${N(a.name)}${N(name)}\\perp ${l.tex}$ tại $${N(name)}$`];
  if (l.ends) {
    const area = areaOf([a.p, l.a, plus(l.a, l.u)]);
    steps.push(
      `$S_{${N(a.name)}${l.ends.map(N).join("")}}${equals(area, u, 2)}$, $${l.tex}${equals(norm(l.u), u, 1)}$`,
      `$d=\\dfrac{2S}{${l.tex}}${equals(d, u, 1)}$`,
    );
  } else {
    const w = cross(minus(l.a, a.p), l.u);
    steps.push(
      `$d=\\dfrac{|[\\vec{M${N(a.name)}},\\vec u]|}{|\\vec u|}=\\dfrac{${tex(norm(w))}}{${tex(norm(l.u))}}$, với $M${tuple(l.a)}$ thuộc $${l.tex}$, $\\vec u=${tuple(l.u)}$`,
    );
  }
  return { answer: { title, steps }, extra };
}

function lineLine(s: Scene, l: LineRef, m: LineRef): Asked {
  const u = s.unit;
  const meet = meetLines(l, m);
  const d0 = (why: string) => ({
    answer: { title: `$d(${l.tex},${m.tex})=0$`, steps: [why] },
    extra: none(),
  });
  if (meet.k === "at") {
    const extra = none();
    const n = named(s, extra, meet.p, "I", "J");
    return { ...d0(`Hai đường thẳng cắt nhau tại $${N(n)}$`), extra };
  }
  if (meet.k === "in") return d0("Hai đường thẳng trùng nhau");
  if (meet.k === "parallel") {
    const name = l.ends?.[0] ?? freeName(s, "M");
    const r = pointLine(s, { k: "pt", name, p: l.a }, m, [
      `$${l.tex}\\parallel ${m.tex}$ nên $d(${l.tex},${m.tex})=d(${N(name)},${m.tex})$`,
    ]);
    if (!l.ends) r.extra.points[name] = { p: l.a, dot: true };
    const d = norm(minus(l.a, footLine(l.a, m)));
    return {
      ...r,
      answer: { ...r.answer, title: `$d(${l.tex},${m.tex})${equals(d, u, 1)}${about(d, u, 1)}$` },
    };
  }
  const n = cross(l.u, m.u);
  const w = minus(m.a, l.a);
  const d = div(abs(dot(w, n)), norm(n));
  // the common perpendicular
  const nn = norm2(n);
  const p = plus(l.a, times(l.u, div(dot(cross(w, m.u), n), nn)));
  const q = plus(m.a, times(m.u, div(dot(cross(w, l.u), n), nn)));
  const extra = none();
  const e = named(s, extra, p, "E", "H", "I");
  const f = named(s, extra, q, "F", "K", "J");
  thin(extra, p, q);
  square(extra, p, q, samePoint(p, l.a) ? plus(l.a, l.u) : l.a);
  square(extra, q, p, samePoint(q, m.a) ? plus(m.a, m.u) : m.a);
  const steps = [
    `$${l.tex}$ và $${m.tex}$ chéo nhau, đoạn vuông góc chung là $${N(e)}${N(f)}$ ($${N(e)}\\in ${l.tex}$, $${N(f)}\\in ${m.tex}$)`,
  ];
  const start = l.ends?.[0];
  if (s.oxyz)
    steps.push(
      `$[\\vec u_1,\\vec u_2]=${tuple(n)}$`,
      `$d=\\dfrac{|[\\vec u_1,\\vec u_2]\\cdot\\vec{M_1M_2}|}{|[\\vec u_1,\\vec u_2]|}=\\dfrac{${tex(abs(dot(w, n)))}}{${tex(norm(n))}}$`,
    );
  else
    steps.push(
      `Gọi $(\\alpha)$ là mặt phẳng chứa $${m.tex}$ và song song với $${l.tex}$: $d(${l.tex},${m.tex})=d(${start ? N(start) : l.tex},(\\alpha))=${N(e)}${N(f)}${equals(d, u, 1)}$`,
    );
  return {
    answer: { title: `$d(${l.tex},${m.tex})${equals(d, u, 1)}${about(d, u, 1)}$`, steps },
    extra,
  };
}

export function distance(s: Scene, x: Ref, y: Ref): Asked {
  const u = s.unit;
  if (x.k === "ball" || y.k === "ball") {
    const [b, o] = (x.k === "ball" ? [x, y] : [y, x]) as [BallRef, Ref];
    if (o.k !== "pt") throw new LabError("Hãy hỏi vị trí tương đối với mặt cầu");
    const d = norm(minus(o.p, b.o));
    return {
      answer: {
        title: `Khoảng cách từ $${N(o.name)}$ đến tâm mặt cầu $${equals(d, u, 1)}$`,
        steps: [`Bán kính $R${equals(b.r, u, 1)}$`],
      },
      extra: none(),
    };
  }
  if (x.k === "pt" && y.k === "pt") {
    const d = norm(minus(x.p, y.p));
    const extra = none();
    thin(extra, x.p, y.p);
    const t = `${N(x.name)}${N(y.name)}`;
    return {
      answer: {
        title: `$${t}${equals(d, u, 1)}${about(d, u, 1)}$`,
        steps: s.oxyz
          ? [
              `$${vec(t)}=${tuple(minus(y.p, x.p))}$`,
              `$${t}=\\sqrt{${squares(minus(y.p, x.p))}}${equals(d)}$`,
            ]
          : [],
      },
      extra,
    };
  }
  if (x.k === "pt" && y.k === "plane") return pointPlane(s, x, y);
  if (y.k === "pt" && x.k === "plane") return pointPlane(s, y, x);
  if (x.k === "pt" && y.k === "line") return pointLine(s, x, y);
  if (y.k === "pt" && x.k === "line") return pointLine(s, y, x);
  if (x.k === "line" && y.k === "line") return lineLine(s, x, y);
  if (x.k === "plane" && y.k === "plane") {
    if (!parallel(x.n, y.n))
      return {
        answer: { title: `$d(${x.tex},${y.tex})=0$`, steps: ["Hai mặt phẳng cắt nhau"] },
        extra: none(),
      };
    return fromPlane(x, y, x.names?.[0], x.p);
  }
  const [l, p] = (x.k === "line" ? [x, y] : [y, x]) as [LineRef, PlaneRef];
  const m = meetPlane(l, p);
  if (m.k !== "parallel")
    return {
      answer: {
        title: `$d(${l.tex},${p.tex})=0$`,
        steps: [m.k === "in" ? "Đường thẳng nằm trong mặt phẳng" : "Đường thẳng cắt mặt phẳng"],
      },
      extra: none(),
    };
  return fromPlane(l, p, l.ends?.[0], l.a);
  function fromPlane(a: LineRef | PlaneRef, b: PlaneRef, known: string | undefined, at: P3): Asked {
    const name = known ?? freeName(s, "M");
    const r = pointPlane(s, { k: "pt", name, p: at }, b, [
      `$${a.tex}\\parallel ${b.tex}$ nên $d(${a.tex},${b.tex})=d(${N(name)},${b.tex})$`,
    ]);
    if (!known && !nameAt(s, at)) r.extra.points[name] = { p: at, dot: true };
    const d = div(abs(offPlane(at, b)), norm(b.n));
    return {
      ...r,
      answer: { ...r.answer, title: `$d(${a.tex},${b.tex})${equals(d, u, 1)}${about(d, u, 1)}$` },
    };
  }
}

// ── angles ──

const zeroAngle = (x: string, y: string, why: string): Asked => ({
  answer: { title: `$(${x},${y})=0^\\circ$`, steps: [why] },
  extra: none(),
});
function cosLines(u: P3, v: P3): Val {
  return div(abs(dot(u, v)), sqrt(mul(norm2(u), norm2(v))));
}
export function angle(s: Scene, x: Ref, y: Ref): Asked {
  const u = s.unit;
  const put = (a: string, b: string, cos: Val) => `$(${a},${b})${degTex(angleOf(cos))}$`;
  if (x.k === "line" && y.k === "line") {
    const extra = none();
    const cos = cosLines(x.u, y.u);
    const at = meetLines(x, y);
    if (at.k === "at") {
      const end = (l: LineRef) => {
        const far = plus(l.a, l.u);
        return samePoint(at.p, l.a) ? far : samePoint(at.p, far) ? l.a : far;
      };
      if (isZero(cos)) square(extra, at.p, end(x), end(y));
      else {
        const [e, f] = [end(x), end(y)];
        const blunt = dot(minus(e, at.p), minus(f, at.p)).n < 0;
        arc(extra, at.p, e, blunt ? minus(times(at.p, int(2)), f) : f);
      }
    }
    if (parallel(x.u, y.u))
      return zeroAngle(x.tex, y.tex, "Hai đường thẳng song song hoặc trùng nhau");
    const [a, b] = x.ends && y.ends ? [vec(x.tex), vec(y.tex)] : ["\\vec{u}_1", "\\vec{u}_2"];
    const steps = [
      ...(s.oxyz ? [`$${a}=${tuple(x.u)}$, $${b}=${tuple(y.u)}$`] : []),
      `$\\cos\\varphi=\\dfrac{|${a}\\cdot${b}|}{|${a}|\\cdot|${b}|}=\\dfrac{${tex(abs(dot(x.u, y.u)), u, 2)}}{${prod(norm(x.u), norm(y.u), u)}}${equals(cos)}$`,
      ...(isZero(cos) ? ["Hai đường thẳng vuông góc với nhau"] : []),
    ];
    return { answer: { title: put(x.tex, y.tex, cos), steps }, extra };
  }
  if (x.k === "plane" && y.k === "plane") return planes(s, x, y);
  if (x.k === "pt" || y.k === "pt" || x.k === "ball" || y.k === "ball")
    throw new LabError(
      "Góc được tính giữa đường thẳng và mặt phẳng, ví dụ “góc giữa SC và (ABCD)”",
    );
  const [l, p] = (x.k === "line" ? [x, y] : [y, x]) as [LineRef, PlaneRef];
  const sin = cosLines(l.u, p.n);
  const m = meetPlane(l, p);
  if (m.k !== "at")
    return zeroAngle(
      l.tex,
      p.tex,
      m.k === "in" ? "Đường thẳng nằm trong mặt phẳng" : "Đường thẳng song song với mặt phẳng",
    );
  const cos = sqrt(sub(ONE, mul(sin, sin)));
  const title = put(l.tex, p.tex, cos);
  if (s.oxyz) {
    const n = neat(p.n);
    return {
      answer: {
        title,
        steps: [
          `$${l.tex}$ có vectơ chỉ phương $\\vec u=${tuple(l.u)}$`,
          `$${p.tex}$ có vectơ pháp tuyến $\\vec n=${tuple(n)}$`,
          `$\\sin\\varphi=\\dfrac{|\\vec u\\cdot\\vec n|}{|\\vec u|\\cdot|\\vec n|}=\\dfrac{|${l.u.map((c, i) => `${wrap(c)}\\cdot${wrap(n[i]!)}`).join("+")}|}{${prod(norm(l.u), norm(n), "")}}${equals(sin)}$`,
        ],
      },
      extra: none(),
    };
  }
  const extra = none();
  const i = named(s, extra, m.p, "I", "J");
  // an end of the line that is not on the plane, the nicer one first
  const ends = [l.a, plus(l.a, l.u)];
  const from =
    ends.find((q) => !onPlane(q, p) && nameAt(s, footPlane(q, p))) ??
    ends.find((q) => !onPlane(q, p))!;
  const k = named(s, extra, from, "M");
  if (isZero(cos)) return { answer: { title, steps: [`$${l.tex}\\perp ${p.tex}$`] }, extra };
  const h = footPlane(from, p);
  const hn = named(s, extra, h, "H", "K");
  thin(extra, from, h);
  thin(extra, h, m.p, "third");
  square(extra, h, from, m.p);
  arc(extra, m.p, from, h);
  const [kh, ih] = [norm(minus(from, h)), norm(minus(m.p, h))];
  return {
    answer: {
      title,
      steps: [
        `$${l.tex}\\cap ${p.tex}=${N(i)}$; $${N(hn)}$ là hình chiếu của $${N(k)}$ lên $${p.tex}$`,
        `Góc cần tìm là $\\widehat{${N(k)}${N(i)}${N(hn)}}$`,
        `$${N(k)}${N(hn)}${equals(kh, u, 1)}$, $${N(i)}${N(hn)}${equals(ih, u, 1)}$, $\\tan\\varphi=\\dfrac{${N(k)}${N(hn)}}{${N(i)}${N(hn)}}${equals(div(kh, ih))}$`,
      ],
    },
    extra,
  };
}
/** |u|·|v| as one number when it is exact */
const prod = (a: Val, b: Val, unit: string) => {
  const v = mul(a, b);
  return v.x ? tex(v, unit, 2) : `${tex(a, unit, 1)}\\cdot ${tex(b, unit, 1)}`;
};
function planes(s: Scene, x: PlaneRef, y: PlaneRef): Asked {
  const u = s.unit;
  const cos = cosLines(x.n, y.n);
  const title = `$(${x.tex},${y.tex})${degTex(angleOf(cos))}$`;
  const m = meetPlanes(x, y);
  if (m.k !== "at") return zeroAngle(x.tex, y.tex, "Hai mặt phẳng song song hoặc trùng nhau");
  if (s.oxyz) {
    const [a, b] = [neat(x.n), neat(y.n)];
    return {
      answer: {
        title,
        steps: [
          `$\\vec n_1=${tuple(a)}$, $\\vec n_2=${tuple(b)}$`,
          `$\\cos\\varphi=\\dfrac{|\\vec n_1\\cdot\\vec n_2|}{|\\vec n_1|\\cdot|\\vec n_2|}=\\dfrac{${tex(abs(dot(a, b)))}}{${prod(norm(a), norm(b), "")}}${equals(cos)}$`,
        ],
      },
      extra: none(),
    };
  }
  const extra = none();
  const both = (x.names ?? []).filter((n) => onPlane(point(s, n), y));
  const common = [...both, ...(y.names ?? []).filter((n) => onPlane(point(s, n), x))].filter(
    (n, i, l) => l.findIndex((o) => samePoint(point(s, o), point(s, n))) === i,
  );
  const edge = common.length >= 2 ? `${N(common[0]!)}${N(common[1]!)}` : "d";
  const steps = [
    `Giao tuyến của hai mặt phẳng là $${edge}$${common.length === 1 ? ` đi qua $${N(common[0]!)}$` : ""}`,
  ];
  const line = { a: m.a, u: m.u };
  if (common.length < 2) {
    const a = common[0] ? point(s, common[0]) : m.a;
    extra.segs.push({ a, b: plus(a, m.u), tone: "third", long: true });
  }
  // a corner of one plane off the shared line, best when its foot on the other is already there
  const pool = [
    ...(x.names ?? []).map((n) => ({ n, to: y })),
    ...(y.names ?? []).map((n) => ({ n, to: x })),
  ].filter(({ n }) => !onLine(point(s, n), line));
  const best = pool.find(({ n, to }) => nameAt(s, footPlane(point(s, n), to))) ?? pool[0];
  if (best) {
    const k = point(s, best.n);
    const h = footPlane(k, best.to);
    const i = footLine(k, line);
    const iName = named(s, extra, i, "I", "J", "E");
    thin(extra, k, i);
    square(extra, i, k, samePoint(i, m.a) ? plus(m.a, m.u) : m.a);
    if (isZero(cos)) {
      steps.push(
        `$${N(best.n)}${N(iName)}\\perp ${edge}$ và $${N(best.n)}${N(iName)}\\perp ${best.to.tex}$`,
      );
    } else {
      const hName = named(s, extra, h, "H", "K");
      thin(extra, k, h);
      thin(extra, h, i, "third");
      square(extra, h, k, i);
      arc(extra, i, k, h);
      const [kh, ih] = [norm(minus(k, h)), norm(minus(i, h))];
      steps.push(
        `$${N(hName)}$ là hình chiếu của $${N(best.n)}$ lên $${best.to.tex}$, kẻ $${N(best.n)}${N(iName)}\\perp ${edge}$ thì $${N(hName)}${N(iName)}\\perp ${edge}$`,
        `Góc cần tìm là $\\widehat{${N(best.n)}${N(iName)}${N(hName)}}$, $\\tan\\varphi=\\dfrac{${N(best.n)}${N(hName)}}{${N(iName)}${N(hName)}}=\\dfrac{${tex(kh, u, 1)}}{${tex(ih, u, 1)}}${equals(div(kh, ih))}$`,
      );
    }
  } else steps.push(`$\\cos\\varphi${equals(cos)}$`);
  return { answer: { title, steps }, extra };
}
/** Góc ASB: 0–180° */
export function angleAt(s: Scene, names: string[]): Asked {
  const [a, o, b] = names as [string, string, string];
  const [p, q, r] = names.map((n) => point(s, n)) as [P3, P3, P3];
  const [u, v] = [minus(p, q), minus(r, q)];
  if (isNull(u) || isNull(v)) throw new LabError("Hai điểm của góc trùng nhau");
  const cos = div(dot(u, v), sqrt(mul(norm2(u), norm2(v))));
  const extra = none();
  thin(extra, p, q);
  thin(extra, r, q);
  if (isZero(cos)) square(extra, q, p, r);
  else arc(extra, q, p, r);
  const t = `${N(o)}${N(a)}`,
    w = `${N(o)}${N(b)}`,
    z = `${N(a)}${N(b)}`;
  return {
    answer: {
      title: `$\\widehat{${N(a)}${N(o)}${N(b)}}${degTex(angleOf(cos))}$`,
      steps: [
        `$${t}${equals(norm(u), s.unit, 1)}$, $${w}${equals(norm(v), s.unit, 1)}$, $${z}${equals(norm(minus(p, r)), s.unit, 1)}$`,
        `$\\cos\\widehat{${N(a)}${N(o)}${N(b)}}=\\dfrac{${t}^2+${w}^2-${z}^2}{2\\cdot ${t}\\cdot ${w}}${equals(cos)}$`,
      ],
    },
    extra,
  };
}
/** Góc nhị diện [A, d, B] */
export function dihedral(s: Scene, a: string, d: string[], b: string): Asked {
  const [p, q] = [point(s, a), point(s, b)];
  const l = { a: point(s, d[0]!), u: minus(point(s, d[1]!), point(s, d[0]!)) };
  if (onLine(p, l) || onLine(q, l))
    throw new LabError("Hai điểm phải nằm ngoài cạnh của góc nhị diện");
  const [i, j] = [footLine(p, l), footLine(q, l)];
  const [u, v] = [minus(p, i), minus(q, j)];
  const cos = div(dot(u, v), sqrt(mul(norm2(u), norm2(v))));
  const extra = none();
  const name = named(s, extra, i, "I", "H");
  const end = plus(i, v);
  const k = named(s, extra, end, "K", "E");
  thin(extra, p, i);
  thin(extra, i, end, "third");
  if (isZero(cos)) square(extra, i, p, end);
  else arc(extra, i, p, end);
  const e = d.map(N).join("");
  return {
    answer: {
      title: `Góc nhị diện $[${N(a)},${e},${N(b)}]${degTex(angleOf(cos))}$`,
      steps: [
        `$${N(a)}${N(name)}\\perp ${e}$, $${N(name)}${N(k)}\\perp ${e}$ trong $(${e}${N(b)})$`,
        `Góc phẳng nhị diện là $\\widehat{${N(a)}${N(name)}${N(k)}}$, $\\cos${equals(cos)}$`,
      ],
    },
    extra,
  };
}

// ── areas and volumes ──

const facePoints = (s: Scene, f: string[]) => f.map((n) => point(s, n));
export function volume(s: Scene, names: string[] | null): Asked {
  const u = s.unit;
  const b = s.body;
  if (names) {
    if (names.length < 4) throw new LabError("Khối cần ít nhất bốn đỉnh");
    const [tip, ...base] = names as [string, ...string[]];
    const pl = ref(s, `(${base.join("")})`) as PlaneRef;
    const ps = facePoints(s, base);
    const S = areaOf(ps);
    const h = div(abs(offPlane(point(s, tip), pl)), norm(pl.n));
    const v = div(mul(S, h), int(3));
    const t = base.map(N).join("");
    return {
      answer: {
        title: `$V_{${N(tip)}.${t}}${equals(v, u, 3)}${about(v, u, 3)}$`,
        steps: [
          `$S_{${t}}${equals(S, u, 2)}$, $d(${N(tip)},(${t}))${equals(h, u, 1)}$`,
          `$V=\\dfrac13\\cdot S\\cdot h${equals(v, u, 3)}$`,
        ],
      },
      extra: none(),
    };
  }
  const ball = b?.kind === "ball" ? b : s.balls.length === 1 ? s.balls[0] : undefined;
  if (ball) {
    const v = mul(mul(int(4, 3), PI), mul(ball.r, mul(ball.r, ball.r)));
    return {
      answer: {
        title: `$V${equals(v, u, 3)}${about(v, u, 3)}$`,
        steps: [`$V=\\dfrac43\\pi R^3$ với $R${equals(ball.r, u, 1)}$`],
      },
      extra: none(),
    };
  }
  if (!b) throw new LabError("Chưa có khối nào để tính thể tích");
  if (b.kind === "round") {
    const sq = add(add(mul(b.r, b.r), mul(b.r, b.r2)), mul(b.r2, b.r2));
    const v = mul(div(mul(mul(sq, b.h), PI), int(3)), ONE);
    const f =
      b.shape === "nón"
        ? "V=\\dfrac13\\pi r^2h"
        : b.shape === "trụ"
          ? "V=\\pi r^2h"
          : "V=\\dfrac13\\pi h(r_1^2+r_1r_2+r_2^2)";
    return {
      answer: { title: `$V${equals(v, u, 3)}${about(v, u, 3)}$`, steps: [`$${f}$`, roundSizes(s)] },
      extra: none(),
    };
  }
  if (b.kind === "ball") throw new LabError("");
  const v = volumeOf(
    b.faces.map((f) => facePoints(s, f)),
    point(s, b.base[0]!),
  );
  const S = areaOf(facePoints(s, b.base));
  const pl = basePlane(s);
  const tip = b.apex ?? b.top![0]!;
  const h = div(abs(offPlane(point(s, tip), pl)), norm(pl.n));
  const t = b.base.map(N).join("");
  const steps = [`$S_{${t}}${equals(S, u, 2)}$, chiều cao $h${equals(h, u, 1)}$`];
  if (b.shape === "chóp cụt") {
    const S2 = areaOf(facePoints(s, b.top!));
    steps.push(
      `Đáy nhỏ $S'${equals(S2, u, 2)}$`,
      `$V=\\dfrac13h\\left(S+S'+\\sqrt{S\\cdot S'}\\right)${equals(v, u, 3)}$`,
    );
  } else steps.push(`$V=${b.apex ? "\\dfrac13\\cdot " : ""}S\\cdot h${equals(v, u, 3)}$`);
  return { answer: { title: `$V${equals(v, u, 3)}${about(v, u, 3)}$`, steps }, extra: none() };
}
const slantOf = (r: Val, r2: Val, h: Val) => {
  const d = sub(r, r2);
  return sqrt(add(mul(h, h), mul(d, d)));
};
function roundSizes(s: Scene): string {
  const b = s.body;
  if (b?.kind !== "round") return "";
  const u = s.unit;
  const l = slantOf(b.r, b.r2, b.h);
  return `$r${equals(b.r, u, 1)}$${b.shape === "nón cụt" ? `, $r_2${equals(b.r2, u, 1)}$` : ""}, $h${equals(b.h, u, 1)}$, đường sinh $l${equals(l, u, 1)}$`;
}
export function area(s: Scene, what: "side" | "all" | string[]): Asked {
  const u = s.unit;
  const b = s.body;
  if (Array.isArray(what)) {
    const pl = what.length > 3 ? (ref(s, `(${what.join("")})`) as PlaneRef) : null;
    void pl;
    const v = areaOf(facePoints(s, what));
    const t = what.map(N).join("");
    if (isZero(v)) throw new LabError("Các điểm này thẳng hàng");
    const extra = none();
    what.forEach((n, i) => thin(extra, point(s, n), point(s, what[(i + 1) % what.length]!)));
    const steps: string[] = [];
    if (what.length === 3) {
      const [p, q, r] = facePoints(s, what) as [P3, P3, P3];
      const h = footLine(p, { a: q, u: minus(r, q) });
      const [a, c, d] = what.map(N);
      if (s.oxyz) {
        const w = cross(minus(q, p), minus(r, p));
        steps.push(
          `$[\\vec{${a}${c}},\\vec{${a}${d}}]=${tuple(w)}$`,
          `$S=\\dfrac12\\left|[\\vec{${a}${c}},\\vec{${a}${d}}]\\right|${equals(v)}$`,
        );
      } else {
        const hn = samePoint(h, q) ? c! : samePoint(h, r) ? d! : N(named(s, extra, h, "H", "K"));
        thin(extra, p, h, "third");
        square(extra, h, p, samePoint(h, q) ? r : q);
        steps.push(
          `$${c}${d}${equals(norm(minus(r, q)), u, 1)}$, đường cao $${a}${hn}${equals(norm(minus(p, h)), u, 1)}$`,
          `$S=\\dfrac12\\cdot ${c}${d}\\cdot ${a}${hn}${equals(v, u, 2)}$`,
        );
      }
    }
    return {
      answer: { title: `$S_{${t}}${equals(v, u, 2)}${about(v, u, 2)}$`, steps },
      extra,
    };
  }
  const label = what === "side" ? "S_{xq}" : "S_{tp}";
  const ball = b?.kind === "ball" ? b : s.balls.length === 1 ? s.balls[0] : undefined;
  if (ball) {
    const v = mul(mul(int(4), PI), mul(ball.r, ball.r));
    return {
      answer: {
        title: `$S${equals(v, u, 2)}${about(v, u, 2)}$`,
        steps: [`$S=4\\pi R^2$ với $R${equals(ball.r, u, 1)}$`],
      },
      extra: none(),
    };
  }
  if (!b) throw new LabError("Chưa có khối nào để tính diện tích");
  if (b.kind === "round") {
    const l = slantOf(b.r, b.r2, b.h);
    const side = mul(PI, mul(add(b.r, b.r2), l));
    const ends = mul(PI, add(mul(b.r, b.r), mul(b.r2, b.r2)));
    const v = what === "side" ? side : add(side, ends);
    const f = { nón: "\\pi rl", trụ: "2\\pi rh", "nón cụt": "\\pi(r_1+r_2)l" }[b.shape];
    return {
      answer: {
        title: `$${label}${equals(v, u, 2)}${about(v, u, 2)}$`,
        steps: [
          roundSizes(s),
          `$S_{xq}=${f}${equals(side, u, 2)}$`,
          ...(what === "all" ? [`Cộng diện tích đáy $${tex(ends, u, 2)}$`] : []),
        ],
      },
      extra: none(),
    };
  }
  if (b.kind === "ball") throw new LabError("");
  const list = b.faces
    .map((f) => ({ f, v: areaOf(facePoints(s, f)) }))
    .filter((_, i) => what === "all" || (i > 0 && !(b.top && i === b.faces.length - 1)));
  const v = list.reduce((x, y) => add(x, y.v), ZERO);
  return {
    answer: {
      title: `$${label}${equals(v, u, 2)}${about(v, u, 2)}$`,
      steps: [
        `Cộng các mặt: ${list.map((x) => `$S_{${x.f.map(N).join("")}}${equals(x.v, u, 2)}$`).join("; ")}`,
      ],
    },
    extra: none(),
  };
}

// ── how two things lie ──

export function relation(s: Scene, x: Ref, y: Ref): Asked {
  const extra = none();
  const say = (title: string, ...steps: string[]): Asked => ({ answer: { title, steps }, extra });
  const X = "tex" in x ? x.tex : N(x.name),
    Y = "tex" in y ? y.tex : N(y.name);
  if (x.k === "ball" || y.k === "ball") {
    const [b, o] = (x.k === "ball" ? [x, y] : [y, x]) as [BallRef, Ref];
    const B = b.tex;
    if (o.k === "ball") {
      const d = norm(minus(o.o, b.o));
      const [sum, diff] = [add(o.r, b.r), abs(sub(o.r, b.r))];
      const how = isZero(sub(d, sum))
        ? "tiếp xúc ngoài"
        : isZero(sub(d, diff))
          ? "tiếp xúc trong"
          : d.n > sum.n
            ? "ở ngoài nhau"
            : d.n < diff.n
              ? "đựng nhau"
              : "cắt nhau theo một đường tròn";
      return say(
        `Hai mặt cầu ${how}`,
        `Khoảng cách hai tâm $${equals(d)}$, $R_1+R_2${equals(sum)}$`,
      );
    }
    const O = "tex" in o ? o.tex : N(o.name);
    const d =
      o.k === "pt"
        ? norm(minus(o.p, b.o))
        : o.k === "plane"
          ? div(abs(offPlane(b.o, o)), norm(o.n))
          : norm(minus(b.o, footLine(b.o, o)));
    const c = sub(d, b.r);
    const dist = `Khoảng cách từ tâm đến $${O}$: $d${equals(d)}$, $R${equals(b.r)}$`;
    if (o.k === "pt")
      return say(
        `$${O}$ nằm ${isZero(c) ? "trên" : c.n < 0 ? "trong" : "ngoài"} mặt cầu $${B}$`,
        dist,
      );
    if (isZero(c)) {
      const h = o.k === "plane" ? footPlane(b.o, o) : footLine(b.o, o);
      const n = named(s, extra, h, "H", "K");
      return say(`$${O}$ tiếp xúc với mặt cầu $${B}$ tại $${N(n)}${tuple(h)}$`, dist);
    }
    if (c.n > 0) return say(`$${O}$ không cắt mặt cầu $${B}$`, dist);
    const r2 = sub(mul(b.r, b.r), mul(d, d));
    return o.k === "plane"
      ? say(
          `$${O}$ cắt mặt cầu $${B}$ theo đường tròn bán kính $r${equals(sqrt(r2))}$`,
          dist,
          `$r=\\sqrt{R^2-d^2}$`,
        )
      : say(`$${O}$ cắt mặt cầu $${B}$ tại hai điểm`, dist);
  }
  if (x.k === "pt" || y.k === "pt") {
    const [a, o] = (x.k === "pt" ? [x, y] : [y, x]) as [PtRef, Ref];
    if (o.k === "pt") throw new LabError("Hãy hỏi khoảng cách giữa hai điểm");
    const on = o.k === "plane" ? onPlane(a.p, o) : onLine(a.p, o as LineRef);
    return say(`$${N(a.name)}$ ${on ? "thuộc" : "không thuộc"} $${(o as LineRef).tex}$`);
  }
  if (x.k === "line" && y.k === "line") {
    const m = meetLines(x, y);
    const right = isZero(dot(x.u, y.u));
    const tail = right ? " và vuông góc với nhau" : "";
    if (m.k === "in") return say(`$${X}$ và $${Y}$ trùng nhau`);
    if (m.k === "parallel") return say(`$${X}$ song song với $${Y}$`);
    if (m.k === "skew")
      return say(
        `$${X}$ và $${Y}$ chéo nhau${tail}`,
        "Không có mặt phẳng nào chứa cả hai đường thẳng",
      );
    const n = named(s, extra, m.p, "I", "J");
    if (right)
      square(
        extra,
        m.p,
        samePoint(m.p, x.a) ? plus(x.a, x.u) : x.a,
        samePoint(m.p, y.a) ? plus(y.a, y.u) : y.a,
      );
    return say(`$${X}$ cắt $${Y}$ tại $${N(n)}$${s.oxyz ? `$${tuple(m.p)}$` : ""}${tail}`);
  }
  if (x.k === "plane" && y.k === "plane") {
    const m = meetPlanes(x, y);
    if (m.k === "in") return say(`$${X}$ và $${Y}$ trùng nhau`);
    if (m.k === "parallel") return say(`$${X}$ song song với $${Y}$`);
    return say(`$${X}$ cắt $${Y}$${isZero(dot(x.n, y.n)) ? " và vuông góc với nhau" : ""}`);
  }
  const [l, p] = (x.k === "line" ? [x, y] : [y, x]) as [LineRef, PlaneRef];
  const m = meetPlane(l, p);
  if (m.k === "in") return say(`$${l.tex}$ nằm trong $${p.tex}$`);
  if (m.k === "parallel") return say(`$${l.tex}$ song song với $${p.tex}$`);
  const n = named(s, extra, (m as { p: P3 }).p, "I", "J");
  return say(
    parallel(l.u, p.n)
      ? `$${l.tex}$ vuông góc với $${p.tex}$ tại $${N(n)}$`
      : `$${l.tex}$ cắt $${p.tex}$ tại $${N(n)}$${s.oxyz ? `$${tuple((m as { p: P3 }).p)}$` : ""}, không vuông góc`,
  );
}
export { between, middle };
