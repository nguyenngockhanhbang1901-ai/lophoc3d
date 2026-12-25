import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { SolveRoom } from "@/components/solve/SolveRoom";

export const Route = createFileRoute("/giai-bai")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Giải bài bằng AI · Lớp Học Số" },
      {
        name: "description",
        content: "Dán đề bài hoặc ảnh chụp đề, AI giải từng bước và đối chiếu kết quả.",
      },
      { property: "og:title", content: "Giải bài bằng AI · Lớp Học Số" },
      { property: "og:description", content: "Dán đề bài, AI giải từng bước." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SolvePage,
});

function SolvePage() {
  const user = useTeacher();
  return (
    <TeacherShell current="solve">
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
        <SolveRoom />
      )}
    </TeacherShell>
  );
}
