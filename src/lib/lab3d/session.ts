// A figure is the list of its commands (pure): taking one back, changing one or opening a saved
// figure runs the rest again.
import { LabError } from "./num";
import { EMPTY, type Scene } from "./scene";
import { run, type Effect, type Result } from "./rules";
import { splitCommands } from "./words";
import type { Answer } from "./measure";

export interface Line {
  t: string;
  /** heard by the microphone: capitals mean little */
  s?: true;
}
export interface Step extends Line {
  say: string;
  error?: true;
  /** a new solid: what stood before it is gone */
  fresh?: true;
  /** changes nothing in the figure (turning it, a question that draws nothing) */
  idle?: true;
  answer?: Answer;
}
export interface Played {
  scene: Scene;
  steps: Step[];
}
export const MAX_LINES = 120;
const words = (e: unknown) =>
  e instanceof LabError && e.message ? e.message : "Tôi không làm được lệnh này, hãy nói cách khác";

export function play(lines: readonly Line[]): Played {
  let scene = EMPTY;
  const steps: Step[] = [];
  for (const l of lines) {
    try {
      const r = run(scene, l.t, !!l.s);
      if (r.scene) scene = r.scene;
      steps.push({
        ...l,
        say: r.say,
        ...(r.fresh ? { fresh: true as const } : {}),
        ...(r.scene ? {} : { idle: true as const }),
        ...(r.answer ? { answer: r.answer } : {}),
      });
    } catch (e) {
      steps.push({ ...l, say: words(e), error: true });
    }
  }
  return { scene, steps };
}

/** The commands that make up the figure at the end: from the last new solid on, without the rest. */
export function kept(steps: readonly Step[]): Line[] {
  const from = steps.reduce((at, s, i) => (s.fresh ? i : at), 0);
  return steps
    .slice(from)
    .filter((s) => !s.error && !s.idle)
    .map((s) => (s.s ? { t: s.t, s: true } : { t: s.t }));
}

export interface Heard {
  lines: Line[];
  effects: Effect[];
  /** what to tell, the last answer, and whether something went wrong */
  say: string[];
  answer?: Answer;
  error: string | null;
  /** a new figure was begun */
  fresh: boolean;
}
/** Runs what was typed or said on top of the figure. */
export function tell(lines: readonly Line[], scene: Scene, text: string, spoken = false): Heard {
  let now = lines as Line[];
  let at = scene;
  const out: Heard = { lines: now, effects: [], say: [], error: null, fresh: false };
  for (const t of splitCommands(text)) {
    let r: Result;
    try {
      r = run(at, t, spoken);
    } catch (e) {
      out.error = words(e);
      break;
    }
    out.say.push(r.say);
    if (r.effect) out.effects.push(r.effect);
    if (r.scene) {
      if (r.fresh) {
        now = [];
        out.fresh = true;
      }
      if (now.length >= MAX_LINES) {
        out.error = "Hình đã có quá nhiều bước, hãy dựng hình mới";
        break;
      }
      now = [...now, spoken ? { t, s: true } : { t }];
      at = r.scene;
      if (r.answer) out.answer = r.answer;
    }
  }
  return { ...out, lines: now };
}
/** The likeliest of several ways one sentence was heard that is a command. */
export function pick(
  lines: readonly Line[],
  scene: Scene,
  ways: readonly string[],
): { text: string; got: Heard } | null {
  let first: { text: string; got: Heard } | null = null;
  for (const text of ways) {
    const got = tell(lines, scene, text, true);
    if (!got.error) return { text, got };
    first ??= { text, got };
  }
  return first;
}
