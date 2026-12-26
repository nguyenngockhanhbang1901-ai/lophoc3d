// "Kho bài giảng mẫu": the ready lessons of Toán 10, 11, 12 by chapter, looked through slide by slide.
// Using one makes an ordinary lesson of the teacher's own; single slides can go into the open one.
import { memo, useEffect, useMemo, useState } from "react";
import { BookOpen, Box, CheckSquare, ChartLine, Film, Smartphone, X } from "lucide-react";
import { nameKey } from "@/lib/exam/accounts";
import {
  SAMPLE_CHAPTERS,
  SAMPLE_GRADES,
  loadSamples,
  sampleTitle,
  type SampleGrade,
} from "@/lib/slides/sample";
import {
  SAMPLE_DEFAULTS,
  sampleContent,
  sampleStats,
  type SampleOptions,
} from "@/lib/slides/sample/build";
import type { SampleLesson } from "@/lib/slides/sample/read";
import { asExamBody } from "@/lib/slides/game";
import { freshSlide } from "@/lib/slides/group";
import { THEMES, applyTheme } from "@/lib/slides/theme";
import type { Slide, SlideContent } from "@/lib/slides/types";
import { QuestionView } from "../exam/ExamMath";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { domMeasure, fontsForMeasure } from "./measure";
import { SlideCanvas } from "./SlideCanvas";

const Thumb = memo(function Thumb({ slide }: { slide: Slide }) {
  return <SlideCanvas slide={slide} step={999} lite />;
});
const GRADE_KEY = "kho-bai-mau-khoi";
const savedGrade = (): SampleGrade => {
  try {
    return SAMPLE_GRADES.find((g) => `${g}` === localStorage.getItem(GRADE_KEY)) ?? 11;
  } catch {
    return 11;
  }
};

export function SampleDialog({
  canInsert,
  onUse,
  onInsert,
  onClose,
}: {
  /** a lesson is open: single slides can be put into it */
  canInsert: boolean;
  onUse: (title: string, content: SlideContent) => void;
  onInsert: (slides: Slide[]) => void;
  onClose: () => void;
}) {
  const [grade, setGrade] = useState(savedGrade);
  const [n, setN] = useState(1);
  const [search, setSearch] = useState("");
  const [lesson, setLesson] = useState<SampleLesson | null>(null);
  const [error, setError] = useState("");
  const [options, setOptions] = useState<SampleOptions>(SAMPLE_DEFAULTS);
  const [theme, setTheme] = useState("xanh-duong");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [big, setBig] = useState<Slide | null>(null);
  const chapters = SAMPLE_CHAPTERS.filter((c) => c.grade === grade);
  const chapter = chapters.find((c) => n >= c.from && n <= c.to)!;
  const name = sampleTitle(chapter, n);
  useEffect(() => {
    let on = true;
    setLesson(null);
    setError("");
    Promise.all([loadSamples(chapter.id), fontsForMeasure()])
      .then(([all]) => on && setLesson(all.find((l) => l.number === n) ?? null))
      .catch(() => on && setError("Không tải được bài mẫu, hãy kiểm tra mạng rồi thử lại"));
    return () => {
      on = false;
    };
  }, [n, chapter.id]);
  const content = useMemo(() => {
    if (!lesson || lesson.number !== n) return null;
    // ids stay the same when only the look or the way of working changes
    let k = 0;
    const made = sampleContent(
      lesson,
      name,
      `Toán ${grade} · Kết nối tri thức`,
      domMeasure,
      options,
      () => `mau-${grade}-${n}-${++k}`,
    );
    const look = THEMES.find((t) => t.id === theme) ?? THEMES[0]!;
    return applyTheme(made, look);
  }, [lesson, n, name, grade, options, theme]);
  const stats = lesson && sampleStats(lesson);
  const open = (next: number) => {
    setN(next);
    setPicked(new Set());
    setBig(null);
  };
  /** the lesson with ids of its own */
  const use = () => {
    if (!content) return;
    const own = JSON.parse(JSON.stringify(content)) as SlideContent;
    for (const a of own.activities) {
      a.id = crypto.randomUUID();
      a.slides = a.slides.map((s) => freshSlide(s));
    }
    onUse(name, { ...own, folder: `Toán ${grade} · ${chapter.title.split(".")[0]!}` });
  };
  const slides = content?.activities.flatMap((a) => a.slides) ?? [];
  const found = chapters
    .map((c) => ({
      c,
      list: Array.from({ length: c.to - c.from + 1 }, (_, i) => c.from + i).filter((i) =>
        nameKey(`${c.title} ${sampleTitle(c, i)}`).includes(nameKey(search)),
      ),
    }))
    .filter((g) => g.list.length);
  let count = 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="flex h-[94vh] w-[96vw] max-w-[1240px] flex-col gap-3"
        onEscapeKeyDown={(e) => {
          if (!big) return;
          e.preventDefault();
          setBig(null);
        }}
      >
        <DialogTitle>Kho bài giảng mẫu Toán {grade}</DialogTitle>
        <DialogDescription>
          Kết nối tri thức. Bấm “Dùng bài này” để có một bản riêng rồi sửa, thêm, bớt tùy ý; bài mẫu
          vẫn giữ nguyên trong kho.
        </DialogDescription>
        <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
          <nav
            aria-label="Danh sách bài mẫu"
            className="max-h-48 shrink-0 overflow-y-auto rounded-md border p-2 md:max-h-none md:w-[300px]"
          >
            <div className="mb-2 grid grid-cols-3 gap-1" role="group" aria-label="Khối">
              {SAMPLE_GRADES.map((g) => (
                <Button
                  key={g}
                  size="sm"
                  variant={g === grade ? "default" : "outline"}
                  aria-pressed={g === grade}
                  onClick={() => {
                    if (g === grade) return;
                    setGrade(g);
                    open(1);
                    try {
                      localStorage.setItem(GRADE_KEY, `${g}`);
                    } catch {
                      // private window: the choice only lasts while the box is open
                    }
                  }}
                >
                  Khối {g}
                </Button>
              ))}
            </div>
            <Input
              aria-label="Tìm bài mẫu"
              placeholder="Tìm bài"
              className="mb-2 h-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {found.map(({ c, list }) => (
              <section key={c.id} className="mb-2">
                <h3 className="px-1 text-xs font-semibold text-muted-foreground">{c.title}</h3>
                <ul>
                  {list.map((i) => (
                    <li key={i}>
                      <button
                        type="button"
                        aria-current={i === n}
                        className={`w-full rounded px-2 py-1 text-left text-sm ${i === n ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                        onClick={() => open(i)}
                      >
                        {sampleTitle(c, i)}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!found.length && (
              <p className="p-2 text-sm text-muted-foreground">Không có bài nào khớp.</p>
            )}
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 className="mr-auto text-lg font-bold">{name}</h2>
              <Button disabled={!content} onClick={use}>
                <BookOpen />
                Dùng bài này
              </Button>
              {canInsert && picked.size > 0 && (
                <Button
                  variant="outline"
                  onClick={() =>
                    onInsert(slides.filter((s) => picked.has(s.id)).map((s) => freshSlide(s)))
                  }
                >
                  <CheckSquare />
                  Chèn {picked.size} slide vào bài đang mở
                </Button>
              )}
            </div>
            {stats && (
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span>{stats.slides} slide</span>
                <span className="flex items-center gap-1">
                  <Smartphone size={15} />
                  {stats.games} bài tập trên điện thoại, {stats.questions} câu
                </span>
                {stats.models > 0 && (
                  <span className="flex items-center gap-1">
                    <Box size={15} />
                    {stats.models} mô hình 3D
                  </span>
                )}
                {stats.live > 0 && (
                  <span className="flex items-center gap-1">
                    <ChartLine size={15} />
                    {stats.live} hình động
                  </span>
                )}
                {stats.films > 0 && (
                  <span className="flex items-center gap-1">
                    <Film size={15} />
                    {stats.films} video/GeoGebra
                  </span>
                )}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                Học sinh làm bài
                <select
                  className="entry-select !w-auto !py-1"
                  value={options.grouping}
                  onChange={(e) =>
                    setOptions({
                      ...options,
                      grouping: e.target.value as SampleOptions["grouping"],
                    })
                  }
                >
                  <option value="mixed">Xen kẽ tổ và cá nhân</option>
                  <option value="team">Tất cả theo tổ</option>
                  <option value="individual">Tất cả cá nhân</option>
                </select>
              </label>
              <label className="flex items-center gap-2">
                Cá nhân vào bằng
                <select
                  className="entry-select !w-auto !py-1"
                  value={options.entry}
                  onChange={(e) =>
                    setOptions({ ...options, entry: e.target.value as SampleOptions["entry"] })
                  }
                >
                  <option value="code_name">Mã lớp và họ tên</option>
                  <option value="exam_account">Tài khoản thi</option>
                </select>
              </label>
              <label className="flex items-center gap-2">
                Bộ màu
                <select
                  className="entry-select !w-auto !py-1"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                >
                  {THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {error && <p className="error-note">{error}</p>}
            <div className="min-h-0 flex-1 overflow-y-auto rounded-md border bg-muted/30 p-3">
              {!content && !error && <p role="status">Đang tải bài mẫu…</p>}
              {content?.activities.map((a) => (
                <section key={a.id} className="mb-4">
                  <h3 className="mb-1.5 text-sm font-semibold">{a.title}</h3>
                  <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                    {a.slides.map((s) => {
                      count += 1;
                      const label = `Slide ${count}`;
                      return (
                        <li key={s.id} className="min-w-0">
                          <button
                            type="button"
                            aria-label={`Xem ${label}`}
                            className={`block w-full overflow-hidden rounded border-2 bg-card text-left ${picked.has(s.id) ? "border-primary" : "border-transparent hover:border-border"}`}
                            onClick={() => setBig(s)}
                          >
                            <Thumb slide={s} />
                          </button>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                            {canInsert ? (
                              <label className="flex items-center gap-1">
                                <input
                                  type="checkbox"
                                  checked={picked.has(s.id)}
                                  onChange={(e) => {
                                    const next = new Set(picked);
                                    if (e.target.checked) next.add(s.id);
                                    else next.delete(s.id);
                                    setPicked(next);
                                  }}
                                />
                                {label}
                              </label>
                            ) : (
                              label
                            )}
                            {s.game && (
                              <span className="flex items-center gap-0.5 text-primary">
                                <Smartphone size={13} />
                                {s.game.questions.length} câu
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>
        {big && (
          <SlidePreview
            slide={big}
            onClose={() => setBig(null)}
            onStep={(by) => {
              const i = slides.findIndex((s) => s.id === big.id) + by;
              if (slides[i]) setBig(slides[i]!);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** One slide large, its 3D model alive, with the questions the students get. */
function SlidePreview({
  slide,
  onClose,
  onStep,
}: {
  slide: Slide;
  onClose: () => void;
  onStep: (by: 1 | -1) => void;
}) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col gap-3 overflow-y-auto rounded-lg bg-background p-4">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => onStep(-1)}>
          Slide trước
        </Button>
        <Button size="sm" variant="outline" onClick={() => onStep(1)}>
          Slide sau
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onClose}>
          <X />
          Đóng xem trước
        </Button>
      </div>
      <div className="mx-auto w-full max-w-[1000px] rounded border">
        <SlideCanvas key={slide.id} slide={slide} step={999} />
      </div>
      {slide.notes && (
        <p className="mx-auto w-full max-w-[1000px] whitespace-pre-line text-sm text-muted-foreground">
          <b>Ghi chú của giáo viên: </b>
          {slide.notes}
        </p>
      )}
      {slide.game && (
        <section className="mx-auto grid w-full max-w-[1000px] gap-4" aria-label="Câu hỏi">
          <h3 className="font-semibold">Câu hỏi học sinh nhận trên điện thoại (có đáp án)</h3>
          {slide.game.questions.map((q, i) => (
            <div key={q.id} className="rounded border p-3">
              <b>Câu {i + 1}</b>
              <QuestionView body={asExamBody(q)} showAnswer />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
