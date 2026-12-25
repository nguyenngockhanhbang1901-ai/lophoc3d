import { useCallback, useEffect, useMemo, useState } from "react";
import { listTopics } from "@/lib/exam/topic-store";
import { matchingIds, pathLabels, type Topic } from "@/lib/exam/topics";
import { useServerFn } from "@tanstack/react-start";
import { getQuestionCatalog } from "@/lib/exam/insights.functions";
import type { CatalogRow } from "@/lib/exam/insights.server";
import { TopicTree } from "./TopicTree";
import { BankLabels } from "./BankLabels";
import { share } from "./ScoreBars";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  Copy,
  Database,
  Eye,
  EyeOff,
  FileQuestion,
  FileUp,
  Filter,
  FolderOpen,
  Lightbulb,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Tags,
  Trash2,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  banksWithQuestionText,
  copyQuestion,
  deleteBank,
  deleteQuestion,
  listBanks,
  listQuestions,
  reorderQuestions,
  saveBank,
  saveQuestion,
  saveQuestions,
  swapPositions,
  setQuestionHidden,
  type BankSummary,
} from "@/lib/exam/bank-store";
import {
  KIND_LABEL,
  LEVEL_LABEL,
  emptyBody,
  questionGaps,
  type QuestionKind,
  type QuestionLevel,
  type QuestionRow,
} from "@/lib/exam/questions";
import { QuestionView } from "./ExamMath";
import { QuestionEditor, type Editing } from "./QuestionEditor";
import { ImportWord } from "./ImportWord";
import { SimilarQuestions } from "./SimilarQuestions";
import { questionText } from "@/lib/exam/similar";
import { carryQuestion } from "@/lib/solve/paste";

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

const PART_TITLE: Record<QuestionKind, string> = {
  mcq: "Phần I. Trắc nghiệm nhiều phương án",
  tf: "Phần II. Trắc nghiệm đúng/sai",
  short: "Phần III. Trả lời ngắn",
};

export function QuestionBank({ userId }: { userId: string }) {
  const [banks, setBanks] = useState<BankSummary[] | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [bankId, setBankId] = useState("");
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [bankDialog, setBankDialog] = useState<{ edit?: BankSummary } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<"bank" | QuestionRow | null>(null);
  const [copying, setCopying] = useState<QuestionRow | null>(null);
  const [similar, setSimilar] = useState<QuestionRow | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showAnswers, setShowAnswers] = useState(true);
  const [importing, setImporting] = useState(false);
  const [tab, setTab] = useState<"all" | QuestionKind>("all");
  const [level, setLevel] = useState<"all" | QuestionLevel>("all");
  const [search, setSearch] = useState("");
  const [textHits, setTextHits] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // /ngan-hang-de?cau=… (search box) opens a question; ?nhan=… opens the labels on some words
  const [link] = useState(() => {
    const p = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    return { question: p.get("cau"), bank: p.get("dang"), words: p.get("nhan") };
  });
  const [labelling, setLabelling] = useState(link.words !== null);
  const [catalog, setCatalog] = useState<CatalogRow[]>([]);
  const loadCatalog = useServerFn(getQuestionCatalog);
  const refreshCatalog = useCallback(() => {
    loadCatalog()
      .then((r) => setCatalog(r.rows))
      .catch(() => undefined);
  }, [loadCatalog]);
  useEffect(refreshCatalog, [refreshCatalog]);
  const known = useMemo(() => new Map(catalog.map((r) => [r.key, r])), [catalog]);
  const results = useMemo(
    () => new Map(catalog.flatMap((r) => r.ids.map((id) => [id, r] as const))),
    [catalog],
  );

  const bank = banks?.find((b) => b.id === bankId) ?? null;

  const loadBanks = useCallback(async (select?: string) => {
    try {
      const [list, tree] = await Promise.all([listBanks(), listTopics().catch(() => [])]);
      setTopics(tree);
      setBanks(list);
      setBankId((id) =>
        select && list.some((b) => b.id === select)
          ? select
          : list.some((b) => b.id === id)
            ? id
            : "",
      );
    } catch (e) {
      setBanks([]);
      setError(message(e));
    }
  }, []);
  const loadQuestions = useCallback(async (id: string) => {
    if (!id) return setQuestions([]);
    try {
      setQuestions(await listQuestions(id));
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    void loadBanks(link.bank ?? undefined);
  }, [loadBanks, link.bank]);
  useEffect(() => {
    if (!link.question || !questions.some((q) => q.id === link.question)) return;
    document.getElementById(`cau-${link.question}`)?.scrollIntoView({ block: "center" });
  }, [questions, link.question]);
  useEffect(() => {
    void loadQuestions(bankId);
  }, [bankId, loadQuestions]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const refresh = () => Promise.all([loadBanks(), loadQuestions(bankId)]);

  /** Move a question up or down among the questions of its own kind (the order students see). */
  async function move(id: string, delta: number) {
    const q = questions.find((x) => x.id === id);
    if (!q) return;
    const sameKind = questions.filter((x) => x.kind === q.kind);
    const k = sameKind.findIndex((x) => x.id === id);
    const other = sameKind[k + delta];
    if (!other) return;
    const ids = questions.map((x) => x.id);
    const a = ids.indexOf(id);
    const b = ids.indexOf(other.id);
    [ids[a], ids[b]] = [ids[b]!, ids[a]!];
    if (q.position !== other.position) {
      // two small updates instead of renumbering the whole bank
      setQuestions(
        ids
          .map((x) => questions.find((y) => y.id === x)!)
          .map((y) =>
            y.id === q.id
              ? { ...y, position: other.position }
              : y.id === other.id
                ? { ...y, position: q.position }
                : y,
          ),
      );
      await swapPositions(q, other);
    } else {
      setQuestions(ids.map((x, i) => ({ ...questions.find((y) => y.id === x)!, position: i + 1 })));
      await reorderQuestions(ids);
    }
  }

  /** Next free position at the end of the bank. */
  const nextPosition = () => questions.reduce((m, q) => Math.max(m, q.position), 0) + 1;

  /** Keep the side list's counts right without reloading everything. */
  function adjustCounts(delta: number, hiddenDelta: number) {
    setBanks(
      (list) =>
        list?.map((b) =>
          b.id === bankId
            ? {
                ...b,
                questionCount: b.questionCount + delta,
                hiddenCount: b.hiddenCount + hiddenDelta,
              }
            : b,
        ) ?? null,
    );
  }

  // search: dạng whose questions contain the words (asked of the database, debounced)
  useEffect(() => {
    if (search.trim().length < 2) return setTextHits(new Set());
    const t = window.setTimeout(() => {
      void banksWithQuestionText(search).then(setTextHits);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);
  const visible = useMemo(
    () => (search.trim() ? matchingIds(topics, banks ?? [], search, textHits) : null),
    [search, topics, banks, textHits],
  );
  const filtered = useMemo(
    () => questions.filter((q) => level === "all" || q.level === level),
    [questions, level],
  );
  const filterCount = (tab === "all" ? 0 : 1) + (level === "all" ? 0 : 1);

  const ready = useMemo(
    () => questions.filter((q) => !q.hidden && questionGaps(q.body).length === 0).length,
    [questions],
  );

  if (banks === null) return <p className="text-muted-foreground">Đang tải…</p>;

  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-blue-600 text-white shadow-sm">
          <Database size={24} aria-hidden />
        </span>
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-slate-900">Ngân hàng đề</h1>
          <p className="text-sm italic text-slate-500">
            Quản lý kho câu hỏi theo cấu trúc cây, dễ dàng tìm kiếm và sử dụng
          </p>
        </div>
        <Button
          variant={labelling ? "default" : "outline"}
          className="h-10 rounded-xl shadow-sm"
          aria-pressed={labelling}
          onClick={() => {
            if (labelling) void refresh();
            setLabelling(!labelling);
          }}
        >
          <Tags />
          {labelling ? "Về cây câu hỏi" : "Gắn nhãn hàng loạt"}
        </Button>
        <label className={`relative w-full sm:w-72 ${labelling ? "hidden" : ""}`}>
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <Input
            aria-label="Tìm kiếm chủ đề, nội dung"
            className="h-10 rounded-xl bg-white pl-9 shadow-sm"
            placeholder="Tìm kiếm chủ đề, nội dung…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={`h-10 rounded-xl bg-white shadow-sm ${labelling ? "hidden" : ""}`}
            >
              <Filter />
              Bộ lọc{filterCount ? ` (${filterCount})` : ""}
              <ChevronDown />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="grid w-64 gap-3 text-sm">
            <label className="grid gap-1">
              Dạng câu
              <select
                className="entry-select"
                value={tab}
                onChange={(e) => setTab(e.target.value as "all" | QuestionKind)}
              >
                <option value="all">Tất cả</option>
                {(["mcq", "tf", "short"] as QuestionKind[]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              Mức độ
              <select
                className="entry-select"
                value={level}
                onChange={(e) => setLevel(e.target.value as "all" | QuestionLevel)}
              >
                <option value="all">Tất cả</option>
                {(Object.keys(LEVEL_LABEL) as QuestionLevel[]).map((l) => (
                  <option key={l} value={l}>
                    {LEVEL_LABEL[l]}
                  </option>
                ))}
              </select>
            </label>
            {filterCount > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setTab("all");
                  setLevel("all");
                }}
              >
                Bỏ lọc
              </Button>
            )}
          </PopoverContent>
        </Popover>
      </header>
      {labelling && (
        <section className="rounded-2xl border bg-white p-4 shadow-sm">
          <BankLabels
            banks={banks.map((b) => ({
              id: b.id,
              label: pathLabels(topics, banks).get(b.id) ?? b.title,
            }))}
            initialSearch={link.words ?? ""}
            onChanged={refreshCatalog}
          />
        </section>
      )}
      <div className={`gap-4 lg:grid-cols-[340px_1fr] ${labelling ? "hidden" : "grid"}`}>
        <aside className="overflow-hidden rounded-2xl border bg-white shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)]">
          <TopicTree
            topics={topics}
            banks={banks}
            selected={bankId}
            onSelect={setBankId}
            onChanged={(select) => loadBanks(select)}
            visible={visible}
          />
        </aside>

        <section className="min-w-0 rounded-2xl border bg-white p-4 shadow-sm">
          {error && (
            <p className="error-note mb-3" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="mb-3 text-sm text-green-700" role="status">
              {notice}
            </p>
          )}
          {!bank ? (
            <EmptyPick />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                <div>
                  {bank.topic_id && (
                    <p className="text-xs text-muted-foreground">
                      {(pathLabels(topics, banks).get(bank.id) ?? "")
                        .split(" › ")
                        .slice(0, -1)
                        .join(" › ")}
                    </p>
                  )}
                  <h2 className="text-xl font-semibold">{bank.title}</h2>
                  <p className="text-sm text-muted-foreground">
                    {bank.topic ? `${bank.topic} · ` : ""}
                    {questions.length} câu · {ready} câu sẵn sàng dùng trong đề
                  </p>
                  {bank.description && <p className="mt-1 text-sm">{bank.description}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setBankDialog({ edit: bank })}>
                    <Pencil />
                    Sửa
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setConfirmDelete("bank")}>
                    <Trash2 />
                    Xóa
                  </Button>
                </div>
              </div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">Thêm câu:</span>
                {(["mcq", "tf", "short"] as QuestionKind[]).map((k) => (
                  <Button
                    key={k}
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setEditing({ level: "nb", topic: bank.topic, body: emptyBody(k) })
                    }
                  >
                    <Plus />
                    {KIND_LABEL[k]}
                  </Button>
                ))}
                <Button size="sm" onClick={() => setImporting(true)}>
                  <FileUp />
                  Nhập từ Word
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowAnswers((v) => !v)}>
                  {showAnswers ? <EyeOff /> : <Eye />}
                  {showAnswers ? "Ẩn đáp án" : "Hiện đáp án"}
                </Button>
              </div>
              <div
                role="tablist"
                aria-label="Lọc theo dạng câu"
                className="mb-3 flex flex-wrap gap-1 border-b"
              >
                {(["all", "mcq", "tf", "short"] as const).map((k) => {
                  const count =
                    k === "all" ? questions.length : questions.filter((q) => q.kind === k).length;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="tab"
                      aria-selected={tab === k}
                      onClick={() => setTab(k)}
                      className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${tab === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                    >
                      {k === "all" ? "Tất cả" : KIND_LABEL[k]} ({count})
                    </button>
                  );
                })}
              </div>
              {questions.length === 0 ? (
                <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Ngân hàng chưa có câu nào. Nên có ít nhất 3 câu tương đương để mỗi học sinh nhận
                  câu khác nhau.
                </p>
              ) : (
                <div className="grid gap-5">
                  {(["mcq", "tf", "short"] as QuestionKind[])
                    .filter((k) => tab === "all" || tab === k)
                    .map((kind) => {
                      const group = filtered.filter((q) => q.kind === kind);
                      if (!group.length)
                        return tab === kind ? (
                          <p
                            key={kind}
                            className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground"
                          >
                            Chưa có câu {KIND_LABEL[kind].toLowerCase()} trong dạng toán này.
                          </p>
                        ) : null;
                      return (
                        <section key={kind}>
                          <h3 className="mb-2 font-semibold">
                            {PART_TITLE[kind]} · {group.length} câu
                          </h3>
                          <ol className="grid gap-3">
                            {group.map((q, i) => {
                              const gaps = questionGaps(q.body);
                              return (
                                <li
                                  key={q.id}
                                  id={`cau-${q.id}`}
                                  className={`scroll-mt-20 rounded-lg border p-3 ${q.hidden ? "opacity-60" : ""} ${q.id === link.question ? "ring-2 ring-blue-400" : ""}`}
                                >
                                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                                    <span className="font-semibold">Câu {i + 1}</span>
                                    <span className="rounded bg-muted px-1.5 py-0.5">
                                      {KIND_LABEL[q.kind]}
                                    </span>
                                    <span className="rounded bg-muted px-1.5 py-0.5">
                                      {LEVEL_LABEL[q.level]}
                                    </span>
                                    {q.topic && (
                                      <span className="rounded bg-muted px-1.5 py-0.5">
                                        {q.topic}
                                      </span>
                                    )}
                                    {results.get(q.id)?.rate != null && (
                                      <span
                                        className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-900"
                                        title="Phần điểm học sinh đạt được ở câu này trong các bài thi"
                                      >
                                        Kết quả thật {share(results.get(q.id)!.rate!)} (
                                        {results.get(q.id)!.seen} lượt)
                                      </span>
                                    )}
                                    {q.hidden && (
                                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                                        Đang ẩn
                                      </span>
                                    )}
                                    {gaps.length > 0 && (
                                      <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-900">
                                        {gaps[0]}
                                      </span>
                                    )}
                                    <span className="ml-auto flex gap-0.5">
                                      <IconButton
                                        title="Lên"
                                        disabled={busy || i === 0}
                                        onClick={() => run(() => move(q.id, -1))}
                                        icon={<ArrowUp />}
                                      />
                                      <IconButton
                                        title="Xuống"
                                        disabled={busy || i === group.length - 1}
                                        onClick={() => run(() => move(q.id, 1))}
                                        icon={<ArrowDown />}
                                      />
                                      <IconButton
                                        title="Sửa"
                                        onClick={() =>
                                          setEditing({
                                            id: q.id,
                                            level: q.level,
                                            topic: q.topic,
                                            body: q.body,
                                          })
                                        }
                                        icon={<Pencil />}
                                      />
                                      <IconButton
                                        title="AI tạo câu tương tự"
                                        disabled={busy}
                                        onClick={() => setSimilar(q)}
                                        icon={<Sparkles />}
                                      />
                                      <IconButton
                                        title="AI giải câu này"
                                        disabled={busy}
                                        onClick={() => {
                                          carryQuestion(questionText(q.body));
                                          window.open("/giai-bai", "_blank");
                                        }}
                                        icon={<Lightbulb />}
                                      />
                                      <IconButton
                                        title="Nhân bản / chép sang dạng toán khác"
                                        disabled={busy}
                                        onClick={() => setCopying(q)}
                                        icon={<Copy />}
                                      />
                                      <IconButton
                                        title={
                                          q.hidden
                                            ? "Hiện lại (dùng trong đề)"
                                            : "Ẩn (không dùng trong đề)"
                                        }
                                        disabled={busy}
                                        onClick={() =>
                                          run(async () => {
                                            await setQuestionHidden(q.id, !q.hidden);
                                            setQuestions((list) =>
                                              list.map((x) =>
                                                x.id === q.id ? { ...x, hidden: !q.hidden } : x,
                                              ),
                                            );
                                            adjustCounts(0, q.hidden ? -1 : 1);
                                          })
                                        }
                                        icon={q.hidden ? <Eye /> : <EyeOff />}
                                      />
                                      <IconButton
                                        title="Xóa"
                                        disabled={busy}
                                        onClick={() => setConfirmDelete(q)}
                                        icon={<Trash2 />}
                                      />
                                    </span>
                                  </div>
                                  <QuestionView body={q.body} showAnswer={showAnswers} />
                                </li>
                              );
                            })}
                          </ol>
                        </section>
                      );
                    })}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <Dialog open={bankDialog !== null} onOpenChange={(o) => !o && !busy && setBankDialog(null)}>
        <DialogContent>
          {bankDialog && (
            <BankForm
              initial={bankDialog.edit}
              busy={busy}
              onSubmit={(v) =>
                run(async () => {
                  const id = await saveBank({
                    ...v,
                    ...(bankDialog.edit ? { id: bankDialog.edit.id } : {}),
                  });
                  await loadBanks();
                  setBankId(id);
                  setBankDialog(null);
                })
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmDelete !== null}
        onOpenChange={(o) => !o && !busy && setConfirmDelete(null)}
      >
        <DialogContent>
          {confirmDelete === "bank" && bank ? (
            <>
              <DialogTitle>Xóa dạng toán “{bank.title}”?</DialogTitle>
              <DialogDescription>
                {bank.questionCount} câu hỏi của dạng toán này sẽ bị xóa và không khôi phục được.
              </DialogDescription>
            </>
          ) : (
            <>
              <DialogTitle>Xóa câu hỏi này?</DialogTitle>
              <DialogDescription>
                Không khôi phục được. Nếu chỉ muốn không dùng câu này trong đề, hãy bấm Ẩn.
              </DialogDescription>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (confirmDelete === "bank" && bank) {
                    await deleteBank(bank.id);
                    setBankId("");
                    setConfirmDelete(null);
                    await refresh();
                  } else if (confirmDelete && confirmDelete !== "bank") {
                    const gone = confirmDelete;
                    await deleteQuestion(gone.id);
                    setQuestions((list) => list.filter((x) => x.id !== gone.id));
                    adjustCounts(-1, gone.hidden ? -1 : 0);
                    setConfirmDelete(null);
                  }
                })
              }
            >
              Xóa
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={copying !== null} onOpenChange={(o) => !o && !busy && setCopying(null)}>
        <DialogContent>
          {copying && (
            <CopyForm
              banks={banks}
              currentId={bankId}
              busy={busy}
              onSubmit={(toId) =>
                run(async () => {
                  const count =
                    toId === bankId
                      ? questions.length
                      : (banks.find((b) => b.id === toId)?.questionCount ?? 0);
                  await copyQuestion(copying, toId, count + 1);
                  setCopying(null);
                  await refresh();
                })
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={importing} onOpenChange={(o) => !o && !busy && setImporting(false)}>
        <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
          {importing && bank && (
            <ImportWord
              userId={userId}
              bankTitle={bank.title}
              defaultTopic={bank.topic}
              known={known}
              busy={busy}
              onClose={() => setImporting(false)}
              onSave={(list) =>
                run(async () => {
                  // one request for the whole file, positions keep the order of the file
                  await saveQuestions(
                    list.map((q) => ({
                      bankId: bank.id,
                      level: q.level,
                      topic: q.topic,
                      body: q.body,
                    })),
                    nextPosition(),
                  );
                  setImporting(false);
                  await refresh();
                  setNotice(`Đã thêm ${list.length} câu từ file Word vào “${bank.title}”.`);
                })
              }
            />
          )}
        </DialogContent>
      </Dialog>

      {similar && bank && (
        <SimilarQuestions
          question={similar}
          lesson={similar.topic || bank.topic || bank.title}
          onClose={() => setSimilar(null)}
          onSave={async (list) => {
            let ok = false;
            await run(async () => {
              await saveQuestions(
                list.map((body) => ({
                  bankId: bank.id,
                  level: similar.level,
                  topic: similar.topic,
                  body,
                })),
                nextPosition(),
              );
              ok = true;
              setSimilar(null);
              await refresh();
              setNotice(`Đã thêm ${list.length} câu mới vào “${bank.title}”.`);
            });
            return ok;
          }}
        />
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && !busy && setEditing(null)}>
        <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
          {editing && bank && (
            <QuestionEditor
              userId={userId}
              initial={editing}
              busy={busy}
              onCancel={() => setEditing(null)}
              onSave={(e) =>
                run(async () => {
                  await saveQuestion(
                    {
                      ...(e.id ? { id: e.id } : {}),
                      bankId: bank.id,
                      level: e.level,
                      topic: e.topic,
                      body: e.body,
                    },
                    nextPosition(),
                  );
                  setEditing(null);
                  // an edit only changes this bank's list; a new question also changes the count
                  if (e.id) await loadQuestions(bankId);
                  else await refresh();
                })
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The right pane before a dạng toán is picked. */
function EmptyPick() {
  return (
    <div className="grid min-h-[380px] place-items-center text-center">
      <div className="grid justify-items-center gap-3">
        <div className="relative grid size-48 place-items-center">
          <div className="absolute inset-4 rounded-full bg-blue-50" />
          <Sparkles size={18} className="absolute left-6 top-10 text-amber-400" aria-hidden />
          <Sparkles size={14} className="absolute right-8 top-6 text-amber-400" aria-hidden />
          <FolderOpen
            size={96}
            strokeWidth={1.4}
            className="relative fill-blue-100 text-blue-500"
            aria-hidden
          />
          <FileQuestion
            size={38}
            className="absolute left-[46%] top-[34%] rounded-md bg-white text-blue-600"
            aria-hidden
          />
          <BookOpen size={34} className="absolute bottom-8 left-4 text-blue-400" aria-hidden />
          <Search
            size={40}
            strokeWidth={2.5}
            className="absolute bottom-6 right-6 text-blue-600"
            aria-hidden
          />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Chọn một chủ đề trong cây câu hỏi</h2>
        <p className="max-w-sm text-sm text-slate-500">
          Bạn có thể mở rộng các thư mục để xem chi tiết và chọn dạng toán để soạn, nhập câu hỏi.
          Chưa có thì bấm “Thêm khối”, rồi thêm chương → bài → dạng toán.
        </p>
      </div>
    </div>
  );
}

function IconButton({
  title,
  icon,
  onClick,
  disabled,
}: {
  title: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 w-7 p-0"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
    </Button>
  );
}

function BankForm({
  initial,
  busy,
  onSubmit,
}: {
  initial?: BankSummary | undefined;
  busy: boolean;
  onSubmit: (v: { title: string; topic: string; description: string }) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [topic, setTopic] = useState(initial?.topic ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  return (
    <>
      <DialogTitle>{initial ? "Sửa dạng toán" : "Tạo dạng toán"}</DialogTitle>
      <DialogDescription>
        Các câu trong cùng một dạng toán nên tương đương nhau về dạng, mức độ và điểm, vì mỗi học
        sinh sẽ được rút ngẫu nhiên một câu.
      </DialogDescription>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ title, topic, description });
        }}
      >
        <label>
          Tên dạng toán
          <Input
            required
            maxLength={150}
            placeholder="Ví dụ: Hai đường thẳng song song – nhận biết"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Chủ đề (gắn mặc định cho câu mới)
          <Input
            maxLength={150}
            placeholder="Ví dụ: Bài 11 – Hai đường thẳng song song"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        </label>
        <label>
          Ghi chú
          <Textarea
            maxLength={1000}
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <Button disabled={busy}>{busy ? "Đang lưu…" : initial ? "Lưu" : "Tạo"}</Button>
      </form>
    </>
  );
}

function CopyForm({
  banks,
  currentId,
  busy,
  onSubmit,
}: {
  banks: BankSummary[];
  currentId: string;
  busy: boolean;
  onSubmit: (bankId: string) => void;
}) {
  const [target, setTarget] = useState(currentId);
  return (
    <>
      <DialogTitle>Nhân bản câu hỏi</DialogTitle>
      <DialogDescription>
        Bản sao được thêm vào cuối dạng toán bạn chọn; sửa bản sao không ảnh hưởng câu gốc.
      </DialogDescription>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(target);
        }}
      >
        <label>
          Chép vào
          <select
            className="entry-select"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
                {b.id === currentId ? " (dạng toán này)" : ""}
              </option>
            ))}
          </select>
        </label>
        <Button disabled={busy}>Nhân bản</Button>
      </form>
    </>
  );
}
