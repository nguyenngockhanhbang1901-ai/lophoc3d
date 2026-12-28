// Excel export of one slide activity's results, only when the teacher presses "Xuất Excel".
// gameResultSheets is pure (tested); downloadGameResults writes the file in the browser.
import type { TeacherRunView } from "./game-run.server";
import { GAME_KIND_LABEL, QUESTION_KIND_LABEL } from "./game";
import {
  answerText,
  finishedCount,
  gameRanking,
  gameStepConfig,
  isCorrect,
  keyText,
  photoIdOf,
} from "./game-run";

type Cell =
  | string
  | number
  | null
  | { value: string | number; fontWeight?: "bold"; backgroundColor?: string; wrap?: boolean };
export type Sheet = { sheet: string; data: Cell[][]; columns: { width: number }[] };

const RIGHT = "#D9F2E1";
const WRONG = "#FBE0E0";
const head = (text: string): Cell => ({
  value: text,
  fontWeight: "bold",
  backgroundColor: "#E8EEF7",
});

/** Vietnam time, e.g. 30/11/2026 09:05:12. */
function vnTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(Date.parse(iso) + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

/** Seconds spent on the questions a player answered (time-outs not counted). */
function answeredSeconds(p: TeacherRunView["players"][number]): number {
  let ms = 0;
  p.progress.timings.forEach((t, i) => {
    if (p.progress.answers[i] && t.started_at && t.ended_at)
      ms += Date.parse(t.ended_at) - Date.parse(t.started_at);
  });
  return Math.round(ms / 1000);
}

export function gameResultSheets(view: TeacherRunView, title: string, now: number): Sheet[] {
  const { game, players } = view;
  const startedAt = view.run.startedAt;
  const config = gameStepConfig(game);
  const who = game.grouping === "team" ? "Tổ" : "Học sinh";
  const race = game.kind === "race";
  const rank = new Map(
    race && startedAt
      ? gameRanking(
          game,
          players.map((p) => ({ id: p.id, label: p.label, progress: p.progress })),
          startedAt,
          now,
        ).map((r, i) => [r.id, i + 1])
      : [],
  );
  const essays = game.questions.filter((q) => q.data.kind === "essay").length;
  const graded = game.questions.length - essays;

  const ordered = race
    ? [...players].sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99))
    : players;
  const summary: Cell[][] = [
    [{ value: title, fontWeight: "bold" }],
    [
      `${GAME_KIND_LABEL[game.kind]} · ${game.grouping === "team" ? "theo tổ" : "cá nhân"} · ${game.questions.length} câu · giao lúc ${vnTime(startedAt)}`,
    ],
    [],
    [
      head("STT"),
      head(who),
      ...(race ? [head("Hạng")] : []),
      head(`Số câu đúng (/${graded})`),
      ...(essays ? [head(`Tự luận đã nộp (/${essays})`)] : []),
      head("Đã làm"),
      head("Thời gian làm (giây)"),
      head("Trạng thái"),
    ],
    ...ordered.map((p, i) => {
      const done = startedAt ? finishedCount(p.progress, startedAt, now, config) : 0;
      const right = game.questions.filter(
        (q, k) => isCorrect(q, p.progress.answers[k]) === true,
      ).length;
      const essaysSent = game.questions.filter(
        (q, k) => q.data.kind === "essay" && p.progress.answers[k],
      ).length;
      return [
        i + 1,
        p.label,
        ...(race ? [rank.get(p.id) ?? ""] : []),
        right,
        ...(essays ? [essaysSent] : []),
        `${done}/${config.count}`,
        answeredSeconds(p),
        done === config.count ? "Đã xong" : "Chưa xong",
      ] as Cell[];
    }),
  ];

  const detail: Cell[][] = [
    [head("STT"), head(who), ...game.questions.map((_, k) => head(`Câu ${k + 1}`))],
    [
      { value: "Đáp án", fontWeight: "bold" },
      "",
      ...game.questions.map((q) => ({
        value: keyText(q) || (q.data.kind === "essay" ? "Tự luận" : ""),
        fontWeight: "bold" as const,
      })),
    ],
    ...ordered.map((p, i) => [
      i + 1,
      p.label,
      ...game.questions.map((q, k): Cell => {
        const a = p.progress.answers[k];
        if (!a) return "";
        const ok = isCorrect(q, a);
        const text = photoIdOf(a) ? "Ảnh bài làm (xem trên web)" : answerText(q, a);
        return ok === null
          ? { value: text, wrap: true }
          : { value: text, backgroundColor: ok ? RIGHT : WRONG, wrap: true };
      }),
    ]),
  ];

  const questions: Cell[][] = [
    [
      head("Câu"),
      head("Loại"),
      head("Đề bài"),
      head("Đáp án"),
      head("Lời giải"),
      head("Số trả lời"),
      head("Số đúng"),
    ],
    ...game.questions.map((q, k) => {
      const answered = players.filter((p) => p.progress.answers[k]).length;
      const right =
        q.data.kind === "essay"
          ? ""
          : players.filter((p) => isCorrect(q, p.progress.answers[k]) === true).length;
      return [
        k + 1,
        QUESTION_KIND_LABEL[q.data.kind],
        { value: q.stem, wrap: true },
        keyText(q),
        { value: q.explanation, wrap: true },
        answered,
        right,
      ] as Cell[];
    }),
  ];

  const goes = players.flatMap((p) =>
    (p.goes ?? []).flatMap((q, k) =>
      q
        .filter((g) => g.ended)
        .map((g) => ({ ...g, team: p.label, k, text: answerText(game.questions[k]!, g.answer) })),
    ),
  );
  const people = [...new Map(goes.map((g) => [`${g.team}|${g.name}`, g])).values()];
  const turns: Cell[][] = [
    [
      head("Tổ"),
      head("Học sinh"),
      head("Số lượt"),
      head("Đúng"),
      head("Sai"),
      head("Không trả lời"),
    ],
    ...people.map((m): Cell[] => {
      const own = goes.filter((g) => g.team === m.team && g.name === m.name);
      return [
        m.team,
        m.name,
        own.length,
        own.filter((g) => g.ok).length,
        own.filter((g) => !g.ok && g.answer).length,
        own.filter((g) => !g.answer).length,
      ];
    }),
    [],
    [head("Tổ"), head("Câu"), head("Học sinh"), head("Trả lời"), head("Kết quả")],
    ...goes.map((g): Cell[] => [
      g.team,
      g.k + 1,
      g.name,
      g.text,
      g.ok ? "Đúng" : g.answer ? "Sai" : "Không trả lời",
    ]),
  ];

  return [
    {
      sheet: "Tổng hợp",
      data: summary,
      columns: [6, 30, ...(race ? [7] : []), 16, ...(essays ? [18] : []), 10, 18, 12].map(
        (width) => ({ width }),
      ),
    },
    {
      sheet: "Chi tiết từng câu",
      data: detail,
      columns: [6, 30, ...game.questions.map(() => 18)].map((width) => ({ width })),
    },
    {
      sheet: "Câu hỏi và đáp án",
      data: questions,
      columns: [6, 14, 60, 16, 50, 10, 10].map((width) => ({ width })),
    },
    ...(goes.length
      ? [
          {
            sheet: view.squad?.play === "vote" ? "Từng em chọn" : "Lượt trả lời",
            data: turns,
            columns: [10, 28, 28, 16, 16, 16].map((width) => ({ width })),
          },
        ]
      : []),
  ];
}

export async function downloadGameResults(
  view: TeacherRunView,
  title: string,
  now = Date.now(),
): Promise<void> {
  const [{ default: writeXlsxFile }, { safeFileName }] = await Promise.all([
    import("write-excel-file/browser"),
    import("@/lib/exam/files"),
  ]);
  const sheets = gameResultSheets(view, title, now);
  const day = vnTime(new Date(now).toISOString()).slice(0, 10).split("/").reverse().join("-");
  // write-excel-file's cell type is wider than ours; the shapes used here are all supported.
  await (writeXlsxFile as unknown as (s: Sheet[]) => { toFile: (name: string) => Promise<void> })(
    sheets,
  ).toFile(`ket-qua-${safeFileName(title)}-${day}.xlsx`);
}
