// The question library as a tree the teacher builds: Khối → Chương → Bài → Dạng toán.
// Every dạng toán is a bank; selecting one shows its questions. Old banks wait in
// "Chưa phân loại" until moved into a bài.
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Database,
  FileText,
  Folder,
  FolderInput,
  Network,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { BankSummary } from "@/lib/exam/bank-store";
import { placeBank, saveBank } from "@/lib/exam/bank-store";
import {
  addTopic,
  branchUsage,
  deleteBranch,
  renameTopic,
  setTopicPosition,
} from "@/lib/exam/topic-store";
import {
  CHILD_OF,
  LEVEL_NAME,
  branchOf,
  buildTree,
  pathLabels,
  unclassified,
  type Topic,
  type TopicLevel,
  type TreeNode,
} from "@/lib/exam/topics";

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Có lỗi, hãy thử lại";
}

const PLACEHOLDER: Record<TopicLevel | "form", string> = {
  grade: "Ví dụ: Khối 11",
  chapter: "Ví dụ: Chương IV. Quan hệ song song trong không gian",
  lesson: "Ví dụ: Bài 11. Hai đường thẳng song song",
  form: "Ví dụ: Dạng 1. Chứng minh hai đường thẳng song song",
};

type Adding = { parentId: string | null; level: TopicLevel | "form" } | null;

export function TopicTree({
  topics,
  banks,
  selected,
  onSelect,
  onChanged,
  visible = null,
}: {
  topics: Topic[];
  banks: BankSummary[];
  selected: string;
  onSelect: (bankId: string) => void;
  onChanged: (select?: string) => Promise<void>;
  /** search results: only these topics and dạng are shown (and opened); null shows everything */
  visible?: ReadonlySet<string> | null;
}) {
  const tree = useMemo(() => buildTree(topics, banks), [topics, banks]);
  const loose = useMemo(() => unclassified(topics, banks), [topics, banks]);
  const labels = useMemo(() => pathLabels(topics, banks), [topics, banks]);
  const lessons = topics.filter((t) => t.level === "lesson");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<Adding>(null);
  const [renaming, setRenaming] = useState<Topic | null>(null);
  const [moving, setMoving] = useState<BankSummary | null>(null);
  const [removing, setRemoving] = useState<{ topic: Topic } | { bank: BankSummary } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const count = useMemo(() => {
    const byBank = new Map(banks.map((b) => [b.id, b.questionCount]));
    const total = (n: TreeNode): number =>
      n.children.reduce((s, c) => s + total(c), 0) +
      n.forms.reduce((s, f) => s + (byBank.get(f.id) ?? 0), 0);
    const out = new Map<string, number>();
    const walk = (n: TreeNode) => {
      out.set(n.topic.id, total(n));
      n.children.forEach(walk);
    };
    tree.forEach(walk);
    return out;
  }, [tree, banks]);

  async function run(task: () => Promise<unknown>, select?: string) {
    setBusy(true);
    setError("");
    try {
      await task();
      await onChanged(select);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const nextPosition = (items: { position: number }[]) =>
    items.reduce((m, x) => Math.max(m, x.position), 0) + 1;

  /** Swap with the neighbour (topics among siblings, dạng among the bài's dạng). */
  function moveTopic(t: Topic, delta: number) {
    const siblings = topics
      .filter((x) => x.parent_id === t.parent_id)
      .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, "vi"));
    const i = siblings.findIndex((x) => x.id === t.id);
    const other = siblings[i + delta];
    if (!other) return;
    void run(async () => {
      const a = other.position === t.position ? i + 1 + delta : other.position;
      const b = other.position === t.position ? i + 1 : t.position;
      await Promise.all([setTopicPosition(t.id, a), setTopicPosition(other.id, b)]);
    });
  }
  function moveForm(f: BankSummary, siblings: { id: string; position: number }[], delta: number) {
    const i = siblings.findIndex((x) => x.id === f.id);
    const other = siblings[i + delta];
    if (!other) return;
    void run(async () => {
      const a = other.position === f.position ? i + 1 + delta : other.position;
      const b = other.position === f.position ? i + 1 : f.position;
      await Promise.all([placeBank(f.id, f.topic_id, a), placeBank(other.id, f.topic_id, b)]);
    });
  }

  const shown = (id: string) => !visible || visible.has(id);
  const total = banks.reduce((s, b) => s + b.questionCount, 0);
  const picked = banks.find((b) => b.id === selected)?.questionCount ?? 0;

  const node = (n: TreeNode, depth: number) => {
    const t = n.topic;
    if (!shown(t.id)) return null;
    const open = visible ? true : !closed.has(t.id);
    const child = CHILD_OF[t.level];
    return (
      <li key={t.id}>
        <div
          className={`group relative flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 hover:bg-blue-50/70 ${t.level === "grade" ? "bg-blue-50/60" : ""}`}
        >
          <button
            type="button"
            className="shrink-0 rounded p-0.5 text-slate-500 hover:text-slate-900"
            aria-label={open ? `Thu gọn ${t.title}` : `Mở ${t.title}`}
            onClick={() =>
              setClosed((s) => {
                const x = new Set(s);
                if (x.has(t.id)) x.delete(t.id);
                else x.add(t.id);
                return x;
              })
            }
          >
            {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
          <Folder size={17} className="shrink-0 fill-blue-500 text-blue-500" aria-hidden />
          <span
            className={`min-w-0 flex-1 truncate text-sm text-slate-800 ${t.level === "grade" ? "font-bold" : "font-semibold"}`}
            title={t.title}
          >
            {t.title}
          </span>
          <span className="shrink-0 rounded-full bg-blue-100/80 px-2 py-0.5 text-xs font-medium text-blue-800 group-hover:invisible group-focus-within:invisible">
            {count.get(t.id) ?? 0} câu
          </span>
          <span className="absolute right-1 hidden items-center rounded-md border bg-white shadow-sm group-hover:flex group-focus-within:flex">
            <Tiny
              label={`Thêm ${LEVEL_NAME[child].toLowerCase()} vào ${t.title}`}
              onClick={() => {
                setClosed((s) => {
                  const x = new Set(s);
                  x.delete(t.id);
                  return x;
                });
                setAdding({ parentId: t.id, level: child });
              }}
            >
              <Plus size={13} />
            </Tiny>
            <Tiny label={`Đổi tên ${t.title}`} onClick={() => setRenaming(t)}>
              <Pencil size={13} />
            </Tiny>
            <Tiny label={`Lên ${t.title}`} onClick={() => moveTopic(t, -1)}>
              <ArrowUp size={13} />
            </Tiny>
            <Tiny label={`Xuống ${t.title}`} onClick={() => moveTopic(t, 1)}>
              <ArrowDown size={13} />
            </Tiny>
            <Tiny label={`Xóa ${t.title}`} danger onClick={() => setRemoving({ topic: t })}>
              <Trash2 size={13} />
            </Tiny>
          </span>
        </div>
        {open && (
          <ul className="ml-[13px] min-w-0 border-l border-slate-200 pl-2">
            {n.children.map((c) => node(c, depth + 1))}
            {n.forms.map((f) => {
              const bank = banks.find((b) => b.id === f.id)!;
              return form(bank, n.forms, depth + 1);
            })}
            {adding?.parentId === t.id && addRow(depth + 1)}
          </ul>
        )}
      </li>
    );
  };

  const form = (b: BankSummary, siblings: { id: string; position: number }[], _depth: number) =>
    !shown(b.id) ? null : (
      <li key={b.id}>
        <div
          className={`group relative flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 ${b.id === selected ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-blue-50/70"}`}
        >
          <FileText
            size={15}
            className={`ml-5 shrink-0 ${b.id === selected ? "text-white" : "text-blue-500"}`}
            aria-hidden
          />
          <button
            type="button"
            className="min-w-0 flex-1 truncate text-left text-sm"
            title={b.title}
            onClick={() => onSelect(b.id)}
          >
            {b.title}
          </button>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium group-hover:invisible group-focus-within:invisible ${b.id === selected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"}`}
          >
            {b.questionCount} câu{b.hiddenCount ? ` · ${b.hiddenCount} ẩn` : ""}
          </span>
          <span className="absolute right-1 hidden items-center rounded-md border bg-white text-slate-700 shadow-sm group-hover:flex group-focus-within:flex">
            {b.topic_id && (
              <>
                <Tiny label={`Lên ${b.title}`} onClick={() => moveForm(b, siblings, -1)}>
                  <ArrowUp size={13} />
                </Tiny>
                <Tiny label={`Xuống ${b.title}`} onClick={() => moveForm(b, siblings, 1)}>
                  <ArrowDown size={13} />
                </Tiny>
              </>
            )}
            <Tiny label={`Chuyển ${b.title} sang bài khác`} onClick={() => setMoving(b)}>
              <FolderInput size={13} />
            </Tiny>
            <Tiny label={`Xóa ${b.title}`} danger onClick={() => setRemoving({ bank: b })}>
              <Trash2 size={13} />
            </Tiny>
          </span>
        </div>
      </li>
    );

  const addRow = (depth: number) => (
    <li style={{ paddingLeft: depth * 12 + 4 }}>
      <AddForm
        level={adding!.level}
        busy={busy}
        onCancel={() => setAdding(null)}
        onAdd={(title) => {
          const a = adding!;
          if (a.level === "form") {
            const siblings = banks.filter((b) => b.topic_id === a.parentId);
            let created = "";
            void run(async () => {
              created = await saveBank({
                title,
                topic: "",
                description: "",
                topicId: a.parentId,
                position: nextPosition(siblings),
              });
              setAdding(null);
              onSelect(created);
            }, undefined);
          } else {
            const siblings = topics.filter((x) => x.parent_id === a.parentId);
            void run(async () => {
              await addTopic(a.level as TopicLevel, title, a.parentId, nextPosition(siblings));
              setAdding(null);
            });
          }
        }}
      />
    </li>
  );

  const allClosed = tree.length > 0 && tree.every((n) => closed.has(n.topic.id));
  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="flex items-center gap-2 border-b bg-blue-50/60 px-3 py-3">
        <Network size={20} className="text-blue-600" aria-hidden />
        <h2 className="flex-1 font-bold text-slate-900">Cây câu hỏi</h2>
        <Button
          size="sm"
          className="h-8"
          onClick={() => setAdding({ parentId: null, level: "grade" })}
        >
          <Plus />
          Thêm khối
        </Button>
        <button
          type="button"
          className="grid size-8 place-items-center rounded-full border bg-white text-slate-600 shadow-sm hover:text-slate-900"
          aria-label={allClosed ? "Mở tất cả" : "Thu gọn tất cả"}
          title={allClosed ? "Mở tất cả" : "Thu gọn tất cả"}
          onClick={() => setClosed(allClosed ? new Set() : new Set(topics.map((t) => t.id)))}
        >
          {allClosed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden p-2">
        {error && <p className="error-note text-xs">{error}</p>}
        {visible && visible.size === 0 && (
          <p className="p-2 text-sm text-muted-foreground">
            Không tìm thấy chủ đề hay câu hỏi nào.
          </p>
        )}
        {!tree.length && !loose.length && adding?.parentId !== null && (
          <p className="text-sm text-muted-foreground">
            Chưa có gì. Bấm “Thêm khối”, rồi rê chuột vào khối và bấm + để thêm chương, bài, dạng
            toán.
          </p>
        )}
        <ul className="min-w-0">
          {tree.map((n) => node(n, 0))}
          {adding?.parentId === null && addRow(0)}
        </ul>
        {loose.some((f) => shown(f.id)) && (
          <div className="mt-2 border-t pt-2">
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              Chưa phân loại — bấm <FolderInput size={12} className="inline" /> để chuyển vào một
              bài
            </p>
            <ul>
              {loose.map((f) =>
                form(
                  banks.find((b) => b.id === f.id)!,
                  loose,
                  0,
                ),
              )}
            </ul>
          </div>
        )}
      </div>
      <div className="flex items-end justify-between gap-2 border-t bg-slate-50/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <Database size={20} className="text-blue-600" aria-hidden />
          <div>
            <div className="text-xs text-slate-500">Tổng số câu hỏi</div>
            <div className="text-xl font-bold leading-tight text-slate-900">{total}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-500">Đang chọn</div>
          <div className="text-xl font-bold leading-tight text-slate-900">{picked} câu</div>
        </div>
      </div>

      <Dialog open={!!removing} onOpenChange={(o) => !o && !busy && setRemoving(null)}>
        <DialogContent>
          {removing && (
            <RemoveBranch
              what={removing}
              topics={topics}
              banks={banks}
              busy={busy}
              onCancel={() => setRemoving(null)}
              onRemove={(topicIds, bankIds) =>
                void run(async () => {
                  await deleteBranch(topicIds, bankIds);
                  setRemoving(null);
                })
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent>
          {renaming && (
            <>
              <DialogTitle>Đổi tên {LEVEL_NAME[renaming.level].toLowerCase()}</DialogTitle>
              <AddForm
                level={renaming.level}
                initial={renaming.title}
                busy={busy}
                onCancel={() => setRenaming(null)}
                onAdd={(title) =>
                  void run(async () => {
                    await renameTopic(renaming.id, title);
                    setRenaming(null);
                  })
                }
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!moving} onOpenChange={(o) => !o && setMoving(null)}>
        <DialogContent>
          {moving && (
            <MoveForm
              bank={moving}
              lessons={lessons.map((l) => ({ id: l.id, label: labels.get(l.id) ?? l.title }))}
              busy={busy}
              onMove={(topicId) =>
                void run(async () => {
                  await placeBank(
                    moving.id,
                    topicId,
                    nextPosition(banks.filter((b) => b.topic_id === topicId)),
                  );
                  setMoving(null);
                }, moving.id)
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Tiny({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`rounded p-1.5 hover:bg-slate-100 disabled:opacity-30 ${danger ? "text-red-600" : ""}`}
    >
      {children}
    </button>
  );
}

function AddForm({
  level,
  initial = "",
  busy,
  onAdd,
  onCancel,
}: {
  level: TopicLevel | "form";
  initial?: string;
  busy: boolean;
  onAdd: (title: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial);
  return (
    <form
      className="flex items-center gap-1 py-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) onAdd(title);
      }}
    >
      <Input
        autoFocus
        aria-label={`Tên ${LEVEL_NAME[level].toLowerCase()}`}
        className="h-8 text-sm"
        maxLength={150}
        placeholder={PLACEHOLDER[level]}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      />
      <Button size="sm" className="h-8" disabled={busy || !title.trim()}>
        {initial ? "Lưu" : `Thêm`}
      </Button>
      <Button type="button" size="sm" variant="ghost" className="h-8" onClick={onCancel}>
        Hủy
      </Button>
    </form>
  );
}

function MoveForm({
  bank,
  lessons,
  busy,
  onMove,
}: {
  bank: BankSummary;
  lessons: { id: string; label: string }[];
  busy: boolean;
  onMove: (topicId: string | null) => void;
}) {
  const [to, setTo] = useState(bank.topic_id ?? lessons[0]?.id ?? "");
  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        onMove(to || null);
      }}
    >
      <DialogTitle>Chuyển “{bank.title}”</DialogTitle>
      <DialogDescription>
        Dạng toán và toàn bộ câu hỏi của nó chuyển sang bài được chọn; ma trận đang dùng nó vẫn dùng
        được.
      </DialogDescription>
      {lessons.length ? (
        <select className="entry-select" value={to} onChange={(e) => setTo(e.target.value)}>
          {lessons.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
          <option value="">(Chưa phân loại)</option>
        </select>
      ) : (
        <p className="text-sm text-muted-foreground">
          Chưa có bài nào. Hãy thêm khối → chương → bài trước.
        </p>
      )}
      <Button disabled={busy || !lessons.length}>{busy ? "Đang chuyển…" : "Chuyển"}</Button>
    </form>
  );
}

/**
 * Confirm deleting a khối/chương/bài (with everything inside) or one dạng toán. Questions go
 * with their dạng, so the teacher ticks that explicitly; a branch an assignment draws from is
 * refused, because students' papers need those questions to be reviewed.
 */
function RemoveBranch({
  what,
  topics,
  banks,
  busy,
  onCancel,
  onRemove,
}: {
  what: { topic: Topic } | { bank: BankSummary };
  topics: Topic[];
  banks: BankSummary[];
  busy: boolean;
  onCancel: () => void;
  onRemove: (topicIds: string[], bankIds: string[]) => void;
}) {
  const { topicIds, bankIds } =
    "topic" in what
      ? branchOf(topics, banks, what.topic.id)
      : { topicIds: [] as string[], bankIds: [what.bank.id] };
  const name =
    "topic" in what
      ? `${LEVEL_NAME[what.topic.level].toLowerCase()} “${what.topic.title}”`
      : `dạng toán “${what.bank.title}”`;
  const questions = banks
    .filter((b) => bankIds.includes(b.id))
    .reduce((s, b) => s + b.questionCount, 0);
  const [usage, setUsage] = useState<{ assignments: string[]; matrices: string[] } | null>(null);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  useEffect(() => {
    branchUsage(topicIds, bankIds)
      .then(setUsage)
      .catch((e) => setError(message(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const inner = topicIds.length - 1;
  const blocked = !!usage?.assignments.length;
  return (
    <form
      className="grid gap-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onRemove(topicIds, bankIds);
      }}
    >
      <DialogTitle>Xóa {name}?</DialogTitle>
      <DialogDescription>
        {"topic" in what
          ? `Xóa cả nhánh: ${inner > 0 ? `${inner} mục con, ` : ""}${bankIds.length} dạng toán và ${questions} câu hỏi bên trong.`
          : `Xóa dạng toán này cùng ${questions} câu hỏi của nó.`}{" "}
        Không hoàn tác được.
      </DialogDescription>
      {error && <p className="error-note">{error}</p>}
      {!usage && !error && (
        <p className="text-muted-foreground">Đang kiểm tra nhánh có đang được dùng…</p>
      )}
      {blocked && (
        <p className="rounded-md border border-red-200 bg-red-50 p-2 text-red-900">
          Không xóa được: câu hỏi ở đây đang dùng trong bài đã giao{" "}
          {usage!.assignments.map((t) => `“${t}”`).join(", ")}. Bài làm của học sinh cần các câu này
          để xem lại và chấm lại. Hãy xóa các bài giao đó trước (hoặc giữ nhánh lại).
        </p>
      )}
      {!blocked && !!usage?.matrices.length && (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-900">
          Ma trận {usage.matrices.map((t) => `“${t}”`).join(", ")} đang lấy câu từ đây; sau khi xóa
          cần sửa lại các ma trận đó.
        </p>
      )}
      {!blocked && questions > 0 && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          Tôi hiểu: {questions} câu hỏi sẽ bị xóa luôn.
        </label>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Hủy
        </Button>
        <Button
          variant="destructive"
          disabled={busy || !usage || blocked || (questions > 0 && !sure)}
        >
          {busy ? "Đang xóa…" : "Xóa"}
        </Button>
      </div>
    </form>
  );
}
