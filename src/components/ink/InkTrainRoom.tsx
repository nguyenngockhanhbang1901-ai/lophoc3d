// "Chấm bài tự luận" → step 1, "Dạy máy đọc chữ": Gemini reads the photos of handwriting already on
// the site line by line, the teacher checks and corrects every line, and the checked lines are taken
// away as training data for a model of the teacher's own (pictures of lines + labels.jsonl).
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, Download, Loader2, Square } from "lucide-react";
import { AiKeyField } from "@/components/ai/KeyManager";
import { useGeminiKeys } from "@/components/ai/use-keys";
import { ModelPick } from "@/components/gen/ModelPick";
import { shrink, base64Of } from "@/components/marking/photos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { freeGemini, StoppedError, type FreeModel } from "@/lib/ai/gemini-free";
import {
  GOAL,
  READ_PROMPT,
  READ_SYSTEM,
  SOURCE_NAME,
  STAGE_NAME,
  parseRead,
  stageOf,
  totals,
  type InkIndex,
  type InkItem,
  type InkPhoto,
  type InkSource,
  type OldReads,
  type Stage,
} from "@/lib/ink/ink";
import {
  inkLinks,
  listInkSources,
  oldInkReadings,
  readInkModel,
  saveInk,
} from "@/lib/ink/ink.functions";
import { START, type InkModel } from "@/lib/ink/model";
import { ModelPanel } from "./ModelPanel";
import { InkReview } from "./InkReview";
import { exportInk, photoBlob } from "./export";

const PAGE = 24;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function InkTrainRoom() {
  const list = useServerFn(listInkSources);
  const readModel = useServerFn(readInkModel);
  const [inkModel, setInkModel] = useState<InkModel>(START);
  const links = useServerFn(inkLinks);
  const save = useServerFn(saveInk);
  const readOld = useServerFn(oldInkReadings);
  const [old, setOld] = useState<OldReads | null>(null);
  const { keys } = useGeminiKeys();
  const apiKey = keys[0] ?? "";
  const [items, setItems] = useState<InkItem[] | null>(null);
  const [index, setIndex] = useState<InkIndex>({});
  const [error, setError] = useState("");
  const [src, setSrc] = useState<InkSource | "all">("all");
  const [stage, setStage] = useState<Stage | "all">("all");
  const [page, setPage] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<InkItem | null>(null);
  const [model, setModel] = useState<FreeModel | null>(null);
  const [count, setCount] = useState("10");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const stop = useRef(false);
  const [exporting, setExporting] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [r, m] = await Promise.all([list(), readModel().catch(() => START)]);
      setItems(r.items);
      setIndex(r.index);
      setInkModel(m);
    } catch (e) {
      setError(message(e));
    }
  }, [list, readModel]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    readOld()
      .then(setOld)
      .catch(() => setOld(null));
  }, [readOld]);

  const shown = useMemo(
    () =>
      (items ?? []).filter(
        (i) =>
          (src === "all" || i.src === src) && (stage === "all" || stageOf(index[i.key]) === stage),
      ),
    [items, index, src, stage],
  );
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const onPage = useMemo(() => shown.slice(page * PAGE, page * PAGE + PAGE), [shown, page]);
  useEffect(() => setPage(0), [src, stage]);

  // links for the photos on the page (they last six hours)
  useEffect(() => {
    const want = onPage.filter((i) => !urls[i.path]);
    if (!want.length) return;
    let gone = false;
    links({ data: { photos: want.map((i) => ({ src: i.src, path: i.path })) } })
      .then((u) => !gone && setUrls((had) => ({ ...had, ...u })))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [onPage, urls, links]);

  const sum = useMemo(() => totals(items ?? [], index), [items, index]);

  async function urlOf(i: InkItem): Promise<string> {
    if (urls[i.path]) return urls[i.path]!;
    const u = await links({ data: { photos: [{ src: i.src, path: i.path }] } });
    setUrls((had) => ({ ...had, ...u }));
    if (!u[i.path]) throw new Error("Không mở được ảnh này");
    return u[i.path]!;
  }

  /** Gemini reads one photo; what it read is kept at once. */
  const readOne = useCallback(
    async (i: InkItem, onStatus: (s: string) => void): Promise<InkPhoto> => {
      const bmp = await photoBlob(await urlOf(i));
      const small = await shrink(bmp, bmp.width, bmp.height);
      bmp.close();
      URL.revokeObjectURL(small.url);
      const answer = await freeGemini(apiKey).ask({
        task: "photo",
        system: READ_SYSTEM,
        prompt: READ_PROMPT,
        images: [await base64Of(small.blob)],
        model,
        timeoutMs: 180_000,
        onStatus,
        stopped: () => stop.current,
      });
      const { lines, note } = parseRead(answer.text);
      const photo: InkPhoto = {
        src: i.src,
        path: i.path,
        title: [i.title, i.sub].filter(Boolean).join(" · ").slice(0, 200),
        at: Date.now(),
        by: answer.model,
        lines,
        note,
      };
      const s = await save({ data: { key: i.key, photo } });
      setIndex((had) => ({ ...had, [i.key]: s }));
      return photo;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiKey, model, save, urls],
  );

  async function readMany() {
    if (!apiKey.trim()) return setError("Hãy nhập khóa Gemini trước.");
    const n = Math.max(1, Math.min(200, Number(count) || 10));
    const todo = shown.filter((i) => !index[i.key]).slice(0, n);
    if (!todo.length) return setStatus("Không còn ảnh chưa đọc trong danh sách đang lọc.");
    stop.current = false;
    setBusy(true);
    setError("");
    let done = 0;
    let failed = 0;
    try {
      for (const i of todo) {
        if (stop.current) break;
        setStatus(`Đang đọc ảnh ${done + failed + 1}/${todo.length}…`);
        try {
          await readOne(i, (s) => setStatus(`Ảnh ${done + failed + 1}/${todo.length}: ${s}`));
          done++;
        } catch (e) {
          if (e instanceof StoppedError) break;
          if ((e as Error).name === "QuotaError" || /API key|khóa/i.test(message(e))) throw e;
          failed++;
        }
      }
      setStatus(
        `Gemini đã đọc ${done} ảnh${failed ? `, ${failed} ảnh chưa đọc được` : ""}${stop.current ? " (đã dừng)" : ""}.`,
      );
    } catch (e) {
      setStatus(`Gemini đã đọc ${done} ảnh.`);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setError("");
    setExporting("Đang chuẩn bị…");
    try {
      const n = await exportInk(
        (items ?? []).filter((i) => (index[i.key]?.ok ?? 0) > 0),
        (ps) => links({ data: { photos: ps } }),
        setExporting,
      );
      setExporting("");
      setStatus(`Đã tải về ${n} dòng đã duyệt.`);
    } catch (e) {
      setExporting("");
      setError(message(e));
    }
  }

  if (!items && !error) return <p className="text-muted-foreground">Đang tải danh sách ảnh…</p>;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Chấm bài tự luận</h1>
        <p className="text-muted-foreground">
          Bước 1 · Dạy máy đọc chữ viết tay. Từ nay, mỗi lần AI chấm bài (Chấm bài viết tay, Báo cáo
          bài tập, phần tự luận của thi giấy), AI chép luôn từng dòng chữ của học sinh mà không tốn
          thêm lượt Gemini. Khi bạn duyệt điểm, các dòng đó thành dữ liệu huấn luyện; muốn sửa chữ
          thì bấm Chữ AI đọc ngay trên ảnh bài lúc duyệt.
        </p>
      </header>

      <section className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-4">
        <Stat label="Ảnh bài làm trên web" value={sum.photos} />
        <Stat label="Gemini đã đọc" value={`${sum.read} ảnh · ${sum.lines} dòng`} />
        <Stat label="Ảnh đã duyệt xong" value={sum.done} />
        <Stat label="Dòng đã duyệt" value={`${sum.ok} / ${GOAL}`} />
        <div className="sm:col-span-4">
          <Progress value={Math.min(100, (sum.ok / GOAL) * 100)} />
          <p className="mt-1 text-xs text-muted-foreground">
            Cần khoảng {GOAL.toLocaleString("vi-VN")} dòng đã duyệt cho lần huấn luyện đầu tiên.
          </p>
        </div>
      </section>

      {old && old.answers > 0 && (
        <section className="space-y-1 rounded-lg border p-4 text-sm">
          <h2 className="font-semibold">Bài tập về nhà AI đã chấm trước đây</h2>
          <p>
            AI đã chép {old.answers} câu trả lời. {old.byLine} câu chép từng dòng (không bị cắt
            ngắn); {old.onePhoto} câu trong số đó chỉ có một ảnh, khoảng {old.lines} dòng chữ.
          </p>
          <p className="text-muted-foreground">
            Các câu này dùng lại được mà không gọi Gemini: mở Báo cáo bài tập, Xem lại bài AI đã
            chấm. Nếu số dòng web tìm thấy trên ảnh khớp với số dòng AI chép, mỗi dòng hiện cạnh ảnh
            cắt của nó; thầy cô đánh dấu dòng nào khớp thì dòng đó mới vào dữ liệu.
          </p>
        </section>
      )}

      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">Cho Gemini đọc thêm ảnh chưa có chữ</h2>
        <AiKeyField />
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-64">
            <ModelPick
              label="Bản Gemini đọc chữ"
              value={model}
              onChange={setModel}
              apiKey={apiKey}
            />
          </div>
          <label className="text-sm">
            Số ảnh mỗi lượt
            <Input
              className="mt-1 w-24"
              inputMode="numeric"
              value={count}
              disabled={busy}
              onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 3))}
            />
          </label>
          {busy ? (
            <Button variant="outline" onClick={() => (stop.current = true)}>
              <Square />
              Dừng
            </Button>
          ) : (
            <Button onClick={readMany}>
              <Bot />
              Đọc ảnh chưa đọc
            </Button>
          )}
          <Button variant="outline" onClick={download} disabled={!!exporting || !sum.ok}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />}
            Tải dữ liệu huấn luyện
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Chỉ cần khi muốn thêm dữ liệu từ ảnh cũ hoặc ảnh chưa chấm. Gemini đọc theo thứ tự danh
          sách đang lọc bên dưới, mỗi ảnh một lượt Gemini miễn phí. Tệp tải về là ảnh của học sinh:
          hãy giữ riêng tư.
        </p>
        {(status || exporting) && <p className="text-sm">{exporting || status}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </section>

      <ModelPanel
        model={inkModel}
        onModel={setInkModel}
        items={items ?? []}
        index={index}
        linksOf={(ps) => links({ data: { photos: ps } })}
      />

      <section className="space-y-2 rounded-lg border p-4 text-sm">
        <h2 className="font-semibold">Huấn luyện mô hình và bản dự phòng</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Duyệt đủ khoảng {GOAL.toLocaleString("vi-VN")} dòng, rồi bấm Tải dữ liệu huấn luyện ở
            trên.
          </li>
          <li>
            Tải{" "}
            <a className="text-primary underline" href="/huan-luyen-doc-chu.ipynb" download>
              sổ huấn luyện
            </a>{" "}
            và chạy miễn phí trên Kaggle hoặc Colab theo hướng dẫn trong sổ. Xong sẽ có tệp
            mo-hinh-chu-viet-tay.zip: cất bản này vào máy và Google Drive.
          </li>
          <li>Nhập địa chỉ mô hình trên Hugging Face vào ô Mô hình đọc chữ riêng, rồi bấm Thử.</li>
          <li>
            Khi web hỏng hay đổi tài khoản, mở{" "}
            <a className="text-primary underline" href="/doc-chu-du-phong.html" download>
              trang dự phòng
            </a>{" "}
            (tải về máy một lần) và chọn thư mục mo-hinh-web trong tệp .zip là đọc được chữ.
          </li>
        </ol>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Pick
            value={src}
            onChange={setSrc}
            options={[
              ["all", "Mọi nguồn"],
              ["hw", SOURCE_NAME.hw],
              ["mark", SOURCE_NAME.mark],
            ]}
          />
          <Pick
            value={stage}
            onChange={setStage}
            options={[
              ["all", "Mọi trạng thái"],
              ["unread", STAGE_NAME.unread],
              ["waiting", STAGE_NAME.waiting],
              ["done", STAGE_NAME.done],
            ]}
          />
          <span className="self-center text-sm text-muted-foreground">{shown.length} ảnh</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {onPage.map((i) => {
            const s = index[i.key];
            const st = stageOf(s);
            return (
              <button
                type="button"
                key={i.key}
                className="overflow-hidden rounded-lg border text-left hover:border-primary"
                onClick={() => setOpen(i)}
              >
                <div className="flex h-40 items-center justify-center bg-muted">
                  {urls[i.path] ? (
                    <img
                      src={urls[i.path]}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  )}
                </div>
                <div className="space-y-0.5 p-2 text-sm">
                  <p className="line-clamp-1 font-medium">{i.title}</p>
                  <p className="line-clamp-1 text-xs text-muted-foreground">
                    {[SOURCE_NAME[i.src], i.sub].filter(Boolean).join(" · ")}
                  </p>
                  <p
                    className={
                      st === "done"
                        ? "text-xs text-green-700"
                        : st === "waiting"
                          ? "text-xs text-amber-700"
                          : "text-xs text-muted-foreground"
                    }
                  >
                    {STAGE_NAME[st]}
                    {s ? ` · ${s.ok}/${s.n} dòng` : ""}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-center gap-3">
            <Button variant="outline" size="sm" disabled={!page} onClick={() => setPage(page - 1)}>
              Trước
            </Button>
            <span className="text-sm">
              Trang {page + 1}/{pages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page + 1 >= pages}
              onClick={() => setPage(page + 1)}
            >
              Sau
            </Button>
          </div>
        )}
      </section>

      {open && (
        <InkReview
          item={open}
          urlOf={urlOf}
          readOne={(i, onStatus) => {
            stop.current = false;
            return readOne(i, onStatus);
          }}
          canRead={!!apiKey.trim()}
          model={inkModel}
          onSaved={(key, s) => setIndex((had) => ({ ...had, [key]: s }))}
          onNext={() => {
            const at = shown.findIndex((x) => x.key === open.key);
            const next =
              shown.slice(at + 1).find((x) => stageOf(index[x.key]) === "waiting") ??
              shown.find((x) => x.key !== open.key && stageOf(index[x.key]) === "waiting");
            setOpen(next ?? null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
}

function Pick<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <select
      className="h-9 rounded-md border bg-background px-2 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
