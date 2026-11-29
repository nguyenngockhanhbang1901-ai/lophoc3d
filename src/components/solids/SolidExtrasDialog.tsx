// "Vẽ thêm trên mô hình": the teacher adds exact points (midpoint, ratio point, centroid, feet of
// perpendiculars, intersection), segments, shaded planes and angle marks to a library solid in a
// slide, turns it to a good view and captures that view as a black-on-white picture.
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  EMPTY_EXTRA,
  POINT_KIND_LABEL,
  applyExtras,
  describePoint,
  parseRatio,
  solidExtraSchema,
  type PointSpec,
  type SolidExtra,
} from "@/lib/solids/extras";
import {
  figureSvgFromView,
  svgDataUrl,
  type CameraView,
  type SolidFigure,
} from "@/lib/solids/figure";

const SolidView = lazy(() => import("./SolidView"));

type Shade = "accent" | "second" | "third";
const COLORS: { value: "edge" | Shade; label: string }[] = [
  { value: "edge", label: "Đen" },
  { value: "accent", label: "Xanh" },
  { value: "second", label: "Đỏ" },
  { value: "third", label: "Lục" },
];
const NAME_POOL = [
  "M",
  "N",
  "P",
  "Q",
  "I",
  "J",
  "K",
  "H",
  "E",
  "F",
  "G",
  "O",
  "R",
  "T",
  "X",
  "Y",
  "Z",
  "U",
  "V",
];
const nextName = (taken: string[]) =>
  NAME_POOL.find((n) => !taken.includes(n)) ?? `M${taken.length}`;

function PointSelect({
  label,
  value,
  names,
  onChange,
}: {
  label: string;
  value: string;
  names: string[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="grid gap-0.5 text-xs">
      {label}
      <select
        className="h-8 rounded-md border bg-background px-1 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      >
        <option value="">–</option>
        {names.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SolidExtrasDialog({
  base,
  initial,
  onSave,
  onCapture,
  onClose,
}: {
  base: SolidFigure;
  initial: SolidExtra | undefined;
  onSave: (extra: SolidExtra | undefined) => void;
  /** a captured picture to put on the slide */
  onCapture: (src: string, alt: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<SolidExtra>(initial ?? EMPTY_EXTRA);
  const [error, setError] = useState("");
  const [color, setColor] = useState(false);
  const view = useRef<(() => CameraView) | null>(null);
  const applied = useMemo(() => applyExtras(base, draft), [base, draft]);
  const names = Object.keys(applied.figure.points);

  /** Adds only what can really be built; otherwise explains why. */
  const tryChange = (next: SolidExtra) => {
    const parsed = solidExtraSchema.safeParse(next);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(issue?.path.includes("name") ? issue.message : "Hãy chọn đủ các điểm");
      return false;
    }
    const before = applied.errors.length;
    const r = applyExtras(base, parsed.data);
    if (r.errors.length > before) {
      setError(r.errors[r.errors.length - 1]!);
      return false;
    }
    setDraft(parsed.data);
    setError("");
    return true;
  };
  const remove = <K extends keyof SolidExtra>(key: K, i: number) =>
    setDraft({ ...draft, [key]: (draft[key] as unknown[]).filter((_, k) => k !== i) });

  const capture = () => {
    const get = view.current;
    if (!get) return;
    const svg = figureSvgFromView(applied.figure, get(), !color);
    onCapture(svgDataUrl(svg), base.caption);
  };

  const empty =
    !draft.points.length && !draft.segments.length && !draft.planes.length && !draft.marks.length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
        <DialogTitle>Vẽ thêm trên mô hình · {base.name}</DialogTitle>
        <DialogDescription>
          Điểm mới được dựng chính xác từ các điểm có sẵn. Xoay mô hình tới góc nhìn ưng ý rồi bấm
          “Chụp ảnh” để đặt hình tĩnh (nét đen, nền trắng) vào slide.
        </DialogDescription>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="grid content-start gap-2">
            <div className="relative h-[420px] overflow-hidden rounded-lg border [&>.solid-view]:!h-full">
              <Suspense
                fallback={<p className="p-4 text-sm text-muted-foreground">Đang tải mô hình…</p>}
              >
                <SolidView
                  figure={applied.figure}
                  viewRef={view}
                  onDraw={(b) =>
                    tryChange({
                      ...draft,
                      points: [...draft.points, ...b.points],
                      segments: [...draft.segments, ...b.segments],
                      planes: [...draft.planes, ...b.planes],
                      unlabeled: [...draft.unlabeled, ...b.unlabeled],
                    })
                  }
                />
              </Suspense>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={capture}>
                <Camera /> Chụp ảnh góc nhìn này
              </Button>
              <label className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={color}
                  onChange={(e) => setColor(e.target.checked)}
                />
                Giữ màu (mặc định nét đen)
              </label>
            </div>
          </div>

          <div className="grid content-start gap-3">
            <Tabs defaultValue="point">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="point">Điểm</TabsTrigger>
                <TabsTrigger value="segment">Đoạn</TabsTrigger>
                <TabsTrigger value="plane">Mặt</TabsTrigger>
                <TabsTrigger value="mark">Góc</TabsTrigger>
              </TabsList>
              <TabsContent value="point">
                <PointForm
                  names={names}
                  onAdd={(p) => tryChange({ ...draft, points: [...draft.points, p] })}
                />
              </TabsContent>
              <TabsContent value="segment">
                <SegmentForm
                  names={names}
                  onAdd={(s) => tryChange({ ...draft, segments: [...draft.segments, s] })}
                />
              </TabsContent>
              <TabsContent value="plane">
                <PlaneForm
                  names={names}
                  onAdd={(p) => tryChange({ ...draft, planes: [...draft.planes, p] })}
                />
              </TabsContent>
              <TabsContent value="mark">
                <MarkForm
                  names={names}
                  onAdd={(m) => tryChange({ ...draft, marks: [...draft.marks, m] })}
                />
              </TabsContent>
            </Tabs>
            {error ? (
              <p className="rounded bg-red-50 px-2 py-1 text-sm text-red-700" role="alert">
                {error}
              </p>
            ) : null}

            <section className="grid gap-1 text-sm" aria-label="Đã vẽ thêm">
              <h3 className="font-semibold">Đã vẽ thêm</h3>
              {empty ? <p className="text-muted-foreground">Chưa có gì.</p> : null}
              <ul className="grid gap-1">
                {draft.points.map((p, i) => (
                  <Item
                    key={`p${i}`}
                    text={describePoint(p)}
                    onRemove={() => remove("points", i)}
                  />
                ))}
                {draft.segments.map((s, i) => (
                  <Item
                    key={`s${i}`}
                    text={`Đoạn ${s.from}${s.to}`}
                    onRemove={() => remove("segments", i)}
                  />
                ))}
                {draft.planes.map((p, i) => (
                  <Item
                    key={`m${i}`}
                    text={`Tô mặt (${p.points.join("")})`}
                    onRemove={() => remove("planes", i)}
                  />
                ))}
                {draft.marks.map((m, i) => (
                  <Item
                    key={`g${i}`}
                    text={
                      m.kind === "right"
                        ? `Góc vuông ${m.a}${m.at}${m.b}`
                        : `Góc ${m.a}${m.at}${m.b}`
                    }
                    onRemove={() => remove("marks", i)}
                  />
                ))}
              </ul>
              {applied.errors.length ? (
                <ul className="list-disc pl-5 text-xs text-amber-800">
                  {applied.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              ) : null}
            </section>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Hủy
              </Button>
              <Button onClick={() => onSave(empty ? undefined : draft)}>Lưu vào slide</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Item({ text, onRemove }: { text: string; onRemove: () => void }) {
  return (
    <li className="flex items-center gap-2 rounded border px-2 py-1">
      <span className="flex-1">{text}</span>
      <Button
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        aria-label={`Xóa: ${text}`}
        onClick={onRemove}
      >
        <Trash2 />
      </Button>
    </li>
  );
}

function PointForm({ names, onAdd }: { names: string[]; onAdd: (p: PointSpec) => boolean }) {
  const [kind, setKind] = useState<PointSpec["kind"]>("mid");
  const [name, setName] = useState("");
  const [v, setV] = useState<string[]>(["", "", "", ""]);
  const [p, setP] = useState("");
  const [ratio, setRatio] = useState("1/3");
  const set = (i: number) => (x: string) => setV(v.map((y, k) => (k === i ? x : y)));
  const finalName = name.trim() || nextName(names);
  const build = (): PointSpec | null => {
    const [a = "", b = "", c = "", d = ""] = v;
    switch (kind) {
      case "mid":
        return { kind, name: finalName, a, b };
      case "ratio": {
        const t = parseRatio(ratio);
        return t === null ? null : { kind, name: finalName, a, b, t };
      }
      case "centroid":
        return { kind, name: finalName, of: [a, b, c, d].filter(Boolean) };
      case "footLine":
        return { kind, name: finalName, p, a, b };
      case "footPlane":
        return { kind, name: finalName, p, a, b, c };
      case "meet":
        return { kind, name: finalName, a, b, c, d };
    }
  };
  const fields: Record<PointSpec["kind"], string[]> = {
    mid: ["Đầu 1", "Đầu 2"],
    ratio: ["Từ điểm", "Về phía"],
    centroid: ["Đỉnh 1", "Đỉnh 2", "Đỉnh 3", "Đỉnh 4 (tứ diện, không bắt buộc)"],
    footLine: ["Đường thẳng qua", "và"],
    footPlane: ["Mặt phẳng qua", "", ""],
    meet: ["Đường 1 qua", "và", "Đường 2 qua", "và"],
  };
  return (
    <div className="grid gap-2">
      <label className="grid gap-0.5 text-xs">
        Loại điểm
        <select
          className="h-8 rounded-md border bg-background px-1 text-sm"
          value={kind}
          onChange={(e) => setKind(e.target.value as PointSpec["kind"])}
          aria-label="Loại điểm"
        >
          {(Object.keys(POINT_KIND_LABEL) as PointSpec["kind"][]).map((k) => (
            <option key={k} value={k}>
              {POINT_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-4 gap-2">
        {kind === "footLine" || kind === "footPlane" ? (
          <PointSelect label="Từ điểm" value={p} names={names} onChange={setP} />
        ) : null}
        {fields[kind].map((label, i) => (
          <PointSelect
            key={`${kind}${i}`}
            label={label || " "}
            value={v[i] ?? ""}
            names={names}
            onChange={set(i)}
          />
        ))}
      </div>
      {kind === "ratio" ? (
        <label className="grid gap-0.5 text-xs">
          Tỉ số (điểm mới M: {v[0] || "A"}M = k·{v[0] || "A"}
          {v[1] || "B"}), ví dụ 1/3, 0,5, 2
          <Input
            className="h-8"
            value={ratio}
            onChange={(e) => setRatio(e.target.value)}
            aria-label="Tỉ số"
          />
        </label>
      ) : null}
      <div className="flex items-end gap-2">
        <label className="grid gap-0.5 text-xs">
          Tên điểm mới
          <Input
            className="h-8 w-24"
            value={name}
            placeholder={nextName(names)}
            maxLength={4}
            onChange={(e) => setName(e.target.value)}
            aria-label="Tên điểm mới"
          />
        </label>
        <Button
          size="sm"
          onClick={() => {
            const spec = build();
            if (spec && onAdd(spec)) {
              setName("");
              setV(["", "", "", ""]);
              setP("");
            }
          }}
        >
          Thêm điểm
        </Button>
      </div>
    </div>
  );
}

function ColorPick({
  value,
  onChange,
  withBlack = true,
}: {
  value: string;
  onChange: (v: never) => void;
  withBlack?: boolean;
}) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Màu">
      {COLORS.filter((c) => withBlack || c.value !== "edge").map((c) => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-checked={value === c.value}
          className={`rounded border px-2 py-1 text-xs ${value === c.value ? "border-primary bg-primary text-primary-foreground" : ""}`}
          onClick={() => onChange(c.value as never)}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

function SegmentForm({
  names,
  onAdd,
}: {
  names: string[];
  onAdd: (s: SolidExtra["segments"][number]) => boolean;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tone, setTone] = useState<"edge" | Shade>("edge");
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        <PointSelect label="Từ" value={from} names={names} onChange={setFrom} />
        <PointSelect label="Đến" value={to} names={names} onChange={setTo} />
      </div>
      <ColorPick value={tone} onChange={setTone} />
      <Button
        size="sm"
        className="justify-self-start"
        onClick={() => onAdd({ from, to, tone }) && (setFrom(""), setTo(""))}
      >
        Nối đoạn thẳng
      </Button>
      <p className="text-xs text-muted-foreground">Phần bị khối che sẽ tự vẽ nét đứt.</p>
    </div>
  );
}

function PlaneForm({
  names,
  onAdd,
}: {
  names: string[];
  onAdd: (p: SolidExtra["planes"][number]) => boolean;
}) {
  const [pts, setPts] = useState(["", "", "", ""]);
  const [tone, setTone] = useState<Shade>("accent");
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-4 gap-2">
        {pts.map((v, i) => (
          <PointSelect
            key={i}
            label={i === 3 ? "Điểm 4 (nếu là tứ giác)" : `Điểm ${i + 1}`}
            value={v}
            names={names}
            onChange={(x) => setPts(pts.map((y, k) => (k === i ? x : y)))}
          />
        ))}
      </div>
      <ColorPick value={tone} onChange={setTone} withBlack={false} />
      <Button
        size="sm"
        className="justify-self-start"
        onClick={() => onAdd({ points: pts.filter(Boolean), tone }) && setPts(["", "", "", ""])}
      >
        Tô mặt phẳng
      </Button>
    </div>
  );
}

function MarkForm({
  names,
  onAdd,
}: {
  names: string[];
  onAdd: (m: SolidExtra["marks"][number]) => boolean;
}) {
  const [kind, setKind] = useState<"right" | "angle">("right");
  const [a, setA] = useState("");
  const [at, setAt] = useState("");
  const [b, setB] = useState("");
  return (
    <div className="grid gap-2">
      <div className="flex gap-1" role="radiogroup" aria-label="Loại kí hiệu">
        {(["right", "angle"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            className={`rounded border px-2 py-1 text-xs ${kind === k ? "border-primary bg-primary text-primary-foreground" : ""}`}
            onClick={() => setKind(k)}
          >
            {k === "right" ? "Góc vuông" : "Cung góc"}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <PointSelect label="Điểm" value={a} names={names} onChange={setA} />
        <PointSelect label="Đỉnh góc" value={at} names={names} onChange={setAt} />
        <PointSelect label="Điểm" value={b} names={names} onChange={setB} />
      </div>
      <Button
        size="sm"
        className="justify-self-start"
        onClick={() =>
          onAdd(kind === "right" ? { kind, at, a, b } : { kind, at, a, b, tone: "second" }) &&
          (setA(""), setAt(""), setB(""))
        }
      >
        Thêm kí hiệu góc {a && at && b ? `${a}${at}${b}` : ""}
      </Button>
    </div>
  );
}
