// The student's home page: a warning when an average is low, the weekly goal and the badges.
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Award, Target, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatScore } from "@/lib/gradebook/scores";
import { needText } from "@/lib/gradebook/forecast";
import { mySetGoal, myStudy } from "@/lib/study/study.functions";
import type { studyOf } from "@/lib/study/study.server";

type Data = Awaited<ReturnType<typeof studyOf>>;

function Bar({ label, have, need }: { label: string; have: number; need: number }) {
  if (!need) return null;
  return (
    <div className="grid gap-1 text-sm">
      <div className="flex justify-between">
        <span>{label}</span>
        <b>
          {have}/{need}
        </b>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.min(have, need)}
        aria-valuemax={need}
      >
        <div
          className={`h-full rounded-full ${have >= need ? "bg-emerald-500" : "bg-primary"}`}
          style={{ width: `${Math.min(100, (have / need) * 100)}%` }}
        />
      </div>
    </div>
  );
}

export function StudyHome({ token, onGo }: { token: string; onGo: (tab: string) => void }) {
  const load = useServerFn(myStudy);
  const save = useServerFn(mySetGoal);
  const [data, setData] = useState<Data | null>(null);
  const [editing, setEditing] = useState(false);
  const [practice, setPractice] = useState(10);
  const [cards, setCards] = useState(20);
  const [error, setError] = useState("");
  const read = useCallback(
    () =>
      load({ data: { token } })
        .then(setData)
        .catch(() => undefined),
    [load, token],
  );
  useEffect(() => void read(), [read]);
  if (!data) return null;
  const got = data.badges.filter((b) => b.have >= b.need);
  const next = data.badges
    .filter((b) => b.have < b.need)
    .sort((a, b) => b.have / b.need - a.have / a.need);
  const box = (label: string, value: number, set: (n: number) => void, max: number) => (
    <label className="grid gap-1 text-sm">
      {label}
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        value={value}
        onChange={(e) => set(Math.max(0, Math.min(max, Math.round(Number(e.target.value)) || 0)))}
      />
    </label>
  );
  return (
    <>
      {data.low.map((l) => (
        <section
          key={l.subject}
          className="flex flex-wrap items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
          role="status"
        >
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="min-w-60 flex-1 text-sm">
            <p className="font-semibold">
              Điểm trung bình môn {l.subject} của em đang là {formatScore(l.average)}, dưới{" "}
              {formatScore(l.below)}
            </p>
            <p className="mt-0.5">
              {l.need.kind === "mark"
                ? `Để đạt ${formatScore(l.below)}, ${needText(l.need, l.coming)} điểm. Em luyện lại các câu đã sai và ôn công thức để kịp nhé.`
                : "Em luyện lại các câu đã sai và hỏi thầy cô những phần chưa hiểu nhé."}
            </p>
          </div>
          <Button size="sm" onClick={() => onGo("practice")}>
            Luyện lại câu sai
          </Button>
        </section>
      ))}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="site-card grid content-start gap-3 p-4">
          <div className="flex items-center gap-2">
            <Target size={18} className="text-primary" />
            <h3 className="flex-1 font-bold text-[color:var(--site-navy)]">Mục tiêu tuần này</h3>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setPractice(data.goal.practice);
                setCards(data.goal.cards);
                setError("");
                setEditing(true);
              }}
            >
              Đổi mục tiêu
            </Button>
          </div>
          <Bar label="Câu luyện lại" have={data.week.p} need={data.goal.practice} />
          <Bar label="Thẻ công thức đã ôn" have={data.week.c} need={data.goal.cards} />
          {data.met ? (
            <p className="text-sm font-semibold text-emerald-700">
              Em đã đạt mục tiêu tuần này. Giỏi lắm!
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {data.goal.practice > data.week.p && (
                <Button size="sm" variant="outline" onClick={() => onGo("practice")}>
                  Luyện câu sai
                </Button>
              )}
              {data.goal.cards > data.week.c && (
                <Button size="sm" variant="outline" onClick={() => onGo("cards")}>
                  Ôn thẻ công thức
                </Button>
              )}
            </div>
          )}
        </section>
        <section className="site-card grid content-start gap-3 p-4">
          <h3 className="flex items-center gap-2 font-bold text-[color:var(--site-navy)]">
            <Award size={18} className="text-amber-500" />
            Huy hiệu ({got.length}/{data.badges.length})
          </h3>
          {got.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {got.map((b) => (
                <li
                  key={b.key}
                  title={b.how}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900"
                >
                  <Award size={14} /> {b.name}
                </li>
              ))}
            </ul>
          )}
          <ul className="grid gap-1 text-sm text-muted-foreground">
            {next.slice(0, 3).map((b) => (
              <li key={b.key}>
                <b className="text-foreground">{b.name}:</b> {b.how}
                {b.need > 1 ? ` (${b.have}/${b.need})` : ""}
              </li>
            ))}
          </ul>
        </section>
      </div>
      {editing && (
        <Dialog open onOpenChange={(o) => !o && setEditing(false)}>
          <DialogContent className="max-w-sm">
            <DialogTitle>Mục tiêu mỗi tuần</DialogTitle>
            <DialogDescription>
              Tính từ thứ Hai đến Chủ nhật. Mỗi câu, mỗi thẻ tính một lần trong ngày.
            </DialogDescription>
            {box("Số câu luyện lại", practice, setPractice, 200)}
            {box("Số thẻ công thức", cards, setCards, 300)}
            {error && <p className="error-note">{error}</p>}
            <Button
              disabled={practice + cards === 0}
              onClick={() =>
                void save({ data: { token, goal: { practice, cards } } })
                  .then(() => {
                    setEditing(false);
                    void read();
                  })
                  .catch((e) => setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại"))
              }
            >
              Lưu mục tiêu
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
