import { createFileRoute } from "@tanstack/react-router";
import { HomeroomFrame } from "@/components/homeroom/HomeroomFrame";
import { InfoPage } from "@/components/homeroom/InfoPage";

export const Route = createFileRoute("/chu-nhiem/thong-tin")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Thu thập thông tin · Lớp Học Số" },
      {
        name: "description",
        content: "Học sinh tự nhập thông tin và ảnh, web tổng hợp thành danh sách lớp.",
      },
    ],
  }),
  component: () => (
    <HomeroomFrame current="hr-info" title="Thu thập thông tin">
      {(ctx) => <InfoPage {...ctx} />}
    </HomeroomFrame>
  ),
});
