// In "Xem lại bài AI đã chấm", where "AI đọc được" stands: the lines of handwriting on the photos,
// each cut from the photo beside its text, for the teacher to correct right there. The teacher's
// conclusion on the work approves them; nothing else to open. For work marked before lines were
// kept, what the AI copied of the whole answer is laid over the lines found on the photo, and only
// the lines the teacher ticks as fitting are kept. Teachers only: students never get any of this.
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { MathText } from "@/components/MathText";
import { ExamMath } from "@/components/exam/ExamMath";
import { Input } from "@/components/ui/input";
import {
  cropOf,
  fromMatch,
  keyOf,
  matchRead,
  type InkLine,
  type InkPhoto,
  type InkSource,
} from "@/lib/ink/ink";
import { inkHwRef, readInk, saveInk } from "@/lib/ink/ink.functions";
import { linesOf } from "./local-reader";
import { photoBlob } from "./export";

type Kind = "kept" | "match";
interface Shot {
  id: string;
  src: InkSource;
  key: string;
  path: string;
  title: string;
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
  const hwRef = useServerFn(inkHwRef);
  const load = useServerFn(readInk);
  const save = useServerFn(saveInk);
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [why, setWhy] = useState("");
  const [error, setError] = useState("");
  /** lines the teacher took out (kept) or said fit (match), by photo and line */
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const latest = useRef({ shots, marked });
  const dirty = useRef(false);
  latest.current = { shots, marked };

  const ids = photos.map((p) => p.id).join(" ");
  useEffect(() => {
    let gone = false;
    const held: ImageBitmap[] = [];
    setShots(null);
    setMarked(new Set());
    setWhy("");
    setError("");
    (async () => {
      const out: Shot[] = [];
      let found = -1;
      for (const p of photos.slice(0, 6)) {
        const src: InkSource = p.path ? "mark" : "hw";
        const ref = p.path
          ? { path: p.path, title: p.title ?? "", key: keyOf("mark", p.path) }
          : await hwRef({ data: { id: p.id } });
        if (!ref) continue;
        const [had, bmp] = await Promise.all([load({ data: { key: ref.key } }), photoBlob(p.url)]);
        held.push(bmp);
        const base = { id: p.id, src, key: ref.key, path: ref.path, title: ref.title, bmp, had };
        if (had?.lines.length) {
          out.push({ ...base, kind: "kept", rows: had.lines });
          continue;
        }
        if (photos.length !== 1 || !read.trim()) continue;
        const boxes = linesOf(bmp);
        const rows = matchRead(read, boxes);
        if (rows) out.push({ ...base, kind: "match", rows });
        else found = new Set(boxes.map((b) => `${b[0]} ${b[2]}`)).size;
      }
      if (gone) return;
      setShots(out);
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
      held.forEach((b) => b.close());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, read]);

  const text = (s: Shot, id: string, t: string) => {
    dirty.current = true;
    setShots((all) =>
      (all ?? []).map((x) =>
        x === s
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

  if (!shots?.length && !read)
    return none ? (
      <p className="text-xs text-muted-foreground">
        {shots ? none : "Đang tìm chữ AI đọc trên ảnh…"}
      </p>
    ) : null;
  if (!shots?.length)
    return read ? (
      <div className="grid gap-1">
        <b>AI đọc được:</b>
        <ExamMath text={read} className="text-muted-foreground" />
        {shots && (why || error) && (
          <p className="text-xs text-muted-foreground">
            Chữ này chưa ghép được với từng dòng trên ảnh ({error || why}), nên không dùng để dạy mô
            hình đọc chữ.
          </p>
        )}
        {!shots && <p className="text-xs text-muted-foreground">Đang tìm từng dòng trên ảnh…</p>}
      </div>
    ) : null;

  const guessed = shots.some((s) => s.kind === "match");
  return (
    <div className="grid gap-2">
      <b>AI đọc được (sửa chữ nếu sai):</b>
      <p className="text-xs text-muted-foreground">
        {guessed
          ? "Bài chấm trước đây: web ghép từng dòng AI chép với dòng tìm thấy trên ảnh, có thể lệch. Đánh dấu Khớp ở dòng nào ảnh cắt và chữ trùng nhau; dòng không đánh dấu không vào dữ liệu."
          : "Bấm kết luận bên dưới là duyệt luôn các dòng này để dạy mô hình đọc chữ."}
      </p>
      {shots.map((s, i) => (
        <div key={s.id} className="grid gap-2">
          {shots.length > 1 && <p className="text-xs font-semibold">Ảnh {i + 1}</p>}
          {s.rows.map((l) => {
            const k = `${s.id} ${l.id}`;
            const on = marked.has(k);
            const off = s.kind === "kept" ? on : !on;
            return (
              <div
                key={l.id}
                className={`grid gap-1 rounded border p-2 ${off ? "opacity-60" : ""}`}
              >
                <Crop bmp={s.bmp} box={l.box} />
                <Input
                  value={l.text}
                  className="font-mono text-sm"
                  aria-label={`Dòng ${l.id.slice(1)}`}
                  onChange={(e) => text(s, l.id, e.target.value)}
                />
                {/\$/.test(l.text) && (
                  <div className="overflow-x-auto">
                    <MathText text={l.text} />
                  </div>
                )}
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={on} onChange={() => flip(k)} />
                  {s.kind === "kept" ? "Bỏ dòng này" : "Khớp với ảnh"}
                </label>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Crop({ bmp, box }: { bmp: ImageBitmap; box: InkLine["box"] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const r = cropOf(box, bmp.width, bmp.height);
    c.width = r.w;
    c.height = r.h;
    c.getContext("2d")?.drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  }, [bmp, box]);
  return (
    <div className="overflow-x-auto bg-white">
      <canvas ref={canvas} className="block max-h-20 max-w-full" />
    </div>
  );
}
