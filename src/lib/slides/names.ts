// Who is called on. Pure. The class sees only names rolling by: how they are picked is never on
// the screen the class looks at.
export const CALL_KINDS = ["even", "rare", "weak", "strong", "mix", "list"] as const;
export type CallKind = (typeof CALL_KINDS)[number];
export const CALL_LABEL: Record<CallKind, string> = {
  even: "Ngẫu nhiên đều",
  rare: "Ưu tiên em ít phát biểu",
  weak: "Ưu tiên em điểm thấp",
  strong: "Ưu tiên em điểm cao",
  mix: "Mỗi lượt có cả em điểm cao và em điểm thấp",
  list: "Gọi đúng các em tôi chọn trước",
};

export interface Person {
  id: string;
  name: string;
}
export interface Hints {
  /** average of the exams, out of 10 */
  means: Record<string, number>;
  /** times spoken or called to the board lately */
  spoke: Record<string, number>;
}
export const NO_HINTS: Hints = { means: {}, spoke: {} };

export interface CallPlan {
  /** as many as the teacher wants; more than the class means the whole class */
  count: number;
  /** the same student may come up again right away */
  repeat: boolean;
  kind: CallKind;
  /** "list": called in this order, once each; then evenly */
  chosen: string[];
  /** time to answer, started when the names stand; 0: none */
  seconds: number;
}
/** Offered at one press; any other number in the settings. */
export const ANSWER_SECONDS = [10, 15, 30, 60, 90, 120, 180, 300];
export const MAX_SECONDS = 3600;
export const secondsText = (s: number) => (s < 60 || s % 60 ? `${s} giây` : `${s / 60} phút`);
export const DEFAULT_PLAN: CallPlan = {
  count: 1,
  repeat: false,
  kind: "even",
  chosen: [],
  seconds: 0,
};

export function shuffled<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** The wanted third is likeliest and the others still come up, so nobody can tell. */
const WEIGHT = [9, 3, 1];

function weights(list: Person[], kind: CallKind, hints: Hints): Map<string, number> {
  const out = new Map(list.map((p) => [p.id, WEIGHT[1]!]));
  if (kind !== "rare" && kind !== "weak" && kind !== "strong") return out;
  const value = (p: Person) =>
    kind === "rare" ? (hints.spoke[p.id] ?? 0) : (hints.means[p.id] ?? null);
  const known = list
    .map((p) => ({ id: p.id, v: value(p) }))
    .filter((x): x is { id: string; v: number } => x.v !== null)
    .sort((a, b) => (kind === "strong" ? b.v - a.v : a.v - b.v));
  for (const x of known) {
    // equal values stand together: their place is that of the first of them
    const at = known.findIndex((y) => y.v === x.v);
    out.set(x.id, WEIGHT[Math.min(2, Math.floor((at * 3) / known.length))]!);
  }
  return out;
}

function draw(pool: Person[], weight: Map<string, number>, random: () => number): Person {
  const total = pool.reduce((n, p) => n + weight.get(p.id)!, 0);
  let at = random() * total;
  for (const p of pool) {
    at -= weight.get(p.id)!;
    if (at < 0) return p;
  }
  return pool[pool.length - 1]!;
}

/**
 * The next names. One draw never has a name twice. Without `repeat` nobody comes back until
 * everyone was called; a new round starts by itself when the names run out.
 */
export function pickNames(
  list: Person[],
  plan: CallPlan,
  called: string[],
  hints: Hints = NO_HINTS,
  random: () => number = Math.random,
): { who: Person[]; called: string[] } {
  const want = Math.min(Math.max(1, plan.count), list.length);
  const who: Person[] = [];
  let round = [...called];
  const means = [...list]
    .filter((p) => hints.means[p.id] !== undefined)
    .sort((a, b) => hints.means[a.id]! - hints.means[b.id]!);
  const third = Math.ceil(means.length / 3);
  const low = new Set(means.slice(0, third).map((p) => p.id));
  const high = new Set(means.slice(-third).map((p) => p.id));
  // which half a mixed draw starts from changes from draw to draw
  const flip = random() < 0.5 ? 0 : 1;
  while (who.length < want) {
    const taken = new Set(who.map((p) => p.id));
    const rest = list.filter((p) => !taken.has(p.id));
    if (plan.kind === "list") {
      const next = plan.chosen
        .filter((id) => plan.repeat || !round.includes(id))
        .map((id) => rest.find((p) => p.id === id))
        .find((p) => p !== undefined);
      if (next) {
        who.push(next);
        round.push(next.id);
        continue;
      }
    }
    const last = called[called.length - 1];
    let pool = plan.repeat ? rest : rest.filter((p) => !round.includes(p.id));
    if (!pool.length) {
      round = [];
      pool = rest.length > 1 && !who.length ? rest.filter((p) => p.id !== last) : rest;
    }
    if (plan.kind === "mix" && means.length > 1) {
      const side = (who.length + flip) % 2 ? high : low;
      const some = pool.filter((p) => side.has(p.id));
      if (some.length) pool = some;
    }
    const p = draw(pool, weights(list, plan.kind, hints), random);
    who.push(p);
    round.push(p.id);
  }
  // a mixed draw is shown in no telling order
  return { who: plan.kind === "mix" ? shuffled(who, random) : who, called: round };
}

/**
 * The whole class in `n` groups of near equal size; with `means` every group gets its share of
 * high and low marks (dealt out back and forth).
 */
export function splitGroups(
  list: Person[],
  n: number,
  means: Record<string, number> | null,
  random: () => number = Math.random,
): Person[][] {
  const groups: Person[][] = Array.from(
    { length: Math.max(1, Math.min(n, list.length)) },
    () => [],
  );
  let order = shuffled(list, random);
  if (means) {
    const known = Object.values(means);
    const middle = known.length ? known.reduce((s, x) => s + x, 0) / known.length : 5;
    order = order.sort((a, b) => (means[b.id] ?? middle) - (means[a.id] ?? middle));
  }
  order.forEach((p, i) => {
    const row = Math.floor(i / groups.length);
    const at = i % groups.length;
    groups[row % 2 ? groups.length - 1 - at : at]!.push(p);
  });
  // the first of a group would otherwise always be its strongest
  return groups.map((g) => shuffled(g, random));
}

// ---------- kept on this computer ----------

export interface NameStore {
  classId: string;
  /** settings of each class */
  plans: Record<string, CallPlan>;
  /** today only: who was called, and who is away */
  day: string;
  called: Record<string, string[]>;
  away: Record<string, string[]>;
}
const KEY = "slides.names.v2";
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

export function readNames(): NameStore {
  const empty: NameStore = { classId: "", plans: {}, day: today(), called: {}, away: {} };
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<NameStore> | null;
    if (!s || typeof s !== "object") return empty;
    const plans = Object.fromEntries(
      Object.entries(s.plans ?? {}).map(([id, p]) => [
        id,
        {
          ...DEFAULT_PLAN,
          ...p,
          kind: CALL_KINDS.includes(p.kind) ? p.kind : "even",
          count: Math.max(1, Math.round(p.count) || 1),
          seconds: Math.min(MAX_SECONDS, Math.max(0, Math.round(p.seconds ?? 0) || 0)),
        },
      ]),
    );
    const same = s.day === empty.day;
    return {
      ...empty,
      classId: s.classId ?? "",
      plans,
      called: same ? (s.called ?? {}) : {},
      away: same ? (s.away ?? {}) : {},
    };
  } catch {
    return empty;
  }
}
export function writeNames(s: NameStore) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // only a convenience
  }
}
