// "LaTeX sang Word": a .tex file, an Overleaf .zip or pasted LaTeX as a Word file whose formulas
// are Equation, tables are Word tables and TikZ drawings are pictures. All in this browser.
import { useEffect, useRef, useState } from "react";
import { Download, FileUp, X } from "lucide-react";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_FILE = 40 * 1024 * 1024;
const PICTURE = /\.(png|jpe?g|svg|webp|gif)$/i;

interface Done {
  url: string;
  name: string;
  formulas: number;
  tables: number;
  pictures: number;
  failed: string[];
  problems: string[];
  unknown: string[];
}
interface Extra {
  name: string;
  bytes: Uint8Array;
}

/** Old Vietnamese files are not always UTF-8; those that are not are at least readable. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1258").decode(bytes);
  }
}
const baseOf = (n: string) => n.replace(/^.*\//, "");

export function LatexToWord() {
  const [text, setText] = useState("");
  const [tex, setTex] = useState<Extra[]>([]);
  const [main, setMain] = useState("");
  const [pictures, setPictures] = useState<Extra[]>([]);
  const [solutions, setSolutions] = useState(true);
  const [marks, setMarks] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const last = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (last.current) URL.revokeObjectURL(last.current);
      void import("./draw-figures").then((m) => m.endFigures());
    },
    [],
  );

  async function choose(list: File[]) {
    setError("");
    const addTex: Extra[] = [];
    const addPictures: Extra[] = [];
    const wrong: string[] = [];
    const take = (name: string, bytes: Uint8Array) => {
      if (/(^|\/)(__MACOSX|\.)/.test(name)) return;
      if (/\.(tex|txt)$/i.test(name)) addTex.push({ name, bytes });
      else if (PICTURE.test(name)) addPictures.push({ name, bytes });
    };
    for (const f of list) {
      if (f.size > MAX_FILE) {
        wrong.push(`${f.name}: lớn quá 40 MB`);
        continue;
      }
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (/\.zip$/i.test(f.name)) {
        try {
          const { unzipSync } = await import("fflate");
          const inside = unzipSync(bytes, {
            filter: (x) =>
              x.originalSize < MAX_FILE && /\.(tex|png|jpe?g|svg|webp|gif)$/i.test(x.name),
          });
          for (const [name, b] of Object.entries(inside)) take(name, b);
        } catch {
          wrong.push(`${f.name}: không mở được file nén này`);
        }
      } else if (/\.(tex|txt)$/i.test(f.name) || PICTURE.test(f.name)) take(f.name, bytes);
      else wrong.push(`${f.name}: chỉ nhận .tex, .zip và ảnh PNG, JPG, SVG`);
    }
    if (wrong.length) setError(wrong.join(". "));
    const join = (had: Extra[], more: Extra[]) => [
      ...had.filter((h) => !more.some((m) => m.name === h.name)),
      ...more,
    ];
    const all = join(tex, addTex);
    setTex(all);
    setPictures((had) => join(had, addPictures));
    // the file that is a whole document is the one to begin with
    if (addTex.length && !all.some((t) => t.name === main))
      setMain((all.find((t) => /\\begin\s*\{document\}/.test(decode(t.bytes))) ?? all[0]!).name);
  }

  async function run() {
    setError("");
    setDone(null);
    setBusy("Đang đọc LaTeX…");
    try {
      const chosen = tex.find((t) => t.name === main);
      const source = chosen ? decode(chosen.bytes) : text;
      const { figuresIn, parseLatex } = await import("@/lib/latex/parse");
      const files = new Map(
        tex.map((t) => [
          baseOf(t.name)
            .replace(/\.tex$/i, "")
            .toLowerCase(),
          decode(t.bytes),
        ]),
      );
      const parsed = parseLatex(source, { solutions, files });
      if (!parsed.blocks.length) throw new Error("Không thấy nội dung nào trong LaTeX này");
      const used = figuresIn(parsed.blocks);
      const { drawFigures } = await import("./draw-figures");
      const drawn = used.length
        ? await drawFigures(
            used,
            new Map(pictures.map((p) => [baseOf(p.name).toLowerCase(), p])),
            setBusy,
          )
        : { pictures: new Map(), problems: [] };
      setBusy("Đang ghi file Word…");
      const { writeDocx } = await import("@/lib/latex/docx");
      const name = chosen ? baseOf(chosen.name).replace(/\.(tex|txt)$/i, "") : "LaTeX";
      const r = writeDocx(parsed.blocks, { pictures: drawn.pictures, marks, title: name });
      if (last.current) URL.revokeObjectURL(last.current);
      last.current = URL.createObjectURL(new Blob([r.file as BlobPart], { type: DOCX }));
      setDone({
        url: last.current,
        name: `${name}.docx`,
        formulas: r.formulas,
        tables: r.tables,
        pictures: r.pictures,
        failed: r.failed,
        problems: drawn.problems,
        unknown: parsed.unknown,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không chuyển được");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="grid gap-5 rounded-lg border bg-card p-5">
      <div>
        <h2 className="text-lg font-semibold">LaTeX sang Word</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Công thức thành Equation, bảng thành bảng Word, hình TikZ và bảng biến thiên thành ảnh.
          Đọc được đề soạn bằng gói ex_test. File được xử lý ngay trên máy bạn, không gửi lên máy
          chủ.
        </p>
      </div>
      <label
        className="grid cursor-pointer justify-items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center hover:bg-muted"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) void choose(Array.from(e.dataTransfer.files));
        }}
      >
        <FileUp className="size-7 text-primary" />
        <span className="font-medium">Chọn hoặc kéo file .tex, .zip vào đây</span>
        <span className="text-sm text-muted-foreground">
          Bài có ảnh chèn vào thì chọn kèm các file ảnh, hoặc cả file .zip tải từ Overleaf
        </span>
        <input
          type="file"
          multiple
          accept=".tex,.txt,.zip,.png,.jpg,.jpeg,.svg,.webp,.gif"
          className="sr-only"
          disabled={!!busy}
          onChange={(e) => {
            void choose(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </label>
      {(tex.length > 0 || pictures.length > 0) && (
        <ul className="grid gap-1 text-sm">
          {tex.map((t) => (
            <li key={t.name} className="flex items-center gap-2">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="radio"
                  name="tex-chinh"
                  checked={main === t.name}
                  disabled={!!busy}
                  onChange={() => setMain(t.name)}
                />
                <span className="truncate">{t.name}</span>
              </label>
              <Button
                size="icon"
                variant="ghost"
                className="size-7"
                disabled={!!busy}
                aria-label={`Bỏ ${t.name}`}
                onClick={() => {
                  const left = tex.filter((x) => x !== t);
                  setTex(left);
                  if (main === t.name) setMain(left[0]?.name ?? "");
                }}
              >
                <X />
              </Button>
            </li>
          ))}
          {pictures.length > 0 && (
            <li className="flex items-center gap-2 text-muted-foreground">
              <span className="flex-1">Kèm {pictures.length} file ảnh</span>
              <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setPictures([])}>
                Bỏ ảnh
              </Button>
            </li>
          )}
        </ul>
      )}
      {!tex.length && (
        <label className="grid gap-1 text-sm">
          Hoặc dán LaTeX vào đây
          <Textarea
            rows={8}
            className="font-mono text-sm"
            value={text}
            disabled={!!busy}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      )}
      <div className="grid gap-2 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={marks}
            disabled={!!busy}
            onChange={(e) => setMarks(e.target.checked)}
          />
          Gạch chân, tô đỏ đáp án đúng (phương án có \True)
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={solutions}
            disabled={!!busy}
            onChange={(e) => setSolutions(e.target.checked)}
          />
          Kèm lời giải (\loigiai)
        </label>
      </div>
      <Button disabled={!!busy || (!main && !text.trim())} onClick={() => void run()}>
        {busy || "Chuyển sang Word"}
      </Button>
      {error && (
        <p className="error-note" role="alert">
          {error}
        </p>
      )}
      {done && (
        <div className="grid gap-3 rounded-lg border p-3" role="status">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{done.name}</p>
              <p className="text-sm text-muted-foreground">
                {done.formulas} công thức, {done.tables} bảng, {done.pictures} hình
              </p>
            </div>
            <Button asChild size="sm">
              <a href={done.url} download={done.name}>
                <Download />
                Tải về
              </a>
            </Button>
          </div>
          {(done.failed.length > 0 || done.problems.length > 0 || done.unknown.length > 0) && (
            <div className="grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">Những chỗ cần xem lại</p>
              {done.problems.map((p) => (
                <p key={p}>{p}</p>
              ))}
              {done.failed.length > 0 && (
                <p>
                  {done.failed.length} công thức chưa đọc được, giữ nguyên LaTeX và tô đỏ trong
                  file: <code className="break-all">{done.failed[0]!.slice(0, 120)}</code>
                  {done.failed.length > 1 && " …"}
                </p>
              )}
              {done.unknown.length > 0 && (
                <p>
                  Lệnh web chưa biết, đã bỏ qua và giữ lại chữ bên trong:{" "}
                  <code>{done.unknown.slice(0, 15).join(", ")}</code>
                </p>
              )}
            </div>
          )}
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        Hình trong Word là ảnh nên không sửa từng nét được. Nên xem lại file một lượt trước khi in.
      </p>
    </section>
  );
}
