// A typed row on the calculator's screen, written the way it is in a book.
import type { ReactNode } from "react";
import type { Ed, Node, Row } from "@/lib/calc/expr";

const SIGNS: Record<string, string> = {
  neg: "−",
  "-": "−",
  ".": ",",
  ",": ";",
  E: "×10^",
};
function One({ n, path, cur }: { n: Node; path: string; cur: string | null }) {
  if (n.k === "c") {
    if (n.v === "C'") return <i className="op">C</i>;
    if (n.v === "P") return <i className="op">P</i>;
    if (n.v === "E")
      return (
        <span>
          ×<small>10^</small>
        </span>
      );
    const op = ["+", "-", "×", "÷", "="].includes(n.v);
    const letter = /^[A-Fxyz]$|^M$/.test(n.v);
    return <span className={op ? "op" : letter ? "var" : undefined}>{SIGNS[n.v] ?? n.v}</span>;
  }
  const s = (i: number) => <Rows row={n.s[i]!} path={`${path}.${i}`} cur={cur} slot />;
  switch (n.k) {
    case "frac":
      return (
        <span className="frac">
          {s(0)}
          <hr />
          {s(1)}
        </span>
      );
    case "sqrt":
      return <Root>{s(0)}</Root>;
    case "root":
      return <Root index={s(0)}>{s(1)}</Root>;
    case "pow":
      return <sup>{s(0)}</sup>;
    case "abs":
      return <span className="abs">{s(0)}</span>;
    case "logb":
      return (
        <span>
          log<sub>{s(0)}</sub>({s(1)})
        </span>
      );
    case "int":
      return (
        <span className="big">
          <span className="sign">
            <span>{s(2)}</span>
            <b>∫</b>
            <span>{s(1)}</span>
          </span>
          {s(0)}
          <span>dx</span>
        </span>
      );
    case "sum":
      return (
        <span className="big">
          <span className="sign">
            <span>{s(2)}</span>
            <b>Σ</b>
            <span>x={s(1)}</span>
          </span>
          ({s(0)})
        </span>
      );
    case "diff":
      return (
        <span className="big">
          <span className="frac">
            <span>d</span>
            <hr />
            <span>dx</span>
          </span>
          ({s(0)})<span className="at">x={s(1)}</span>
        </span>
      );
  }
}
function Root({ children, index }: { children: ReactNode; index?: ReactNode }) {
  return (
    <span className="root">
      {index && <span className="index">{index}</span>}
      <svg viewBox="0 0 10 20" preserveAspectRatio="none" aria-hidden>
        <path d="M0 12 L2.6 10.4 L5.6 19 L10 0.8" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="under">{children}</span>
    </span>
  );
}
function Rows({
  row,
  path,
  cur,
  slot,
}: {
  row: Row;
  path: string;
  /** "path:pos" of the cursor */
  cur: string | null;
  slot?: boolean;
}) {
  const bar = <span key="cursor" className="cursor" data-cursor />;
  return (
    <span className="row" data-empty={(slot && !row.length) || undefined}>
      {row.map((n, i) => [
        cur === `${path}:${i}` && bar,
        <One key={i} n={n} path={`${path}.${i}`} cur={cur} />,
      ])}
      {cur === `${path}:${row.length}` && bar}
    </span>
  );
}
/** With `ed` the cursor shows where the next key goes. */
export function RowView({ row, ed }: { row: Row; ed?: Ed | undefined }) {
  const cur = ed ? `${ed.path.map(([i, s]) => `.${i}.${s}`).join("")}:${ed.pos}` : null;
  return <Rows row={row} path="" cur={cur} />;
}
