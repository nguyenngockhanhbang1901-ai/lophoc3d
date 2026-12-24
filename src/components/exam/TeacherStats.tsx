// "Thống kê": all the teacher's exams read together: classes side by side, the score spread, the
// lessons the class is weak in, exam by exam, and the students to look after.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Tags, Target, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getTeacherStats } from "@/lib/exam/insights.functions";
import type { TeacherStats as Stats } from "@/lib/exam/insights.server";
import { useRemembered } from "@/lib/remembered";
import { LEVEL_LABEL } from "@/lib/exam/questions";
import { RateBar } from "./RateBar";
import { PracticeExamDialog } from "./PracticeExamDialog";
import { points, ScoreBars, share, SpreadLine } from "./ScoreBars";
import { ClassStudyDialog } from "@/components/study/ClassStudyDialog";
import { StudentReportDialog } from "./StudentReport";

const day = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
});
const PERIODS: [string, number | null][] = [
  ["Tất cả", null],
  ["90 ngày", 90],
  ["30 ngày", 30],
  ["7 ngày", 7],
];

export function TeacherStats() {
  const load = useServerFn(getTeacherStats);
  const [classId, setClassId] = useState<string | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [student, setStudent] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("hs"),
  );
  const [allStudents, setAllStudents] = useState(false);
  const [practice, setPractice] = useState(false);
  const [ownWork, setOwnWork] = useState(false);
  const { data, error, busy } = useRemembered<Stats>(`stats|${classId ?? ""}|${days ?? ""}`, () =>
    load({ data: { classId, days } }),
  );
  useEffect(() => {
    if (data && !classId) setClasses(data.classes.map((c) => ({ id: c.id, name: c.name })));
  }, [data, classId]);

  const withPapers = data?.classes.filter((c) => c.papers > 0) ?? [];
  const attention = data?.attention ?? [];
  const card = "min-w-0 rounded-2xl border bg-white p-4 shadow-sm";
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2 whitespace-nowrap">
          Lớp
          <select
            className="entry-select !w-auto"
            value={classId ?? ""}
            onChange={(e) => setClassId(e.target.value || null)}
          >
            <option value="">Tất cả các lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 whitespace-nowrap">
          Thời gian
          <select
            className="entry-select !w-auto"
            value={days ?? ""}
            onChange={(e) => setDays(e.target.value ? Number(e.target.value) : null)}
          >
            {PERIODS.map(([name, d]) => (
              <option key={name} value={d ?? ""}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {classId && (
          <Button size="sm" variant="outline" onClick={() => setOwnWork(true)}>
            <Target /> Tự luyện tuần này
          </Button>
        )}
        {busy && <span className="text-muted-foreground">Đang tính…</span>}
      </div>
      {error && <p className="error-note">{error}</p>}
      {data && data.overall.papers === 0 && (
        <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
          Chưa có bài thi nào được tính điểm trong khoảng này.
        </p>
      )}
      {data && data.overall.papers > 0 && (
        <div className={`grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 ${busy ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <section className={card}>
              <h2 className="mb-3 font-bold">Phổ điểm</h2>
              <SpreadLine spread={data.overall} />
              <div className="mt-3">
                <ScoreBars spread={data.overall} label="Phổ điểm" />
              </div>
            </section>
            <section className={card}>
              <h2 className="mb-3 font-bold">So sánh các lớp</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="p-2">Lớp</th>
                      <th className="p-2 text-right">Số đề</th>
                      <th className="p-2 text-right">Số bài</th>
                      <th className="p-2 text-right">Trung bình</th>
                      <th className="p-2 text-right">Từ 5</th>
                      <th className="p-2 text-right">Từ 8</th>
                    </tr>
                  </thead>
                  <tbody>
                    {withPapers.map((c) => (
                      <tr key={c.id} className="border-b last:border-0">
                        <td className="p-2 font-medium">{c.name}</td>
                        <td className="p-2 text-right">{c.exams}</td>
                        <td className="p-2 text-right">{c.papers}</td>
                        <td className="p-2 text-right font-semibold">{points(c.mean)}</td>
                        <td className="p-2 text-right">{share(c.passed)}</td>
                        <td className="p-2 text-right">{share(c.good)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.levels.length > 0 && (
                <>
                  <h3 className="mb-1 mt-4 text-sm font-semibold">
                    Phần điểm đạt được theo mức độ
                  </h3>
                  <ul className="grid gap-1.5 text-sm">
                    {data.levels.map((l) => (
                      <li key={l.level} className="grid grid-cols-[120px_1fr] items-center gap-3">
                        {LEVEL_LABEL[l.level]}
                        <RateBar rate={l.rate} answers={l.answers} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>

          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">Theo bài học, yếu nhất ở trên</h2>
              {data.lessons.length > 0 && (
                <Button asChild size="sm" variant="outline">
                  <a href={`/sinh-de?kieu=sai${classId ? `&lop=${classId}` : ""}`}>
                    AI ra bài mới từ câu sai nhiều
                  </a>
                </Button>
              )}
              {data.lessons.length > 0 && (
                <Button
                  size="sm"
                  disabled={!classId || busy}
                  title={classId ? undefined : "Chọn một lớp ở trên trước"}
                  onClick={() => setPractice(true)}
                >
                  <WandSparkles />
                  {classId ? "Tạo đề luyện cho lớp này" : "Chọn một lớp để tạo đề luyện"}
                </Button>
              )}
            </div>
            <p className="mb-3 text-xs text-muted-foreground">
              Phần điểm học sinh đạt được trong các câu của mỗi bài.
            </p>
            {data.unlabelled > 0.005 && (
              <p className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                <Tags size={16} aria-hidden />
                {share(data.unlabelled)} lượt trả lời thuộc câu chưa gắn bài; web tạm đoán bài theo
                nội dung câu.
                <a href="/ngan-hang-de?nhan=" className="font-semibold underline">
                  Gắn nhãn câu hỏi
                </a>
              </p>
            )}
            {data.lessons.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="p-2">Bài học</th>
                      <th className="p-2 text-right">Số câu</th>
                      <th className="min-w-40 p-2">{classId ? "Lớp này" : "Tất cả"}</th>
                      {!classId &&
                        withPapers.map((c) => (
                          <th key={c.id} className="p-2 text-right">
                            {c.name}
                          </th>
                        ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.lessons.map((l) => (
                      <tr key={l.lesson} className="border-b last:border-0">
                        <td className="min-w-48 p-2 font-medium">{l.lesson}</td>
                        <td className="p-2 text-right tabular-nums">{l.questions}</td>
                        <td className="p-2">
                          <RateBar rate={l.rate} answers={l.answers} />
                        </td>
                        {!classId &&
                          withPapers.map((c) => {
                            const r = l.byClass[c.id];
                            return (
                              <td
                                key={c.id}
                                className={`p-2 text-right tabular-nums ${r && Math.round(r.rate * 100) < 50 ? "font-semibold text-red-700" : ""}`}
                              >
                                {r ? share(r.rate) : "—"}
                              </td>
                            );
                          })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
            <section className={card}>
              <h2 className="mb-1 flex items-center gap-2 font-bold">
                <AlertTriangle size={17} className="text-amber-600" aria-hidden />
                Học sinh cần chú ý ({attention.length})
              </h2>
              <p className="mb-2 text-xs text-muted-foreground">
                Điểm 3 bài gần nhất dưới 5, tụt từ 1,5 điểm, hoặc bỏ từ 2 bài. Bấm vào tên để xem.
              </p>
              {attention.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">Không có em nào.</p>
              ) : (
                <ul className="divide-y">
                  {attention.slice(0, allStudents ? undefined : 12).map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        className="w-full rounded p-2 text-left text-sm hover:bg-muted"
                        onClick={() => setStudent(s.id)}
                      >
                        <b>{s.name}</b>{" "}
                        <span className="text-muted-foreground">· {s.className}</span>
                        <span className="block text-xs text-muted-foreground">
                          {s.reasons.join("; ")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {attention.length > 12 && (
                <button
                  type="button"
                  className="mt-2 text-sm font-semibold text-primary hover:underline"
                  onClick={() => setAllStudents((v) => !v)}
                >
                  {allStudents ? "Thu gọn" : `Xem cả ${attention.length} em`}
                </button>
              )}
            </section>
            <section className={card}>
              <h2 className="mb-1 font-bold">Từng đề, điểm trung bình</h2>
              <p className="mb-2 text-xs text-muted-foreground">
                Cùng một đề giao cho nhiều lớp nằm trên một dòng.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="p-2">Đề</th>
                      {withPapers.map((c) => (
                        <th key={c.id} className="p-2 text-right">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.exams.map((e) => (
                      <tr key={e.key} className="border-b last:border-0">
                        <td className="min-w-40 p-2">
                          {e.title}
                          <span className="block text-xs text-muted-foreground">
                            {day.format(new Date(e.at))}
                          </span>
                        </td>
                        {withPapers.map((c) => {
                          const x = e.classes.find((k) => k.classId === c.id);
                          return (
                            <td
                              key={c.id}
                              className="p-2 text-right tabular-nums"
                              title={x ? `${x.papers} bài` : undefined}
                            >
                              {x ? points(x.mean) : "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}
      {ownWork && classId && (
        <ClassStudyDialog
          classId={classId}
          name={`lớp ${classes.find((c) => c.id === classId)?.name ?? ""}`}
          onClose={() => setOwnWork(false)}
        />
      )}
      {practice && classId && data && (
        <PracticeExamDialog
          classId={classId}
          name={`lớp ${classes.find((c) => c.id === classId)?.name ?? ""}`}
          lessons={data.lessons}
          onClose={() => setPractice(false)}
        />
      )}
      {student && (
        <StudentReportDialog
          studentId={student}
          onClose={() => {
            setStudent(null);
            window.history.replaceState(null, "", window.location.pathname);
          }}
        />
      )}
    </div>
  );
}
