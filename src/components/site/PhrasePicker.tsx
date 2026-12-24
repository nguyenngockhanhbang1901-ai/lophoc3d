// "Kho lời phê" beside a remark box: one tap puts a stock remark in; the list is changed here too.
import { useState } from "react";
import { BookmarkPlus, MessageSquareQuote, Trash2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { stripMarks } from "@/lib/exam/accounts";
import { addPhrase } from "@/lib/phrases/phrases";
import { getPhrases, setPhrases } from "@/lib/phrases/phrases.functions";

/** read once a visit, shared by every box on the page */
let shared: string[] | null = null;
const plain = (s: string) => stripMarks(s).toLowerCase();

export function PhrasePicker({
  value,
  onChange,
  maxLength = 1000,
}: {
  value: string;
  onChange: (text: string) => void;
  maxLength?: number;
}) {
  const load = useServerFn(getPhrases);
  const save = useServerFn(setPhrases);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<string[] | null>(shared);
  const [find, setFind] = useState("");
  const [error, setError] = useState("");
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

  function toggle(o: boolean) {
    setOpen(o);
    setError("");
    if (!o) return;
    setList(shared);
    if (!shared)
      load()
        .then((r) => setList((shared = r.phrases)))
        .catch(fail);
  }
  async function change(next: string[]) {
    const before = list;
    setList(next);
    try {
      shared = (await save({ data: { phrases: next } })).phrases;
      setList(shared);
    } catch (e) {
      setList(before);
      fail(e);
    }
  }
  const own = value.trim().slice(0, 300);
  const typed = find.trim();
  const shown = (list ?? []).filter((p) => plain(p).includes(plain(typed)));
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="h-7 justify-self-start px-2">
          <MessageSquareQuote /> Kho lời phê
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="z-[70] grid w-80 max-w-[92vw] gap-2 p-3 text-sm">
        <Input
          placeholder="Tìm, hoặc gõ lời phê mới"
          maxLength={300}
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
        {typed && !(list ?? []).includes(typed) && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void change([typed, ...(list ?? [])]);
              setFind("");
            }}
          >
            <BookmarkPlus /> Thêm “{typed.length > 30 ? `${typed.slice(0, 30)}…` : typed}” vào kho
          </Button>
        )}
        {!typed && own && list && !list.includes(own) && (
          <Button size="sm" variant="secondary" onClick={() => void change([own, ...list])}>
            <BookmarkPlus /> Lưu lời phê đang viết vào kho
          </Button>
        )}
        {error && <p className="text-destructive">{error}</p>}
        {!list && !error && <p className="text-muted-foreground">Đang tải…</p>}
        <ul className="max-h-64 overflow-y-auto">
          {shown.map((p) => (
            <li key={p} className="flex items-center border-b last:border-0">
              <button
                type="button"
                className="min-w-0 flex-1 rounded px-1 py-1.5 text-left hover:bg-muted"
                onClick={() => {
                  onChange(addPhrase(value, p).slice(0, maxLength));
                  setOpen(false);
                }}
              >
                {p}
              </button>
              <Button
                size="icon"
                variant="ghost"
                className="size-7 text-muted-foreground"
                aria-label={`Xóa khỏi kho: ${p}`}
                onClick={() => void change((list ?? []).filter((x) => x !== p))}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
