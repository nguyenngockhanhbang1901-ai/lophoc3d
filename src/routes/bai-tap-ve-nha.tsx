import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherHomework } from "@/components/homework/TeacherHomework";
import { TeacherShell } from "@/components/site/TeacherShell";

export const Route = createFileRoute("/bai-tap-ve-nha")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Bài tập về nhà · Lớp Học Số" },
      {
        name: "description",
        content: "Giao bài tập về nhà có câu tự luận; học sinh chụp ảnh bài làm gửi lên từng câu.",
      },
      { property: "og:title", content: "Bài tập về nhà · Lớp Học Số" },
      {
        property: "og:description",
        content: "Giao bài cho cả lớp hoặc từng học sinh, hẹn giờ đóng bài, xem ảnh bài làm.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomeworkPage,
});

function HomeworkPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="homework" title="Bài tập về nhà">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để giao bài tập về nhà.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <TeacherHomework userId={user.id} />
      )}
    </TeacherShell>
  );
}
