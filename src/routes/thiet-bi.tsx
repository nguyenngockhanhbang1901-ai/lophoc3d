import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherDevices } from "@/components/exam/TeacherDevices";
import { TeacherShell } from "@/components/site/TeacherShell";

export const Route = createFileRoute("/thiet-bi")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Quản lý thiết bị · Thi online" },
      {
        name: "description",
        content: "Kiểm soát đăng nhập theo thiết bị cho tài khoản thi online của học sinh.",
      },
      { property: "og:title", content: "Thi online · Quản lý thiết bị" },
      {
        property: "og:description",
        content: "Mở khóa, thu hồi thiết bị và xem lịch sử đăng nhập của học sinh.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherDevicesPage,
});

function TeacherDevicesPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="devices" title="Quản lý thiết bị">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để quản lý thiết bị của học sinh.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <TeacherDevices />
      )}
    </TeacherShell>
  );
}
