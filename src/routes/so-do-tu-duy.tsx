import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { MindMapPage, validOpen } from "@/components/mindmap/MindMapPage";
import { GRADES, type Grade } from "@/lib/mindmap/book";

const DESCRIPTION =
  "Sơ đồ tư duy Toán 10, 11, 12 theo chương, theo bài; chỉnh sửa và tạo sơ đồ mới.";
export const Route = createFileRoute("/so-do-tu-duy")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sơ đồ tư duy · Lớp Học Số" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Sơ đồ tư duy" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { khoi?: number; mo?: string } => {
    const khoi = Number(s["khoi"]);
    const mo = validOpen(s["mo"]);
    return {
      ...((GRADES as readonly number[]).includes(khoi) ? { khoi } : {}),
      ...(mo ? { mo } : {}),
    };
  },
  component: Page,
});

function Page() {
  const user = useTeacher();
  const { khoi = 11, mo = "" } = Route.useSearch();
  const navigate = useNavigate();
  return (
    <TeacherShell current="mindmaps" title="Sơ đồ tư duy">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để dùng sơ đồ tư duy.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <MindMapPage
          userId={user.id}
          grade={khoi as Grade}
          open={mo}
          onGo={(g, open) =>
            void navigate({
              to: "/so-do-tu-duy",
              search: { khoi: g, ...(open ? { mo: open } : {}) },
            })
          }
        />
      )}
    </TeacherShell>
  );
}
