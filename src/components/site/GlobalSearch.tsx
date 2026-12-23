// The search box on every teacher page. What it opens is fetched the first time it is used, so the
// box itself costs the page nothing.
import { Suspense, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { lazyPart } from "@/lib/lazy-part";

const loadDialog = () => import("./SearchDialog");
const SearchDialog = lazyPart(loadDialog, (m) => m.SearchDialog);

export function GlobalSearch({ pages }: { pages: { label: string; href: string }[] }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const show = () => {
    setUsed(true);
    setOpen(true);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={show}
        onPointerEnter={() => void loadDialog().catch(() => undefined)}
        aria-label="Tìm học sinh, bài thi, câu hỏi"
        className="ml-auto flex h-10 items-center gap-2 rounded-full border bg-background px-3 text-sm text-muted-foreground hover:border-primary md:mx-auto md:w-full md:max-w-md"
      >
        <Search size={16} aria-hidden />
        <span className="hidden md:inline">Tìm học sinh, bài thi, câu hỏi…</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 text-[11px] md:inline">
          Ctrl K
        </kbd>
      </button>
      {used && (
        <Suspense fallback={null}>
          <SearchDialog pages={pages} open={open} onOpenChange={setOpen} />
        </Suspense>
      )}
    </>
  );
}
