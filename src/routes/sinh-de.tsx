import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { ExamMaker } from "@/components/gen/ExamMaker";

export const Route = createFileRoute("/sinh-de")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sinh đề bằng AI · Lớp Học Số" },
      {
        name: "description",
        content:
          "Sinh đề theo yêu cầu, theo đề mẫu, theo câu học sinh sai nhiều bằng Gemini miễn phí.",
      },
      { property: "og:title", content: "Sinh đề bằng AI · Lớp Học Số" },
      { property: "og:description", content: "Sinh đề toán bằng Gemini miễn phí." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MakerPage,
});

function MakerPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="maker">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để sinh đề.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <ExamMaker userId={user.id} />
      )}
    </TeacherShell>
  );
}
