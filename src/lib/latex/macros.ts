// LaTeX source made ready to read (pure): comments out, the author's own commands written out.

export const isEscaped = (s: string, i: number) => {
  let n = 0;
  while (s[i - 1 - n] === "\\") n++;
  return n % 2 === 1;
};

/** Text between the bracket at `i` and its partner, and where reading goes on; null when unclosed. */
export function balanced(s: string, i: number, open = "{", close = "}"): [string, number] | null {
  if (s[i] !== open) return null;
  let depth = 0;
  let braces = 0;
  for (let k = i; k < s.length; k++) {
    const c = s[k]!;
    if (c === "\\") {
      k++;
      continue;
    }
    if (open !== "{") {
      if (c === "{") braces++;
      else if (c === "}") braces--;
      if (braces > 0) continue;
    }
    if (c === open) depth++;
    else if (c === close && --depth === 0) return [s.slice(i + 1, k), k + 1];
  }
  return null;
}
export const skipSpace = (s: string, i: number) => {
  while (i < s.length && /\s/.test(s[i]!)) i++;
  return i;
};
/** An argument: {…}, or the one command or letter that stands there. */
export function argument(s: string, i: number): [string, number] {
  const at = skipSpace(s, i);
  const group = balanced(s, at);
  if (group) return group;
  if (s[at] === "\\") {
    const m = /^\\([A-Za-z@]+\*?|.)/s.exec(s.slice(at, at + 60));
    if (m) return [m[0], at + m[0].length];
  }
  return s[at] === undefined || s[at] === "}" ? ["", at] : [s[at]!, at + 1];
}
/** [ … ] when there is one. */
export function option(s: string, i: number): [string | null, number] {
  const at = skipSpace(s, i);
  const got = s[at] === "[" ? balanced(s, at, "[", "]") : null;
  return got ?? [null, i];
}

export function withoutComments(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      for (let i = line.indexOf("%"); i >= 0; i = line.indexOf("%", i + 1))
        // the end of the line and the spaces of the next one go with the comment
        if (!isEscaped(line, i)) return line.slice(0, i).trimEnd() + "\ue000";
      return line;
    })
    .join("\n")
    .replace(/^[ \t]*\ue000\n[ \t]*/gm, "")
    .replace(/\ue000\n[ \t]*(?=\S)/g, "")
    .replace(/\ue000/g, "")
    .replace(/\\begin\{comment\}[\s\S]*?\\end\{comment\}/g, "");
}

export interface Macro {
  args: number;
  first: string | null;
  body: string;
}
/** Commands of ex_test and other packages that are only a way to write something KaTeX knows. */
const BUILT_IN: Record<string, Macro> = {
  heva: { args: 1, first: null, body: "\\left\\{\\begin{aligned}#1\\end{aligned}\\right." },
  hoac: { args: 1, first: null, body: "\\left[\\begin{aligned}#1\\end{aligned}\\right." },
  wideparen: { args: 1, first: null, body: "\\overset{\\frown}{#1}" },
  overarc: { args: 1, first: null, body: "\\overset{\\frown}{#1}" },
  dfrac: { args: 2, first: null, body: "\\frac{#1}{#2}" },
};

export function collectMacros(source: string): { text: string; macros: Map<string, Macro> } {
  const macros = new Map(Object.entries(BUILT_IN));
  let out = "";
  let i = 0;
  const start =
    /\\(?:(re)?newcommand|providecommand|DeclareRobustCommand|DeclareMathOperator|def|newenvironment|renewenvironment)(?![A-Za-z])\*?/g;
  for (let m = start.exec(source); m; m = start.exec(source)) {
    if (m.index < i) continue;
    const word = m[0].replace(/^\\|\*$/g, "");
    let at = m.index + m[0].length;
    const drop = () => {
      out += source.slice(i, m!.index);
      i = at;
      start.lastIndex = at;
    };
    if (/environment/.test(word)) {
      at = argument(source, at)[1];
      at = option(source, at)[1];
      at = option(source, at)[1];
      at = argument(source, at)[1];
      at = argument(source, at)[1];
      drop();
      continue;
    }
    let name: string;
    [name, at] = argument(source, at);
    name = name.trim().replace(/^\\/, "");
    if (!/^[A-Za-z@]+$/.test(name)) continue;
    let args = 0;
    let first: string | null = null;
    if (word === "def") {
      const p = /^(?:#\d)*/.exec(source.slice(at).trimStart())![0];
      at = skipSpace(source, at) + p.length;
      args = p.length / 2;
      // \def\a#1.#2{…}: patterns between arguments are not read
      if (source[skipSpace(source, at)] !== "{") continue;
    } else if (word !== "DeclareMathOperator") {
      let n: string | null;
      [n, at] = option(source, at);
      args = Number(n) || 0;
      [first, at] = option(source, at);
    }
    let body: string;
    [body, at] = argument(source, at);
    if (word === "DeclareMathOperator") body = `\\operatorname{${body}}`;
    // a command written with itself would never end
    if (!new RegExp(`\\\\${name}(?![A-Za-z@])`).test(body)) macros.set(name, { args, first, body });
    drop();
  }
  return { text: out + source.slice(i), macros };
}

const MAX = 4_000_000;
export function expand(source: string, macros: Map<string, Macro>): string {
  let s = source;
  for (let pass = 0; pass < 12; pass++) {
    let out = "";
    let i = 0;
    let changed = false;
    const re = /\\([A-Za-z@]+)/g;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const macro = macros.get(m[1]!);
      if (!macro || isEscaped(s, m.index)) continue;
      let at = m.index + m[0].length;
      const args: string[] = [];
      if (macro.first !== null) {
        const [o, next] = option(s, at);
        args.push(o ?? macro.first);
        at = next;
      }
      while (args.length < macro.args) {
        const [a, next] = argument(s, at);
        args.push(a);
        at = next;
      }
      let body = macro.body.replace(/#(\d)/g, (_, n: string) => args[Number(n) - 1] ?? "");
      if (/\\[A-Za-z@]+$/.test(body) && /[A-Za-z]/.test(s[at] ?? "")) body += " ";
      out += s.slice(i, m.index) + body;
      i = re.lastIndex = at;
      changed = true;
      if (out.length > MAX) throw new Error("Các lệnh tự định nghĩa gọi lẫn nhau quá nhiều");
    }
    s = out + s.slice(i);
    if (!changed) break;
  }
  return s;
}
