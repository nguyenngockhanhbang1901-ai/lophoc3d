// Formulas on a sheet: drawn as HTML above the ink (iPhones misplace KaTeX inside an SVG).
import { memo } from "react";
import { inkColor, type BoardStroke, type Paper } from "@/lib/board/board";
import { mathHtml } from "../slides/rich";

const Formula = memo(function Formula({ s, paper }: { s: BoardStroke; paper: Paper }) {
  return (
    <div
      className="board-formula"
      style={{ left: s.p[0], top: s.p[1], fontSize: s.w, color: inkColor(s.c, paper) }}
      dangerouslySetInnerHTML={{ __html: mathHtml(s.x!) }}
    />
  );
});
/** In a box as wide as the sheet, at the sheet's own size. */
export const Formulas = ({ strokes, paper }: { strokes: readonly BoardStroke[]; paper: Paper }) => (
  <>{strokes.map((s) => s.x !== undefined && <Formula key={s.id} s={s} paper={paper} />)}</>
);

/** Width and height a formula takes at a letter size. */
export async function measureFormula(x: string, w: number): Promise<[number, number]> {
  const el = document.createElement("div");
  el.className = "board-formula";
  Object.assign(el.style, { left: "-9000px", top: "0", fontSize: `${w}px` });
  el.innerHTML = mathHtml(x);
  document.body.appendChild(el);
  // the formula's own letters are fetched when first used; without them it measures too narrow
  await Promise.race([
    Promise.all(
      ["", "italic ", "700 "].map((s) =>
        document.fonts?.load(`${s}20px KaTeX_M${s ? "ath" : "ain"}`),
      ),
    ).then(() => document.fonts?.ready),
    new Promise((r) => setTimeout(r, 1500)),
  ]).catch(() => undefined);
  const r = el.getBoundingClientRect();
  el.remove();
  return [Math.max(1, Math.ceil(r.width)), Math.max(1, Math.ceil(r.height))];
}
