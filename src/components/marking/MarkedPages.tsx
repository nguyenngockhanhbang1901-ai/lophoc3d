// A marked paper to look at, nothing to change: the photo with the signs, points and remarks.
import { useEffect, useMemo, useState } from "react";
import type { Item, Paper } from "@/lib/marking/marking";
import { HAND, PHOTO, PRINT, SOFT, layoutPaper, type Heading } from "@/lib/marking/layout";
import { fontsReady, measure } from "./paint";

export default function MarkedPages({
  paper,
  items,
  head,
  urls,
}: {
  paper: Paper;
  items: Item[];
  head: Heading;
  urls: Record<string, string>;
}) {
  const [ready, setReady] = useState(false);
  const [big, setBig] = useState(false);
  useEffect(() => void fontsReady().then(() => setReady(true)), []);
  const sheets = useMemo(
    () => (ready ? layoutPaper(paper, items, head, measure) : []),
    [ready, paper, items, head],
  );
  return (
    <div className="grid gap-2">
      <button
        type="button"
        className="justify-self-start text-sm text-primary underline"
        onClick={() => setBig(!big)}
      >
        {big ? "Thu nhỏ" : "Phóng to để đọc lời nhận xét"}
      </button>
      <div className="overflow-x-auto rounded-md border">
        <div className="grid gap-3" style={{ width: big ? "220%" : "100%" }}>
          {sheets.map((s, n) => (
            <svg
              key={paper.pages[n]!.path}
              className="block h-auto w-full bg-white"
              viewBox={`0 0 ${s.w} ${s.h}`}
              role="img"
              aria-label={`Bài đã chấm, trang ${n + 1}`}
            >
              <image
                href={urls[paper.pages[n]!.path]}
                x={0}
                y={s.head}
                width={PHOTO}
                height={s.photoH}
              />
              {s.shapes.map((x, i) =>
                x.t === "text" ? (
                  <text
                    key={i}
                    x={x.x}
                    y={x.y}
                    fill={x.color}
                    fontSize={x.size}
                    fontWeight={x.bold ? 700 : 400}
                    textAnchor={x.mid ? "middle" : "start"}
                    fontFamily={x.hand ? `${HAND}, ${PRINT}` : PRINT}
                  >
                    {x.s}
                  </text>
                ) : (
                  <path
                    key={i}
                    d={x.d}
                    fill="none"
                    stroke={x.color}
                    strokeWidth={x.w}
                    opacity={x.soft ? SOFT : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ),
              )}
            </svg>
          ))}
        </div>
      </div>
    </div>
  );
}
