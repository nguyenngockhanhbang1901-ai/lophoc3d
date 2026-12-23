import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherStats } from "@/components/exam/TeacherStats";
import { TeacherShell } from "@/components/site/TeacherShell";

export const Route = createFileRoute("/thong-ke")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Thống kê · Thi online" },
      {
        name: "description",
        content: "Phổ điểm, so sánh lớp, bài học còn yếu và học sinh cần chú ý.",
      },
      { property: "og:title", content: "Thi online · Thống kê" },
      {
        property: "og:description",
        content: "Thống kê kết quả thi theo lớp và bài học.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StatsPage,
});

function StatsPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="stats" title="Thống kê">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để xem thống kê.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <TeacherStats />
      )}
    </TeacherShell>
  );
}
