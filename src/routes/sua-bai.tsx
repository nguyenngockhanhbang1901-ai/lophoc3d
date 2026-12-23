import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { BoardHome } from "@/components/board/BoardHome";
import { TeacherShell } from "@/components/site/TeacherShell";

export const Route = createFileRoute("/sua-bai")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sửa bài trực tuyến · Lớp Học Số" },
      {
        name: "description",
        content: "Đưa đề lên, viết lời giải trên bảng trắng, học sinh xem trực tiếp.",
      },
      { property: "og:title", content: "Sửa bài trực tuyến" },
      {
        property: "og:description",
        content: "Đưa đề lên, viết lời giải trên bảng trắng, học sinh xem trực tiếp.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BoardPage,
});

function BoardPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="board" title="Sửa bài trực tuyến">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để sửa bài.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <BoardHome />
      )}
    </TeacherShell>
  );
}
