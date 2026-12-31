// "Dựng hình 3D": the teacher says or types what to draw, the figure stands on the stage at once,
// is turned by mouse, finger or hands in front of the camera, answers questions about angles,
// distances and volumes, opens flat, and is kept or put into a lesson.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  BookOpenCheck,
  BookPlus,
  CornerDownLeft,
  Download,
  Hand,
  Loader2,
  Maximize,
  Mic,
  Minimize,
  Moon,
  Package,
  PackageOpen,
  PanelRight,
  Redo2,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ExamMath } from "@/components/exam/ExamMath";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { figureOf } from "@/lib/lab3d/figure";
import type { View } from "@/lib/lab3d/draw";
import type { Answer } from "@/lib/lab3d/measure";
import type { Effect } from "@/lib/lab3d/rules";
import { SAMPLES } from "@/lib/lab3d/samples";
import { kept, pick, play, tell, type Heard, type Line } from "@/lib/lab3d/session";
import { canListen, listen, type Listening } from "@/lib/lab3d/speech";
import {
  deleteLab,
  listLabs,
  loadLab,
  newLabKey,
  parseLab,
  saveLab,
  type LabRow,
} from "@/lib/lab3d/store";
import { HandCam } from "./HandCam";
import { InsertDialog } from "./InsertDialog";
import { LabCanvas, type LabHandle } from "./LabCanvas";
import { ProblemDialog } from "./ProblemDialog";
import "./lab3d.css";

type Tab = "samples" | "steps" | "saved";
const TABS: [Tab, string][] = [
  ["samples", "Lệnh mẫu"],
  ["steps", "Các bước"],
  ["saved", "Hình đã lưu"],
];
const draftKey = (userId: string) => `hinh3d-nhap:${userId}`;
/** The name of a figure without the signs of a formula. */
const plainTitle = (t: string) => t.replace(/[$\\{}]/g, "").trim() || "Hình mới";
const why = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi, hãy thử lại");

function readDraft(userId: string): Line[] {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    return raw ? (parseLab(JSON.parse(raw))?.lines ?? []) : [];
  } catch {
    return [];
  }
}

export function LabRoom({ userId }: { userId: string }) {
  const [lines, setLines] = useState<Line[]>(() => readDraft(userId));
  const [begin, setBegin] = useState(0);
  const [start, setStart] = useState<View | undefined>();
  const past = useRef<Line[][]>([]);
  const future = useRef<Line[][]>([]);
  const played = useMemo(() => play(lines), [lines]);
  const figure = useMemo(() => figureOf(played.scene), [played]);
  const held = useRef({ lines, scene: played.scene });
  held.current = { lines, scene: played.scene };

  const [text, setText] = useState("");
  const [say, setSay] = useState<{ text: string; bad?: boolean } | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [solved, setSolved] = useState(true);
  const [mic, setMic] = useState<"" | "one" | "keep">("");
  const [keep, setKeep] = useState(false);
  const [partly, setPartly] = useState("");
  const [dark, setDark] = useState(false);
  const [names, setNames] = useState(true);
  const [flat, setFlat] = useState(false);
  const [camera, setCamera] = useState(false);
  const [full, setFull] = useState(false);
  const [side, setSide] = useState(true);
  const [tab, setTab] = useState<Tab>("samples");
  const [dialog, setDialog] = useState<"" | "problem" | "insert">("");
  const [saved, setSaved] = useState<LabRow[] | null>(null);
  const [open, setOpen] = useState<LabRow | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [sure, setSure] = useState("");
  const stage = useRef<LabHandle>(null);
  const room = useRef<HTMLDivElement>(null);
  const typed = useRef<{ list: string[]; at: number }>({ list: [], at: 0 });
  const ear = useRef<Listening | null>(null);

  // the figure survives a reload of the page
  useEffect(() => {
    try {
      if (lines.length) localStorage.setItem(draftKey(userId), JSON.stringify({ v: 1, lines }));
      else localStorage.removeItem(draftKey(userId));
    } catch {
      /* no room: the figure is still on the stage */
    }
  }, [lines, userId]);
  useEffect(() => {
    let live = true;
    listLabs(supabase, userId)
      .then((l) => live && setSaved(l))
      .catch(() => live && setSaved([]));
    return () => {
      live = false;
    };
  }, [userId]);
  useEffect(() => () => ear.current?.stop(), []);
  useEffect(() => {
    const change = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  // no scrolling behind the full screen
  useEffect(() => {
    if (!full) return;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = was;
    };
  }, [full]);

  const change = useCallback((next: Line[], another: boolean, from?: View) => {
    if (next === held.current.lines) return;
    past.current = [...past.current.slice(-80), held.current.lines];
    future.current = [];
    held.current = { ...held.current, lines: next };
    setLines(next);
    if (another) {
      setStart(from);
      setBegin((n) => n + 1);
    }
  }, []);
  const travel = useCallback((from: typeof past, to: typeof past) => {
    const next = from.current.pop();
    if (!next) return false;
    const now = held.current.lines;
    to.current.push(now);
    held.current = { ...held.current, lines: next };
    setLines(next);
    setAnswer(null);
    if (now[0]?.t !== next[0]?.t) {
      setStart(undefined);
      setBegin((n) => n + 1);
    }
    return true;
  }, []);

  async function save(as?: string) {
    const now = held.current.lines;
    if (!now.length) return setSay({ text: "Chưa có hình để lưu", bad: true });
    const title = (as ?? "").trim() || open?.title || plainTitle(played.scene.title);
    // another name makes another figure
    const row = open && open.title === title ? open : { key: newLabKey(), title };
    setBusy("save");
    try {
      const view = stage.current?.view();
      await saveLab(supabase, userId, row, { lines: now, ...(view ? { view } : {}) });
      setOpen(row);
      setName(row.title);
      setSaved(await listLabs(supabase, userId));
      setSay({ text: `Đã lưu “${row.title}”` });
    } catch (e) {
      setSay({ text: why(e), bad: true });
    } finally {
      setBusy("");
    }
  }
  const saver = useRef(save);
  saver.current = save;

  /** what a command does besides drawing; after the new figure is on the stage */
  const queue = useRef<Effect[]>([]);
  const [queued, setQueued] = useState(0);
  useEffect(() => {
    const list = queue.current;
    queue.current = [];
    for (const e of list) {
      if (e.k === "undo") {
        if (!travel(past, future)) setSay({ text: "Không còn bước nào để hoàn tác", bad: true });
      } else if (e.k === "redo") {
        if (!travel(future, past)) setSay({ text: "Không còn bước nào để làm lại", bad: true });
      } else if (e.k === "clear") {
        change([], true);
        setAnswer(null);
        setOpen(null);
        setName("");
      } else if (e.k === "dark") setDark(e.on);
      else if (e.k === "names") setNames(e.on);
      else if (e.k === "camera") setCamera(e.on);
      else if (e.k === "save") void saver.current();
      else stage.current?.act(e);
    }
  }, [queued, travel, change]);

  const take = useCallback(
    (got: Heard) => {
      if (got.lines !== held.current.lines && got.lines.length) {
        change(got.lines, got.fresh);
        if (got.fresh) {
          setOpen(null);
          setName("");
        }
        // later commands of the same breath build on this
        held.current = { lines: got.lines, scene: play(got.lines).scene };
      }
      setAnswer((had) => got.answer ?? (got.effects.length && !got.fresh ? had : null));
      const last = got.say[got.say.length - 1];
      if (got.error) setSay({ text: got.error, bad: true });
      else if (last) setSay({ text: got.answer ? "Đã tính xong" : last });
      if (got.effects.length) {
        queue.current.push(...got.effects);
        setQueued((n) => n + 1);
      }
    },
    [change],
  );
  const command = useCallback(
    (t: string) => {
      if (!t.trim()) return;
      const got = tell(held.current.lines, held.current.scene, t);
      take(got);
      return !got.error;
    },
    [take],
  );
  function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    typed.current.list = [...typed.current.list.filter((x) => x !== t), t].slice(-40);
    typed.current.at = typed.current.list.length;
    if (command(t)) setText("");
  }
  function browse(by: number) {
    const { list, at } = typed.current;
    const next = Math.min(list.length, Math.max(0, at + by));
    typed.current.at = next;
    setText(list[next] ?? "");
  }

  function toggleMic() {
    if (mic) {
      ear.current?.stop();
      return;
    }
    if (!canListen())
      return setSay({
        text: "Trình duyệt này không nhận được giọng nói. Hãy mở web bằng Chrome, hoặc gõ lệnh.",
        bad: true,
      });
    const mode = keep ? "keep" : "one";
    setMic(mode);
    setSay(null);
    ear.current = listen({
      keep,
      heard: (ways) => {
        const got = pick(held.current.lines, held.current.scene, ways);
        if (!got) return;
        // what is said to the class while it listens all the time is no command
        if (got.got.error && mode === "keep") setSay({ text: `Đã nghe: “${got.text}”` });
        else {
          take(got.got);
          if (got.got.error) {
            // nothing said is lost: it can be put right by hand
            setText(got.text);
            setSay({ text: `Nghe được “${got.text}”. ${got.got.error}`, bad: true });
          }
        }
      },
      partly: setPartly,
      ended: (reason) => {
        ear.current = null;
        setMic("");
        setPartly("");
        if (reason) setSay({ text: reason, bad: true });
      },
    });
  }

  function toggleFull() {
    const on = !full;
    setFull(on);
    if (on) void document.documentElement.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) void document.exitFullscreen();
  }
  async function openSaved(row: LabRow) {
    setBusy(row.key);
    try {
      const doc = await loadLab(supabase, userId, row.key);
      change(doc.lines, true, doc.view);
      setOpen(row);
      setName(row.title);
      setAnswer(null);
      setSay({ text: `Đã mở “${row.title}”` });
    } catch (e) {
      setSay({ text: why(e), bad: true });
    } finally {
      setBusy("");
    }
  }
  async function remove(row: LabRow) {
    if (sure !== row.key) return setSure(row.key);
    setSure("");
    setBusy(row.key);
    try {
      await deleteLab(supabase, userId, row.key);
      setSaved((l) => (l ?? []).filter((x) => x.key !== row.key));
      if (open?.key === row.key) setOpen(null);
      setSay({ text: `Đã xóa “${row.title}”` });
    } catch (e) {
      setSay({ text: why(e), bad: true });
    } finally {
      setBusy("");
    }
  }
  async function picture() {
    const blob = await stage.current?.png();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(name || plainTitle(played.scene.title)).slice(0, 80)}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  const empty = !lines.length;
  const canFold = !!figure.body;
  const Tool = ({
    label,
    on,
    off,
    act,
    children,
  }: {
    label: string;
    on?: boolean;
    off?: boolean;
    act: () => void;
    children: React.ReactNode;
  }) => (
    <button
      type="button"
      className={`lab-tool ${on ? "on" : ""}`}
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={off}
      onClick={act}
    >
      {children}
    </button>
  );

  return (
    <div ref={room} className={`lab-room ${full ? "full" : ""} ${side ? "" : "wide"}`}>
      <section className="lab-main" aria-label="Khung dựng hình">
        <div className={`lab-stage ${dark ? "dark" : ""} ${answer ? "answered" : ""}`}>
          <LabCanvas
            ref={stage}
            figure={figure}
            begin={begin}
            start={start}
            dark={dark}
            names={names}
            onFold={setFlat}
            label={empty ? "Khung hình trống" : `Hình: ${plainTitle(played.scene.title)}`}
          />
          {empty ? (
            <div className="lab-empty">
              <b className="text-lg">Nói hoặc gõ hình cần dựng</b>
              <span>
                Ví dụ: “hình chóp S.ABCD đáy hình vuông cạnh a, SA vuông góc với đáy, SA bằng 2a”
              </span>
            </div>
          ) : null}
          {answer ? (
            <div className="lab-card" data-answer>
              <div className="flex items-start gap-2">
                <b className="min-w-0 flex-1">
                  <ExamMath text={answer.title} />
                </b>
                <button type="button" aria-label="Đóng kết quả" onClick={() => setAnswer(null)}>
                  <X className="h-4 w-4" />
                </button>
              </div>
              {answer.steps.length ? (
                <button
                  type="button"
                  className="mt-1 text-sm font-semibold underline underline-offset-2"
                  onClick={() => setSolved((v) => !v)}
                >
                  {solved ? "Ẩn cách làm" : "Xem cách làm"}
                </button>
              ) : null}
              {solved && answer.steps.length ? (
                <div className="lab-card-steps">
                  {answer.steps.map((s, i) => (
                    <ExamMath key={i} text={s} />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          {camera ? (
            <HandCam
              onMove={(m) => stage.current?.hands(m)}
              onFail={(reason) => {
                setCamera(false);
                setSay({ text: reason, bad: true });
              }}
            />
          ) : null}
          <div className="lab-tools">
            <Tool label={full ? "Thu nhỏ khung" : "Toàn màn hình"} on={full} act={toggleFull}>
              {full ? <Minimize /> : <Maximize />}
            </Tool>
            <Tool label="Hoàn tác" off={!past.current.length} act={() => command("hoàn tác")}>
              <Undo2 />
            </Tool>
            <Tool label="Làm lại" off={!future.current.length} act={() => command("làm lại")}>
              <Redo2 />
            </Tool>
            <Tool
              label={flat ? "Gấp lại" : "Trải hình"}
              on={flat}
              off={!canFold}
              act={() => stage.current?.act({ k: "fold", open: !flat })}
            >
              {flat ? <Package /> : <PackageOpen />}
            </Tool>
            <Tool
              label="Góc nhìn ban đầu"
              act={() => stage.current?.act({ k: "look", at: "home" })}
            >
              <RotateCcw />
            </Tool>
            <Tool
              label={camera ? "Tắt camera" : "Xoay hình bằng tay trước camera"}
              on={camera}
              act={() => setCamera((v) => !v)}
            >
              <Hand />
            </Tool>
            <Tool label={dark ? "Nền trắng" : "Nền tối"} act={() => setDark((v) => !v)}>
              {dark ? <Sun /> : <Moon />}
            </Tool>
            <Tool label={side ? "Ẩn bảng bên" : "Hiện bảng bên"} act={() => setSide((v) => !v)}>
              <PanelRight />
            </Tool>
          </div>
        </div>
        <div className="lab-say px-1" role="status">
          {partly ? (
            <span className="text-muted-foreground">{partly}…</span>
          ) : say ? (
            <span className={say.bad ? "text-red-700" : "text-muted-foreground"}>
              <ExamMath text={say.text} />
            </span>
          ) : mic ? (
            <span className="text-muted-foreground">Đang nghe, bạn nói đi…</span>
          ) : null}
        </div>
        <form className="lab-bar" onSubmit={submit}>
          <button
            type="button"
            className={`lab-mic ${mic ? "on" : ""}`}
            aria-label={mic ? "Dừng nghe" : "Nói lệnh"}
            title={mic ? "Dừng nghe" : "Nói lệnh"}
            aria-pressed={!!mic}
            onClick={toggleMic}
          >
            <Mic className="h-6 w-6" />
          </button>
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                browse(-1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                browse(1);
              }
            }}
            maxLength={1000}
            className="h-12 min-w-0 flex-1 bg-card text-base"
            placeholder="Gõ lệnh, ví dụ: lấy M là trung điểm của SB"
            aria-label="Lệnh dựng hình"
            autoComplete="off"
          />
          <Button type="submit" className="h-12" aria-label="Dựng">
            <CornerDownLeft /> <span className="hidden sm:inline">Dựng</span>
          </Button>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={keep}
              disabled={!!mic}
              onChange={(e) => setKeep(e.target.checked)}
            />
            Nghe liên tục
          </label>
          <span className="flex-1" />
          <Button size="sm" variant="outline" onClick={() => setDialog("problem")}>
            <BookOpenCheck /> Đọc đề
          </Button>
          <Button size="sm" variant="outline" disabled={empty} onClick={() => void picture()}>
            <Download /> Tải ảnh
          </Button>
          <Button size="sm" variant="outline" disabled={empty} onClick={() => setDialog("insert")}>
            <BookPlus /> Đưa vào bài giảng
          </Button>
          <Button
            size="sm"
            disabled={empty || busy === "save"}
            onClick={() => {
              setSide(true);
              setTab("saved");
              void save(name);
            }}
          >
            {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Lưu hình
          </Button>
        </div>
      </section>

      <aside className="lab-side" aria-label="Lệnh và hình đã lưu">
        <div className="lab-tabs" role="tablist">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="lab-side-body">
          {tab === "samples" ? (
            <div className="grid gap-2">
              <p className="px-1 text-sm text-muted-foreground">
                Bấm một lệnh để chạy thử. Khi nói, đọc “SA bằng a căn 3”, “ba phần tư”, “M trên SC”.
              </p>
              {SAMPLES.map((g, i) => (
                <details key={g.title} open={i === 0}>
                  <summary className="cursor-pointer px-1 py-1 text-sm font-bold">
                    {g.title}
                  </summary>
                  {g.lines.map((l) => (
                    <button key={l} type="button" className="lab-sample" onClick={() => command(l)}>
                      {l}
                    </button>
                  ))}
                </details>
              ))}
            </div>
          ) : tab === "steps" ? (
            empty ? (
              <p className="p-1 text-sm text-muted-foreground">Chưa có bước nào.</p>
            ) : (
              <ol className="grid gap-1 text-sm">
                {played.steps.map((s, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 rounded-lg px-1 py-1 hover:bg-muted"
                  >
                    <span className="w-5 shrink-0 text-right text-muted-foreground">{i + 1}.</span>
                    <span className={`min-w-0 flex-1 ${s.error ? "text-red-700" : ""}`}>
                      <ExamMath text={s.error ? `${s.t}: ${s.say}` : s.say} />
                    </span>
                    {i ? (
                      <button
                        type="button"
                        aria-label={`Bỏ bước ${i + 1}`}
                        title="Bỏ bước này"
                        onClick={() => {
                          setAnswer(null);
                          change(
                            lines.filter((_, k) => k !== i),
                            false,
                          );
                        }}
                      >
                        <X className="h-4 w-4 text-muted-foreground" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ol>
            )
          ) : (
            <div className="grid gap-3">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(name);
                }}
              >
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={200}
                  placeholder={empty ? "Tên hình" : plainTitle(played.scene.title)}
                  aria-label="Tên hình"
                />
                <Button type="submit" disabled={empty || !!busy}>
                  Lưu
                </Button>
              </form>
              {saved === null ? (
                <p className="text-sm text-muted-foreground">Đang tải…</p>
              ) : !saved.length ? (
                <p className="text-sm text-muted-foreground">Chưa lưu hình nào.</p>
              ) : (
                <ul className="grid gap-1">
                  {saved.map((r) => (
                    <li
                      key={r.key}
                      className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${open?.key === r.key ? "border-primary" : ""}`}
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 py-1 text-left text-sm"
                        disabled={!!busy}
                        onClick={() => void openSaved(r)}
                      >
                        {r.title}
                      </button>
                      <button
                        type="button"
                        className={`shrink-0 rounded px-1.5 py-1 text-sm ${sure === r.key ? "bg-red-600 text-white" : "text-muted-foreground"}`}
                        aria-label={sure === r.key ? `Xóa hẳn ${r.title}` : `Xóa ${r.title}`}
                        onClick={() => void remove(r)}
                        onBlur={() => setSure("")}
                      >
                        {sure === r.key ? "Xóa hẳn" : <Trash2 className="h-4 w-4" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </aside>

      {dialog === "problem" ? (
        <ProblemDialog
          onClose={() => setDialog("")}
          onBuild={(l) => {
            change(kept(play(l).steps), true);
            setOpen(null);
            setName("");
            setAnswer(null);
            setSay({ text: "Đã dựng hình theo đề" });
            setTab("steps");
            setDialog("");
          }}
        />
      ) : null}
      {dialog === "insert" ? (
        <InsertDialog
          userId={userId}
          figure={figure}
          view={stage.current?.view() ?? { yaw: 22, pitch: 20, zoom: 1 }}
          title={open?.title ?? plainTitle(played.scene.title)}
          onClose={() => setDialog("")}
        />
      ) : null}
    </div>
  );
}
