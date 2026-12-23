// "Việc cần làm" on the student's home: what is due, soonest first.
import type { MyAssignment } from "./attempt.functions";
import type { MyHwItem } from "@/lib/homework/homework.server";

export interface Todo {
  key: string;
  what: "exam" | "homework" | "fix";
  id: string;
  title: string;
  detail: string;
  due: string;
  /** due within a day */
  soon: boolean;
}

export function studentTodo(exams: MyAssignment[], homework: MyHwItem[], now = Date.now()): Todo[] {
  const soon = (iso: string) => new Date(iso).getTime() - now < 86_400_000;
  const list: Todo[] = [];
  for (const a of exams) {
    const open = new Date(a.opensAt).getTime() <= now && new Date(a.closesAt).getTime() > now;
    // a second try one may take is no duty; a paper left half done is
    if (a.inProgressId || (open && a.canStart && (a.attemptsUsed === 0 || a.grant)))
      list.push({
        key: `e${a.id}`,
        what: "exam",
        id: a.id,
        title: a.title,
        detail: a.inProgressId ? "Bài thi đang làm dở" : "Bài thi đang mở",
        due: a.closesAt,
        soon: soon(a.closesAt),
      });
  }
  for (const h of homework) {
    if (h.state !== "open" || h.done >= h.total) continue;
    list.push({
      key: `h${h.id}`,
      what: h.correction ? "fix" : "homework",
      id: h.id,
      title: h.title,
      detail: `${h.correction ? "Sửa bài" : "Bài về nhà"}: đã làm ${h.done}/${h.total} câu`,
      due: h.closesAt,
      soon: soon(h.closesAt),
    });
  }
  return list.sort((a, b) => a.due.localeCompare(b.due));
}
