import { createFileRoute } from "@tanstack/react-router";
import { HomeroomFrame } from "@/components/homeroom/HomeroomFrame";
import { FeesPage } from "@/components/homeroom/FeesPage";

export const Route = createFileRoute("/chu-nhiem/thu-chi")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Thu chi · Lớp Học Số" },
      {
        name: "description",
        content: "Các khoản thu của lớp, miễn giảm, em còn thiếu và khoản chi.",
      },
    ],
  }),
  component: () => (
    <HomeroomFrame current="hr-fees" title="Thu chi">
      {(ctx) => <FeesPage {...ctx} />}
    </HomeroomFrame>
  ),
});
