// "Hôm nay" on the teacher's Tổng quan: open exams and who has not handed in, photos waiting for a
// mark, what opens next, and how the classes stand.
import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ClipboardCheck,
  Clock,
  GraduationCap,
  MessageCircleQuestion,
} from "lucide-react";
import { getTeacherStats, getTeacherToday } from "@/lib/exam/insights.functions";
import type { TeacherStats } from "@/lib/exam/insights.server";
import type { Today, TodayExam } from "@/lib/exam/today.server";
import { useRemembered } from "@/lib/remembered";
import { points, share } from "@/components/exam/ScoreBars";

const time = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});
const when = (iso: string) => time.format(new Date(iso));
const title = "mb-3 flex items-center gap-2 font-bold text-[color:var(--site-navy)]";

function ExamItem({ e }: { e: TodayExam }) {
  return (
    <li className="rounded-xl border p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <a href={`/giao-bai?bai=${e.id}`} className="font-semibold hover:underline">
            {e.title}
          </a>
          <span className="block text-xs text-muted-foreground">
            Lớp {e.className} ·{" "}
            {e.state === "scheduled"
              ? `mở ${when(e.opensAt)}`
              : `${e.state === "open" ? "đóng" : "đã đóng"} ${when(e.closesAt)}`}
          </span>
        </span>
        {e.state !== "scheduled" && (
          <span className="shrink-0 text-right tabular-nums">
            <b>
              {e.handedIn}/{e.assigned}
            </b>
            <span className="block text-xs text-muted-foreground">
              đã nộp{e.working > 0 && `, ${e.working} đang làm`}
            </span>
          </span>
        )}
      </div>
      {e.state !== "scheduled" && e.missing.length > 0 && (
        <details className="mt-1">
          <summary className="w-fit cursor-pointer text-xs text-primary">
            {e.missing.length} em chưa làm
          </summary>
          <p className="mt-1 text-xs text-muted-foreground">{e.missing.join(", ")}</p>
        </details>
      )}
    </li>
  );
}

export function TodayPanel() {
  const loadToday = useServerFn(getTeacherToday);
  const loadStats = useServerFn(getTeacherStats);
  const { data: today, error: failed, reload } = useRemembered<Today>("today", () => loadToday());
  const { data: stats } = useRemembered<TeacherStats>("stats||", () => loadStats({ data: {} }));
  useEffect(() => {
    const t = window.setInterval(
      () => document.visibilityState === "visible" && void reload(),
      60_000,
    );
    return () => window.clearInterval(t);
  }, [reload]);

  if (!today)
    return failed ? (
      <p className="error-note">Chưa tải được việc hôm nay, hãy tải lại trang.</p>
    ) : (
      <p className="text-sm text-muted-foreground">Đang tải việc hôm nay…</p>
    );
  const open = today.exams.filter((e) => e.state === "open");
  const next = today.exams
    .filter((e) => e.state === "scheduled")
    .sort((a, b) => a.opensAt.localeCompare(b.opensAt));
  const closed = today.exams.filter((e) => e.state === "closed").reverse();
  const waiting = today.homework.filter((h) => h.waiting > 0);
  // the answer remembered from an older version has none
  const appeals = today.appeals ?? [];
  const homework = today.homework.filter((h) => h.open);
  const classes = stats?.classes.filter((c) => c.papers > 0) ?? [];
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        <section className="site-card p-4">
          <h2 className={title}>
            <ClipboardCheck size={18} className="text-primary" />
            {open.length ? `Đang mở (${open.length})` : next.length ? "Sắp mở" : "Bài thi gần đây"}
          </h2>
          {open.length + next.length + closed.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              7 ngày qua không có bài thi nào.
            </p>
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {[...open, ...next].slice(0, 6).map((e) => (
                <ExamItem key={e.id} e={e} />
              ))}
              {closed.length > 0 && open.length + next.length > 0 && (
                <li className="pt-1 text-xs font-semibold text-muted-foreground">Vừa đóng</li>
              )}
              {closed.slice(0, open.length + next.length ? 3 : 5).map((e) => (
                <ExamItem key={e.id} e={e} />
              ))}
            </ul>
          )}
        </section>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          {appeals.length > 0 && (
            <section className="site-card p-4">
              <h2 className={title}>
                <MessageCircleQuestion size={18} className="text-primary" />
                Phúc khảo
                <span className="status-pill ml-auto bg-amber-100 text-amber-900">
                  {appeals.reduce((n, a) => n + a.waiting, 0)} em chờ trả lời
                </span>
              </h2>
              <ul className="divide-y">
                {appeals.map((a) => (
                  <li key={a.id}>
                    <a
                      href={`/cham-diem-tra-bai?bai=${a.id}`}
                      className="flex items-center gap-3 rounded px-1 py-2 text-sm hover:bg-muted"
                    >
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{a.title}</b>
                        <span className="text-xs text-muted-foreground">
                          Lớp {a.className} · {a.waiting} em chờ trả lời
                        </span>
                      </span>
                      <ArrowRight size={16} className="shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="site-card p-4">
            <h2 className={title}>
              <Camera size={18} className="text-primary" />
              Chờ chấm
              {waiting.length > 0 && (
                <span className="status-pill ml-auto bg-amber-100 text-amber-900">
                  {waiting.reduce((n, h) => n + h.waiting, 0)} bài
                </span>
              )}
            </h2>
            {waiting.length === 0 ? (
              <p className="py-3 text-center text-sm text-muted-foreground">
                Không có ảnh bài làm nào đang chờ.
              </p>
            ) : (
              <ul className="divide-y">
                {waiting.map((h) => (
                  <li key={h.id}>
                    <a
                      href={h.correction ? `/giao-bai?sua=${h.id}` : `/bai-tap-ve-nha?bai=${h.id}`}
                      className="flex items-center gap-3 rounded px-1 py-2 text-sm hover:bg-muted"
                    >
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{h.title}</b>
                        <span className="text-xs text-muted-foreground">
                          Lớp {h.className} ·{" "}
                          {h.judged
                            ? `AI đã chấm xong, chờ thầy cô duyệt và gửi kết quả cho ${h.waiting} em`
                            : `${h.waiting} em đã gửi ảnh, chưa có điểm hay nhận xét`}
                        </span>
                      </span>
                      <ArrowRight size={16} className="shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {homework.length > 0 && (
            <section className="site-card p-4">
              <h2 className={title}>
                <Clock size={18} className="text-primary" />
                Bài về nhà còn hạn
              </h2>
              <ul className="divide-y text-sm">
                {homework.map((h) => (
                  <li key={h.id} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <b className="block truncate">{h.title}</b>
                      <span className="text-xs text-muted-foreground">
                        Lớp {h.className} · hạn {when(h.closesAt)}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {h.correction ? `${h.sent} em đã gửi` : `${h.sent}/${h.assigned} đã gửi`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      {stats && classes.length > 0 && (
        <section className="site-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold text-[color:var(--site-navy)]">
              <GraduationCap size={18} className="text-primary" />
              Tình hình các lớp
            </h2>
            <Link to="/thong-ke" className="text-xs font-semibold text-primary hover:underline">
              Xem thống kê →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {classes.map((c) => {
              const n = stats.attention.filter((s) => s.className === c.name).length;
              return (
                <div key={c.id} className="rounded-xl border p-3 text-sm">
                  <b className="text-[color:var(--site-navy)]">{c.name}</b>
                  <p className="text-2xl font-bold tabular-nums text-[color:var(--site-navy)]">
                    {points(c.mean)}
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                      điểm trung bình
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {c.exams} đề · {share(c.passed)} bài từ 5 điểm
                  </p>
                  {n > 0 && (
                    <p className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-800">
                      <AlertTriangle size={13} aria-hidden />
                      {n} em cần chú ý
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
