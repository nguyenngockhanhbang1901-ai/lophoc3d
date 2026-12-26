// The blocks of a Word document on the screen, as they will stand in the file.
import katex from "katex";
import "katex/dist/katex.min.css";
import { Fragment } from "react";
import { katexReady } from "@/lib/katex-text";
import type { Block, Inline } from "@/lib/latex/parse";

const align = { left: "text-left", center: "text-center", right: "text-right", both: "" } as const;

interface Props {
  blocks: readonly Block[];
  pictures: ReadonlyMap<string, string>;
  /** words to look at twice, in small letters */
  doubt: ReadonlySet<string>;
}
export function BlockView({ blocks, pictures, doubt }: Props) {
  const words = (s: string) =>
    doubt.size
      ? s.split(/([\p{L}\p{M}]{2,})/u).map((w, i) =>
          i % 2 && doubt.has(w.normalize("NFC").toLocaleLowerCase("vi")) ? (
            <mark key={i} className="rounded bg-amber-200 px-0.5" title="Từ này không có trong PDF">
              {w}
            </mark>
          ) : (
            w
          ),
        )
      : s;
  const inline = (l: readonly Inline[]) =>
    l.map((x, i) => {
      if (x.t === "br") return <br key={i} />;
      if (x.t === "math")
        return (
          <span
            key={i}
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(katexReady(x.tex), {
                throwOnError: false,
                displayMode: x.display,
                strict: false,
              }),
            }}
          />
        );
      if (x.t === "fig") {
        const name = x.fig.kind === "file" ? x.fig.name : "";
        const url = pictures.get(name);
        return url ? (
          <img
            key={i}
            src={url}
            alt={`Hình ${name}`}
            className="inline-block max-h-60 max-w-full"
          />
        ) : (
          <span key={i} className="text-destructive">
            [thiếu hình]
          </span>
        );
      }
      return (
        <span
          key={i}
          style={{
            fontWeight: x.b ? 700 : undefined,
            fontStyle: x.i ? "italic" : undefined,
            textDecoration: x.u ? "underline" : undefined,
            color: x.color ? `#${x.color}` : undefined,
          }}
        >
          {words(x.s)}
        </span>
      );
    });
  const show = (l: readonly Block[]) =>
    l.map((b, i) => {
      switch (b.k) {
        case "p":
          return (
            <p
              key={i}
              className={`${align[b.align]} my-1 ${b.style ? "font-bold" : ""}`}
              style={{ paddingLeft: b.indent ? b.indent * 20 : undefined }}
            >
              {b.mark && <>{inline(b.mark)} </>}
              {inline(b.inl)}
            </p>
          );
        case "table":
          return (
            <div key={i} className="my-2 overflow-x-auto">
              <table className="mx-auto border-collapse">
                <tbody>
                  {b.rows.map((r, j) => (
                    <tr key={j}>
                      {r.map((c, k) =>
                        c.covered ? null : (
                          <td
                            key={k}
                            colSpan={c.span}
                            rowSpan={c.rows}
                            className="px-2 py-0.5"
                            style={{
                              borderTop: c.top ? "1px solid" : undefined,
                              borderBottom: c.bottom ? "1px solid" : undefined,
                              borderLeft: c.left ? "1px solid" : undefined,
                              borderRight: c.right ? "1px solid" : undefined,
                            }}
                          >
                            {show(c.blocks)}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        case "side":
          return (
            <div key={i} className="flex flex-wrap gap-3">
              {b.cells.map((c, j) => (
                <div key={j} className="min-w-0 flex-1">
                  {show(c)}
                </div>
              ))}
            </div>
          );
        case "choices":
          return (
            <div key={i} className={b.tf ? "grid" : "grid grid-cols-2 gap-x-4"}>
              {b.options.map((o, j) => (
                <div key={j} className="flex gap-1.5">
                  <b className={`my-1 ${o.right ? "text-red-600 underline" : ""}`}>
                    {b.tf ? `${"abcd"[j]})` : `${"ABCD"[j]}.`}
                  </b>
                  <div className="min-w-0">{show(o.blocks)}</div>
                </div>
              ))}
            </div>
          );
        case "page":
          return <Fragment key={i} />;
      }
    });
  return <>{show(blocks)}</>;
}
