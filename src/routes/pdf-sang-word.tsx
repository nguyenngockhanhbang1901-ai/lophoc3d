import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { PdfToWord } from "@/components/doctools/PdfToWord";

export const Route = createFileRoute("/pdf-sang-word")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "PDF sang Word · Lớp Học Số" },
      {
        name: "description",
        content:
          "Chuyển đề PDF sang Word ngay trên máy, công thức thành Equation hoặc MathType, giữ hình và bảng.",
      },
      { property: "og:title", content: "PDF sang Word · Lớp Học Số" },
      {
        property: "og:description",
        content:
          "Chuyển đề PDF sang Word ngay trên máy, công thức thành Equation hoặc MathType, giữ hình và bảng.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PdfPage,
});

function PdfPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="pdf">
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
        <div className="mx-auto max-w-5xl">
          <PdfToWord />
        </div>
      )}
    </TeacherShell>
  );
}
