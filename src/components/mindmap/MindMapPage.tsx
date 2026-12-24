// "Sơ đồ tư duy": the library by grade, chapter and lesson, and the open map.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FolderTree, Network, Plus, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MathText } from "@/components/MathText";
import {
  GRADES,
  chapterRoot,
  gradeRoot,
  loadBook,
  type Book,
  type BookChapter,
  type Grade,
} from "@/lib/mindmap/book";
import { countNodes, copyOf, newDoc, walk, type MapDoc, type MapNode } from "@/lib/mindmap/map";
import {
  bookIdOf,
  bookKey,
  deleteMap,
  isMapKey,
  listMaps,
  loadMaps,
  newMapKey,
  saveMap,
  type MapRow,
} from "@/lib/mindmap/store";
import { matchesSearch, normalizeSearch } from "@/lib/slides/media-library";
import { MapWorkspace } from "./MapWorkspace";
import { NewMapDialog } from "./MapDialogs";

const say = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
interface Opened {
  row: MapRow;
  doc: MapDoc;
  original: MapDoc | null;
  saved: boolean;
  /** a new one each time the same map is opened again */
  turn: number;
  edit: boolean;
}

export function MindMapPage({
  userId,
  grade,
  open,
  onGo,
}: {
  userId: string;
  grade: Grade;
  /** key of the open map; "" = the list */
  open: string;
  onGo: (grade: Grade, open: string) => void;
}) {
  const [book, setBook] = useState<Book | null>(null);
  const [rows, setRows] = useState<MapRow[] | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [search, setSearch] = useState("");
  const [making, setMaking] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let on = true;
    setBook(null);
    loadBook(grade)
      .then((b) => on && setBook(b))
      .catch(() => on && setError("Không tải được sơ đồ của khối này, hãy tải lại trang"));
    return () => {
      on = false;
    };
  }, [grade]);
  useEffect(() => {
    let on = true;
    listMaps(supabase, userId)
      .then((r) => on && setRows(r))
      .catch((e) => {
        if (!on) return;
        setRows([]);
        setError(say(e));
      });
    return () => {
      on = false;
    };
  }, [userId]);

  const own = useMemo(
    () => (rows ?? []).filter((r) => !bookIdOf(r.key) && r.place.grade === grade),
    [rows, grade],
  );
  const changed = useMemo(() => new Map((rows ?? []).map((r) => [r.key, r])), [rows]);

  // ---- opening
  const find = useCallback(
    async (key: string, b: Book, list: MapRow[]): Promise<Omit<Opened, "turn" | "edit">> => {
      const row = list.find((r) => r.key === key);
      const id = bookIdOf(key);
      const mine = async (chapters: BookChapter[]) => {
        const keys = chapters.flatMap((c) => c.lessons.map((l) => bookKey(l.id)));
        const extra = list.filter(
          (r) =>
            !bookIdOf(r.key) &&
            r.place.grade === b.grade &&
            chapters.some((c) => c.number === r.place.chapter),
        );
        const docs = await loadMaps(supabase, userId, [
          ...keys.filter((k) => list.some((r) => r.key === k)),
          ...extra.map((r) => r.key),
        ]);
        return (c: BookChapter) => [
          ...c.lessons.map((l) => ({ id: l.id, root: docs.get(bookKey(l.id))?.root ?? l.root })),
          ...extra.flatMap((r) => {
            const d = r.place.chapter === c.number ? docs.get(r.key) : undefined;
            return d ? [{ id: r.key.slice(-12), root: d.root }] : [];
          }),
        ];
      };
      let original: MapDoc | null = null;
      let place = { grade: b.grade as number, chapter: 0 };
      let title = "";
      if (id) {
        const chapter = b.chapters.find((c) => c.id === id || c.lessons.some((l) => l.id === id));
        const lesson = chapter?.lessons.find((l) => l.id === id);
        if (lesson && chapter) {
          original = newDoc(lesson.root);
          title = lesson.title;
          place = { grade: b.grade, chapter: chapter.number };
        } else if (chapter) {
          original = newDoc(chapterRoot(chapter.title, (await mine([chapter]))(chapter)));
          title = chapter.title;
          place = { grade: b.grade, chapter: chapter.number };
        } else if (id === `${b.grade}-all`) {
          const of = await mine(b.chapters);
          original = newDoc(
            gradeRoot(
              b.grade,
              b.chapters.map((c) => ({ id: c.id, title: c.title, lessons: of(c) })),
            ),
          );
          title = `Toán ${b.grade}: toàn bộ các chương`;
        }
      }
      if (!row) {
        if (!original) throw new Error("Không tìm thấy sơ đồ này");
        return { row: { key, title, place }, doc: original, original, saved: false };
      }
      const doc = (await loadMaps(supabase, userId, [key])).get(key);
      if (!doc) throw new Error("Sơ đồ này không đọc được");
      return { row, doc, original, saved: true };
    },
    [userId],
  );
  const listed = rows !== null;
  useEffect(() => {
    if (!open) {
      setOpened(null);
      return;
    }
    if (!book || book.grade !== grade || !listed) return;
    if (opened?.row.key === open && opened.turn === turn) return;
    let on = true;
    setError("");
    find(open, book, rows ?? [])
      .then((o) => on && setOpened({ ...o, turn, edit: false }))
      .catch((e) => {
        if (!on) return;
        setError(say(e));
        onGo(grade, "");
      });
    return () => {
      on = false;
    };
    // rows change with every save of the open map: that must not open it again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, book, grade, listed, turn, find]);

  const keep = (row: MapRow) =>
    setRows((list) => [...(list ?? []).filter((r) => r.key !== row.key), row]);
  const make = async (row: MapRow, doc: MapDoc) => {
    await saveMap(supabase, userId, row, doc);
    keep(row);
    setMaking(null);
    setOpened({ row, doc, original: null, saved: true, turn, edit: true });
    onGo(row.place.grade as Grade, row.key);
  };

  if (open && opened && opened.row.key === open)
    return (
      <MapWorkspace
        key={`${opened.row.key}:${opened.turn}`}
        userId={userId}
        row={opened.row}
        doc={opened.doc}
        original={opened.original}
        saved={opened.saved}
        startEditing={opened.edit}
        onBack={() => onGo(grade, "")}
        onSaved={keep}
        onRemove={async (row) => {
          await deleteMap(supabase, userId, row.key);
          setRows((list) => (list ?? []).filter((r) => r.key !== row.key));
          if (opened.original) setTurn((t) => t + 1);
          else onGo(grade, "");
        }}
        onDuplicate={(row, doc) =>
          make({ ...row, key: newMapKey() }, { ...doc, root: copyOf(doc.root) })
        }
      />
    );

  // ---- the list
  const q = search.trim();
  const inside = (root: MapNode) => {
    const words = normalizeSearch(q).split(/\s+/);
    return walk(root).filter((w) => {
      const t = normalizeSearch(w.node.text);
      return words.every((x) => t.includes(x));
    }).length;
  };
  const Lesson = ({
    keyOf,
    title,
    ideas,
    mark,
    hits = 0,
  }: {
    keyOf: string;
    title: string;
    ideas?: number;
    mark?: "own" | "changed" | undefined;
    hits?: number;
  }) => (
    <li>
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted"
        onClick={() => onGo(grade, keyOf)}
      >
        <Network size={16} className="shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1">
          <MathText text={title} />
          {hits > 0 && <span className="ml-1 text-xs text-muted-foreground">({hits} ý khớp)</span>}
        </span>
        {mark && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${mark === "own" ? "bg-violet-50 text-violet-700" : "bg-amber-50 text-amber-800"}`}
          >
            {mark === "own" ? "Của tôi" : "Đã sửa"}
          </span>
        )}
        {ideas !== undefined && (
          <span className="shrink-0 text-xs text-muted-foreground">{ideas} ý</span>
        )}
      </button>
    </li>
  );
  const group = (number: number) => own.filter((r) => r.place.chapter === number);
  return (
    <div className="mx-auto grid max-w-[1180px] gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="site-title mr-auto text-2xl">Sơ đồ tư duy</h1>
        <div className="flex rounded-lg border p-1" role="tablist" aria-label="Khối">
          {GRADES.map((g) => (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={g === grade}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold ${g === grade ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              onClick={() => onGo(g, "")}
            >
              Khối {g}
            </button>
          ))}
        </div>
        <Button onClick={() => setMaking(0)}>
          <Plus />
          Tạo sơ đồ mới
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[220px] flex-1">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            className="pl-9"
            aria-label="Tìm sơ đồ"
            placeholder="Tìm bài hoặc kiến thức, ví dụ: tiệm cận, định lí côsin"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Button variant="outline" onClick={() => onGo(grade, bookKey(`${grade}-all`))}>
          <FolderTree />
          Sơ đồ cả khối {grade}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Toán {grade}, Kết nối tri thức. Bấm vào bài để xem, trình chiếu hoặc chỉnh sửa. Sửa sơ đồ có
        sẵn thì web lưu thành bản riêng, lúc nào cũng khôi phục lại được bản đầu.
      </p>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {!book || rows === null || open ? (
        <p role="status">Đang tải…</p>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {[
            ...book.chapters,
            { id: "khac", number: 0, title: "Ngoài chương (chuyên đề, ôn tập)", lessons: [] },
          ].map((c) => {
            const lessons = c.lessons.flatMap((l) => {
              const row = changed.get(bookKey(l.id));
              const title = row?.title ?? l.title;
              const hits = q && !matchesSearch(title, q) ? inside(l.root) : 0;
              return !q || hits || matchesSearch(title, q) ? [{ l, row, title, hits }] : [];
            });
            const mine = group(c.number).filter((r) => matchesSearch(r.title, q));
            if (!lessons.length && !mine.length && (q || c.number === 0)) return null;
            return (
              <section key={c.id} className="site-card p-4" aria-label={c.title}>
                <div className="mb-1 flex items-start gap-2">
                  <h2 className="flex-1 font-bold text-[color:var(--site-navy)]">{c.title}</h2>
                  {c.number > 0 && (
                    <button
                      type="button"
                      className="shrink-0 text-xs font-semibold text-primary hover:underline"
                      onClick={() => onGo(grade, bookKey(c.id))}
                    >
                      {changed.has(bookKey(c.id)) ? "Sơ đồ chương (đã sửa)" : "Sơ đồ chương"}
                    </button>
                  )}
                </div>
                <ul className="divide-y">
                  {lessons.map(({ l, row, title, hits }) => (
                    <Lesson
                      key={l.id}
                      keyOf={bookKey(l.id)}
                      title={title}
                      hits={hits}
                      {...(row ? { mark: "changed" as const } : { ideas: countNodes(l.root) - 1 })}
                    />
                  ))}
                  {mine.map((r) => (
                    <Lesson key={r.key} keyOf={r.key} title={r.title} mark="own" />
                  ))}
                </ul>
                <button
                  type="button"
                  className="mt-2 flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  onClick={() => setMaking(c.number)}
                >
                  <Plus size={14} />
                  Thêm sơ đồ vào {c.number ? "chương này" : "mục này"}
                </button>
              </section>
            );
          })}
        </div>
      )}
      {making !== null && (
        <NewMapDialog
          place={{ grade, chapter: making }}
          onClose={() => setMaking(null)}
          onMake={make}
        />
      )}
    </div>
  );
}
export const validOpen = (v: unknown): string =>
  typeof v === "string" && isMapKey(v) && v.length < 80 ? v : "";
