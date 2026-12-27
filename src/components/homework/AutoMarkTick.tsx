// "Tự chấm AI": the tick on a homework (or an exam's "Sửa bài tập") in its list. Only homework
// ticked here is marked on the web by itself once it closes, with the Gemini keys of the account.
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useGeminiKeys } from "@/components/ai/use-keys";
import { homeworkAutoPicks, setHomeworkAuto } from "@/lib/homework/homework.functions";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

/** The ticked homework of this teacher, read once for a list. */
export function useAutoPicks() {
  const load = useServerFn(homeworkAutoPicks);
  const save = useServerFn(setHomeworkAuto);
  const account = useGeminiKeys();
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    load()
      .then((ids) => setPicked(new Set(ids)))
      .catch(() => setPicked((x) => x ?? new Set()));
  }, [load]);
  useEffect(() => reload(), [reload]);
  const set = useCallback(
    async (id: string, on: boolean) => {
      setError("");
      try {
        if (on) {
          if (!account.keys.length)
            throw new Error("Chưa có khóa Gemini. Hãy nhập khóa trong Thông tin tài khoản trước.");
          // the web marks with the keys of the account, not with those of this browser
          if (account.where === "device") await account.save(account.keys);
        }
        await save({ data: { id, on } });
        setPicked((x) => {
          const next = new Set(x);
          if (on) next.add(id);
          else next.delete(id);
          return next;
        });
      } catch (e) {
        setError(message(e));
      }
    },
    [account, save],
  );
  return { picked, set, error, reload };
}

export function AutoMarkTick({
  id,
  picks,
  className = "",
}: {
  id: string;
  picks: ReturnType<typeof useAutoPicks>;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <label
      className={`flex w-fit cursor-pointer items-center gap-x-1.5 text-xs font-normal ${className}`}
      title="Web tự chấm ảnh bài làm bằng AI khi bài khóa, thầy cô không cần mở máy"
    >
      <input
        type="checkbox"
        checked={!!picks.picked?.has(id)}
        disabled={!picks.picked || busy}
        onChange={(e) => {
          setBusy(true);
          void picks.set(id, e.target.checked).finally(() => setBusy(false));
        }}
      />
      Tự chấm AI khi khóa bài
    </label>
  );
}
