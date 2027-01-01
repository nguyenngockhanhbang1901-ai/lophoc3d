import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { RestoreRoom } from "@/components/standby/RestoreRoom";
import { NOT_STANDBY, STANDBY } from "@/lib/standby/standby";

export const Route = createFileRoute("/khoi-phuc")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Nạp bản sao lưu · Lớp Học Số" },
      { name: "description", content: "Nạp bản sao lưu vào web dự phòng của Lớp Học Số." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RestorePage,
});

function RestorePage() {
  const user = useTeacher();
  if (!STANDBY) return <p className="p-6">{NOT_STANDBY}</p>;
  return (
    <TeacherShell current="restore">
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
        <RestoreRoom userId={user.id} />
      )}
    </TeacherShell>
  );
}
