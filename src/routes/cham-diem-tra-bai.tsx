import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherOffline } from "@/components/offline/TeacherOffline";
import { TeacherShell } from "@/components/site/TeacherShell";

export const Route = createFileRoute("/cham-diem-tra-bai")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Chấm điểm & trả bài · Lớp Học Số" },
      {
        name: "description",
        content:
          "Gửi file PDF bài kiểm tra trên giấy của cả lớp: tách bài từng em, đọc điểm, ghi sổ điểm và trả bài cho học sinh.",
      },
      { property: "og:title", content: "Chấm điểm & trả bài · Lớp Học Số" },
      {
        property: "og:description",
        content:
          "Tách bài kiểm tra giấy theo mã QR, ghi điểm vào sổ, mỗi học sinh nhận đúng bài của mình.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OfflinePage,
});

function OfflinePage() {
  const user = useTeacher();
  return (
    <TeacherShell current="offline" title="Chấm điểm & trả bài">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để chấm điểm và trả bài.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <TeacherOffline />
      )}
    </TeacherShell>
  );
}
