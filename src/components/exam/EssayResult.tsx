// The two parts of a paper exam that has a written part: the points of each, and what was lost.
import type { EssayPart } from "@/lib/exam/review.server";
import { formatPoints } from "@/lib/exam/matrix";

export const essayWords = (e: EssayPart): string =>
  `Trắc nghiệm ${e.objective === null ? "—" : formatPoints(e.objective)}/${formatPoints(e.objectiveMax)}, tự luận ${
    e.got === null
      ? "chờ thầy cô duyệt"
      : `${formatPoints(e.got)}/${formatPoints(e.points)}${e.mark && !e.mark.paper ? " (không có bài)" : ""}`
  }`;

export function EssayResult({ essay: e }: { essay: EssayPart }) {
  return (
    <section className="grid gap-2 rounded-lg border bg-card p-3 text-sm">
      <p className="font-semibold">{essayWords(e)}</p>
      {e.mark && e.mark.items.length > 0 && (
        <ul className="grid gap-2">
          {e.mark.items.map((i) => (
            <li key={i.id}>
              <b>Tự luận câu {i.id.replace(/^IV\./, "")}</b>: {formatPoints(i.got)}/
              {formatPoints(i.max)} điểm
              {i.notes.map((n, k) => (
                <p key={k} className="text-muted-foreground">
                  {n}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
      {e.mark?.comment && <p>Lời phê: {e.mark.comment}</p>}
    </section>
  );
}
