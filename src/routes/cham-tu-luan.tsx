import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { InkTrainRoom } from "@/components/ink/InkTrainRoom";

export const Route = createFileRoute("/cham-tu-luan")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Chấm bài tự luận · Lớp Học Số" },
      {
        name: "description",
        content: "Dạy máy đọc chữ viết tay tiếng Việt và công thức toán để chấm bài tự luận.",
      },
      { property: "og:title", content: "Chấm bài tự luận · Lớp Học Số" },
      { property: "og:description", content: "Chấm bài tự luận viết tay bằng mô hình riêng." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EssayPage,
});

function EssayPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="essay">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để dùng.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <InkTrainRoom />
      )}
    </TeacherShell>
  );
}
