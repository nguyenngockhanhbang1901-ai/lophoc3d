import { createFileRoute } from "@tanstack/react-router";
import { HomeroomFrame } from "@/components/homeroom/HomeroomFrame";
import { BookPage } from "@/components/homeroom/BookPage";

export const Route = createFileRoute("/chu-nhiem/so")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sổ chủ nhiệm · Lớp Học Số" },
      {
        name: "description",
        content: "Sổ chủ nhiệm theo từng năm học, lấy số liệu từ web, xuất PDF và Word.",
      },
    ],
  }),
  component: () => (
    <HomeroomFrame current="hr-book" title="Sổ chủ nhiệm">
      {(ctx) => <BookPage {...ctx} />}
    </HomeroomFrame>
  ),
});
