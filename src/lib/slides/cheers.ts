// The funny faces and comments that pop up on the race now and then (pure). Whether one shows is
// fixed by the player and the moment of the answer, so the projector and the devices agree and a
// redraw never changes it. Kept kind: a wrong answer is teased, never the student.
export type Cheer = { icon: string; text: string };

/** One answer in this many gets a comment. */
export const CHEER_EVERY = 4;
export const CHEER_MS = 5000;
/** At most this many at once on the board. */
export const CHEERS_AT_ONCE = 2;

export const RIGHT_CHEERS: readonly Cheer[] = [
  { icon: "🚀", text: "Bay luôn!" },
  { icon: "🔥", text: "Cháy quá!" },
  { icon: "😎", text: "Dễ như ăn kẹo!" },
  { icon: "🎉", text: "Quá đỉnh!" },
  { icon: "💪", text: "Tăng tốc nào!" },
  { icon: "🧠", text: "Não to rồi đó!" },
  { icon: "🐆", text: "Nhanh như báo!" },
  { icon: "👏", text: "Vỗ tay cái nào!" },
  { icon: "🤩", text: "Ai mà giỏi vậy!" },
  { icon: "🍀", text: "Hên hay giỏi đây?" },
];
export const WRONG_CHEERS: readonly Cheer[] = [
  { icon: "🙈", text: "Ối, trượt chân!" },
  { icon: "🍌", text: "Giẫm vỏ chuối rồi!" },
  { icon: "🐢", text: "Từ từ thôi nào!" },
  { icon: "😅", text: "Suýt đúng rồi!" },
  { icon: "🤔", text: "Hình như sai sai…" },
  { icon: "🛠️", text: "Trục trặc xíu!" },
  { icon: "🌧️", text: "Mưa rồi, chạy tiếp!" },
  { icon: "🥲", text: "Không sao, làm lại!" },
  { icon: "🧭", text: "Lạc đường xíu!" },
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

type Event = { ok: boolean; at: number } | null;

export function cheerOf(seed: string, event: Event, now: number): Cheer | null {
  if (!event || now < event.at || now - event.at > CHEER_MS) return null;
  const h = hash(`${seed}:${event.at}`);
  if (h % CHEER_EVERY) return null;
  const list = event.ok ? RIGHT_CHEERS : WRONG_CHEERS;
  return list[Math.floor(h / CHEER_EVERY) % list.length]!;
}

/** The comments on a board right now, by player: the newest few. */
export function boardCheers(
  rows: readonly { id: string; event: Event }[],
  now: number,
): Map<string, Cheer> {
  return new Map(
    rows
      .flatMap((r) => {
        const c = cheerOf(r.id, r.event, now);
        return c ? [{ id: r.id, c, at: r.event!.at }] : [];
      })
      .sort((a, b) => b.at - a.at)
      .slice(0, CHEERS_AT_ONCE)
      .map((x) => [x.id, x.c] as const),
  );
}
