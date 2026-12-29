// "Đồng đội cùng làm": every member sees the choices of a question in an order of their own, so
// "chọn B" from the one who worked it out helps nobody who has not read it. Everything stored and
// counted stays in the order of the question itself; only what a device shows and sends is turned.
import { OPTION_LETTERS } from "@/lib/exam/questions";
import type { GameQuestion } from "./game";
import type { PublicQuestion } from "./game-run";
import { textHash } from "./game-teams";

/** place on the device → place in the question; null: shown as it is */
export type Order = readonly number[] | null;

/** "Cả A và B đúng", "Tất cả các đáp án trên": such choices only make sense where they stand. */
const FIXED_OPTION =
  /(?<!\p{L})(?:(?:cả|không|hai|ba)\s[^.]{0,30}[A-D]\s*(?:,|và|hoặc)\s*[A-D](?!\p{L})|(?:phương án|đáp án|câu)\s+[A-D](?!\p{L})|(?:tất cả|cả (?:hai|ba|bốn))\s[^.]{0,30}đều\s+(?:đúng|sai)|(?:tất cả|cả|không)\s[^.]{0,20}(?:phương án|đáp án|câu|ý|khẳng định|trường hợp)\s[^.]{0,12}trên(?!\p{L})|tất cả đều (?:đúng|sai))/iu;
const REFERS = /(?<!\p{L})(?:ý|câu|mệnh đề|khẳng định)\s+[a-d](?:\)|\s|,|\.|$)/iu;

export function orderFor(q: GameQuestion, seed: string): Order {
  if (q.data.kind === "mcq") {
    if (q.data.options.some((o) => FIXED_OPTION.test(o))) return null;
  } else if (q.data.kind === "tf") {
    if (q.data.statements.some((s) => REFERS.test(s))) return null;
  } else return null;
  const order = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) {
    const j = textHash(`${seed}|${i}`) % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

const turned = <T>(list: readonly T[], order: readonly number[]) => order.map((k) => list[k]!);

/** The question as this member sees it. */
export function turnQuestion(q: PublicQuestion, order: Order): PublicQuestion {
  if (!order || (q.kind !== "mcq" && q.kind !== "tf")) return q;
  const media = q.optionMedia
    ? { optionMedia: turned(q.optionMedia, order) as unknown as NonNullable<typeof q.optionMedia> }
    : {};
  return q.kind === "mcq"
    ? { ...q, options: turned(q.options, order), ...media }
    : { ...q, statements: turned(q.statements, order), ...media };
}

/** What the member pressed, in the question's own order. */
export function toStored(q: GameQuestion, answer: string, order: Order): string {
  if (!order) return answer;
  if (q.data.kind === "mcq") {
    const at = OPTION_LETTERS.indexOf(answer as (typeof OPTION_LETTERS)[number]);
    return at < 0 ? answer : OPTION_LETTERS[order[at]!]!;
  }
  if (q.data.kind !== "tf" || answer.length !== 4) return answer;
  return [0, 1, 2, 3].map((k) => answer[order.indexOf(k)]).join("");
}
/** A stored answer as this member's screen letters it. */
export function toShown(q: GameQuestion, answer: string, order: Order): string {
  if (!order) return answer;
  if (q.data.kind === "mcq") {
    const at = OPTION_LETTERS.indexOf(answer as (typeof OPTION_LETTERS)[number]);
    return at < 0 ? answer : OPTION_LETTERS[order.indexOf(at)]!;
  }
  return q.data.kind === "tf" && answer.length === 4 ? turned([...answer], order).join("") : answer;
}
/** The words of a chosen option: letters differ from phone to phone, the words do not. */
export function optionText(q: GameQuestion, answer: string): string {
  if (q.data.kind !== "mcq") return "";
  const at = OPTION_LETTERS.indexOf(answer as (typeof OPTION_LETTERS)[number]);
  return at < 0 ? "" : (q.data.options[at] ?? "");
}
