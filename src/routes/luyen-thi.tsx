import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { TeacherPrep } from "@/components/prep/TeacherPrep";

export const Route = createFileRoute("/luyen-thi")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Luyện thi · Lớp Học Số" },
      {
        name: "description",
        content:
          "Đề luyện thi khối 10, 11, 12: học sinh làm nhiều lần, giáo viên chọn câu đưa vào ngân hàng.",
      },
      { property: "og:title", content: "Luyện thi · Lớp Học Số" },
      { property: "og:description", content: "Đề luyện thi theo khối, làm được nhiều lần." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PrepPage,
});

function PrepPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="prep">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để đưa đề luyện thi lên.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <TeacherPrep userId={user.id} />
      )}
    </TeacherShell>
  );
}
