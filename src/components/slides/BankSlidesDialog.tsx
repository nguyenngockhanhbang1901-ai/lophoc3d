// "Câu từ ngân hàng đề": pick questions of the bank (Word exams included) to become slides.
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getQuestionBodies, getQuestionCatalog } from "@/lib/exam/insights.functions";
import type { CatalogRow } from "@/lib/exam/insights.server";
import { KIND_LABEL, type QuestionBody, type QuestionKind } from "@/lib/exam/questions";
import { useRemembered } from "@/lib/remembered";
import { nameKey } from "@/lib/exam/accounts";
import { MathText } from "../MathText";
import { share } from "../exam/ScoreBars";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";

const PAGE = 30;
const MAX = 20;
const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

export function BankSlidesDialog({
  onClose,
  onInsert,
}: {
  onClose: () => void;
  onInsert: (bodies: QuestionBody[], opts: { solution: boolean; numbered: boolean }) => void;
}) {
  const load = useServerFn(getQuestionCatalog);
  const read = useServerFn(getQuestionBodies);
  const catalog = useRemembered("catalog", () => load());
  const rows: CatalogRow[] | null = catalog.data?.rows ?? null;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [lesson, setLesson] = useState("");
  const [kind, setKind] = useState<"" | QuestionKind>("");
  const [source, setSource] = useState("");
  const [sort, setSort] = useState<"wrong" | "">("");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<string[]>([]);
  const [solution, setSolution] = useState(true);
  const [numbered, setNumbered] = useState(true);
  const lessonOf = (r: CatalogRow) => r.lesson || r.guess || "";
  const lists = useMemo(() => {
    const sorted = (list: string[]) =>
      [...new Set(list.filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "vi", { numeric: true }),
      );
    return {
      lessons: sorted((rows ?? []).map(lessonOf)),
      sources: sorted((rows ?? []).flatMap((r) => r.sources)),
    };
  }, [rows]);
  const found = useMemo(() => {
    const words = nameKey(search);
    const list = (rows ?? []).filter(
      (r) =>
        (!lesson || lessonOf(r) === lesson) &&
        (!kind || r.kind === kind) &&
        (!source || r.sources.includes(source)) &&
        (sort !== "wrong" || r.rate !== null) &&
        (!words || nameKey(`${r.stem} ${lessonOf(r)}`).includes(words)),
    );
    return sort === "wrong" ? list.sort((a, b) => a.rate! - b.rate!) : list;
  }, [rows, search, lesson, kind, source, sort]);

  async function insert() {
    setBusy(true);
    setError("");
    try {
      const ids = picked.map((k) => rows!.find((r) => r.key === k)!.ids[0]!);
      const { bodies } = await read({ data: { ids } });
      if (!bodies.length) throw new Error("Không đọc được câu nào, hãy thử lại");
      onInsert(bodies, { solution, numbered });
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  const select = "entry-select !w-auto max-w-56";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-4xl flex-col">
        <DialogTitle>Câu từ ngân hàng đề</DialogTitle>
        <DialogDescription>
          Mỗi câu thành một slide, đặt sau slide đang chọn. Đáp án hiện khi bấm Enter.
        </DialogDescription>
        <div className="flex flex-wrap gap-2 text-sm">
          <Input
            aria-label="Tìm câu hỏi"
            placeholder="Tìm trong đề bài"
            className="h-9 w-56"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Bài học"
            className={select}
            value={lesson}
            onChange={(e) => setLesson(e.target.value)}
          >
            <option value="">Mọi bài học</option>
            {lists.lessons.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <select
            aria-label="Dạng câu"
            className={select}
            value={kind}
            onChange={(e) => setKind(e.target.value as "" | QuestionKind)}
          >
            <option value="">Mọi dạng câu</option>
            {(Object.keys(KIND_LABEL) as QuestionKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <select
            aria-label="Nguồn"
            className={select}
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">Mọi đề, dạng toán</option>
            {lists.sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={sort === "wrong"}
              onChange={(e) => setSort(e.target.checked ? "wrong" : "")}
            />
            Học sinh sai nhiều trước
          </label>
        </div>
        {(error || (!rows && catalog.error)) && (
          <p className="error-note">{error || catalog.error}</p>
        )}
        <div className="min-h-40 flex-1 overflow-y-auto rounded-md border">
          {!rows && !catalog.error && (
            <p className="p-4 text-sm text-muted-foreground">Đang đọc ngân hàng đề…</p>
          )}
          {rows && !found.length && (
            <p className="p-4 text-sm text-muted-foreground">Không có câu nào khớp.</p>
          )}
          <ul className="divide-y">
            {found.slice(0, limit).map((r) => {
              const at = picked.indexOf(r.key);
              return (
                <li key={r.key}>
                  <label
                    className={`flex cursor-pointer gap-3 p-3 text-sm hover:bg-muted ${at >= 0 ? "bg-primary/5" : ""}`}
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={at >= 0}
                      disabled={at < 0 && picked.length >= MAX}
                      onChange={() =>
                        setPicked((p) => (at >= 0 ? p.filter((k) => k !== r.key) : [...p, r.key]))
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <MathText text={r.stem} />
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {KIND_LABEL[r.kind]}
                        {lessonOf(r) ? ` · ${lessonOf(r)}` : ""}
                        {r.rate !== null
                          ? ` · đạt ${share(r.rate)} số điểm (${r.seen} lượt làm)`
                          : ""}
                        {r.explained ? " · có lời giải" : ""}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {found.length > limit && (
            <Button
              variant="link"
              className="mx-auto block"
              onClick={() => setLimit((n) => n + PAGE)}
            >
              Xem thêm ({found.length - limit} câu)
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={solution}
              onChange={(e) => setSolution(e.target.checked)}
            />
            Thêm slide lời giải (câu có lời giải)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={numbered}
              onChange={(e) => setNumbered(e.target.checked)}
            />
            Đánh số Câu 1, 2, 3…
          </label>
          <span className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Hủy
            </Button>
            <Button disabled={!picked.length || busy} onClick={() => void insert()}>
              {busy ? "Đang chèn…" : `Chèn ${picked.length || ""} câu`}
            </Button>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
