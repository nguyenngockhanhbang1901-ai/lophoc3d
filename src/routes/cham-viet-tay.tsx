import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { MarkingHome } from "@/components/marking/MarkingHome";
import { TeacherShell } from "@/components/site/TeacherShell";

export const Route = createFileRoute("/cham-viet-tay")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Chấm bài viết tay · Lớp Học Số" },
      {
        name: "description",
        content: "Chụp bài làm trên giấy, chấm theo đáp án, ghi dấu đỏ và lời phê lên bài.",
      },
      { property: "og:title", content: "Chấm bài viết tay" },
      {
        property: "og:description",
        content: "Chụp bài làm trên giấy, chấm theo đáp án, ghi dấu đỏ và lời phê lên bài.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MarkingPage,
});

function MarkingPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="marking" title="Chấm bài viết tay">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để chấm bài.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <MarkingHome />
      )}
    </TeacherShell>
  );
}
