import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTeacher } from "@/components/slides/use-teacher";
import { useState } from "react";
import { FormulaConverter } from "@/components/doctools/FormulaConverter";
import { LatexToWord } from "@/components/doctools/LatexToWord";
import { TeacherShell } from "@/components/site/TeacherShell";

export const Route = createFileRoute("/xu-ly-van-ban")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Xử lý văn bản · Lớp Học Số" },
      {
        name: "description",
        content:
          "Chuyển LaTeX sang Word, chuyển công thức trong file Word giữa Equation và MathType.",
      },
      { property: "og:title", content: "Xử lý văn bản" },
      {
        property: "og:description",
        content:
          "Chuyển LaTeX sang Word, chuyển công thức trong file Word giữa Equation và MathType.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DocToolsPage,
});

function DocToolsPage() {
  const user = useTeacher();
  return (
    <TeacherShell current="doctools" title="Xử lý văn bản">
      {user === undefined ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : user === null ? (
        <div className="mx-auto max-w-sm py-10 text-center">
          <p className="mb-4">Đăng nhập tài khoản giáo viên để dùng công cụ.</p>
          <Button asChild>
            <Link to="/auth">
              <GraduationCap />
              Đăng nhập giáo viên
            </Link>
          </Button>
        </div>
      ) : (
        <div className="mx-auto max-w-3xl">
          <Tools />
        </div>
      )}
    </TeacherShell>
  );
}

const TOOLS = [
  ["latex", "LaTeX sang Word"],
  ["formula", "Equation ↔ MathType"],
] as const;
function Tools() {
  const [tool, setTool] = useState<(typeof TOOLS)[number][0]>("latex");
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Công cụ">
        {TOOLS.map(([k, name]) => (
          <button
            key={k}
            type="button"
            aria-pressed={tool === k}
            onClick={() => setTool(k)}
            className={`rounded-full border px-4 py-2 text-sm font-medium ${tool === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
          >
            {name}
          </button>
        ))}
        <Link
          to="/pdf-sang-word"
          className="rounded-full border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"
        >
          PDF sang Word
        </Link>
        <Link
          to="/tron-de"
          className="rounded-full border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"
        >
          Trộn đề
        </Link>
      </div>
      {/* both stay, so changing over does not lose a file being worked on */}
      <div hidden={tool !== "latex"}>
        <LatexToWord />
      </div>
      <div hidden={tool !== "formula"}>
        <FormulaConverter />
      </div>
    </div>
  );
}
