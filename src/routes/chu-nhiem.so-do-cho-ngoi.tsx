import { createFileRoute } from "@tanstack/react-router";
import { SeatingPage } from "@/components/homeroom/SeatingPage";

export const Route = createFileRoute("/chu-nhiem/so-do-cho-ngoi")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sơ đồ chỗ ngồi · Lớp Học Số" },
      {
        name: "description",
        content: "Chia chỗ ngồi, điểm danh và cộng trừ điểm ngay trên sơ đồ lớp.",
      },
    ],
  }),
  component: SeatingPage,
});
