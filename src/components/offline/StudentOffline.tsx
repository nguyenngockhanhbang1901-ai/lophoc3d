// "Kết quả học tập" → Bài kiểm tra offline: the student's own scanned papers the teacher has
// handed back, each with its mark and a short-lived link to the student's own pages only.
import { Suspense, lazy, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { myOfflineTests } from "@/lib/offline/offline.functions";
import type { MyOfflineTest } from "@/lib/offline/offline.server";
import { getMyAppealCounts } from "@/lib/appeals/appeals.functions";
import { formatScore, scoreClass } from "@/lib/gradebook/scores";

const StudentAppeal = lazy(() =>
  import("@/components/appeals/StudentAppeal").then((m) => ({ default: m.StudentAppeal })),
);
const DATE = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export function OfflineTestsList({ token }: { token: string }) {
  const load = useServerFn(myOfflineTests);
  const [list, setList] = useState<MyOfflineTest[] | null>(null);
  const [error, setError] = useState("");
  const loadAsked = useServerFn(getMyAppealCounts);
  const [asked, setAsked] = useState<Awaited<ReturnType<typeof getMyAppealCounts>>>({});
  const [open, setOpen] = useState<(MyOfflineTest & { url: string }) | null>(null);
  useEffect(() => {
    // again when a paper is closed: something may have been asked
    if (!open)
      loadAsked({ data: { token } })
        .then(setAsked)
        .catch(() => undefined);
  }, [loadAsked, token, open]);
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
                  {asked[t.id] && (
                    <p
                      className={`text-xs font-semibold ${asked[t.id]!.answered ? "text-emerald-700" : "text-amber-800"}`}
                    >
                      Phúc khảo: {asked[t.id]!.answered}/{asked[t.id]!.asked} câu đã có trả lời
                    </p>
                  )}
                </div>
                <b className={`text-lg ${scoreClass(t.score)}`}>
                  {t.score === null ? "—" : formatScore(t.score)}
                </b>
                {t.url && (
                  <span className="flex basis-full gap-2 sm:basis-auto">
                    <button
                      type="button"
                      className="rounded-md border px-3 py-1 text-sm font-medium text-primary hover:bg-muted"
                      onClick={() => setOpen({ ...t, url: t.url! })}
                    >
                      Xem bài, phúc khảo
                    </button>
                    <a
                      href={t.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-md border px-3 py-1 text-sm font-medium text-primary hover:bg-muted"
                    >
                      Mở PDF
                    </a>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {open && (
        <Suspense fallback={null}>
          <StudentAppeal token={token} test={open} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </section>
  );
}
