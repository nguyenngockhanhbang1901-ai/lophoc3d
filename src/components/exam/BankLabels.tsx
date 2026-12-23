// "Gắn nhãn hàng loạt": every question of the teacher, Word exams included, once each (copies of
// the same question are one row), to give many of them a lesson and a level in a few taps.
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Sparkles, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  copyQuestionsToBank,
  getQuestionCatalog,
  setQuestionLabels,
} from "@/lib/exam/insights.functions";
import type { CatalogRow } from "@/lib/exam/insights.server";
import {
  KIND_LABEL,
  LEVEL_LABEL,
  type QuestionKind,
  type QuestionLevel,
} from "@/lib/exam/questions";
import { nameKey } from "@/lib/exam/accounts";
import { ExamMath } from "./ExamMath";
import { share } from "./ScoreBars";

const LEVELS = Object.keys(LEVEL_LABEL) as QuestionLevel[];
const PAGE = 30;
type Show = "all" | "no_lesson" | "level" | "copies" | "no_solution";
const SHOW: Record<Show, string> = {
  all: "Tất cả",
  no_lesson: "Chưa xếp bài",
  level: "Mức độ nên xem lại",
  copies: "Có bản trùng",
  no_solution: "Chưa có lời giải",
};
const matches: Record<Show, (r: CatalogRow) => boolean> = {
  all: () => true,
  no_lesson: (r) => !r.lesson,
  level: (r) => r.mixedLevel || (r.suggested !== null && r.suggested !== r.level),
  copies: (r) => r.ids.length > 1,
  no_solution: (r) => !r.explained,
};

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

export function BankLabels({
  banks,
  initialSearch = "",
  onChanged,
}: {
  banks: { id: string; label: string }[];
  initialSearch?: string;
  /** labels or copies were saved: the bank's own list is out of date */
  onChanged: () => void;
}) {
  const load = useServerFn(getQuestionCatalog);
  const label = useServerFn(setQuestionLabels);
  const copy = useServerFn(copyQuestionsToBank);
  const [rows, setRows] = useState<CatalogRow[] | null>(null);
  const [lessons, setLessons] = useState<string[]>([]);
  const [show, setShow] = useState<Show>(initialSearch ? "all" : "no_lesson");
  const [kind, setKind] = useState<"all" | QuestionKind>("all");
  const [source, setSource] = useState("");
  const [search, setSearch] = useState(initialSearch);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [undo, setUndo] = useState<{ ids: string[]; lesson?: string; level?: QuestionLevel }[]>([]);
  const top = useRef<HTMLDivElement>(null);

  const reload = async () => {
    const r = await load();
    setRows(r.rows);
    setLessons(r.lessons);
  };
  useEffect(() => {
    reload().catch((e) => setError(message(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sources = useMemo(
    () =>
      [...new Set((rows ?? []).flatMap((r) => r.sources))].sort((a, b) => a.localeCompare(b, "vi")),
    [rows],
  );
  const found = useMemo(() => {
    const words = nameKey(search);
    return (rows ?? []).filter(
      (r) =>
        matches[show](r) &&
        (kind === "all" || r.kind === kind) &&
        (!source || r.sources.includes(source)) &&
        (!words || nameKey(`${r.stem} ${r.lesson}`).includes(words)),
    );
  }, [rows, show, kind, source, search]);
  useEffect(() => {
    setLimit(PAGE);
    setPicked(new Set());
  }, [show, kind, source, search]);

  if (!rows)
    return error ? (
      <p className="error-note">{error}</p>
    ) : (
      <p className="text-sm text-muted-foreground">Đang đọc toàn bộ câu hỏi và kết quả thi…</p>
    );

  const chosen = found.filter((r) => picked.has(r.key));

  /** Save labels of some rows; what they had is kept for "Hoàn tác". */
  async function save(
    changes: { row: CatalogRow; lesson?: string; level?: QuestionLevel }[],
    what: string,
  ) {
    if (!changes.length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const groups = new Map<string, { ids: string[]; lesson?: string; level?: QuestionLevel }>();
      for (const c of changes) {
        const k = `${c.lesson ?? ""}|${c.level ?? ""}`;
        const g = groups.get(k) ?? {
          ids: [],
          ...(c.lesson !== undefined ? { lesson: c.lesson } : {}),
          ...(c.level ? { level: c.level } : {}),
        };
        g.ids.push(...c.row.ids);
        groups.set(k, g);
      }
      for (const g of groups.values()) await label({ data: g });
      setUndo(
        changes.map((c) => ({
          ids: c.row.ids,
          ...(c.lesson !== undefined ? { lesson: c.row.lesson } : {}),
          // copies with different levels cannot be put back one by one
          ...(c.level && !c.row.mixedLevel ? { level: c.row.level } : {}),
        })),
      );
      const by = new Map(changes.map((c) => [c.row.key, c]));
      setRows(
        (list) =>
          list?.map((r) => {
            const c = by.get(r.key);
            return c
              ? {
                  ...r,
                  ...(c.lesson !== undefined ? { lesson: c.lesson } : {}),
                  ...(c.level ? { level: c.level, mixedLevel: false } : {}),
                }
              : r;
          }) ?? null,
      );
      setPicked(new Set());
      setNotice(what);
      onChanged();
    } catch (e) {
      setError(message(e));
      await reload().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  const guessed = found.filter((r) => !r.lesson && r.guess);
  const relevel = found.filter((r) => r.suggested && r.suggested !== r.level);
  const count = (s: Show) => rows.filter(matches[s]).length;
  const shown = found.slice(0, limit);
  const all = shown.length > 0 && shown.every((r) => picked.has(r.key));

  return (
    <div className="grid gap-3" ref={top}>
      <p className="text-sm text-muted-foreground">
        {rows.length} câu khác nhau, gồm cả câu trong các đề Word. Câu nằm ở nhiều đề chỉ hiện một
        dòng; gắn nhãn một lần là áp dụng cho mọi bản. Nhãn này dùng cho trang Thống kê.
      </p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc câu hỏi">
        {(Object.keys(SHOW) as Show[]).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={show === s}
            onClick={() => setShow(s)}
            className={`rounded-full border px-3 py-1 text-sm ${show === s ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
          >
            {SHOW[s]} ({count(s)})
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Tìm trong câu hỏi"
          className="w-full sm:w-64"
          placeholder="Tìm trong đề câu, tên bài…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Dạng câu"
          className="entry-select !w-auto"
          value={kind}
          onChange={(e) => setKind(e.target.value as "all" | QuestionKind)}
        >
          <option value="all">Mọi dạng câu</option>
          {(Object.keys(KIND_LABEL) as QuestionKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <select
          aria-label="Nguồn câu hỏi"
          className="entry-select !w-auto max-w-64"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        >
          <option value="">Mọi đề và dạng toán</option>
          {sources.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      {(guessed.length > 0 || (show === "level" && relevel.length > 0)) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
          <Sparkles size={16} className="text-blue-600" aria-hidden />
          <span className="mr-auto">Gợi ý sẵn cho các câu đang lọc, thầy cô xem rồi áp dụng:</span>
          {guessed.length > 0 && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() =>
                save(
                  guessed.map((row) => ({ row, lesson: row.guess! })),
                  `Đã xếp bài cho ${guessed.length} câu theo gợi ý.`,
                )
              }
            >
              Xếp bài {guessed.length} câu
            </Button>
          )}
          {relevel.length > 0 && show === "level" && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                save(
                  relevel.map((row) => ({ row, level: row.suggested! })),
                  `Đã đổi mức độ ${relevel.length} câu theo kết quả thi.`,
                )
              }
            >
              Đổi mức độ {relevel.length} câu
            </Button>
          )}
        </div>
      )}
      {show === "level" && (
        <p className="text-xs text-muted-foreground">
          Mức gợi ý tính từ kết quả thi thật của ít nhất 15 em: từ 80% là nhận biết, 55–80% thông
          hiểu, 30–55% vận dụng, dưới 30% vận dụng cao. Đây chỉ là gợi ý; ma trận lấy câu theo mức
          độ sẽ dùng mức mới.
        </p>
      )}
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p
          className="flex flex-wrap items-center gap-2 rounded-md border border-green-300 bg-green-50 p-2 text-sm text-green-900"
          role="status"
        >
          {notice}
          {undo.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  // rows that had the same labels go back together
                  const groups = new Map<string, (typeof undo)[number]>();
                  for (const u of undo) {
                    if (u.lesson === undefined && !u.level) continue;
                    const k = `${u.lesson ?? "-"}|${u.level ?? "-"}`;
                    const g = groups.get(k) ?? { ...u, ids: [] };
                    g.ids = [...g.ids, ...u.ids];
                    groups.set(k, g);
                  }
                  for (const g of groups.values()) await label({ data: g });
                  setUndo([]);
                  await reload();
                  setNotice("Đã hoàn tác.");
                  onChanged();
                } catch (e) {
                  setError(message(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Undo2 />
              Hoàn tác
            </Button>
          )}
        </p>
      )}
      <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-white p-2 text-sm shadow-sm">
        <label className="flex items-center gap-2 px-1">
          <input
            type="checkbox"
            checked={all}
            onChange={() => setPicked(all ? new Set() : new Set(shown.map((r) => r.key)))}
          />
          {chosen.length ? `Đã chọn ${chosen.length} câu` : `Chọn cả ${shown.length} câu đang hiện`}
        </label>
        {chosen.length > 0 && (
          <>
            <select
              aria-label="Xếp vào bài"
              className="entry-select !w-auto max-w-64"
              value=""
              disabled={busy}
              onChange={(e) => {
                const lesson = e.target.value;
                void save(
                  chosen.map((row) => ({ row, lesson })),
                  `Đã xếp ${chosen.length} câu vào “${lesson}”.`,
                );
              }}
            >
              <option value="">Xếp vào bài…</option>
              {lessons.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              aria-label="Đặt mức độ"
              className="entry-select !w-auto"
              value=""
              disabled={busy}
              onChange={(e) => {
                const level = e.target.value as QuestionLevel;
                void save(
                  chosen.map((row) => ({ row, level })),
                  `Đã đặt ${chosen.length} câu mức ${LEVEL_LABEL[level].toLowerCase()}.`,
                );
              }}
            >
              <option value="">Đặt mức độ…</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABEL[l]}
                </option>
              ))}
            </select>
            {banks.length > 0 && (
              <select
                aria-label="Chép vào ngân hàng"
                className="entry-select !w-auto max-w-64"
                value=""
                disabled={busy}
                onChange={async (e) => {
                  const bank = banks.find((b) => b.id === e.target.value);
                  if (!bank) return;
                  setBusy(true);
                  setError("");
                  setNotice("");
                  try {
                    const r = await copy({
                      data: { ids: chosen.map((c) => c.ids[0]!), bankId: bank.id },
                    });
                    setUndo([]);
                    setNotice(
                      `Đã chép ${r.copied} câu vào “${bank.label}”${r.skipped ? `, bỏ qua ${r.skipped} câu đã có sẵn ở đó` : ""}.`,
                    );
                    setPicked(new Set());
                    await reload();
                    onChanged();
                  } catch (err) {
                    setError(message(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <option value="">Chép vào ngân hàng…</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            )}
          </>
        )}
      </div>
      {!found.length ? (
        <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
          {show === "no_lesson" && !search && !source
            ? "Mọi câu đã được xếp bài."
            : "Không có câu nào khớp bộ lọc."}
        </p>
      ) : (
        <ul className="grid gap-2">
          {shown.map((r) => (
            <li
              key={r.key}
              className={`flex gap-3 rounded-lg border p-3 ${picked.has(r.key) ? "border-blue-400 bg-blue-50/50" : ""}`}
            >
              <input
                type="checkbox"
                className="mt-1 shrink-0"
                aria-label="Chọn câu này"
                checked={picked.has(r.key)}
                onChange={() =>
                  setPicked((s) => {
                    const n = new Set(s);
                    if (!n.delete(r.key)) n.add(r.key);
                    return n;
                  })
                }
              />
              <div className="min-w-0 flex-1">
                <div className="line-clamp-3 text-sm">
                  <ExamMath text={r.stem || "(câu chỉ có hình)"} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded bg-muted px-1.5 py-0.5">{KIND_LABEL[r.kind]}</span>
                  <span className="rounded bg-muted px-1.5 py-0.5">
                    {r.mixedLevel ? "Mức độ khác nhau giữa các bản" : LEVEL_LABEL[r.level]}
                  </span>
                  {r.lesson ? (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-900">
                      {r.lesson}
                    </span>
                  ) : r.guess ? (
                    <button
                      type="button"
                      disabled={busy}
                      title="Bấm để xếp câu này vào bài được gợi ý"
                      className="flex items-center gap-1 rounded border border-dashed border-blue-400 px-1.5 py-0.5 text-blue-800 hover:bg-blue-50"
                      onClick={() =>
                        save([{ row: r, lesson: r.guess! }], `Đã xếp 1 câu vào “${r.guess}”.`)
                      }
                    >
                      <Check size={12} aria-hidden />
                      Gợi ý: {r.guess}
                    </button>
                  ) : (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                      Chưa xếp bài
                    </span>
                  )}
                  {r.rate !== null && (
                    <span title="Phần điểm học sinh đạt được ở câu này trong các bài thi">
                      Kết quả thật {share(r.rate)} ({r.seen} lượt)
                    </span>
                  )}
                  {r.suggested && r.suggested !== r.level && (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded border border-dashed border-blue-400 px-1.5 py-0.5 text-blue-800 hover:bg-blue-50"
                      onClick={() =>
                        save(
                          [{ row: r, level: r.suggested! }],
                          `Đã đặt 1 câu mức ${LEVEL_LABEL[r.suggested!].toLowerCase()}.`,
                        )
                      }
                    >
                      Nên là: {LEVEL_LABEL[r.suggested]}
                    </button>
                  )}
                  {r.ids.length > 1 && (
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Copy size={12} aria-hidden />
                      {r.ids.length} bản
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {r.sources.join(" · ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {found.length > limit && (
        <Button variant="outline" onClick={() => setLimit((n) => n + PAGE)}>
          Xem thêm ({found.length - limit} câu nữa)
        </Button>
      )}
    </div>
  );
}
