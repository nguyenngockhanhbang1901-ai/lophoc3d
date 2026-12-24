// The class's own practice this week, for the teacher (Thống kê).
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { getClassStudy } from "@/lib/study/study.functions";
import type { ClassStudy } from "@/lib/study/study.server";

export function ClassStudyDialog({
  classId,
  name,
  onClose,
}: {
  classId: string;
  name: string;
  onClose: () => void;
}) {
  const load = useServerFn(getClassStudy);
  const [rows, setRows] = useState<ClassStudy[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { classId } })
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại"));
  }, [load, classId]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogTitle>Tự luyện tuần này · {name}</DialogTitle>
        <DialogDescription>
          {rows
            ? `${rows.filter((r) => r.met).length}/${rows.length} em đã đạt mục tiêu, ${rows.filter((r) => r.week.p + r.week.c > 0).length} em có luyện.`
            : "Câu sai luyện lại, thẻ công thức và huy hiệu của từng em."}
        </DialogDescription>
        {error && <p className="error-note">{error}</p>}
        {!rows && !error && <p className="text-muted-foreground">Đang tải…</p>}
        {rows && (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/60 text-left">
                <tr>
                  <th className="p-2">Học sinh</th>
                  <th className="p-2 text-center">Câu luyện lại</th>
                  <th className="p-2 text-center">Thẻ đã ôn</th>
                  <th className="p-2 text-center">Số tuần đạt</th>
                  <th className="p-2">Huy hiệu</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={`border-t ${r.met ? "bg-emerald-50" : ""}`}>
                    <td className="p-2 font-medium">{r.fullName}</td>
                    <td className="p-2 text-center">
                      {r.week.p}/{r.goal.practice}
                    </td>
                    <td className="p-2 text-center">
                      {r.week.c}/{r.goal.cards}
                    </td>
                    <td className="p-2 text-center">{r.weeks}</td>
                    <td className="p-2">{r.badges.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
