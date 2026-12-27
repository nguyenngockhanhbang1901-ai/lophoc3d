import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { TeacherShell } from "@/components/site/TeacherShell";
import { GameLibrary } from "@/components/slides/GameLibrary";

const DESCRIPTION =
  "Trò chơi mẫu củng cố kiến thức: thi theo tổ hoặc cá nhân, chơi trực tiếp trên lớp hoặc chèn vào bài giảng.";
export const Route = createFileRoute("/tro-choi")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Trò chơi mẫu · Lớp Học Số" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Trò chơi mẫu" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Page,
});

function Page() {
  const user = useTeacher();
  return (
    <TeacherShell current="games" title="Trò chơi mẫu">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để tạo trò chơi.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <GameLibrary userId={user.id} />
      )}
    </TeacherShell>
  );
}
