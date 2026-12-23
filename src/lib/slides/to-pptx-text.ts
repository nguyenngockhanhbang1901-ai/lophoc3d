// The words of a box as PowerPoint runs (pptxgenjs' shape of them). Pure.
import type { Paragraph, SlideElement } from "./types";

export interface PptxRun {
  text: string;
  options: {
    fontSize: number;
    bold: boolean;
    italic: boolean;
    color: string;
    fontFace: string;
    align: "left" | "center" | "right" | "justify";
    underline?: { style: "sng" };
    strike?: "sngStrike";
    highlight?: string;
    superscript?: boolean;
    subscript?: boolean;
    bullet?: { characterCode: string } | { type: "number"; style: string; numberStartAt: number };
    indentLevel?: number;
    breakLine?: boolean;
  };
}
const NUMBER: Record<string, string> = {
  "1.": "arabicPeriod",
  "1)": "arabicParenR",
  "a.": "alphaLcPeriod",
  "a)": "alphaLcParenR",
  "A.": "alphaUcPeriod",
  "I.": "romanUcPeriod",
  "i.": "romanLcPeriod",
};
const hex = (c: string) => c.replace("#", "").toUpperCase();

export function plainRuns(
  el: Pick<
    SlideElement,
    "text" | "rich" | "fontSize" | "fit" | "bold" | "italic" | "color" | "font" | "align" | "type"
  >,
): PptxRun[] {
  const paras: Paragraph[] = el.rich ?? el.text.split("\n").map((t) => ({ runs: [{ t }] }));
  const base = el.fontSize ?? (el.type === "title" ? 40 : el.type === "table" ? 18 : 24);
  const fit = el.fit ?? 1;
  const align = el.align ?? (el.type === "shape" ? "center" : "left");
  return paras.flatMap((p, pi) => {
    const runs = p.runs.filter((r) => r.t);
    const list = runs.length ? runs : [{ t: "" }];
    const bullet = !p.bullet
      ? undefined
      : "char" in p.bullet
        ? {
            characterCode: p.bullet.char
              .codePointAt(0)!
              .toString(16)
              .toUpperCase()
              .padStart(4, "0"),
          }
        : {
            type: "number" as const,
            style: NUMBER[p.bullet.num] ?? "arabicPeriod",
            numberStartAt: p.bullet.start ?? 1,
          };
    return list.map((r, i): PptxRun => ({
      text: r.t,
      options: {
        fontSize: Math.round((r.size ?? base) * fit * 7.5) / 10,
        bold: r.b ?? el.bold ?? el.type === "title",
        italic: r.i ?? el.italic ?? false,
        color: hex(r.color ?? el.color ?? "#111827"),
        fontFace: r.font ?? el.font ?? "Arial",
        align: p.align ?? align,
        ...(r.u ? { underline: { style: "sng" as const } } : {}),
        ...(r.s ? { strike: "sngStrike" as const } : {}),
        ...(r.hl ? { highlight: hex(r.hl) } : {}),
        ...(r.va === "sup" ? { superscript: true } : {}),
        ...(r.va === "sub" ? { subscript: true } : {}),
        ...(i === 0 && bullet ? { bullet } : {}),
        ...(p.level ? { indentLevel: p.level } : {}),
        ...(i === list.length - 1 && pi < paras.length - 1 ? { breakLine: true } : {}),
      },
    }));
  });
}
