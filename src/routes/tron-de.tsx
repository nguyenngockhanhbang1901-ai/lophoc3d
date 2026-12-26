import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { MixRoom } from "@/components/mix/MixRoom";

export const Route = createFileRoute("/tron-de")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Trộn đề · Lớp Học Số" },
      {
        name: "description",
        content:
          "Trộn một đề Word thành nhiều mã đề, giữ nguyên công thức và hình, kèm bảng đáp án.",
      },
      { property: "og:title", content: "Trộn đề · Lớp Học Số" },
      {
        property: "og:description",
        content:
          "Trộn một đề Word thành nhiều mã đề, giữ nguyên công thức và hình, kèm bảng đáp án.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MixPage,
});

function MixPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="mix">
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
        <MixRoom />
      )}
    </TeacherShell>
  );
}
