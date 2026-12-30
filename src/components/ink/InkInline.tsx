// Where the teacher reviews marked work: the lines of handwriting on the photos, each cut from the
// photo beside its text, to correct right there. The teacher's conclusion approves them; nothing
// else to open. For work marked before lines were kept, what the AI copied of the whole answer is
// laid over the lines found on the photo, and only the lines the teacher ticks as fitting are kept;
// with nothing to lay, the teacher may ask Gemini to read this one work (one more request).
// Teachers only: students never get any of this.
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Bot, Loader2 } from "lucide-react";
import { MathText } from "@/components/MathText";
import { ExamMath } from "@/components/exam/ExamMath";
import { useGeminiKeys } from "@/components/ai/use-keys";
import { base64Of, shrink } from "@/components/marking/photos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { freeGemini } from "@/lib/ai/gemini-free";
import {
  READ_PROMPT,
  READ_SYSTEM,
  cropOf,
  fromMatch,
  keyOf,
  matchRead,
  parseRead,
  type InkLine,
  type InkPhoto,
  type InkSource,
} from "@/lib/ink/ink";
import { inkHwRef, inkOrphans, moveInk, readInk, saveInk } from "@/lib/ink/ink.functions";
import { turnBetween } from "./turn-match";
import { linesOf } from "./local-reader";
import { photoBlob } from "./export";

type Kind = "kept" | "match";
export interface Shot {
  id: string;
  src: InkSource;
  key: string;
  path: string;
  title: string;
  url: string;
  bmp: ImageBitmap;
  kind: Kind;
  had: InkPhoto | null;
  rows: InkLine[];
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const said = (read: string) => read.split(/\n+/).filter((t) => t.trim()).length;

/** A photo whose lines are shown: of a homework by its id, or of "Chấm bài viết tay" by its path. */
export interface InkShot {
  id: string;
  url: string;
  path?: string;
  title?: string;
}

/** The lines of these photos, what the teacher did to them, and how to keep them. */
export function useInk(
  photos: InkShot[],
  read: string,
  saver: MutableRefObject<(() => Promise<void>) | null>,
) {
  const hwRef = useServerFn(inkHwRef);
  const load = useServerFn(readInk);
  const save = useServerFn(saveInk);
  const orphans = useServerFn(inkOrphans);
  const move = useServerFn(moveInk);
  /** photos whose lines were found again on an older photo of the paper, turned since */
  const [found, setFound] = useState(0);
  const { keys } = useGeminiKeys();
  const [shots, setShots] = useState<Shot[] | null>(null);
  /** photos with no lines yet: Gemini may read them on the teacher's word */
  const [bare, setBare] = useState<
    { p: InkShot; src: InkSource; key: string; path: string; title: string }[]
  >([]);
  const [why, setWhy] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState("");
  /** lines the teacher took out (kept) or said fit (match), by photo and line */
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const latest = useRef({ shots, marked });
  const dirty = useRef(false);
  const held = useRef<ImageBitmap[]>([]);
  latest.current = { shots, marked };

  const ids = photos.map((p) => p.id).join(" ");
  useEffect(() => {
    let gone = false;
    held.current = [];
    setShots(null);
    setBare([]);
    setMarked(new Set());
    setWhy("");
    setError("");
    setReading("");
    setFound(0);
    /** lines left on an older photo of this paper, turned since: moved here, boxes turned */
    const again = async (p: InkShot, key: string, bmp: ImageBitmap) => {
      if (!p.path) return null;
      for (const o of await orphans({ data: { path: p.path } }).catch(() => [])) {
        const old = await photoBlob(o.url).catch(() => null);
        if (!old) continue;
        const k = turnBetween(old, bmp);
        const size = { w: old.width, h: old.height };
        old.close();
        if (k === null) continue;
        const r = await move({ data: { from: o.path, to: p.path, quarters: k, ...size } });
        if (!r.moved) continue;
        const had = await load({ data: { key } });
        if (had?.lines.length) return had;
      }
      return null;
    };
    (async () => {
      const out: Shot[] = [];
      const none: typeof bare = [];
      let found = -1;
      for (const p of photos.slice(0, 6)) {
        const src: InkSource = p.path ? "mark" : "hw";
        const ref = p.path
          ? { path: p.path, title: p.title ?? "", key: keyOf("mark", p.path) }
          : await hwRef({ data: { id: p.id } });
        if (!ref) continue;
        let had = await load({ data: { key: ref.key } });
        const base = { id: p.id, src, key: ref.key, path: ref.path, title: ref.title, url: p.url };
        if (!had?.lines.length && p.path) {
          const bmp = await photoBlob(p.url);
          had = await again(p, ref.key, bmp);
          if (had) setFound((n) => n + 1);
          if (gone) {
            bmp.close();
            return;
          }
          if (had) {
            held.current.push(bmp);
            out.push({ ...base, bmp, had, kind: "kept", rows: had.lines });
            continue;
          }
          bmp.close();
        }
        if (had?.lines.length) {
          const bmp = await photoBlob(p.url);
          held.current.push(bmp);
          out.push({ ...base, bmp, had, kind: "kept", rows: had.lines });
          continue;
        }
        none.push({ p, ...base });
        if (photos.length !== 1 || !read.trim()) continue;
        const bmp = await photoBlob(p.url);
        held.current.push(bmp);
        const boxes = linesOf(bmp);
        const rows = matchRead(read, boxes);
        if (rows) {
          none.pop();
          out.push({ ...base, bmp, had: null, kind: "match", rows });
        } else found = new Set(boxes.map((b) => `${b[0]} ${b[2]}`)).size;
      }
      if (gone) return;
      setShots(out);
      setBare(none);
      setMarked(
        new Set(
          out.flatMap((x) =>
            x.kind === "kept"
              ? x.rows.filter((l) => l.state === "skip").map((l) => `${x.id} ${l.id}`)
              : [],
          ),
        ),
      );
      if (!out.length && read.trim()) {
        const n = said(read);
        setWhy(
          photos.length > 1
            ? "câu này có nhiều ảnh"
            : n < 2
              ? "AI chép thành một dòng"
              : read.split(/\s+/).filter(Boolean).length >= 140
                ? "chữ AI chép có thể bị cắt ngắn"
                : found >= 0
                  ? `web tìm thấy ${found} dòng trên ảnh, AI chép ${n} dòng`
                  : "",
        );
      }
    })().catch((e) => {
      if (!gone) {
        setShots([]);
        setError(message(e));
      }
    });
    /** approve: the teacher concluded; otherwise only what was typed is kept, still waiting */
    const keepAll = async (approve: boolean) => {
      const { shots: now, marked: m } = latest.current;
      dirty.current = false;
      for (const s of now ?? []) {
        const tag = (l: InkLine) => m.has(`${s.id} ${l.id}`);
        let photo: InkPhoto | null;
        if (!approve && s.kind !== "kept") continue;
        if (s.kind === "kept") {
          const before = new Map(s.had!.lines.map((l) => [l.id, l]));
          photo = {
            ...s.had!,
            lines: s.rows.map((l) => {
              const was = before.get(l.id)!;
              const changed = l.text !== was.text;
              return {
                ...l,
                math: /\$/.test(l.text),
                ...(changed ? { fixed: true } : {}),
                state: tag(l) ? "skip" : approve ? "ok" : l.state === "skip" ? "new" : l.state,
              };
            }),
          };
        } else
          photo = fromMatch(
            { src: s.src, path: s.path, title: s.title, by: "chấm bài" },
            s.rows,
            new Set(s.rows.filter(tag).map((l) => l.id)),
            Date.now(),
          );
        if (photo) await save({ data: { key: s.key, photo } });
      }
    };
    saver.current = () => keepAll(true);
    return () => {
      gone = true;
      saver.current = null;
      // typed and left without a conclusion: what was typed is not lost
      if (dirty.current) void keepAll(false).catch(() => undefined);
      held.current.forEach((b) => b.close());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, read]);

  /** Gemini reads the photos of this one work that have no lines: one more request each. */
  async function readBare() {
    const key = keys[0] ?? "";
    if (!key.trim()) return setError("Chưa có khóa Gemini: nhập khóa ở Thông tin tài khoản.");
    setError("");
    const got: Shot[] = [];
    try {
      for (const b of bare) {
        const bmp = await photoBlob(b.p.url);
        const small = await shrink(bmp, bmp.width, bmp.height);
        URL.revokeObjectURL(small.url);
        const answer = await freeGemini(key).ask({
          task: "photo",
          system: READ_SYSTEM,
          prompt: READ_PROMPT,
          images: [await base64Of(small.blob)],
          model: null,
          timeoutMs: 180_000,
          onStatus: setReading,
        });
        const { lines, note } = parseRead(answer.text);
        const photo: InkPhoto = {
          src: b.src,
          path: b.path,
          title: b.title.slice(0, 200),
          at: Date.now(),
          by: answer.model,
          lines,
          note,
          via: "read",
        };
        await save({ data: { key: b.key, photo } });
        if (lines.length) {
          held.current.push(bmp);
          got.push({ ...b, id: b.p.id, url: b.p.url, bmp, had: photo, kind: "kept", rows: lines });
        } else bmp.close();
      }
    } catch (e) {
      setError(message(e));
    }
    setReading("");
    if (got.length) {
      setShots((s) => [...(s ?? []).filter((x) => x.kind === "kept"), ...got]);
      setBare((b) => b.filter((x) => !got.some((g) => g.key === x.key)));
    } else setError((e) => e || "Gemini không đọc được dòng chữ nào trên ảnh này.");
  }

  const text = (s: Shot, id: string, t: string) => {
    dirty.current = true;
    setShots((all) =>
      (all ?? []).map((x) =>
        x.key === s.key
          ? { ...x, rows: x.rows.map((l) => (l.id === id ? { ...l, text: t.slice(0, 800) } : l)) }
          : x,
      ),
    );
  };
  const flip = (k: string) => {
    dirty.current = true;
    setMarked((m) => {
      const n = new Set(m);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  };
  return { shots, bare, why, error, reading, marked, found, text, flip, readBare };
}
export type Ink = ReturnType<typeof useInk>;

/** The lines of the photos as rows to correct; `only` picks some of them (those near a step). */
export function InkRows({
  ink,
  only,
  compact = false,
}: {
  ink: Ink;
  only?: (s: Shot, l: InkLine) => boolean;
  compact?: boolean;
}) {
  const shots = ink.shots ?? [];
  return (
    <>
      {shots.map((s, i) => {
        const rows = only ? s.rows.filter((l) => only(s, l)) : s.rows;
        if (!rows.length) return null;
        return (
          <div key={s.key} className="grid gap-2">
            {!only && shots.length > 1 && <p className="text-xs font-semibold">Ảnh {i + 1}</p>}
            {rows.map((l) => {
              const k = `${s.id} ${l.id}`;
              const on = ink.marked.has(k);
              const off = s.kind === "kept" ? on : !on;
              return (
                <div
                  key={l.id}
                  className={`grid gap-1 rounded border bg-background p-2 ${off ? "opacity-60" : ""}`}
                >
                  <Crop bmp={s.bmp} box={l.box} />
                  <Input
                    value={l.text}
                    className="font-mono text-sm"
                    aria-label={`Dòng ${l.id.slice(1)}`}
                    onChange={(e) => ink.text(s, l.id, e.target.value)}
                  />
                  {!compact && /\$/.test(l.text) && (
                    <div className="overflow-x-auto">
                      <MathText text={l.text} />
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={on} onChange={() => ink.flip(k)} />
                    {s.kind === "kept" ? "Bỏ dòng này" : "Khớp với ảnh"}
                  </label>
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

/** Asks Gemini to read the photos of this work that have no lines, on the teacher's word. */
export function ReadBareButton({ ink }: { ink: Ink }) {
  if (!ink.bare.length) return null;
  return (
    <div className="grid gap-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="justify-self-start"
        disabled={!!ink.reading}
        onClick={() => void ink.readBare()}
      >
        {ink.reading ? <Loader2 className="animate-spin" /> : <Bot />}
        Cho Gemini đọc từng dòng bài này
      </Button>
      <p className="text-xs text-muted-foreground">
        {ink.reading ||
          `Dùng thêm ${ink.bare.length} lượt gọi Gemini cho riêng bài này. Không chấm lại điểm.`}
      </p>
    </div>
  );
}

export function InkInline({
  photos,
  read = "",
  saver,
  none,
}: {
  photos: InkShot[];
  /** what the AI copied of the whole answer while marking it, before lines were kept */
  read?: string;
  /** set here: what the conclusion runs first, to keep the lines as the teacher left them */
  saver: MutableRefObject<(() => Promise<void>) | null>;
  /** said when no photo has lines and there is no older copy to lay over them */
  none?: string;
}) {
  const ink = useInk(photos, read, saver);
  return <InkView ink={ink} read={read} none={none} />;
}

/** The whole of it: every line, or why there are none, and the way to have them read. */
export function InkView({
  ink,
  read = "",
  none,
}: {
  ink: Ink;
  read?: string;
  none?: string | undefined;
}) {
  const { shots, why, error } = ink;
  if (!shots?.length)
    return (
      <div className="grid gap-1">
        {read && (
          <>
            <b>AI đọc được:</b>
            <ExamMath text={read} className="text-muted-foreground" />
          </>
        )}
        {!shots ? (
          <p className="text-xs text-muted-foreground">Đang tìm chữ AI đọc trên ảnh…</p>
        ) : read && (why || error) ? (
          <p className="text-xs text-muted-foreground">
            Chữ này chưa ghép được với từng dòng trên ảnh ({error || why}), nên chưa dùng để dạy mô
            hình đọc chữ.
          </p>
        ) : (
          !read &&
          (none || error) && <p className="text-xs text-muted-foreground">{error || none}</p>
        )}
        {shots && <ReadBareButton ink={ink} />}
      </div>
    );

  const guessed = shots.some((s) => s.kind === "match");
  return (
    <div className="grid gap-2">
      <b>AI đọc được (sửa chữ nếu sai):</b>
      <p className="text-xs text-muted-foreground">
        {guessed
          ? "Bài chấm trước đây: web ghép từng dòng AI chép với dòng tìm thấy trên ảnh, có thể lệch. Đánh dấu Khớp ở dòng nào ảnh cắt và chữ trùng nhau; dòng không đánh dấu không vào dữ liệu."
          : "Bấm kết luận (hoặc Duyệt) là duyệt luôn các dòng này để dạy mô hình đọc chữ."}
      </p>
      <InkRows ink={ink} />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <ReadBareButton ink={ink} />
    </div>
  );
}

/** Draws part of the photo turned `turn` quarters clockwise into the canvas. */
function paint(
  c: HTMLCanvasElement,
  bmp: ImageBitmap,
  r: { x: number; y: number; w: number; h: number },
  turn: number,
) {
  const odd = turn % 2 === 1;
  c.width = odd ? r.h : r.w;
  c.height = odd ? r.w : r.h;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.drawImage(bmp, r.x, r.y, r.w, r.h, -r.w / 2, -r.h / 2, r.w, r.h);
}

/**
 * One line cut from the photo, as wide as the box allows, turned to read when it stands on its end
 * (a photo taken sideways); a tap shows it large with what is around it.
 */
export function Crop({ bmp, box }: { bmp: ImageBitmap; box: InkLine["box"] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const big = useRef<HTMLCanvasElement>(null);
  const r = cropOf(box, bmp.width, bmp.height);
  const upright = !(r.h > r.w * 1.5);
  const [turn, setTurn] = useState(upright ? 0 : 1);
  const [open, setOpen] = useState(false);
  const wide = (turn % 2 ? r.h / r.w : r.w / r.h) > 8;
  useEffect(() => {
    if (canvas.current) paint(canvas.current, bmp, cropOf(box, bmp.width, bmp.height), turn);
  }, [bmp, box, turn]);
  useEffect(() => {
    if (!open || !big.current) return;
    // the line with a line and a half above and below it, and the width of the photo around it
    const [y0, x0, y1, x1] = box;
    const tall = (y1 - y0) * 1.5;
    const across = (x1 - x0) * 0.25;
    const around: InkLine["box"] = upright
      ? [Math.max(0, y0 - tall), 0, Math.min(1000, y1 + tall), 1000]
      : [0, Math.max(0, x0 - across * 6), 1000, Math.min(1000, x1 + across * 6)];
    paint(big.current, bmp, cropOf(around, bmp.width, bmp.height), turn);
  }, [open, bmp, box, turn, upright]);
  return (
    <div className="grid gap-1">
      <button
        type="button"
        className="block overflow-x-auto rounded bg-white text-left"
        aria-label="Xem to dòng này"
        onClick={() => setOpen(true)}
      >
        <canvas
          ref={canvas}
          className="block"
          style={
            wide
              ? { height: 56, width: "auto", maxWidth: "none" }
              : { width: "100%", height: "auto", maxHeight: 160, objectFit: "contain" }
          }
        />
      </button>
      {!upright && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800">
          Ảnh bài đang nằm ngang nên dòng này được xoay để đọc. Xoay ảnh bài cho đứng thì chữ đi
          theo.
          <button
            type="button"
            className="rounded border px-2 py-0.5"
            onClick={() => setTurn((t) => (t + 1) % 4)}
          >
            Xoay dòng
          </button>
        </div>
      )}
      {open && (
        <div
          role="dialog"
          aria-label="Dòng chữ phóng to"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-2 bg-black/80 p-3"
          onClick={() => setOpen(false)}
        >
          <canvas
            ref={big}
            className="max-h-[85vh] max-w-full rounded bg-white"
            style={{ objectFit: "contain" }}
          />
          <p className="text-sm text-white">Chạm để đóng</p>
        </div>
      )}
    </div>
  );
}
