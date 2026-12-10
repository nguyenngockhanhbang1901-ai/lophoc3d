import type { Paragraph, TextRun } from "./types";

/** Plain text of rich paragraphs: paragraphs joined by new lines (the element's `text`). */
export function richToText(paras: readonly Paragraph[]): string {
  return paras.map((p) => p.runs.map((r) => r.t).join("")).join("\n");
}

/**
 * Rich paragraphs after the plain text was edited (the text box editors type plain text): a line
 * that did not change keeps its paragraph exactly; a changed line keeps its paragraph's settings
 * (alignment, level, bullet) and the look of its first run; new lines copy the last paragraph's.
 */
export function richWithText(paras: readonly Paragraph[], text: string): Paragraph[] {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    const old = paras[Math.min(i, paras.length - 1)];
    if (!old) return { runs: [{ t: line }] };
    if (i < paras.length && old.runs.map((r) => r.t).join("") === line) return old;
    const look: Omit<TextRun, "t"> = { ...(old.runs[0] ?? { t: "" }) };
    delete (look as Partial<TextRun>).t;
    return { ...old, runs: [{ ...look, t: line }] };
  });
}

/** Box-level formats and the run format each one replaces. */
export const RUN_KEYS = [
  ["bold", "b"],
  ["italic", "i"],
  ["color", "color"],
  ["fontSize", "size"],
] as const;
type RunKey = (typeof RUN_KEYS)[number][1];

/** The paragraphs without the given formats on any run (so the box's own format shows). */
export function withoutRunFormat(
  paras: readonly Paragraph[],
  keys: readonly RunKey[],
): Paragraph[] {
  return paras.map((p) => ({
    ...p,
    runs: p.runs.map((r) => {
      const out = { ...r };
      for (const k of keys) delete out[k];
      return out;
    }),
  }));
}
