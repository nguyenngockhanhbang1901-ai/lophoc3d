// A typed row on the calculator's screen, written the way it is in a book, or on one line.
import { createContext, useContext, type ReactNode } from "react";
import type { Ed, Node, Row } from "@/lib/calc/expr";

/** what SETUP says about writing: a comma in 0,5; everything on one line */
export const Look = createContext({ comma: false, line: false });

function Sign({ v }: { v: string }) {
  const { comma } = useContext(Look);
  if (v === "C'" || v === "P") return <i className="op">{v[0]}</i>;
  if (v === "E")
    return (
      <span>
        ×<small>10^</small>
      </span>
    );
  // u: unit letter, v: conversion, k: constant, w: atomic weight, s: of the sample, b: base
  const named = /^([uvkwsb]):(.+)$/.exec(v);
  if (named)
    return (
      <span className={named[1] === "v" || named[1] === "w" ? "tag" : "name"}>{named[2]}</span>
    );
  if (["and", "or", "xor", "xnor", "÷R", "•"].includes(v))
    return <span className="op wide">{v}</span>;
  const op = /^[+\-×÷=≠<>≥≤]$/.test(v);
  const letter = /^([A-FMxyz]|i)$/.test(v);
  const SIGNS: Record<string, string> = {
    neg: "−",
    "-": "−",
    ".": comma ? "," : ".",
    ",": comma ? ";" : ",",
    "°ʹ": "°",
    " ": " ",
  };
  return <span className={op ? "op" : letter ? "var" : undefined}>{SIGNS[v] ?? v}</span>;
}
function One({ n, path, cur }: { n: Node; path: string; cur: string | null }) {
  const { line } = useContext(Look);
  if (n.k === "c") return <Sign v={n.v} />;
  const s = (i: number) => <Rows row={n.s[i]!} path={`${path}.${i}`} cur={cur} slot />;
  const lone = (i: number) => n.s[i]!.length === 1;
  const wrapped = (i: number) => (lone(i) ? s(i) : <>({s(i)})</>);
  const big = (sign: string) => (
    <span className="big">
      <span className="sign">
        <span>{s(2)}</span>
        <b>{sign}</b>
        <span>
          {sign !== "∫" && "x="}
          {s(1)}
        </span>
      </span>
      {sign === "∫" ? s(0) : <>({s(0)})</>}
      {sign === "∫" && <span>dx</span>}
    </span>
  );
  if (line) {
    const three = (word: string) => (
      <>
        {word}({s(0)}
        <Sign v="," />
        {s(1)}
        {n.s.length > 2 && (
          <>
            <Sign v="," />
            {s(2)}
          </>
        )}
        )
      </>
    );
    switch (n.k) {
      case "frac":
        return (
          <>
            {s(0)}⌟{s(1)}
          </>
        );
      case "mixed":
        return (
          <>
            {s(0)}⌟{s(1)}⌟{s(2)}
          </>
        );
      case "sqrt":
        return <>√({s(0)})</>;
      case "root":
        return (
          <>
            {s(0)}ˣ√({s(1)})
          </>
        );
      case "pow":
        return <>^({s(0)})</>;
      case "abs":
        return <>Abs({s(0)})</>;
      case "logb":
        return three("log");
      case "int":
        return three("∫");
      case "diff":
        return three("d/dx");
      case "sum":
        return three("Σ");
      case "prod":
        return three("Π");
      default:
        return <>({s(0)})</>;
    }
  }
  switch (n.k) {
    case "frac":
      return (
        <span className="frac">
          {s(0)}
          <hr />
          {s(1)}
        </span>
      );
    case "mixed":
      return (
        <span className="big">
          {s(0)}
          <span className="frac">
            {s(1)}
            <hr />
            {s(2)}
          </span>
        </span>
      );
    case "rec":
      return <span className="again">{s(0)}</span>;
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
        <span className="big">
          log<sub>{s(0)}</sub>({s(1)})
        </span>
      );
    case "int":
      return big("∫");
    case "sum":
      return big("Σ");
    case "prod":
      return big("Π");
    default:
      return (
        <span className="big">
          <span className="frac">
            <span>d</span>
            <hr />
            <span>dx</span>
          </span>
          {wrapped(0)}
          <span className="at">x={s(1)}</span>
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
