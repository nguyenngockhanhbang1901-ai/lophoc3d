// "Trò chơi mẫu" (Giảng dạy): ten ready games to reinforce a lesson. The teacher picks one, adds
// questions (Word or typed), saves it, then plays it live with a class (it opens like a lesson, F1
// starts, F2 shows answers) or copies it into a lesson as its own activity.
import { useCallback, useEffect, useMemo, useState } from "react";
import { BookPlus, Eye, Gamepad2, Pencil, Play, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  GAME_STYLES,
  STYLE_NAME,
  gameIssues,
  gameSummary,
  newStyledGame,
  type GameStyle,
  type SlideGame,
} from "@/lib/slides/game";
import { STYLE_RULE, isAnimated } from "@/lib/slides/game-styles";
import {
  appendGame,
  findGame,
  gameLessonContent,
  isGameLesson,
  restored,
  withGame,
} from "@/lib/slides/game-library";
import { newSlideLessonKey } from "@/lib/slides/model";
import {
  deleteSlideLesson,
  listSlideLessons,
  saveSlideLesson,
  type SlideLessonRow,
} from "@/lib/slides/storage";
import { MAX_ACTIVITIES, randomId } from "@/lib/slides/types";
import { GameDialog } from "./GameDialog";
import { StyleArt } from "./GameArt";
import { GamePreview } from "./GamePreview";

type Editing = { key: string | null; title: string; game: SlideGame };

export function GameLibrary({ userId }: { userId: string }) {
  const [lessons, setLessons] = useState<SlideLessonRow[] | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [inserting, setInserting] = useState<SlideLessonRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<SlideGame | null>(null);

  const load = useCallback(async () => {
    try {
      const { lessons: found } = await listSlideLessons(supabase, userId);
      setLessons(
        await Promise.all(
          found.map(async (l) => {
            const content = restored(l.content, l.title, randomId);
            if (!content) return l;
            const fixed = { ...l, content };
            await saveSlideLesson(supabase, userId, fixed);
            return fixed;
          }),
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách");
    }
  }, [userId]);
  useEffect(() => {
    void load();
  }, [load]);

  const games = useMemo(() => (lessons ?? []).filter((l) => isGameLesson(l.content)), [lessons]);
  const others = useMemo(() => (lessons ?? []).filter((l) => !isGameLesson(l.content)), [lessons]);

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      await fn();
      setNote(done);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thực hiện được");
    } finally {
      setBusy(false);
    }
  };

  const save = (e: Editing, game: SlideGame) => {
    const title = game.title.trim() || e.title;
    const existing = e.key ? games.find((g) => g.lesson_key === e.key) : undefined;
    const key = e.key ?? newSlideLessonKey();
    const content = existing
      ? withGame(existing.content, game, title, randomId)
      : gameLessonContent(game, title, randomId);
    setEditing(null);
    void run(
      () => saveSlideLesson(supabase, userId, { lesson_key: key, title, content }),
      `Đã lưu “${title}”.`,
    );
  };

  const section = (title: string, styles: GameStyle[]) => (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {styles.map((s) => (
          <article
            key={s}
            className="grid content-start gap-2 rounded-xl border bg-card p-2 shadow-sm"
          >
            <StyleArt style={s} />
            <h3 className="px-1 font-bold">{STYLE_NAME[s]}</h3>
            <p className="min-h-[3rem] px-1 text-sm text-muted-foreground">{STYLE_RULE[s]}</p>
            <div className="flex gap-1">
              <Button
                size="sm"
                className="flex-1"
                onClick={() =>
                  setEditing({ key: null, title: STYLE_NAME[s], game: newStyledGame(s) })
                }
              >
                <Gamepad2 /> Tạo trò chơi
              </Button>
              <Button
                size="sm"
                variant="outline"
                title="Xem trước"
                aria-label={`Xem trước ${STYLE_NAME[s]}`}
                onClick={() => setPreview(newStyledGame(s, isAnimated(s) ? "individual" : "team"))}
              >
                <Eye />
              </Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        Chọn một trò chơi, nhập câu hỏi trắc nghiệm, đúng/sai, trả lời ngắn (tải đề Word hoặc gõ
        từng câu), rồi bấm <b>Chơi ngay</b> để chọn lớp: học sinh lớp đó thấy ngay nút “Vào chơi”
        trong trang của mình (hoặc nhập mã lớp), chơi theo tổ hoặc cá nhân, giáo viên bấm F1 để bắt
        đầu, F2 để hiện đáp án. Có thể <b>chèn vào bài giảng</b> để chơi khi dạy tới.
      </p>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
        <Eye className="h-6 w-6 text-primary" />
        <div className="min-w-0 flex-1">
          <b>Xem trước cuộc thi</b>
          <p className="text-sm text-muted-foreground">
            Tải đề lên, nhập số tổ hoặc số học sinh (ví dụ 40 em thi cá nhân), xem mô phỏng cả lớp
            chơi trên màn hình chiếu và trên máy một em.
          </p>
        </div>
        <Button onClick={() => setPreview(newStyledGame("relay", "individual"))}>
          <Eye /> Xem trước
        </Button>
      </div>
      {error ? (
        <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {note ? (
        <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-800" role="status">
          {note}
        </p>
      ) : null}

      <section className="grid gap-2">
        <h2 className="text-lg font-semibold">Trò chơi đã tạo</h2>
        {lessons === null ? (
          <p className="text-sm text-muted-foreground">Đang tải…</p>
        ) : !games.length ? (
          <p className="rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground">
            Chưa có trò chơi nào. Chọn một trò chơi mẫu bên dưới để bắt đầu.
          </p>
        ) : (
          <ul className="grid gap-2">
            {games.map((l) => {
              const found = findGame(l.content)!;
              const issues = gameIssues(found.game);
              return (
                <li
                  key={l.lesson_key}
                  className="flex flex-wrap items-center gap-3 rounded-xl border p-2"
                >
                  <div className="h-14 w-24 shrink-0 overflow-hidden rounded-lg" aria-hidden>
                    <div className="w-48 origin-top-left scale-50">
                      <StyleArt style={found.game.style!} />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate">{l.title}</b>
                    <span className="text-sm text-muted-foreground">{gameSummary(found.game)}</span>
                    {issues.length ? (
                      <span className="block text-xs text-amber-700">Cần sửa: {issues[0]}</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {issues.length ? (
                      <Button size="sm" disabled title="Sửa trò chơi trước khi chơi">
                        <Play /> Chơi ngay
                      </Button>
                    ) : (
                      <Button size="sm" asChild>
                        <a href={`/choi?bai=${encodeURIComponent(l.lesson_key)}`}>
                          <Play /> Chơi ngay
                        </a>
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setPreview(found.game)}>
                      <Eye /> Xem trước
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setInserting(l)}
                    >
                      <BookPlus /> Chèn vào bài giảng
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setEditing({ key: l.lesson_key, title: l.title, game: found.game })
                      }
                    >
                      <Pencil /> Sửa
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Xóa ${l.title}`}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Xóa trò chơi “${l.title}”?`))
                          void run(
                            () => deleteSlideLesson(supabase, userId, l.lesson_key),
                            `Đã xóa “${l.title}”.`,
                          );
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {section(
        "5 trò chơi chọn đáp án",
        GAME_STYLES.filter((s) => !isAnimated(s)),
      )}
      {section(
        "5 trò chơi hoạt hình",
        GAME_STYLES.filter((s) => isAnimated(s)),
      )}

      {preview ? (
        <GamePreview userId={userId} initial={preview} onClose={() => setPreview(null)} />
      ) : null}
      {editing ? (
        <GameDialog
          standalone
          userId={userId}
          slideTitle={editing.game.title.trim() || editing.title}
          initial={editing.game}
          onClose={() => setEditing(null)}
          onSave={(g) => g && save(editing, g)}
        />
      ) : null}

      <Dialog open={inserting !== null} onOpenChange={(o) => !o && setInserting(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogTitle>Chèn vào bài giảng</DialogTitle>
          <DialogDescription>
            Trò chơi được thêm vào cuối bài giảng thành một hoạt động riêng. Mở Soạn bài giảng để
            đổi vị trí nếu cần.
          </DialogDescription>
          {!others.length ? (
            <p className="text-sm text-muted-foreground">
              Chưa có bài giảng nào trong Soạn bài giảng.
            </p>
          ) : (
            <ul className="grid gap-1">
              {others.map((target) => (
                <li key={target.lesson_key}>
                  <button
                    type="button"
                    className="w-full rounded-lg border px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
                    disabled={busy || target.content.activities.length >= MAX_ACTIVITIES}
                    onClick={() => {
                      const src = inserting && findGame(inserting.content);
                      if (!inserting || !src) return;
                      const content = appendGame(
                        target.content,
                        src.game,
                        inserting.title,
                        randomId,
                      );
                      setInserting(null);
                      void run(
                        () => saveSlideLesson(supabase, userId, { ...target, content }),
                        `Đã chèn “${inserting.title}” vào cuối bài “${target.title}”.`,
                      );
                    }}
                  >
                    <b>{target.title}</b>
                    {target.content.folder ? (
                      <span className="block text-xs text-muted-foreground">
                        {target.content.folder}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
