// LaTeX text as the site writes it (pure): plain words with formulas between dollars, the form of
// every stored question. What an AI or a teacher's file says in LaTeX is compiled into that here.
import { argument, balanced, collectMacros, expand, isEscaped, option } from "./macros";
import { cut } from "./parse";

const DISPLAY =
  "equation\\*?|align\\*?|alignat\\*?|aligned|gather\\*?|gathered|eqnarray\\*?|multline\\*?|displaymath|math|cases|array|[pbvBV]?matrix";
const LINES = /^(?:align|alignat|aligned|eqnarray)\*?$/;

function closing(s: string, from: number, name: string): [string, number] {
  const re = new RegExp(`\\\\(begin|end)\\{${name.replace("*", "\\*")}\\}`, "g");
  re.lastIndex = from;
  let depth = 1;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    depth += m[1] === "begin" ? 1 : -1;
    if (!depth) return [s.slice(from, m.index), m.index + m[0].length];
  }
  return [s.slice(from), s.length];
}
const formula = (tex: string) => {
  const t = tex
    .replace(/\\(?:label|tag)\*?\{[^{}]*\}|\\(?:nonumber|notag)(?![a-zA-Z])/g, "")
    // one paragraph: a blank line inside a formula is a mistake TeX stops at
    .replace(/\s*\n\s*/g, " ")
    // a dollar inside \text{…$x$…} would end the formula of the site
    .replace(/(?<!\\)\$/g, "")
    .trim();
  return t ? `$${t}$` : "";
};

/** A table of words and formulas as one formula, which the site can show and Word gets as a table. */
function tableTex(spec: string, body: string): string {
  const cell = (c: string) => {
    const parts = fromLatex(c).split(/(\$[^$]*\$)/);
    return parts
      .map((p) =>
        p.startsWith("$") && p.length > 1
          ? p.slice(1, -1)
          : p.trim()
            ? `\\text{${p.replace(/([%#&_])/g, "\\$1")}}`
            : "",
      )
      .join("");
  };
  const rows = cut(body, "\\\\").map((r) => {
    const rule = /^(?:\s*\\(?:hline|cline\{[^{}]*\}))+/.exec(r)?.[0] ?? "";
    const rest = r.slice(rule.length);
    return {
      rule: rule.includes("\\hline") ? "\\hline " : "",
      text: rest.trim() ? cut(rest, "&").map(cell).join(" & ") : "",
    };
  });
  const lines = rows.map((r, i) => r.rule + r.text + (i < rows.length - 1 ? " \\\\ " : ""));
  const columns = spec.replace(/[pmb]\{[^{}]*\}/g, "c").replace(/[^lcr|]/g, "") || "c";
  return `$\\begin{array}{${columns}}${lines.join("")}\\end{array}$`;
}

const PLAIN: Record<string, string> = {
  par: "\n",
  newline: "\n",
  linebreak: "\n",
  quad: " ",
  qquad: "  ",
  ldots: "…",
  dots: "…",
  textbackslash: "\\",
  item: "\n- ",
  noindent: "",
  centering: "",
  bfseries: "",
  itshape: "",
  medskip: "\n",
  smallskip: "\n",
  bigskip: "\n",
};
/** Symbols an AI sometimes writes outside the dollars. */
const LOOSE =
  /^(?:Rightarrow|Leftrightarrow|rightarrow|to|parallel|perp|in|notin|subset|cap|cup|le|leq|ge|geq|ne|neq|approx|times|cdot|pm|degree|circ|alpha|beta|gamma|varphi|pi|infty|triangle|Delta|frac|sqrt|vec|overrightarrow|widehat|overline|lim|sin|cos|tan|cot|log|ln|sum|int|mathbb|ss)$/;

export function fromLatex(source: string): string {
  const own = collectMacros(source);
  const s = expand(own.text, own.macros).replace(/\r\n?/g, "\n");
  let out = "";
  // words between formulas, line ends as they stand
  const hold: string[] = [];
  const math = (tex: string, alone = false) => {
    const f = tex.startsWith("$") ? tex : formula(tex);
    if (f)
      out += (alone ? "\ue001" : "") + `\ue000${hold.push(f) - 1}\ue000` + (alone ? "\ue001" : "");
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === "$" && !isEscaped(s, i)) {
      const two = s[i + 1] === "$";
      const mark = two ? "$$" : "$";
      let end = i + mark.length;
      for (;;) {
        end = s.indexOf(mark, end);
        if (end < 0 || !isEscaped(s, end)) break;
        end++;
      }
      // a dollar without a partner: what follows is still read as words
      if (end < 0) {
        i += mark.length;
        continue;
      }
      math(s.slice(i + mark.length, end), two);
      i = end + mark.length;
      continue;
    }
    if (c === "%" && !isEscaped(s, i)) {
      // an AI writes "50%" and means it
      out += "%";
      i++;
      continue;
    }
    if (c === "\\") {
      const m = /^\\([A-Za-z]+)\*?/.exec(s.slice(i, i + 40));
      if (!m) {
        const n = s[i + 1] ?? "";
        if (n === "(" || n === "[") {
          const end = s.indexOf(n === "(" ? "\\)" : "\\]", i + 2);
          math(s.slice(i + 2, end < 0 ? s.length : end), n === "[");
          i = end < 0 ? s.length : end + 2;
          continue;
        }
        if (n === "\\") {
          out += "\ue001";
          i = option(s, i + 2)[1];
        } else {
          out += n === " " || n === "," || n === ";" ? " " : /[!:]/.test(n) ? "" : n;
          i += 2;
        }
        continue;
      }
      const name = m[1]!;
      let at = i + m[0].length;
      if (name === "begin") {
        const [env, next] = argument(s, at);
        const [body, end] = closing(s, next, env);
        if (new RegExp(`^(?:${DISPLAY})$`).test(env)) {
          const bare = env.replace("*", "");
          if (/^(?:cases|array|[pbvBV]?matrix|aligned|gathered)$/.test(bare))
            math(`\\begin{${bare}}${body}\\end{${bare}}`);
          else if (LINES.test(env))
            math(
              `\\begin{aligned}${bare === "alignat" ? body.slice(argument(body, 0)[1]) : body}\\end{aligned}`,
              true,
            );
          else if (/^(?:gather|multline)$/.test(bare))
            math(`\\begin{gathered}${body}\\end{gathered}`, true);
          else math(body, true);
        } else if (/^(?:tabular[xy]?|longtable)$/.test(env)) {
          let from = option(body, 0)[1];
          if (env === "tabularx") from = argument(body, from)[1];
          const [spec, start] = argument(body, from);
          math(tableTex(spec, body.slice(start)), true);
        } else {
          let k = 0;
          const inner = /^(?:enumerate|itemize|description|listEX|enumEX)$/.test(env)
            ? body
                .slice(option(body, 0)[1])
                .replace(/\\item(?![A-Za-z])\s*(?:\[([^\]]*)\])?/g, (_, label?: string) => {
                  const mark =
                    label ?? (env === "itemize" ? "-" : `${"abcdefghijkl"[k++] ?? "-"})`);
                  return `\\\\ ${mark} `;
                })
            : body;
          // its formulas are held again, its line ends are real ones
          const text = fromLatex(inner).replace(
            /\$[^$]+\$/g,
            (f) => `\ue000${hold.push(f) - 1}\ue000`,
          );
          out += `\ue001${text.replace(/\n/g, "\ue001")}\ue001`;
        }
        i = end;
        continue;
      }
      if (name === "end") {
        i = argument(s, at)[1];
        continue;
      }
      if (name in PLAIN) {
        out += PLAIN[name]!.replace("\n", "\ue001");
        i = /[A-Za-z]/.test(s[at - 1] ?? "") && s[at] === " " ? at + 1 : at;
        continue;
      }
      if (LOOSE.test(name)) {
        // \frac{1}{2} without dollars: the command with its arguments
        let tex = m[0];
        for (;;) {
          const g = s[at] === "[" ? balanced(s, at, "[", "]") : balanced(s, at);
          if (!g) break;
          tex += s.slice(at, g[1]);
          at = g[1];
        }
        math(tex);
        i = at;
        continue;
      }
      if (/^(?:textcolor|color|fontsize|vspace|hspace|label|ref|setcounter)$/.test(name)) {
        const first = argument(s, at);
        i = name === "fontsize" ? argument(s, first[1])[1] : first[1];
        continue;
      }
      // \textbf{…}, \emph{…} and anything unknown: the words inside stay
      i = at;
      continue;
    }
    if (c === "{" || c === "}") {
      i++;
      continue;
    }
    out += c === "~" ? " " : c;
    i++;
  }
  const words = out
    .replace(/``|''/g, (q) => (q === "``" ? "“" : "”"))
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/[ \t]+/g, " ")
    // TeX reads one line end as a space; a new sentence or item on its own line stays one
    .replace(/ ?\n ?(?!\n)(?=([^\n]?))(?<!\n ?\n ?)/g, (_, next: string) =>
      /[\p{Lu}\-–+•\ue000⇒]|^$/u.test(next) ? "\n" : " ",
    )
    .replace(/[ \n]*\ue001[ \n\ue001]*/g, "\n")
    .replace(/ ?\n[ \n]*/g, "\n")
    .replace(/ +([.,;:?!])(?=\s|$)/g, "$1")
    .trim();
  return restore(words, hold);
}
const restore = (s: string, hold: string[]) =>
  s.replace(/\ue000(\d+)\ue000/g, (_, n: string) => hold[Number(n)] ?? "");
