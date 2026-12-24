// "Thẻ công thức" (student): a card shows the question, a tap turns it; what was forgotten comes
// back in the same round, what was known after some days.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { ExamMath } from "@/components/exam/ExamMath";
import { vnToday } from "@/lib/homeroom/periods";
import { CARDS, CHAPTERS } from "@/lib/study/cards";
import { dueCards, knownIn, type Study } from "@/lib/study/study";
import { myCardDone, myCards } from "@/lib/study/study.functions";

const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");
const byId = new Map(CARDS.map((c) => [c.id, c]));

export function FormulaCards({ token }: { token: string }) {
  const load = useServerFn(myCards);
  const done = useServerFn(myCardDone);
  const [study, setStudy] = useState<Study | null>(null);
  /** the round: cards still to go through, the first one on screen */
  const [round, setRound] = useState<string[] | null>(null);
  const [turned, setTurned] = useState(false);
  const [seen, setSeen] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    load({ data: { token } })
      .then((r) => setStudy(r.study))
      .catch((e) => setError(message(e)));
  }, [load, token]);
  const today = vnToday();
  if (!study)
    return error ? (
      <p className="error-note">{error}</p>
    ) : (
      <p className="text-sm text-muted-foreground">Đang tải…</p>
    );

  function start(chapter: number | null, all = false) {
    const ids = all
      ? CARDS.filter((c) => c.chapter === chapter).map((c) => c.id)
      : dueCards(study!, today, chapter);
    setRound(ids);
    setSeen(0);
    setTurned(false);
    setError("");
  }
  async function answer(knew: boolean) {
    const id = round![0]!;
    setBusy(true);
    setError("");
    try {
      const r = await done({ data: { token, id, knew } });
      setStudy(r.study);
      setRound((l) => (knew ? l!.slice(1) : [...l!.slice(1), id]));
      if (knew) setSeen((n) => n + 1);
      setTurned(false);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const card = round?.length ? byId.get(round[0]!) : undefined;
  if (round)
    return (
      <div className="mx-auto grid max-w-xl gap-4">
        <div className="flex items-center text-sm text-muted-foreground">
          <span className="flex-1">
            {card ? `Còn ${round.length} thẻ, đã nhớ ${seen}` : `Đã nhớ ${seen} thẻ`}
          </span>
          <Button size="sm" variant="ghost" onClick={() => setRound(null)}>
            {card ? "Dừng" : "Về danh sách"}
          </Button>
        </div>
        {error && <p className="error-note">{error}</p>}
        {card ? (
          <>
            <button
              type="button"
              aria-expanded={turned}
              onClick={() => setTurned(true)}
              className="grid min-h-64 place-content-center gap-5 rounded-2xl border-2 bg-card p-5 text-center text-lg shadow-sm"
            >
              <span className="text-xs text-muted-foreground">{CHAPTERS[card.chapter]}</span>
              <ExamMath text={card.front} />
              {turned ? (
                <span className="border-t pt-5 text-emerald-800">
                  <ExamMath text={card.back} />
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">
                  Nhớ lại công thức rồi chạm để xem
                </span>
              )}
            </button>
            {turned ? (
              <div className="grid grid-cols-2 gap-3">
                <Button
                  size="lg"
                  variant="outline"
                  className="border-red-300 text-red-800"
                  disabled={busy}
                  onClick={() => void answer(false)}
                >
                  Chưa nhớ
                </Button>
                <Button size="lg" disabled={busy} onClick={() => void answer(true)}>
                  Đã nhớ
                </Button>
              </div>
            ) : (
              <Button size="lg" onClick={() => setTurned(true)}>
                Xem đáp án
              </Button>
            )}
          </>
        ) : (
          <p className="rounded-xl border border-emerald-300 bg-emerald-50 p-6 text-center font-semibold text-emerald-900">
            Xong lượt này rồi. Thẻ sẽ quay lại đúng ngày để em ôn.
          </p>
        )}
      </div>
    );

  const due = dueCards(study, today, null);
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <section className="site-card grid gap-3 p-4">
        <h2 className="text-lg font-semibold">Thẻ công thức Toán 11</h2>
        <p className="text-sm text-muted-foreground">
          Nhớ được thì thẻ quay lại sau 1, 3, 7, 14 rồi 30 ngày. Quên thì học lại ngay. Đã thuộc{" "}
          <b>
            {knownIn(study, null)}/{CARDS.length}
          </b>{" "}
          thẻ.
        </p>
        <Button className="justify-self-start" disabled={!due.length} onClick={() => start(null)}>
          {due.length ? `Ôn hôm nay (${due.length} thẻ)` : "Hôm nay đã ôn xong"}
        </Button>
      </section>
      <ul className="grid gap-3 sm:grid-cols-2">
        {Object.entries(CHAPTERS).map(([n, title]) => {
          const chapter = Number(n);
          const all = CARDS.filter((c) => c.chapter === chapter).length;
          const known = knownIn(study, chapter);
          const now = dueCards(study, today, chapter).length;
          return (
            <li key={n} className="site-card grid gap-2 p-4">
              <b className="text-sm">{title}</b>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${(known / all) * 100}%` }}
                />
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="flex-1 text-muted-foreground">
                  Thuộc {known}/{all}
                </span>
                <Button size="sm" variant="outline" onClick={() => start(chapter, !now)}>
                  {now ? `Ôn ${now} thẻ` : "Xem lại"}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
