// The student's home page: boards given to their class, to look back at and copy.
import { useEffect, useState } from "react";
import { Presentation } from "lucide-react";
import { myBoards } from "@/lib/board/board.functions";
import type { StudentBoard } from "@/lib/board/board.server";

const day = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
});

export function MyBoards({ token }: { token: string }) {
  const [list, setList] = useState<StudentBoard[]>([]);
  useEffect(() => {
    myBoards({ data: { token } }).then(setList, () => undefined);
  }, [token]);
  if (!list.length) return null;
  return (
    <section className="site-card p-4">
      <h2 className="mb-2 flex items-center gap-2 font-semibold">
        <Presentation size={18} />
        Bảng viết của thầy cô
      </h2>
      <ul className="grid gap-1">
        {list.slice(0, 20).map((b) => (
          <li key={b.key}>
            <a
              className="flex justify-between gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted"
              href={`/xem-sua-bai#${b.key}`}
              target="_blank"
              rel="noreferrer"
            >
              <span className="font-medium text-primary">{b.title}</span>
              <span className="shrink-0 text-muted-foreground">
                {b.written > 0 && `${b.written} câu · `}
                {day.format(b.at)}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
