// "Chế độ bài tập" of one slide: kind, teams or individuals, time per question, how essays are
// answered, and the questions (imported from Word, reviewed, edited). Saving writes the slide's
// `game`; turning it off removes it. Running it in class is a later step.
import { useState } from "react";
import { ArrowDown, ArrowUp, ClipboardList, Eye, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ImportWord } from "@/components/exam/ImportWord";
import { QuestionEditor } from "@/components/exam/QuestionEditor";
import { ExamMath, QuestionMediaView, QuestionView } from "@/components/exam/ExamMath";
import {
  DEFAULT_SECONDS,
  GAME_COVER_LABEL,
  GAME_KINDS,
  GAME_KIND_HINT,
  GAME_KIND_LABEL,
  MAX_GAME_QUESTIONS,
  QUESTION_KIND_LABEL,
  asExamBody,
  changeGameKind,
  fromExamBody,
  fromImported,
  gameIssues,
  gameQuestionGaps,
  newGame,
  type GameCover,
  type GameQuestion,
  type SlideGame,
} from "@/lib/slides/game";
import { moveItem } from "@/lib/slides/model";
import { emptyBody } from "@/lib/exam/questions";
import {
  GAME_STYLES,
  MAX_KEYWORD,
  STYLE_NAME,
  newStyledGame,
  type GameStyle,
} from "@/lib/slides/game";
import { STYLE_RULE, isAnimated } from "@/lib/slides/game-styles";
import { GamePreview } from "./GamePreview";
import { randomId } from "@/lib/slides/types";

type Choice<T extends string> = { value: T; label: string; hint?: string };

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Choice<T>[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid gap-1">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            title={o.hint}
            className={`rounded-lg border px-3 py-1.5 text-sm ${value === o.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function GameDialog({
  userId,
  slideTitle,
  initial,
  onSave,
  onClose,
  standalone = false,
}: {
  userId: string;
  slideTitle: string;
  initial: SlideGame | undefined;
  /** null = turn the activity off for this slide */
  onSave: (game: SlideGame | null) => void;
  onClose: () => void;
  /** "Trò chơi mẫu" page: the game is the whole thing, so it is always on */
  standalone?: boolean;
}) {
  const [on, setOn] = useState(!!initial || standalone);
  const [game, setGame] = useState<SlideGame>(initial ?? newGame());
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<GameQuestion | null>(null);
  const [adding, setAdding] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [essayEdit, setEssayEdit] = useState<GameQuestion | null>(null);
  const issues = gameIssues(game);
  const set = (patch: Partial<SlideGame>) => setGame((g) => ({ ...g, ...patch }));
  const setQuestions = (fn: (qs: GameQuestion[]) => GameQuestion[]) =>
    setGame((g) => ({ ...g, questions: fn(g.questions) }));
  const replace = (q: GameQuestion) => setQuestions((qs) => qs.map((x) => (x.id === q.id ? q : x)));
  const room = MAX_GAME_QUESTIONS - game.questions.length;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        <DialogTitle className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-primary" />{" "}
          {standalone ? `Trò chơi · ${slideTitle}` : `Chế độ bài tập · ${slideTitle}`}
        </DialogTitle>
        <DialogDescription>
          {standalone
            ? "Nhập câu hỏi rồi lưu. Khi chơi: bấm F1 để bắt đầu, học sinh trả lời trên máy của mình, màn hình chiếu hiện bảng trò chơi; F2 hiện đáp án."
            : "Khi dạy tới slide này sẽ có nút Giao bài: học sinh làm trên máy của mình, giáo viên theo dõi trên màn hình chiếu."}
        </DialogDescription>

        {standalone ? null : (
          <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
            <span className="font-medium">Bật chế độ bài tập cho slide này</span>
            <Switch checked={on} onCheckedChange={setOn} aria-label="Bật chế độ bài tập" />
          </label>
        )}

        {on ? (
          <div className="grid gap-4">
            <div className="grid gap-3 rounded-lg border p-3 md:grid-cols-2">
              <div className="grid gap-1 md:col-span-2">
                <Label htmlFor="game-title">Tiêu đề trò chơi</Label>
                <Input
                  id="game-title"
                  maxLength={150}
                  placeholder={`Để trống sẽ dùng tên hoạt động (${slideTitle.split(" · ")[0]})`}
                  value={game.title}
                  onChange={(e) => set({ title: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <Segmented
                  label="Trước khi giao bài (F1), học sinh thấy"
                  value={game.cover}
                  options={(Object.keys(GAME_COVER_LABEL) as GameCover[]).map((c) => ({
                    value: c,
                    label: GAME_COVER_LABEL[c],
                  }))}
                  onChange={(cover) => set({ cover })}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Câu hỏi chỉ hiện trên máy học sinh khi bấm F1 (Giao bài); F2 hiện đáp án.
                </p>
              </div>
              {standalone ? null : (
                <Segmented
                  label="Kiểu trò chơi"
                  value={game.kind}
                  options={GAME_KINDS.map((k) => ({
                    value: k,
                    label: GAME_KIND_LABEL[k],
                    hint: GAME_KIND_HINT[k],
                  }))}
                  onChange={(k) => setGame((g) => changeGameKind(g, k))}
                />
              )}
              <div className="grid gap-1 md:col-span-2">
                <Label htmlFor="game-style">Trò chơi mẫu</Label>
                <select
                  id="game-style"
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  value={game.style ?? ""}
                  onChange={(e) => {
                    const style = (e.target.value || undefined) as GameStyle | undefined;
                    setGame((g) => {
                      if (!style) {
                        const { style: _s, keyword: _k, ...plain } = g;
                        return plain;
                      }
                      const raced = changeGameKind(g, "race");
                      return {
                        ...raced,
                        style,
                        ...(style === "keyword"
                          ? { keyword: g.keyword ?? newStyledGame(style).keyword ?? "" }
                          : {}),
                      };
                    });
                  }}
                >
                  {standalone ? null : <option value="">Không dùng (kiểu thường)</option>}
                  <optgroup label="Trò chơi chọn đáp án">
                    {GAME_STYLES.filter((x) => !isAnimated(x)).map((x) => (
                      <option key={x} value={x}>
                        {STYLE_NAME[x]}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Trò chơi hoạt hình">
                    {GAME_STYLES.filter((x) => isAnimated(x)).map((x) => (
                      <option key={x} value={x}>
                        {STYLE_NAME[x]}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <p className="text-xs text-muted-foreground">
                  {game.style
                    ? `${STYLE_RULE[game.style]} Học sinh biết đúng/sai ngay sau mỗi câu.${isAnimated(game.style) ? " Thi cá nhân: sai thì xỉu 5 giây." : ""}`
                    : "Chọn một trò chơi có sẵn để màn hình chiếu hiện bảng trò chơi."}
                </p>
              </div>
              {game.style === "keyword" ? (
                <div className="grid gap-1 md:col-span-2">
                  <Label htmlFor="game-keyword">Từ khóa bí mật</Label>
                  <Input
                    id="game-keyword"
                    maxLength={MAX_KEYWORD}
                    placeholder="Ví dụ: SONG SONG"
                    value={game.keyword ?? ""}
                    onChange={(e) => set({ keyword: e.target.value })}
                  />
                </div>
              ) : null}
              <Segmented
                label="Hình thức"
                value={game.grouping}
                options={[
                  {
                    value: "team",
                    label: "Theo tổ",
                    hint: "Chia tổ trước khi giao bài: ngẫu nhiên hoặc thầy/cô chọn",
                  },
                  { value: "individual", label: "Cá nhân" },
                ]}
                onChange={(grouping) => set({ grouping })}
              />
              {game.grouping === "individual" ? (
                <Segmented
                  label="Học sinh vào bằng"
                  value={game.entry}
                  options={[
                    { value: "code_name", label: "Mã lớp + họ tên" },
                    { value: "exam_account", label: "Tài khoản thi online" },
                  ]}
                  onChange={(entry) => set({ entry })}
                />
              ) : (
                <p className="self-end text-xs text-muted-foreground">
                  Lúc dạy, bấm “Chia tổ” để chọn số tổ và thành viên. Máy cả tổ đều hiện câu hỏi,
                  web chọn ngẫu nhiên một em được trả lời; sai thì chuyển lượt cho bạn khác. Không
                  chia tổ thì mỗi tổ nộp một bài.
                </p>
              )}
              <div className="grid gap-1">
                <span className="text-sm font-medium">Thời gian mỗi câu</span>
                <div className="flex flex-wrap items-center gap-2">
                  {game.kind === "answer" ? (
                    <label className="flex items-center gap-1 text-sm">
                      <input
                        type="checkbox"
                        checked={game.seconds === null}
                        onChange={(e) =>
                          set({ seconds: e.target.checked ? null : DEFAULT_SECONDS.answer })
                        }
                      />
                      Không giới hạn
                    </label>
                  ) : null}
                  {game.seconds !== null ? (
                    <label className="flex items-center gap-1 text-sm">
                      <Input
                        type="number"
                        min={10}
                        max={1800}
                        className="h-8 w-24"
                        aria-label="Số giây mỗi câu"
                        value={game.seconds}
                        onChange={(e) =>
                          set({
                            seconds: Math.max(
                              10,
                              Math.min(1800, Math.round(Number(e.target.value) || 10)),
                            ),
                          })
                        }
                      />
                      giây
                    </label>
                  ) : null}
                </div>
              </div>
              {game.kind === "answer" ? (
                <Segmented
                  label="Câu tự luận: học sinh trả lời bằng"
                  value={game.essayMode}
                  options={[
                    { value: "text", label: "Gõ chữ" },
                    { value: "photo", label: "Chụp ảnh bài làm" },
                  ]}
                  onChange={(essayMode) => set({ essayMode })}
                />
              ) : null}
              <label className="flex items-center gap-2 self-end text-sm">
                <input
                  type="checkbox"
                  checked={game.showFigure}
                  onChange={(e) => set({ showFigure: e.target.checked })}
                />
                Hiện hình / mô hình 3D của slide cạnh câu hỏi
              </label>
            </div>

            <section className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">Câu hỏi ({game.questions.length})</h3>
                {game.style ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="ml-auto"
                    onClick={() => setPreviewing(true)}
                  >
                    <Eye /> Xem trước
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  className={game.style ? "" : "ml-auto"}
                  disabled={room <= 0}
                  onClick={() => setAdding(true)}
                >
                  <Plus /> Thêm câu
                </Button>
                <Button size="sm" disabled={room <= 0} onClick={() => setImporting(true)}>
                  <FileUp /> Tải đề Word
                </Button>
              </div>
              {!game.questions.length ? (
                <p className="rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground">
                  Chưa có câu hỏi. Bấm “Tải đề Word”: mỗi câu bắt đầu bằng “Câu 1.”, đáp án gạch
                  chân hoặc tô đỏ.
                  {game.kind === "race"
                    ? game.style
                      ? " Trò chơi dùng được câu trắc nghiệm, đúng/sai và trả lời ngắn."
                      : " AI NHANH HƠN chỉ dùng câu trắc nghiệm A–D."
                    : ""}
                </p>
              ) : (
                <ol className="grid gap-2">
                  {game.questions.map((q, i) => {
                    const gaps = gameQuestionGaps(q, game.kind, game.style);
                    return (
                      <li
                        key={q.id}
                        className={`rounded-lg border p-3 ${gaps.length ? "border-amber-300" : ""}`}
                      >
                        <div className="mb-2 flex flex-wrap items-center gap-1 text-xs">
                          <b className="mr-1 text-sm">Câu {i + 1}</b>
                          <span className="rounded bg-muted px-1.5 py-0.5">
                            {QUESTION_KIND_LABEL[q.data.kind]}
                          </span>
                          {game.kind === "answer" &&
                          (q.data.kind === "essay" || q.data.kind === "short") ? (
                            <label className="ml-1 flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={q.data.kind === "essay"}
                                onChange={(e) =>
                                  replace(fromExamBody(q.id, asExamBody(q), e.target.checked))
                                }
                              />
                              Tự luận
                            </label>
                          ) : null}
                          <div className="ml-auto flex gap-0.5">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              aria-label="Lên"
                              disabled={i === 0}
                              onClick={() => setQuestions((qs) => [...moveItem(qs, i, i - 1)])}
                            >
                              <ArrowUp />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              aria-label="Xuống"
                              disabled={i === game.questions.length - 1}
                              onClick={() => setQuestions((qs) => [...moveItem(qs, i, i + 1)])}
                            >
                              <ArrowDown />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7"
                              onClick={() =>
                                q.data.kind === "essay" ? setEssayEdit(q) : setEditing(q)
                              }
                            >
                              <Pencil /> Sửa
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              aria-label={`Xóa câu ${i + 1}`}
                              onClick={() => setQuestions((qs) => qs.filter((x) => x.id !== q.id))}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        </div>
                        {gaps.length ? (
                          <ul className="mb-2 list-disc rounded bg-amber-50 py-1 pl-6 text-xs text-amber-900">
                            {gaps.map((g) => (
                              <li key={g}>{g}</li>
                            ))}
                          </ul>
                        ) : null}
                        {q.data.kind === "essay" ? (
                          <div className="grid gap-2">
                            <ExamMath text={q.stem} />
                            <QuestionMediaView media={q.media} />
                            {q.explanation ? (
                              <div className="rounded bg-green-50 p-2 text-sm">
                                <b>Đáp án / lời giải: </b>
                                <ExamMath text={q.explanation} />
                              </div>
                            ) : (
                              <p className="text-xs text-muted-foreground">
                                Chưa có đáp án mẫu (không bắt buộc).
                              </p>
                            )}
                          </div>
                        ) : (
                          <QuestionView body={asExamBody(q)} showAnswer />
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            {issues.length ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <b>Cần sửa trước khi giao bài:</b>
                <ul className="mt-1 list-disc pl-5">
                  {issues.slice(0, 8).map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
                <p className="mt-1 text-xs">Vẫn lưu được để sửa tiếp sau.</p>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {initial
              ? "Tắt rồi bấm Lưu để bỏ chế độ bài tập (câu hỏi đã nhập sẽ bị xóa khỏi slide)."
              : "Slide đang là slide trình chiếu bình thường."}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button onClick={() => onSave(on ? game : null)}>Lưu</Button>
        </div>

        <Dialog open={importing} onOpenChange={(o) => !o && setImporting(false)}>
          <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
            <ImportWord
              userId={userId}
              bankTitle={slideTitle}
              defaultTopic=""
              busy={false}
              mode="slide"
              onClose={() => setImporting(false)}
              onSave={(list) => {
                const added = fromImported(
                  list.map((x) => x.body),
                  randomId,
                ).slice(0, room);
                setQuestions((qs) => [...qs, ...added]);
                setImporting(false);
              }}
            />
          </DialogContent>
        </Dialog>

        {previewing && game.style ? (
          <GamePreview userId={userId} initial={game} onClose={() => setPreviewing(false)} />
        ) : null}

        <Dialog open={adding} onOpenChange={(o) => !o && setAdding(false)}>
          <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
            <DialogTitle>Thêm câu hỏi</DialogTitle>
            {adding ? (
              <QuestionEditor
                userId={userId}
                initial={{ level: "nb", topic: "", body: emptyBody("mcq") }}
                busy={false}
                onCancel={() => setAdding(false)}
                onSave={(e) => {
                  setQuestions((qs) => [...qs, fromExamBody(randomId(), e.body, false)]);
                  setAdding(false);
                }}
              />
            ) : null}
          </DialogContent>
        </Dialog>

        <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent className="max-h-[94vh] max-w-5xl overflow-y-auto">
            <DialogTitle>Sửa câu hỏi</DialogTitle>
            {editing ? (
              <QuestionEditor
                userId={userId}
                initial={{ level: "nb", topic: "", body: asExamBody(editing) }}
                busy={false}
                onCancel={() => setEditing(null)}
                onSave={(e) => {
                  replace(fromExamBody(editing.id, e.body, false));
                  setEditing(null);
                }}
              />
            ) : null}
          </DialogContent>
        </Dialog>

        {essayEdit ? (
          <EssayEditor
            question={essayEdit}
            onCancel={() => setEssayEdit(null)}
            onSave={(q) => {
              replace(q);
              setEssayEdit(null);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EssayEditor({
  question,
  onSave,
  onCancel,
}: {
  question: GameQuestion;
  onSave: (q: GameQuestion) => void;
  onCancel: () => void;
}) {
  const [stem, setStem] = useState(question.stem);
  const [explanation, setExplanation] = useState(question.explanation);
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogTitle>Sửa câu tự luận</DialogTitle>
        <DialogDescription>
          Công thức gõ LaTeX giữa hai dấu $, ví dụ $a \parallel (P)$.
        </DialogDescription>
        <div className="grid gap-3">
          <div>
            <Label htmlFor="essay-stem">Đề bài</Label>
            <Textarea
              id="essay-stem"
              rows={5}
              maxLength={4000}
              value={stem}
              onChange={(e) => setStem(e.target.value)}
            />
            {stem.trim() ? (
              <div className="mt-1 rounded border p-2">
                <ExamMath text={stem} />
              </div>
            ) : null}
          </div>
          <div>
            <Label htmlFor="essay-answer">Đáp án / lời giải mẫu (hiện khi chữa bài)</Label>
            <Textarea
              id="essay-answer"
              rows={4}
              maxLength={4000}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onCancel}>
              Hủy
            </Button>
            <Button
              disabled={!stem.trim()}
              onClick={() => onSave({ ...question, stem, explanation })}
            >
              Lưu câu hỏi
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
