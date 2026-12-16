import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Maximize } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SlideLessonView } from "@/components/slides/SlideLessonView";
import { Presenter, enterFullscreen } from "@/components/slides/Presenter";
import { parseSlideContent } from "@/lib/slides/model";
import { useTeacher } from "@/components/slides/use-teacher";
import { loadSlideLesson, type SlideLessonRow } from "@/lib/slides/storage";

export const Route = createFileRoute("/xem-bai")({
  ssr: false,
  validateSearch: (
    search: Record<string, unknown>,
  ): { lesson?: string; mode?: "lecture" | "presentation"; slide?: string } => ({
    ...(typeof search["lesson"] === "string" && search["lesson"]
      ? { lesson: search["lesson"] }
      : {}),
    ...(typeof search["slide"] === "string" && search["slide"] ? { slide: search["slide"] } : {}),
    ...(search["mode"] === "presentation" ? { mode: "presentation" as const } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Xem bài giảng · Lớp học Hình học 3D" },
      {
        name: "description",
        content: "Xem nhanh bài đang soạn ở chế độ bài giảng hoặc trình chiếu.",
      },
    ],
  }),
  component: ViewPage,
});

function ViewPage() {
  const { lesson: key = "", mode = "lecture", slide: startSlide } = Route.useSearch();
  const user = useTeacher();
  const [row, setRow] = useState<SlideLessonRow | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [presenting, setPresenting] = useState(false);
  const content = useMemo(() => (row ? parseSlideContent(row.content) : null), [row]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    loadSlideLesson(supabase, user.id, key)
      .then((r) => {
        if (!cancelled) setRow(r);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Không tải được bài học");
      });
    return () => {
      cancelled = true;
    };
  }, [user, key]);

  const start = useCallback(() => {
    // full screen must be asked for inside the click itself
    enterFullscreen();
    setPresenting(true);
  }, []);
  const stop = useCallback(() => {
    setPresenting(false);
    if (document.fullscreenElement) void document.exitFullscreen?.();
  }, []);

  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link to="/soan-bai" search={{ lesson: key }}>
        <ArrowLeft />
        Soạn bài giảng
      </Link>
    </Button>
  );
  if (user === undefined)
    return (
      <main className="mx-auto max-w-5xl p-4">
        <p role="status">Đang kiểm tra đăng nhập…</p>
      </main>
    );
  if (user === null)
    return (
      <main className="mx-auto max-w-5xl p-4">
        <p className="mb-3">Đăng nhập tài khoản giáo viên để xem bài.</p>
        <Button asChild>
          <Link to="/auth">Đăng nhập giáo viên</Link>
        </Button>
      </main>
    );
  if (error)
    return (
      <main className="mx-auto max-w-5xl p-4">
        {back}
        <p className="error-note" role="alert">
          {error}
        </p>
      </main>
    );
  if (row === undefined)
    return (
      <main className="mx-auto max-w-5xl p-4">
        <p role="status">Đang tải bài học…</p>
      </main>
    );
  if (row === null)
    return (
      <main className="mx-auto max-w-5xl p-4">
        {back}
        <p>Không tìm thấy bài học dạng slide này.</p>
      </main>
    );
  return (
    <main className="mx-auto max-w-[1500px] px-4 py-3">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        {back}
        <h1 className="mr-auto text-lg font-semibold">{row.title}</h1>
        <Button variant={mode === "lecture" ? "default" : "outline"} size="sm" asChild>
          <Link to="/xem-bai" search={{ lesson: key, mode: "lecture" }}>
            Bài giảng
          </Link>
        </Button>
        <Button variant={mode === "presentation" ? "default" : "outline"} size="sm" asChild>
          <Link to="/xem-bai" search={{ lesson: key, mode: "presentation" }}>
            Trình chiếu
          </Link>
        </Button>
      </header>
      {mode === "presentation" ? (
        <div className="flex flex-col items-center gap-3 py-16">
          <p>
            Trình chiếu toàn màn hình: Enter, → hoặc bấm chuột để hiện bước kế tiếp, ← lùi một bước,
            gõ số slide rồi Enter để nhảy đến slide đó, Esc để thoát.
          </p>
          <Button size="lg" onClick={start}>
            <Maximize />
            Bắt đầu trình chiếu
          </Button>
        </div>
      ) : (
        <div className="w-full">
          <SlideLessonView content={row.content} reserve={200} />
        </div>
      )}
      {presenting && content ? (
        <Presenter content={content} startSlideId={startSlide} onClose={stop} />
      ) : null}
    </main>
  );
}
