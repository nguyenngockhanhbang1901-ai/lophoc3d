// "Câu nháp chờ xác nhận": questions taken from practice exams. The AI (or, without a key, the
// words of the question) proposes the dạng toán and level; only what the teacher confirms goes
// into the bank.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Sparkles, Trash2 } from "lucide-react";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useGeminiKeys } from "@/components/ai/use-keys";
import { useHomeroomAi } from "@/components/homeroom/AiDraft";
import { QuestionView } from "@/components/exam/ExamMath";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listBanks } from "@/lib/exam/bank-store";
import { questionKey } from "@/lib/exam/insights";
import { getQuestionCatalog } from "@/lib/exam/insights.functions";
import { guessLesson } from "@/lib/exam/lessons11";
import { KIND_LABEL, LEVEL_LABEL, type QuestionLevel } from "@/lib/exam/questions";
import { listTopics } from "@/lib/exam/topic-store";
import type { BankRef, Topic } from "@/lib/exam/topics";
import { freeGemini } from "@/lib/ai/gemini-free";
import type { Batch, Draft, DraftLabel, Place } from "@/lib/prep/prep";
import { acceptDrafts, removeDrafts, saveDraftLabels } from "@/lib/prep/prep.functions";
import {
  readSort,
  shelfOf,
  SORT_BATCH,
  SORT_SYSTEM,
  sortPrompt,
  type Shelf,
} from "@/lib/prep/sort-ai";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const labelOf = ({ id, level, place, by, note }: Draft): DraftLabel => ({
  id,
  level,
  place,
  by,
  note,
});

export function DraftsPanel({
  batches,
  autoSort,
  onSorted,
  onChange,
}: {
  batches: Batch[] | null;
  /** a batch just made: sorted as soon as the tree is here, when the AI key is known */
  autoSort: string | null;
  onSorted: () => void;
  onChange: () => Promise<void>;
}) {
  const [done, setDone] = useState("");
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [banks, setBanks] = useState<BankRef[]>([]);
  const [known, setKnown] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const catalog = useServerFn(getQuestionCatalog);
  const loadShelf = useCallback(
    () =>
      Promise.all([listTopics(), listBanks()])
        .then(([t, b]) => {
          setBanks(b);
          setTopics(t);
        })
        .catch((e) => setError(message(e))),
    [],
  );
  const loadKnown = useCallback(
    () =>
      catalog()
        .then((c) => setKnown(new Set(c.rows.filter((r) => r.inBank).map((r) => r.key))))
        .catch(() => undefined),
    [catalog],
  );
  useEffect(() => {
    void loadShelf();
    void loadKnown();
  }, [loadShelf, loadKnown]);
  const shelf = useMemo(() => shelfOf(topics ?? [], banks), [topics, banks]);
  if (error) return <p className="error-note">{error}</p>;
  if (!batches || !topics) return <p className="text-muted-foreground">Đang tải…</p>;
  const told = done && (
    <p
      role="status"
      className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
    >
      {done}
    </p>
  );
  if (!batches.length)
    return (
      <div className="grid gap-4">
        {told}
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          Không có câu nháp nào. Mở một đề luyện thi, bấm “Xem đề, lấy câu vào ngân hàng” để chọn
          câu.
        </p>
      </div>
    );
  return (
    <div className="grid gap-6">
      {told}
      {batches.map((b) => (
        <BatchCard
          key={b.id}
          batch={b}
          topics={topics}
          shelf={shelf}
          known={known}
          auto={autoSort === b.id}
          onAuto={onSorted}
          onChange={async (what) => {
            setDone(what ?? "");
            await Promise.all([onChange(), loadShelf(), loadKnown()]);
          }}
        />
      ))}
    </div>
  );
}

function BatchCard({
  batch,
  topics,
  shelf,
  known,
  auto,
  onAuto,
  onChange,
}: {
  batch: Batch;
  topics: Topic[];
  shelf: Shelf;
  known: Set<string>;
  auto: boolean;
  onAuto: () => void;
  onChange: (what?: string) => Promise<void>;
}) {
  const ai = useHomeroomAi();
  const { ready: keysReady } = useGeminiKeys();
  const save = useServerFn(saveDraftLabels);
  const accept = useServerFn(acceptDrafts);
  const drop = useServerFn(removeDrafts);
  const [items, setItems] = useState(batch.items);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  // what is still here after a confirm or removal; labels typed meanwhile stay
  useEffect(
    () =>
      setItems((now) => {
        const mine = new Map(now.map((i) => [i.id, i]));
        return batch.items.map((i) => mine.get(i.id) ?? i);
      }),
    [batch.items],
  );
  const copies = useMemo(
    () => new Set(items.filter((i) => known.has(questionKey(i.body))).map((i) => i.id)),
    [items, known],
  );
  const chosen = items.filter((i) => !off.has(i.id) && !copies.has(i.id));
  const ready = chosen.filter((i) => i.place !== null);

  const latest = useRef(items);
  latest.current = items;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const apply = useCallback(
    async (labels: DraftLabel[]) => {
      if (!labels.length) return;
      const by = new Map(labels.map((l) => [l.id, l]));
      setItems((l) => l.map((i) => ({ ...i, ...by.get(i.id) })));
      // one write at a time: two at once would each put back the other's old labels
      const mine = queue.current.then(() => save({ data: { id: batch.id, labels } }));
      queue.current = mine.catch(() => undefined);
      await mine;
    },
    [save, batch.id],
  );

  /** Questions the teacher has already labelled are never sent again. */
  async function sort() {
    const todo = latest.current.filter((i) => i.by !== "teacher");
    if (!todo.length) return setError("Thầy cô đã tự xếp hết các câu này.");
    if (!ai.apiKey.trim()) return setError("Hãy nhập API key Gemini trước.");
    setError("");
    let missed = 0;
    const gemini = freeGemini(ai.apiKey);
    try {
      for (let i = 0; i < todo.length; i += SORT_BATCH) {
        const part = todo.slice(i, i + SORT_BATCH);
        const what = `Phân loại câu ${i + 1}–${i + part.length} trong ${todo.length} câu`;
        setBusy(what);
        const reply = await gemini.ask({
          task: "sort",
          system: SORT_SYSTEM,
          prompt: sortPrompt(shelf, part, batch.grade),
          onStatus: (t) => setBusy(`${what}. ${t}`),
        });
        const got = readSort(reply.text, shelf, part).filter((l): l is DraftLabel => l !== null);
        // a reply that cannot be read, or left some out: those once more, from another model
        const rest = part.filter((p) => !got.some((l) => l.id === p.id));
        if (rest.length) {
          const second = await gemini.ask({
            task: "sort",
            system: SORT_SYSTEM,
            prompt: sortPrompt(shelf, rest, batch.grade),
            avoid: [reply.model],
            onStatus: (t) => setBusy(`${what}. ${t}`),
          });
          got.push(
            ...readSort(second.text, shelf, rest).filter((l): l is DraftLabel => l !== null),
          );
        }
        missed += part.length - got.length;
        await apply(got);
      }
      if (missed) setError(`AI chưa phân loại được ${missed} câu, thầy cô chọn dạng giúp.`);
    } catch (e) {
      setError(`${message(e)} Các câu đã phân loại vẫn được giữ.`);
    } finally {
      setBusy("");
    }
  }

  // a new batch sorts itself once: by the AI when there is a key, else by its words
  const started = useRef(false);
  useEffect(() => {
    // the keys of the account come a moment after the page
    if (!auto || started.current || !keysReady) return;
    started.current = true;
    onAuto();
    if (ai.apiKey.trim()) void sort();
    else {
      const lessons = topics.filter((t) => t.level === "lesson");
      const names = lessons.map((t) => t.title);
      const labels = latest.current.flatMap((i): DraftLabel[] => {
        const title = guessLesson(i.body, names);
        const topic = lessons.find((t) => t.title === title);
        return topic
          ? [
              {
                ...labelOf(i),
                place: { topicId: topic.id, form: "Dạng chung" },
                by: "words",
                note: "Đoán theo từ ngữ trong câu, chưa dùng AI",
              },
            ]
          : [];
      });
      apply(labels).catch((e) => setError(message(e)));
    }
  });

  async function run(what: string, job: () => Promise<void>) {
    setBusy(what);
    setError("");
    try {
      await job();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }
  const relabel = (i: Draft, patch: Partial<Pick<Draft, "level" | "place">>) => {
    const next = { ...i, ...patch, by: "teacher" as const, note: "" };
    apply([labelOf(next)]).catch((e) => setError(message(e)));
  };

  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4">
      <header className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{batch.title}</h2>
          <p className="text-sm text-muted-foreground">
            Khối {batch.grade} · {items.length} câu nháp
          </p>
        </div>
        <Button variant="outline" disabled={!!busy} onClick={() => void sort()}>
          <Sparkles />
          AI phân loại
        </Button>
      </header>
      <AiKeyField />
      {busy && (
        <p role="status" className="text-sm text-muted-foreground">
          {busy}
        </p>
      )}
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      <ol className="grid gap-3">
        {items.map((i, n) => {
          const copy = copies.has(i.id);
          return (
            <li
              key={i.id}
              className={`grid gap-3 rounded-lg border p-3 ${copy ? "opacity-70" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    disabled={copy}
                    checked={!copy && !off.has(i.id)}
                    onChange={(e) => {
                      const next = new Set(off);
                      if (e.target.checked) next.delete(i.id);
                      else next.add(i.id);
                      setOff(next);
                    }}
                  />
                  Câu {n + 1}
                </label>
                <span className="text-xs text-muted-foreground">
                  {KIND_LABEL[i.body.data.kind]}
                </span>
                {copy && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
                    Đã có trong ngân hàng
                  </span>
                )}
                {i.by && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs ${i.by === "teacher" ? "bg-emerald-100 text-emerald-900" : i.by === "ai" ? "bg-violet-100 text-violet-900" : "bg-muted"}`}
                  >
                    {i.by === "teacher"
                      ? "Thầy cô xếp"
                      : i.by === "ai"
                        ? "AI gợi ý"
                        : "Đoán theo từ"}
                  </span>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto h-7 text-destructive"
                  aria-label={`Bỏ câu nháp ${n + 1}`}
                  disabled={!!busy}
                  onClick={() =>
                    void run("Đang bỏ câu…", async () => {
                      await queue.current;
                      await drop({ data: { id: batch.id, questions: [i.id] } });
                      await onChange();
                    })
                  }
                >
                  <Trash2 />
                  Bỏ
                </Button>
              </div>
              <PlacePicker
                draft={i}
                shelf={shelf}
                disabled={!!busy || copy}
                onPlace={(place) => relabel(i, { place })}
                onLevel={(level) => relabel(i, { level })}
              />
              {i.note && <p className="text-xs text-muted-foreground">{i.note}</p>}
              <QuestionView body={i.body} showAnswer />
            </li>
          );
        })}
      </ol>
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t bg-card py-3">
        <span className="text-sm text-muted-foreground">
          {chosen.length > ready.length &&
            `Còn ${chosen.length - ready.length} câu chưa có dạng toán. `}
          Đọc lại dạng, mức độ và đáp án trước khi xác nhận.
        </span>
        <Button
          disabled={!!busy || !ready.length}
          onClick={() =>
            void run("Đang đưa vào ngân hàng…", async () => {
              await queue.current;
              const r = await accept({
                data: {
                  id: batch.id,
                  labels: ready.map((i) => ({ id: i.id, level: i.level, place: i.place! })),
                },
              });
              await onChange(
                `Đã thêm ${r.added} câu vào ngân hàng${r.skipped ? `, bỏ qua ${r.skipped} câu đã có` : ""}.`,
              );
            })
          }
        >
          <Check />
          Xác nhận {ready.length} câu vào ngân hàng
        </Button>
      </div>
    </section>
  );
}

/** An existing dạng toán, or a new one inside a bài. */
function PlacePicker({
  draft,
  shelf,
  disabled,
  onPlace,
  onLevel,
}: {
  draft: Draft;
  shelf: Shelf;
  disabled: boolean;
  onPlace: (p: Place | null) => void;
  onLevel: (l: QuestionLevel) => void;
}) {
  const place = draft.place;
  const isNew = !!place && !("bankId" in place);
  const [name, setName] = useState(isNew ? place.form : "");
  useEffect(() => {
    if (isNew) setName(place.form);
  }, [isNew, place]);
  const gone = place && "bankId" in place && !shelf.forms.some((f) => f.id === place.bankId);
  return (
    <div className="flex flex-wrap items-end gap-2 text-sm">
      <label className="grid min-w-0 flex-1 basis-72 gap-1">
        Dạng toán
        <select
          className="entry-select w-full"
          disabled={disabled}
          value={!place || gone ? "" : isNew ? "new" : (place as { bankId: string }).bankId}
          onChange={(e) =>
            onPlace(
              e.target.value === ""
                ? null
                : e.target.value === "new"
                  ? { topicId: null, form: "Dạng mới" }
                  : { bankId: e.target.value },
            )
          }
        >
          <option value="">Chưa chọn</option>
          <option value="new">+ Tạo dạng toán mới…</option>
          {shelf.forms.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      {isNew && (
        <>
          <label className="grid min-w-0 flex-1 basis-60 gap-1">
            Trong bài
            <select
              className="entry-select w-full"
              disabled={disabled}
              value={place.topicId ?? ""}
              onChange={(e) => onPlace({ ...place, topicId: e.target.value || null })}
            >
              <option value="">Chưa phân loại</option>
              {shelf.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 flex-1 basis-48 gap-1">
            Tên dạng mới
            <Input
              disabled={disabled}
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                const form = name.trim();
                if (form && form !== place.form) onPlace({ ...place, form });
                else setName(place.form);
              }}
            />
          </label>
        </>
      )}
      <label className="grid gap-1">
        Mức độ
        <select
          className="entry-select"
          disabled={disabled}
          value={draft.level}
          onChange={(e) => onLevel(e.target.value as QuestionLevel)}
        >
          {(Object.keys(LEVEL_LABEL) as QuestionLevel[]).map((l) => (
            <option key={l} value={l}>
              {LEVEL_LABEL[l]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
