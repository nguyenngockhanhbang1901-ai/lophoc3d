// Teacher: one student over time, next to the class, with the lessons they are weakest in.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { getStudentReport } from "@/lib/exam/insights.functions";
import type { StudentReport as Report } from "@/lib/exam/insights.server";
import { PracticeExamDialog } from "./PracticeExamDialog";
import { ProgressChart } from "./ProgressChart";
import { points } from "./ScoreBars";
import { RateBar } from "./RateBar";

export function StudentReportDialog({
  studentId,
  onClose,
}: {
  studentId: string;
  onClose: () => void;
}) {
  const load = useServerFn(getStudentReport);
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [practice, setPractice] = useState(false);
  useEffect(() => {
    setData(null);
    setError("");
    load({ data: { studentId } })
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại"));
  }, [load, studentId]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogTitle>{data ? `${data.name} · Lớp ${data.className}` : "Học sinh"}</DialogTitle>
        <DialogDescription>
          Các bài thi trực tuyến và thi giấy đã chấm trên web, quy về thang 10.
        </DialogDescription>
        {error && <p className="error-note">{error}</p>}
        {!data && !error && <p className="text-sm text-muted-foreground">Đang tải…</p>}
        {data && (
          <div className="grid gap-5">
            <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span>
                <b>{data.points.length}</b> bài
              </span>
              <span>
                Trung bình <b>{points(data.mean)}</b>
              </span>
              {data.missed > 0 && (
                <span>
                  Không làm <b>{data.missed}</b> trong 5 bài gần nhất của lớp
                </span>
              )}
            </p>
            {data.attention && (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                Cần chú ý: {data.attention.reasons.join("; ")}.
              </p>
            )}
            {data.points.length ? (
              <ProgressChart dots={data.points} />
            ) : (
              <p className="text-sm text-muted-foreground">Chưa có bài thi nào được tính điểm.</p>
            )}
            {data.lessons.length > 0 && (
              <section>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">Theo bài học, yếu nhất ở trên</h3>
                  <Button size="sm" onClick={() => setPractice(true)}>
                    <WandSparkles />
                    Tạo đề luyện cho em này
                  </Button>
                </div>
                <ul className="grid gap-2">
                  {data.lessons.map((l) => (
                    <li key={l.lesson} className="grid gap-x-3 text-sm sm:grid-cols-[1fr_220px]">
                      <span>{l.lesson}</span>
                      <RateBar rate={l.rate} answers={l.answers} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
        {practice && data && (
          <PracticeExamDialog
            classId={data.classId}
            studentId={data.id}
            name={data.name}
            lessons={data.lessons}
            onClose={() => setPractice(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
