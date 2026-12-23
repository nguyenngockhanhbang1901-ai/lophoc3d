import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { FormulaConverter } from "@/components/doctools/FormulaConverter";
import { TeacherShell } from "@/components/site/TeacherShell";

export const Route = createFileRoute("/xu-ly-van-ban")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Xử lý văn bản · Lớp Học Số" },
      {
        name: "description",
        content: "Chuyển công thức trong file Word giữa Equation và MathType.",
      },
      { property: "og:title", content: "Xử lý văn bản" },
      {
        property: "og:description",
        content: "Chuyển công thức trong file Word giữa Equation và MathType.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DocToolsPage,
});

function DocToolsPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="doctools" title="Xử lý văn bản">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để dùng công cụ.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <div className="mx-auto max-w-3xl">
          <FormulaConverter />
        </div>
      )}
    </TeacherShell>
  );
}
