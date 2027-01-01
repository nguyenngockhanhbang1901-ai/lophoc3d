import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { BackupRoom } from "@/components/backup/BackupRoom";

export const Route = createFileRoute("/sao-luu")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sao lưu · Lớp Học Số" },
      {
        name: "description",
        content: "Tải toàn bộ dữ liệu của web về máy của giáo viên.",
      },
      { property: "og:title", content: "Sao lưu · Lớp Học Số" },
      { property: "og:description", content: "Tải dữ liệu của web về máy." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BackupPage,
});

function BackupPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="backup">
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
        <BackupRoom />
      )}
    </TeacherShell>
  );
}
