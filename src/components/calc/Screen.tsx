import { useEffect, useRef, type ReactNode } from "react";
import { baseText } from "@/lib/calc/basen";
import { DISTS } from "@/lib/calc/dist";
import { int, type Val } from "@/lib/calc/exact";
import {
  COLS,
  UNKNOWNS,
  cellName,
  fmtOf,
  lineRow,
  pageOf,
  sheetValue,
  statCols,
  tally,
  type Act,
  type State,
} from "@/lib/calc/machine";
import { english } from "@/lib/calc/english";
import { VARS } from "@/lib/calc/expr";
import { decimal, show, type Form } from "@/lib/calc/show";
import { CirclePicture, NumberLine } from "./Pictures";
import { Look, RowView } from "./Rows";

const LETTERS = ["a", "b", "c", "d", "e"];
const FIELDS = ["f(x) =", "g(x) =", "Bắt đầu", "Kết thúc", "Bước"];
/** small pictures of the first menu, by what the item opens */
const ICONS: Record<string, string> = {
  calc: "×÷",
  cx: "i∠",
  base: "10₂",
  mat: "[▦]",
  vec: "↗",
  stat: "▂▅▃",
  dist: "◠",
  table: "▤",
  eq: "xy=0",
  ineq: "xy>0",
  verify: "✓",
  ratio: "□:□",
  sheet: "▦",
  box: "⚂",
};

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
  const fmt = fmtOf(s);
  const w = s.work;
  const base = w.app === "calc" && w.mode === "base" ? w.base : null;
  const val = (v: Val, form: Form = s.form): ReactNode => {
    if (base)
      return (
        <span className="digits">
          {baseText(v.n, base)
            .match(/.{1,16}/g)!
            .map((t, i) => (
              <span key={i}>{t}</span>
            ))}
        </span>
      );
    if (v.m)
      return (
        <span className="calc-matrix">
          <table>
            <tbody>
              {v.m.map((r, i) => (
                <tr key={i}>
                  {r.map((q, k) => (
                    <td key={k}>
                      <RowView row={show(q, form, fmt)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </span>
      );
    return <RowView row={show(v, form, fmt)} />;
  };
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
  const hint = (t: ReactNode) => <small className="calc-hint">{t}</small>;
  const EXE = s.model === "880" ? "EXE" : "=";

  /** numbers in boxes; `at` is where the next one goes */
  const cells = (
    heads: ReactNode[] | null,
    rows: ReactNode[][],
    at: [number, number] | null,
    names?: (i: number) => ReactNode,
  ) => (
    <div className="calc-cells">
      <table>
        {heads && (
          <thead>
            <tr>
              {names && <th />}
              {heads.map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {names && <th>{names(i)}</th>}
              {r.map((v, k) => (
                <td key={k} data-at={(at && i === at[0] && k === at[1]) || undefined}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const body = (): ReactNode => {
    if (!s.on) return null;
    if (s.menu) {
      const m = s.menu;
      const [page, from, to] = pageOf(m);
      const numbered = m.pages.length > 0;
      const say = (t: string) => (s.set.en ? english(t, s.model) : t);
      const sign = (i: number) => (i < 10 ? i : "ABC"[i - 10]);
      if (m.apps)
        return (
          <div className="calc-apps" style={{ gridTemplateColumns: `repeat(${m.wide}, 1fr)` }}>
            {m.items.map((q, i) => (
              <button
                key={q.act}
                type="button"
                tabIndex={-1}
                data-at={i === m.at || undefined}
                onClick={() => onAct(`pick:${i}`)}
              >
                <b>{ICONS[q.act.slice(4)]}</b>
                {numbered && <i>{sign(i + 1)}</i>}
                <span>{say(q.label)}</span>
              </button>
            ))}
          </div>
        );
      return (
        <div
          className="calc-menu"
          // six lines on one page: all of them in sight, as there is nothing to scroll
          data-tight={(numbered && (to - from) / m.wide > 5) || undefined}
        >
          <b>
            {say(m.title)}
            {m.pages.length > 1 && (
              <small>
                {" "}
                ▲▼ {page + 1}/{m.pages.length}
              </small>
            )}
          </b>
          <ol style={m.wide > 1 ? { gridTemplateColumns: `repeat(${m.wide}, auto)` } : undefined}>
            {m.items.slice(from, to).map((q, i) => (
              <li key={q.label}>
                <button
                  type="button"
                  tabIndex={-1}
                  data-at={(!numbered && i === m.at) || undefined}
                  onClick={() => onAct(`pick:${from + i}`)}
                >
                  {numbered && !/^(Fix|Sci):/.test(m.title) ? `${sign(i + m.first)}: ` : ""}
                  {/^[xy]\u0304$/.test(q.label) ? (
                    <span style={{ textDecoration: "overline" }}>{q.label[0]}</span>
                  ) : (
                    say(q.label)
                  )}
                </button>
              </li>
            ))}
          </ol>
        </div>
      );
    }
    if (s.mod === "rcl")
      return (
        <div className="calc-vars">
          {VARS.map((v) => (
            <span key={v}>
              <b>{v}=</b>
              <RowView row={show(s.vars[v] ?? int(0), "dec", { ...fmt, sep: false })} />
            </span>
          ))}
        </div>
      );
    if (s.define) return typing(`${s.define}(x) =`);
    if (s.ask) {
      const v = s.ask.letters[s.ask.i]!;
      const start = s.ask.kind === "solve" && s.ask.i + 1 === s.ask.letters.length;
      return (
        <>
          <div className="calc-typed small">
            <RowView row={s.ask.row} />
          </div>
          {err ? failed : typing(`${v} =`)}
          {!err && !s.ed.row.length && (
            <div className="calc-res">{val(s.vars[v] ?? int(0), "std")}</div>
          )}
          {hint(start ? `Nhập số ${v} bắt đầu dò, rồi bấm ${EXE}` : `Nhập ${v}, rồi bấm ${EXE}`)}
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
                <RowView row={lineRow(l, i === at ? s.form : "std", fmt)} />
              </li>
            ))}
          </ul>
        );
      const l = all[at]!;
      return (
        <>
          <div className="calc-typed">{l.label && <b>{l.label} =</b>}</div>
          <div className="calc-res">
            <RowView row={lineRow(l, s.form, fmt)} />
          </div>
          {all.length > 1 &&
            hint(
              `${at + 1}/${all.length} ${at + 1 < all.length ? `· ${EXE} hoặc ▼: xem tiếp` : `· ${EXE}: về`}`,
            )}
        </>
      );
    }
    switch (w.app) {
      case "calc": {
        const res = s.res && "val" in s.res ? s.res : null;
        const note = res?.note?.split("|");
        const pair = res?.val.pair;
        return (
          <>
            {typing()}
            {failed}
            {res && (
              <div className="calc-res">
                {note && <b>{note[0]} =</b>}
                {pair
                  ? pair.map(([k, v]) => (
                      <span key={k} className="calc-pair">
                        {k && <b>{k} =</b>}
                        {val(v)}
                      </span>
                    ))
                  : val(res.val)}
              </div>
            )}
            {note && (
              <div className="calc-res small">
                <b>L−R =</b>
                <RowView row={decimal(Number(note[1]), fmt)} />
              </div>
            )}
            {res?.more !== undefined && hint(`Bấm ${EXE} để tính biểu thức sau dấu :`)}
            {!s.ed.row.length &&
              !s.res &&
              w.mode === "stat" &&
              hint("Bấm OPTN hoặc CATALOG để chọn Σx, x̄, a, b…")}
            {!s.ed.row.length &&
              !s.res &&
              w.mode === "solver" &&
              hint("Nhập phương trình, ví dụ x² − 2 = 0")}
          </>
        );
      }
      case "table":
        if (!w.rows) {
          if (w.field < 0)
            return hint(
              <>
                FUNCTION: đặt f(x), g(x)
                <br />
                TOOLS: đặt khoảng giá trị x
              </>,
            );
          return (
            <>
              {err ? failed : typing(FIELDS[w.field])}
              {w.field >= 2 && !s.ed.row.length && !err && (
                <div className="calc-res">{val(w.range[w.field - 2]!, "std")}</div>
              )}
              {w.field === 1 && hint(`Không cần g(x) thì bấm ${EXE} luôn`)}
            </>
          );
        }
        return (
          <>
            {err && failed}
            {cells(
              [
                "x",
                ...(w.rows[0]!.y.length > 1 ? ["f(x)", "g(x)"] : [s.set.only ? "g(x)" : "f(x)"]),
              ],
              w.rows.map((r) => [
                val(r.x, "std"),
                ...r.y.map((y) => (y ? val(y, "std") : "ERROR")),
              ]),
              [w.at, 0],
              (i) => i + 1,
            )}
          </>
        );
      case "stat": {
        const cols = statCols(s);
        return (
          <>
            {cells(
              cols.map((k) => ["x", "y", "Tần số"][k]),
              s.stat.cells.map((r, i) =>
                cols.map((k) => (i + 1 === s.stat.cells.length ? "" : val(r[k]!, "std"))),
              ),
              [w.at[0], cols.indexOf(w.at[1])],
              (i) => i + 1,
            )}
            {err
              ? failed
              : s.ed.row.length
                ? typing()
                : hint(`Nhập số rồi bấm ${EXE}. Nhập xong bấm ${EXE} lần nữa.`)}
          </>
        );
      }
      case "eq": {
        const heads =
          w.kind === "sys" ? [...UNKNOWNS.slice(0, w.n), "="] : LETTERS.slice(0, w.n + 1);
        const top =
          w.kind === "sys"
            ? null
            : heads.map((h, i) => `${h}${["", "x", "x²", "x³", "x⁴"][w.n - i]}`).join("+") +
              (w.kind === "ineq" ? ` ${w.sign} 0` : " = 0");
        return (
          <>
            {top && hint(top)}
            {cells(
              heads,
              w.cells.map((r) => r.map((v) => val(v, "std"))),
              w.at,
            )}
            {err
              ? failed
              : s.ed.row.length
                ? typing()
                : hint(`Nhập số rồi bấm ${EXE}. Nhập xong bấm ${EXE} để giải.`)}
          </>
        );
      }
      case "grid":
        return (
          <>
            {hint(`${w.name} (${w.cells.length}×${w.cells[0]!.length})`)}
            {cells(
              null,
              w.cells.map((r) => r.map((v) => val(v, "std"))),
              w.at,
            )}
            {err
              ? failed
              : s.ed.row.length
                ? typing()
                : hint(`Nhập xong bấm ${s.model === "880" ? "EXE" : "AC"} để tính.`)}
          </>
        );
      case "form":
        return (
          <>
            {hint(w.title)}
            {cells(
              null,
              w.cells.map((v) => [val(v, "std")]),
              [w.at, 0],
              (i) => w.labels[i],
            )}
            {err ? failed : s.ed.row.length ? typing() : null}
          </>
        );
      case "dlist":
        return (
          <>
            {hint(DISTS[w.dist]!.name)}
            {cells(
              ["x", "P"],
              w.xs.map((x, i) => [
                !w.ps && i + 1 === w.xs.length ? "" : val(x, "std"),
                w.ps ? (w.ps[i] ? val(w.ps[i]!, "dec") : "ERROR") : "",
              ]),
              [w.at, 0],
              (i) => i + 1,
            )}
            {err ? failed : s.ed.row.length ? typing() : null}
          </>
        );
      case "sheet": {
        const name = cellName(w.at);
        const own = w.cells[name];
        const shownCell = (at: string) => {
          const v = sheetValue(s, at);
          return v === null ? "" : typeof v === "string" ? "ERROR" : val(v, "dec");
        };
        return (
          <>
            {cells(
              [...COLS],
              Array.from({ length: 45 }, (_, r) =>
                [...COLS].map((_c, k) => shownCell(cellName([r, k]))),
              ),
              w.at,
              (i) => i + 1,
            )}
            {err ? (
              failed
            ) : w.fill ? (
              typing(w.fill.what ? "Vùng:" : w.fill.kind === "f" ? "Công thức:" : "Giá trị:")
            ) : s.ed.row.length ? (
              typing(`${name}:`)
            ) : w.grab ? (
              hint(`Chọn ô rồi bấm OK: ${name}`)
            ) : w.clip ? (
              hint(`Chọn ô cần dán ${w.clip.from} rồi bấm OK: ${name}. AC: thôi`)
            ) : (
              <div className="calc-typed small">
                <b>{name}:</b>
                {own && !s.set.val && <RowView row={own} />}
                {own && s.set.val && shownCell(name)}
              </div>
            )}
          </>
        );
      }
      case "box":
        if (w.kind === "line") return <NumberLine sets={w.sets} />;
        if (w.kind === "circle")
          return <CirclePicture type={w.type} a={w.a} b={w.b} unit={s.set.unit} />;
        return w.freq
          ? cells(
              [
                w.kind === "dice" ? (w.n > 1 ? "Tổng" : "Mặt") : "Số mặt ngửa",
                "Số lần",
                "Tần số tương đối",
              ],
              tally(w).map(([k, n]) => [
                k,
                n,
                <RowView key="r" row={decimal(n / w.out.length, fmt)} />,
              ]),
              [w.at, 0],
            )
          : cells(
              [
                ...Array.from({ length: w.n }, (_, i) => "ABC"[i]),
                ...(w.n > 1 ? [w.kind === "dice" ? "Tổng" : "Ngửa"] : []),
              ],
              w.out.map((r) => [
                ...r.map((v) => (w.kind === "dice" ? v : v ? "Ngửa" : "Sấp")),
                ...(w.n > 1 ? [r.reduce((a, b) => a + b, 0)] : []),
              ]),
              [w.at, 0],
              (i) => i + 1,
            );
    }
  };
  const flag = (t: string, now: boolean) => (now ? <span data-on>{t}</span> : null);
  return (
    <Look.Provider value={{ comma: s.set.comma, line: s.set.io > 1 }}>
      <div className="calc-screen" ref={box} data-off={!s.on || undefined} aria-live="polite">
        <div className="calc-status">
          {s.on && (
            <>
              {flag("S", s.mod === "shift")}
              {flag("A", s.mod === "alpha")}
              {flag("STO", s.mod === "sto")}
              {flag("RECALL", s.mod === "rcl")}
              {flag("INS", s.ins)}
              {flag("M", !!s.vars["M"]?.n)}
              {flag({ d: "D", r: "R", g: "G" }[s.set.unit], true)}
              {flag("FIX", s.set.num.k === "fix")}
              {flag("SCI", s.set.num.k === "sci")}
              {flag("✓?", s.verify)}
              {flag("i", w.app === "calc" && w.mode === "cx")}
              {base && (
                <span data-on>{{ 10: "[Dec]", 16: "[Hex]", 2: "[Bin]", 8: "[Oct]" }[base]}</span>
              )}
              {w.app === "calc" && ["mat", "vec", "verify", "stat"].includes(w.mode) && (
                <span data-on className="end">
                  {
                    { mat: "Ma trận", vec: "Vectơ", verify: "Kiểm tra", stat: "Thống kê" }[
                      w.mode as "mat"
                    ]
                  }
                </span>
              )}
            </>
          )}
        </div>
        {body()}
      </div>
    </Look.Provider>
  );
}
