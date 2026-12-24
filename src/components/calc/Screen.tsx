import { useEffect, useRef, type ReactNode } from "react";
import { UNKNOWNS, lineRow, type Act, type State } from "@/lib/calc/machine";
import { int, type Val } from "@/lib/calc/exact";
import { show } from "@/lib/calc/show";
import { RowView } from "./Rows";

const LETTERS = ["a", "b", "c", "d", "e"];
const FIELDS = ["f(x) =", "g(x) =", "Bắt đầu", "Kết thúc", "Bước"];

export function Screen({ s, onAct }: { s: State; onAct: (a: Act) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // what is being typed or chosen stays in sight
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const at = el.querySelector("[data-cursor],[data-at]");
    if (!at) return;
    for (let p = at.parentElement; p; p = p.parentElement) {
      const [a, b] = [at.getBoundingClientRect(), p.getBoundingClientRect()];
      if (p.scrollWidth > p.clientWidth + 1) {
        if (a.right > b.right - 6) p.scrollLeft += a.right - b.right + 16;
        else if (a.left < b.left + 6) p.scrollLeft -= b.left - a.left + 16;
      }
      if (p.scrollHeight > p.clientHeight + 1) {
        if (a.bottom > b.bottom) p.scrollTop += a.bottom - b.bottom + 4;
        else if (a.top < b.top) p.scrollTop -= b.top - a.top + 4;
      }
      if (p === el) break;
    }
  });
  const val = (v: Val, form = s.form) => <RowView row={show(v, form, s.fix)} />;
  const typing = (before?: string) => (
    <div className="calc-typed">
      {before && <b>{before}</b>}
      <RowView row={s.ed.row} ed={s.res ? undefined : s.ed} />
    </div>
  );
  const err = s.res && "err" in s.res ? s.res.err : null;
  const failed = err && (
    <div className="calc-err" role="alert">
      {err}
      <small>AC: xóa · ◀ ▶: sửa lại</small>
    </div>
  );
  const w = s.work;

  const body = (): ReactNode => {
    if (!s.on) return null;
    if (s.menu)
      return (
        <div className="calc-menu">
          <b>{s.menu.title}</b>
          <ol>
            {s.menu.items.map((m, i) => (
              <li key={m.label}>
                <button
                  type="button"
                  tabIndex={-1}
                  data-at={i === s.menu!.at || undefined}
                  onClick={() => onAct(`pick:${i}`)}
                >
                  {i < 9 ? `${i + 1}: ` : ""}
                  {m.label}
                </button>
              </li>
            ))}
          </ol>
        </div>
      );
    if (s.define) return typing(`${s.define}(x) =`);
    if (s.ask) {
      const v = s.ask.letters[s.ask.i]!;
      const start = s.ask.solve && s.ask.i + 1 === s.ask.letters.length;
      return (
        <>
          <div className="calc-typed small">
            <RowView row={s.ask.row} />
          </div>
          {err ? failed : typing(`${v} =`)}
          {!err && !s.ed.row.length && (
            <div className="calc-res">{val(s.vars[v] ?? int(0), "std")}</div>
          )}
          <small className="calc-hint">
            {start ? `Nhập số ${v} bắt đầu dò, rồi bấm =` : `Nhập ${v}, rồi bấm =`}
          </small>
        </>
      );
    }
    if (s.lines) {
      const { all, at, list } = s.lines;
      if (list)
        return (
          <ul className="calc-lines">
            {all.map((l, i) => (
              <li key={i} data-at={i === at || undefined}>
                {l.label && <b>{l.label} =</b>}
                <RowView row={lineRow(l, i === at ? s.form : "std", s.fix)} />
              </li>
            ))}
          </ul>
        );
      const l = all[at]!;
      return (
        <>
          <div className="calc-typed">{l.label && <b>{l.label} =</b>}</div>
          <div className="calc-res">
            <RowView row={lineRow(l, s.form, s.fix)} />
          </div>
          {all.length > 1 && (
            <small className="calc-hint">
              {at + 1}/{all.length}{" "}
              {at + 1 < all.length ? "· bấm = hoặc ▼ xem tiếp" : "· bấm = để về"}
            </small>
          )}
        </>
      );
    }
    if (w.app === "calc") {
      const note = s.res && "note" in s.res ? s.res.note?.split("|") : null;
      return (
        <>
          {typing()}
          {failed}
          {s.res && "val" in s.res && (
            <div className="calc-res">
              {note && <b>{note[0]} =</b>}
              {val(s.res.val)}
            </div>
          )}
          {note && (
            <small className="calc-hint">Vế trái − vế phải = {note[1]!.replace(".", ",")}</small>
          )}
        </>
      );
    }
    if (w.app === "table") {
      if (!w.rows)
        return (
          <>
            {err ? failed : typing(FIELDS[w.field])}
            {w.field >= 2 && !s.ed.row.length && !err && (
              <div className="calc-res">{val(w.range[w.field - 2]!, "std")}</div>
            )}
            {w.field === 1 && <small className="calc-hint">Không cần g(x) thì bấm = luôn</small>}
          </>
        );
      return (
        <div className="calc-cells">
          <table>
            <thead>
              <tr>
                <th />
                <th>x</th>
                <th>f(x)</th>
                {w.rows[0]!.y.length > 1 && <th>g(x)</th>}
              </tr>
            </thead>
            <tbody>
              {w.rows.map((r, i) => (
                <tr key={i} data-at={i === w.at || undefined}>
                  <th>{i + 1}</th>
                  <td>{val(r.x)}</td>
                  {r.y.map((y, k) => (
                    <td key={k}>{y ? val(y) : "Lỗi"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    // coefficients or the values of a sample
    const heads =
      w.app === "stat"
        ? ["x", "Tần số"]
        : w.kind === "sys"
          ? [...UNKNOWNS.slice(0, w.n), "="]
          : LETTERS.slice(0, w.n + 1);
    const top =
      w.app === "eq" && w.kind !== "sys"
        ? heads.map((h, i) => `${h}${["", "x", "x²", "x³", "x⁴"][w.n - i]}`).join("+") +
          (w.kind === "ineq" ? ` ${w.sign} 0` : " = 0")
        : null;
    return (
      <>
        {top && <small className="calc-hint">{top}</small>}
        <div className="calc-cells">
          <table>
            <thead>
              <tr>
                {w.app === "stat" && <th />}
                {heads.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {w.cells.map((r, i) => (
                <tr key={i}>
                  {w.app === "stat" && <th>{i + 1}</th>}
                  {r.map((v, k) => (
                    <td key={k} data-at={(i === w.at[0] && k === w.at[1]) || undefined}>
                      {w.app === "stat" && i + 1 === w.cells.length ? "" : val(v, "std")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {err ? (
          failed
        ) : s.ed.row.length ? (
          typing()
        ) : (
          <small className="calc-hint">Nhập số rồi bấm =. Nhập xong bấm = để tính.</small>
        )}
      </>
    );
  };
  return (
    <div className="calc-screen" ref={box} data-off={!s.on || undefined} aria-live="polite">
      <div className="calc-status">
        <span data-on={s.mod === "shift" || undefined}>S</span>
        <span data-on={s.mod === "alpha" || undefined}>A</span>
        {s.on && (
          <>
            {s.mod === "sto" && <span data-on>STO: chọn chữ</span>}
            {s.mod === "rcl" && <span data-on>RECALL: chọn chữ</span>}
            {s.vars["M"] && s.vars["M"].n !== 0 && <span data-on>M</span>}
            <span data-on className="end">
              {s.deg ? "Độ" : "Radian"}
            </span>
          </>
        )}
      </div>
      {body()}
    </div>
  );
}
