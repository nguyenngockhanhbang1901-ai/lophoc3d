/**
 * KaTeX builds accented letters inside \text{} from a base letter and stacked accents, which
 * looks broken for Vietnamese ("nếu"). Before typesetting, every letter outside ASCII inside
 * \text{…} (and \textrm, \textit, \textbf, \mbox) is written as \char"XXXX, which KaTeX shows as
 * the real letter. The stored formula is not changed.
 */
const TEXT_CMD = /\\(?:text|textrm|textit|textbf|textnormal|mbox)\s*\{/g;

export function katexReady(tex: string): string {
  if (!/[^ -~\s]/.test(tex) || !tex.includes("\\")) return tex;
  let out = "";
  let last = 0;
  TEXT_CMD.lastIndex = 0;
  for (let m = TEXT_CMD.exec(tex); m; m = TEXT_CMD.exec(tex)) {
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < tex.length && depth > 0; i++) {
      if (tex[i] === "\\") i++;
      else if (tex[i] === "{") depth++;
      else if (tex[i] === "}") depth--;
    }
    const end = depth === 0 ? i - 1 : tex.length;
    const body = tex
      .slice(start, end)
      .replace(/[^ -~\s]/gu, (ch) => `{\\char"${ch.codePointAt(0)!.toString(16).toUpperCase()}}`);
    out += tex.slice(last, start) + body;
    last = end;
    TEXT_CMD.lastIndex = end;
  }
  return out + tex.slice(last);
}
