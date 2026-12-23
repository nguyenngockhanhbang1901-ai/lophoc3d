// A question on its sheet: read as text, or the pictures cut from the file.
import type { BoardItem } from "@/lib/board/board";
import { QuestionView } from "../exam/ExamMath";

export function BoardQuestion({ item, shown }: { item: BoardItem; shown: boolean }) {
  return (
    <div className="board-question">
      <h2>
        {item.label}
        {item.wrong !== null && <span className="wrong">{item.wrong}% làm sai</span>}
      </h2>
      {item.body && <QuestionView body={item.body} showAnswer={shown} />}
      {item.pictures.map((p) => (
        <img key={p} src={p} alt={item.label} draggable={false} />
      ))}
      {shown && item.solution.length > 0 && (
        <div className="solution">
          {item.solution.map((p) => (
            <img key={p} src={p} alt={`Lời giải ${item.label}`} draggable={false} />
          ))}
        </div>
      )}
    </div>
  );
}
