import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { LabRoom } from "@/components/lab3d/LabRoom";

const DESCRIPTION =
  "Dựng hình không gian bằng giọng nói hoặc gõ lệnh, tính góc, khoảng cách, thể tích, trải hình, hệ trục Oxyz.";
export const Route = createFileRoute("/dung-hinh")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dựng hình 3D · Lớp Học Số" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Dựng hình 3D" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const user = useTeacher();
  return (
    <TeacherShell current="lab3d" title="Dựng hình 3D">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để dựng hình.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <LabRoom key={user.id} userId={user.id} />
      )}
    </TeacherShell>
  );
}
