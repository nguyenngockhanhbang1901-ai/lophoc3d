import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StudentPlay, TeacherPlay } from "@/components/slides/PlayGame";
import { useTeacher } from "@/components/slides/use-teacher";

export const Route = createFileRoute("/choi")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Trò chơi · Lớp Học Số" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

function Page() {
  const [asked] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    return { code: (p.get("ma") ?? "").trim().toUpperCase(), lesson: p.get("bai") ?? "" };
  });
  return asked.code ? <StudentPlay code={asked.code} /> : <Teacher lesson={asked.lesson} />;
}

function Teacher({ lesson }: { lesson: string }) {
  const user = useTeacher();
  if (user === undefined)
    return <p className="py-16 text-center text-muted-foreground">Đang mở trò chơi…</p>;
  if (user === null)
    return (
      <div className="grid justify-items-center gap-4 py-16">
        <p>Đăng nhập tài khoản giáo viên để mở trò chơi.</p>
        <Button asChild>
          <Link to="/auth">Đăng nhập giáo viên</Link>
        </Button>
      </div>
    );
  return <TeacherPlay userId={user.id} lessonKey={lesson} />;
}
