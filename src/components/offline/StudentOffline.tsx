// "Kết quả học tập" → Bài kiểm tra offline: the student's own scanned papers the teacher has
// handed back, each with its mark and a short-lived link to the student's own pages only.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { myOfflineTests } from "@/lib/offline/offline.functions";
import type { MyOfflineTest } from "@/lib/offline/offline.server";
import { formatScore, scoreClass } from "@/lib/gradebook/scores";

const DATE = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export function OfflineTestsList({ token }: { token: string }) {
  const load = useServerFn(myOfflineTests);
  const [list, setList] = useState<MyOfflineTest[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { token } })
      .then(setList)
      .catch((e) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại"));
  }, [load, token]);
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="p-4">
        {error ? (
          <p className="error-note">{error}</p>
        ) : !list ? (
          <p className="text-sm text-muted-foreground">Đang tải…</p>
        ) : !list.length ? (
          <p className="text-sm text-muted-foreground">
            Chưa có bài kiểm tra trên giấy nào được trả cho em.
          </p>
        ) : (
          <ul className="divide-y">
            {list.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{t.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.subject && `${t.subject} · `}
                    {DATE.format(new Date(`${t.testDate}T00:00:00`))} · {t.pages} trang
                  </p>
                </div>
                <b className={`text-lg ${scoreClass(t.score)}`}>
                  {t.score === null ? "—" : formatScore(t.score)}
                </b>
                {t.url && (
                  <a
                    href={t.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md border px-3 py-1 text-sm font-medium text-primary hover:bg-muted"
                  >
                    Xem bài
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
