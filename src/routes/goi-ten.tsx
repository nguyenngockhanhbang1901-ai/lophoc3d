import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NamesPage } from "@/components/slides/NamesPage";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";

const DESCRIPTION = "Gọi tên học sinh ngẫu nhiên, có đếm ngược và lịch sử các lượt đã gọi.";
export const Route = createFileRoute("/goi-ten")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Gọi tên ngẫu nhiên · Lớp Học Số" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Gọi tên ngẫu nhiên" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Page,
});

function Page() {
  const user = useTeacher();
  return (
    <TeacherShell current="names" title="Gọi tên ngẫu nhiên">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để gọi tên học sinh của lớp.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <NamesPage />
      )}
    </TeacherShell>
  );
}
