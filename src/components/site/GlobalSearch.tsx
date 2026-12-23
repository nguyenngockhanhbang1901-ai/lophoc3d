// The search box on every teacher page: students, exams, homework, questions and the site's own
// pages. The index is read once when the box is first used; matching happens here.
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  BookMarked,
  ClipboardCheck,
  FileQuestion,
  LayoutGrid,
  Search,
  UserRound,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ExamMath } from "@/components/exam/ExamMath";
import { nameKey } from "@/lib/exam/accounts";
import { getSearchIndex } from "@/lib/exam/insights.functions";
import type { SearchIndex } from "@/lib/exam/today.server";

export interface Hit {
  key: string;
  group: "Trang" | "Học sinh" | "Bài thi" | "Bài tập về nhà" | "Câu hỏi";
  title: string;
  detail: string;
  href: string;
}
const ICON = {
  Trang: LayoutGrid,
  "Học sinh": UserRound,
  "Bài thi": ClipboardCheck,
  "Bài tập về nhà": BookMarked,
  "Câu hỏi": FileQuestion,
};
const EACH = 6;
const day = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
});

/** Every word typed must be in the entry; marks and capitals do not matter. */
export function findHits(
  text: string,
  index: SearchIndex | null,
  pages: { label: string; href: string }[],
): Hit[] {
  const words = nameKey(text).split(" ").filter(Boolean);
  if (!words.length) return [];
  const has = (s: string) => {
    const k = nameKey(s);
    return words.every((w) => k.includes(w));
  };
  const enc = encodeURIComponent;
  const out: Hit[] = pages
    .filter((p) => has(p.label))
    .slice(0, EACH)
    .map((p) => ({
      key: `p${p.href}${p.label}`,
      group: "Trang",
      title: p.label,
      detail: "",
      href: p.href,
    }));
  if (!index) return out;
  return [
    ...out,
    ...index.students
      .filter((s) => has(`${s.name} ${s.username} ${s.className}`))
      .slice(0, EACH)
      .map((s): Hit => ({
        key: s.id,
        group: "Học sinh",
        title: s.name,
        detail: `Lớp ${s.className} · ${s.username}`,
        href: `/thong-ke?hs=${s.id}`,
      })),
    ...index.exams
      .filter((e) => has(`${e.title} ${e.className}`))
      .slice(0, EACH)
      .map((e): Hit => ({
        key: e.id,
        group: "Bài thi",
        title: e.title,
        detail: `Lớp ${e.className} · ${day.format(new Date(e.at))}`,
        href: `/giao-bai?bai=${e.id}`,
      })),
    ...index.homework
      .filter((h) => has(`${h.title} ${h.className}`))
      .slice(0, EACH)
      .map((h): Hit => ({
        key: h.id,
        group: "Bài tập về nhà",
        title: h.title,
        detail: `Lớp ${h.className}`,
        href: `/bai-tap-ve-nha?bai=${h.id}`,
      })),
    ...index.questions
      .filter((q) => has(q.stem))
      // the same question read from several files is one hit
      .filter((q, i, l) => l.findIndex((x) => x.stem === q.stem) === i)
      .slice(0, EACH)
      .map((q): Hit => ({
        key: q.id,
        group: "Câu hỏi",
        title: q.stem,
        detail: q.source,
        href: q.inBank
          ? `/ngan-hang-de?dang=${q.bankId}&cau=${q.id}`
          : `/ngan-hang-de?nhan=${enc(q.stem.slice(0, 60))}`,
      })),
  ];
}

export function GlobalSearch({ pages }: { pages: { label: string; href: string }[] }) {
  const load = useServerFn(getSearchIndex);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!open) return;
    setFailed(false);
    load()
      .then(setIndex)
      .catch(() => setFailed(true));
  }, [open, load]);
  const hits = useMemo(() => findHits(text, index, pages), [text, index, pages]);
  useEffect(() => setAt(0), [text]);
  useEffect(() => {
    list.current?.querySelector('[data-at="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at]);
  const go = (h: Hit | undefined) => {
    // a full load: the page reads what to open from its address
    if (h) window.location.href = h.href;
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Tìm học sinh, bài thi, câu hỏi"
        className="ml-auto flex h-10 items-center gap-2 rounded-full border bg-background px-3 text-sm text-muted-foreground hover:border-primary md:mx-auto md:w-full md:max-w-md"
      >
        <Search size={16} aria-hidden />
        <span className="hidden md:inline">Tìm học sinh, bài thi, câu hỏi…</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 text-[11px] md:inline">
          Ctrl K
        </kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[8vh] flex max-h-[80vh] max-w-xl translate-y-0 flex-col gap-0 overflow-hidden p-0">
          <DialogTitle className="sr-only">Tìm kiếm</DialogTitle>
          <DialogDescription className="sr-only">
            Gõ tên học sinh, bài thi hoặc nội dung câu hỏi, có dấu hay không dấu đều được
          </DialogDescription>
          <label className="flex items-center gap-2 border-b px-4 pr-12">
            <Search size={18} className="text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setAt((n) => Math.min(hits.length - 1, n + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setAt((n) => Math.max(0, n - 1));
                } else if (e.key === "Enter" && !e.nativeEvent.isComposing) go(hits[at]);
              }}
              placeholder="Tên học sinh, bài thi, câu hỏi…"
              aria-label="Tìm kiếm"
              className="h-14 w-full bg-transparent text-base outline-none"
            />
          </label>
          <div ref={list} className="overflow-y-auto p-2">
            {hits.map((h, i) => {
              const Icon = ICON[h.group];
              return (
                <div key={h.key}>
                  {hits[i - 1]?.group !== h.group && (
                    <p className="px-2 pb-1 pt-2 text-xs font-semibold text-muted-foreground">
                      {h.group}
                    </p>
                  )}
                  <a
                    href={h.href}
                    data-at={i === at}
                    onMouseEnter={() => setAt(i)}
                    className={`flex items-start gap-3 rounded-lg px-2 py-2 text-sm ${i === at ? "bg-blue-50" : ""}`}
                  >
                    <Icon size={17} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0">
                      <span className="line-clamp-2 font-medium">
                        {h.group === "Câu hỏi" ? <ExamMath text={h.title} /> : h.title}
                      </span>
                      {h.detail && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {h.detail}
                        </span>
                      )}
                    </span>
                  </a>
                </div>
              );
            })}
            {!hits.length && (
              <p className="p-6 text-center text-sm text-muted-foreground">
                {failed
                  ? "Chưa tải được dữ liệu tìm kiếm. Hãy đóng ô này rồi mở lại."
                  : !text.trim()
                    ? "Gõ không dấu cũng được, ví dụ: nguyen van an."
                    : index
                      ? "Không tìm thấy."
                      : "Đang tải…"}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
