// Every student's points question by question in one table: put a point right without opening the
// paper, or give the whole class a question back.
import { useState } from "react";
import { RotateCcw, Undo2 } from "lucide-react";
import {
  paperTotal,
  setScore,
  sheetFor,
  vn,
  type Item,
  type Job,
  type Paper,
} from "@/lib/marking/marking";
import { NumberInput } from "../exam/NumberInput";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";

const STEPS = [-0.5, -0.25, 0.25, 0.5];
const label = (i: Item) => (/^\d/.test(i.id) ? `Câu ${i.id}` : i.id);

export function ScoreTable({
  job,
  papers,
  nameOf,
  exam,
  onChange,
  onClose,
}: {
  job: Job;
  /** marked ones, in the order of the list */
  papers: Paper[];
  nameOf: (p: Paper) => string;
  exam: boolean;
  onChange: (p: Paper) => void;
  onClose: () => void;
}) {
  const sheets = job.sheets.filter((s) => papers.some((p) => sheetFor(job.sheets, p.code) === s));
  const [code, setCode] = useState(sheets[0]?.code ?? "");
  const sheet = sheets.find((s) => s.code === code) ?? sheets[0];
  const items = sheet?.items ?? [];
  const [picked, setPicked] = useState("");
  const item = items.find((i) => i.id === picked) ?? items[0];
  const [past, setPast] = useState<Paper[][]>([]);
  const list = papers.filter((p) => sheetFor(job.sheets, p.code) === sheet && p.results.length);
  const skipped = papers.filter((p) => !p.results.length).length;

  const scoreOf = (p: Paper, i: Item) => p.results.find((r) => r.id === i.id)?.score ?? 0;
  const change = (next: Paper[]) => {
    const moved = next.filter((p) => !list.includes(p));
    if (!moved.length) return;
    setPast((l) => [...l.slice(-19), list.filter((p) => moved.some((m) => m.id === p.id))]);
    moved.forEach(onChange);
  };
  const whole = (i: Item, to: (now: number) => number) =>
    change(
      list.map((p) =>
        to(scoreOf(p, i)) === scoreOf(p, i) ? p : setScore(p, i, to(scoreOf(p, i))),
      ),
    );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[94dvh] max-w-5xl flex-col gap-3">
        <DialogTitle>Điều chỉnh điểm</DialogTitle>
        <DialogDescription>
          Sửa thẳng vào ô, web tự cộng lại và tự lưu. Ô Tổng: gõ số vào là lấy đúng điểm đó.
          {exam && " Bài đã duyệt thì điểm bài thi của em đó đổi theo ngay."}
          {skipped > 0 && ` ${skipped} bài chấm bằng bút không có điểm từng câu nên không ở đây.`}
        </DialogDescription>
        {sheets.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Mã đề
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={sheet?.code}
              onChange={(e) => setCode(e.target.value)}
            >
              {sheets.map((s) => (
                <option key={s.code}>{s.code}</option>
              ))}
            </select>
          </label>
        )}
        {item && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-2 text-sm">
            <label className="flex items-center gap-2 font-medium">
              Cả lớp
              <select
                className="h-8 rounded-md border bg-background px-2 font-normal"
                aria-label="Câu sửa cho cả lớp"
                value={item.id}
                onChange={(e) => setPicked(e.target.value)}
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {label(i)}
                  </option>
                ))}
              </select>
            </label>
            {STEPS.map((d) => (
              <Button
                key={d}
                size="sm"
                variant="outline"
                onClick={() =>
                  whole(item, (s) =>
                    Math.min(item.max, Math.max(0, Math.round((s + d) * 1000) / 1000)),
                  )
                }
              >
                {d > 0 ? "+" : "−"}
                {vn(Math.abs(d))}
              </Button>
            ))}
            <Button size="sm" variant="outline" onClick={() => whole(item, () => item.max)}>
              Cho đủ điểm
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              disabled={!past.length}
              onClick={() => {
                past.at(-1)!.forEach(onChange);
                setPast((l) => l.slice(0, -1));
              }}
            >
              <Undo2 />
              Hoàn tác
            </Button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-card">
              <tr className="border-b">
                <th className="sticky left-0 bg-card p-2 text-left">Học sinh</th>
                {items.map((i) => (
                  <th key={i.id} className="whitespace-nowrap p-2 text-center">
                    {label(i)}
                    <span className="block text-xs font-normal text-muted-foreground">
                      /{vn(i.max)}
                    </span>
                  </th>
                ))}
                <th className="p-2 text-center">Tổng</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p, n) => {
                const name = nameOf(p) || `Bài ${n + 1}`;
                const t = paperTotal(p, items);
                const one = (next: Paper) => change(list.map((x) => (x === p ? next : x)));
                return (
                  <tr key={p.id} className="border-b last:border-0">
                    <th className="sticky left-0 max-w-36 truncate bg-card p-2 text-left font-medium sm:max-w-56">
                      {name}
                    </th>
                    {items.map((i) => {
                      const s = scoreOf(p, i);
                      return (
                        <td key={i.id} className="p-1 text-center">
                          <NumberInput
                            className={`mx-auto h-8 w-16 px-1 text-center ${s < i.max ? "text-red-700" : ""}`}
                            label={`${label(i)} của ${name}`}
                            min={0}
                            max={i.max}
                            step={0.25}
                            value={s}
                            onChange={(v) => one(setScore(p, i, v))}
                          />
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap p-1 text-center">
                      <NumberInput
                        className={`inline-block h-8 w-16 px-1 text-center font-bold ${p.own === undefined ? "" : "border-amber-400 bg-amber-50"}`}
                        label={`Tổng điểm của ${name}`}
                        min={0}
                        max={t.max}
                        step={0.25}
                        value={t.got}
                        onChange={(own) => one({ ...p, own: Math.round(own * 100) / 100 })}
                      />
                      {p.own !== undefined && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7"
                          title="Đang dùng điểm tự ghi. Bấm để cộng lại từ các câu"
                          aria-label={`Cộng lại từ các câu cho ${name}`}
                          onClick={() => one({ ...p, own: undefined })}
                        >
                          <RotateCcw />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Tổng có nền vàng là điểm tự ghi: sửa điểm từng câu không làm đổi tổng đó.
        </p>
      </DialogContent>
    </Dialog>
  );
}
