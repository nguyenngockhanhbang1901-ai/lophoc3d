// Works through "Báo cáo bài tập" in the teacher's browser: compares the photos, has questions
// without an answer solved once (and that answer checked by another model), has the papers judged
// in few requests, then shows an AI the pairs worth a second look. Kept after every request.
import { FREE, StoppedError, type FreeGemini, type FreeModel } from "@/lib/ai/gemini-free";
import { numberOf, rowsOf, texJson } from "@/lib/exam/similar";
import { fromLatex } from "@/lib/latex/site-text";
import { COMPARE_SYSTEM, comparePrompt, readSolved, solveSystem } from "@/lib/solve/solve";
import { linesOf, type InkLine } from "@/lib/ink/ink";
import {
  ALIKE,
  applyPatch,
  JUDGE_SYSTEM,
  judgePrompt,
  likeness,
  needAnswer,
  openTasks,
  pairOf,
  readJudged,
  readSeen,
  sameWords,
  taskBatches,
  TWIN_SYSTEM,
  unseen,
  type AiData,
  type AiPhoto,
  type Patch,
  type Print,
  type Record_,
  type Twin,
} from "./ai-mark";

export interface LoadedPhoto {
  /** base64 JPEG */
  data: string;
  /** of the file as sent */
  hash?: string;
  print?: Print;
}
export interface RunOptions {
  ask: FreeGemini["ask"];
  /** null: the picture cannot be read */
  photo: (id: string) => Promise<LoadedPhoto | null>;
  /** the figure of a question */
  figure: (src: string) => Promise<string | null>;
  /** after every request: what is new, and all there is */
  onPatch: (p: Patch, r: Record_) => Promise<void> | void;
  onStatus: (text: string) => void;
  stopped: () => boolean;
  model: FreeModel | null;
  /** photos in one request, when time is short */
  photos?: number;
  /** false: the photos are compared elsewhere */
  compare?: boolean;
  /** false: pairs that are alike are not shown to an AI this time */
  pairs?: boolean;
  /** gives the page a moment to breathe */
  rest?: () => Promise<void>;
  /** the lines of handwriting read while judging, by photo: training data for the teacher's model */
  onLines?: (photos: { id: string; lines: InkLine[] }[], by: FreeModel) => Promise<void> | void;
}

const ANSWERS_A_REQUEST = 6;
const PAIRS_A_REQUEST = 4;
const MAX_PAIRS = 24;
/** With this many photos only those of the same question are held against each other. */
export const MANY = 60;

export interface Known {
  hash: string;
  print: Print;
}
/** Photos of other students that look like this one; `known` pairs are left out and grow. */
export function pairsOf(
  p: AiPhoto,
  all: readonly AiPhoto[],
  got: ReadonlyMap<string, Known>,
  known: Set<string>,
): Twin[] {
  const mine = got.get(p.id);
  if (!mine) return [];
  const out: Twin[] = [];
  for (const q of all) {
    const other = got.get(q.id);
    const pair = pairOf(p.id, q.id);
    if (!other || q.studentId === p.studentId || known.has(pair)) continue;
    const file = !!mine.hash && mine.hash === other.hash;
    if (!file && q.questionId !== p.questionId && all.length > MANY) continue;
    const like = file ? 1 : likeness(mine.print, other.print);
    if (like < ALIKE) continue;
    known.add(pair);
    // the one sent first stands first
    const [a, b] = p.at <= q.at ? [p.id, q.id] : [q.id, p.id];
    out.push({ a, b, how: file ? "file" : "photo", like, seen: null, fine: false });
  }
  return out.sort((x, y) => y.like - x.like);
}

export async function runHomeworkAi(d: AiData, o: RunOptions): Promise<Record_> {
  let r: Record_ = d.record;
  const set = async (next: Patch) => {
    r = applyPatch(r, next);
    await o.onPatch(next, r);
  };
  const check = () => {
    if (o.stopped()) throw new StoppedError();
  };
  const owner = new Map(d.photos.map((p) => [p.id, p.studentId]));

  if (o.compare !== false) await comparePhotos();
  await answers();
  await judge();
  if (o.pairs !== false) await lookTwice();
  return r;

  async function comparePhotos() {
    const old = new Set(r.compared);
    const fresh = d.photos.filter((p) => !old.has(p.id));
    if (!fresh.length) return;
    const got = new Map<string, Known>();
    let at = 0;
    // a few new photos among hundreds: the others of those questions are enough
    const asked = new Set(fresh.map((p) => p.questionId));
    const need =
      old.size && d.photos.length > MANY
        ? d.photos.filter((p) => asked.has(p.questionId))
        : d.photos;
    const list = [...need];
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        for (let p = list.shift(); p; p = list.shift()) {
          check();
          const l = await o.photo(p.id);
          if (l?.print) got.set(p.id, { hash: l.hash ?? "", print: l.print });
          o.onStatus(`Đang tải ảnh bài làm ${++at}/${need.length}…`);
        }
      }),
    );
    const known = new Set(r.twins.map((t) => pairOf(t.a, t.b)));
    const twins: Twin[] = [];
    let n = 0;
    for (const p of fresh) {
      check();
      o.onStatus(`Đang so ảnh giữa các học sinh ${++n}/${fresh.length}…`);
      twins.push(...pairsOf(p, d.photos, got, known));
      await o.rest?.();
    }
    await set({ twins, compared: fresh.filter((p) => got.has(p.id)).map((p) => p.id) });
  }

  async function answers() {
    const refs = needAnswer(d, r);
    for (let i = 0; i < refs.length; i += ANSWERS_A_REQUEST) {
      check();
      const part = refs.slice(i, i + ANSWERS_A_REQUEST);
      const what = `Giải đề làm đáp án chuẩn, ${i}/${refs.length} câu`;
      const images: string[] = [];
      const prompt: string[] = [];
      for (const [k, ref] of part.entries()) {
        const q = d.questions[ref]!;
        const f = q.image ? await o.figure(q.image) : null;
        prompt.push(`BÀI ${k + 1}${f ? ` (hình ${images.push(f)})` : ""}:\n${q.text}`);
      }
      const reply = await o.ask({
        task: "solve",
        plain: true,
        system: solveSystem("short"),
        prompt: prompt.join("\n\n"),
        images,
        onStatus: (t) => o.onStatus(`${what}. ${t}`),
        stopped: o.stopped,
      });
      const solved = readSolved(reply.text).filter((s) => part[s.no - 1] && !s.cut);
      if (!solved.length) continue;
      // what everybody is marked by is worth a second opinion
      const second = await o
        .ask({
          task: "check",
          system: COMPARE_SYSTEM,
          prompt: comparePrompt(solved),
          images,
          avoid: [reply.model],
          onStatus: (t) => o.onStatus(`Kiểm tra lại đáp án chuẩn. ${t}`),
          stopped: o.stopped,
        })
        .catch((e: unknown) => {
          if (e instanceof StoppedError) throw e;
          return null;
        });
      const seen = new Map(
        rowsOf(texJson(second?.text ?? "")).map((x, k) => [numberOf(x["so"], k), x]),
      );
      await set({
        answers: {
          ...Object.fromEntries(
            solved.map((s) => {
              const c = seen.get(s.no);
              const same = c?.["giong"] === true;
              return [
                part[s.no - 1]!,
                {
                  answer: s.answer.slice(0, 2000),
                  solution: s.solution.slice(0, 8000),
                  by: "ai" as const,
                  sure: same && !s.warning,
                  note: fromLatex(
                    [
                      s.warning,
                      c && !same
                        ? `Bản AI khác ra: ${c["ket_qua"] ?? "?"}. ${c["vi_sao"] ?? ""}`
                        : !c
                          ? "Chưa có bản AI khác kiểm tra"
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" "),
                  ).slice(0, 500),
                },
              ];
            }),
          ),
        },
      });
    }
  }

  async function judge() {
    // what did not come out is asked for once more
    for (let turn = 0; turn < 2; turn++) {
      const open = openTasks(d, r);
      let done = 0;
      for (const batch of taskBatches(open, o.photos)) {
        check();
        const images: string[] = [];
        const sent = [];
        for (const t of batch) {
          const l = (await Promise.all(t.photos.map((p) => o.photo(p.id)))).filter((x) => !!x);
          // a photo that cannot be opened is not judged by the others alone
          if (l.length !== t.photos.length) continue;
          images.push(...l.map((x) => x.data));
          sent.push(t);
        }
        if (!sent.length) continue;
        const reply = await o.ask({
          task: "photo",
          system: JUDGE_SYSTEM,
          prompt: judgePrompt(sent, d, r),
          images,
          model: o.model,
          onStatus: (t) => o.onStatus(`Chấm bài làm, ${done}/${open.length} câu. ${t}`),
          stopped: o.stopped,
        });
        const got = readJudged(reply.text, sent, reply.model, turn > 0);
        if (o.onLines) {
          // "hinh" counts the pictures of this request; the lines are kept whatever the marks
          const ids = sent.flatMap((t) => t.photos.map((p) => p.id));
          const dong = rowsOf(texJson(reply.text)).flatMap((x) =>
            Array.isArray(x["dong"]) ? x["dong"] : [],
          );
          const by = linesOf(dong, ids.length);
          if (by.size)
            await Promise.resolve(
              o.onLines(
                [...by].map(([n, lines]) => ({ id: ids[n]!, lines })),
                reply.model,
              ),
            ).catch(() => undefined);
        }
        const judged: Record_["judged"] = {};
        sent.forEach((t, i) => {
          if (got[i]) judged[t.studentId] = { ...judged[t.studentId], [t.questionId]: got[i]! };
        });
        done += batch.length;
        await set({ judged });
      }
    }
  }

  async function lookTwice() {
    const known = new Set(r.twins.map((t) => pairOf(t.a, t.b)));
    const first = new Map<string, string>();
    for (const p of d.photos) {
      const k = `${p.studentId} ${p.questionId}`;
      if (!first.has(k)) first.set(k, p.id);
    }
    // the same words in the same order: perhaps a page photographed again from another side
    const read = Object.entries(r.judged).flatMap(([s, l]) =>
      Object.entries(l).map(([q, j]) => ({ s, q, text: j.read })),
    );
    const words: Twin[] = [];
    read.forEach((x, i) =>
      read.slice(i + 1).forEach((y) => {
        if (x.q !== y.q || x.s === y.s) return;
        const [a, b] = [first.get(`${x.s} ${x.q}`), first.get(`${y.s} ${y.q}`)];
        if (!a || !b || known.has(pairOf(a, b))) return;
        const like = sameWords(x.text, y.text);
        if (like >= 0.92) words.push({ a, b, how: "words", like, seen: null, fine: false });
      }),
    );
    words.sort((a, b) => b.like - a.like);
    const open = [...r.twins.filter(unseen).sort((a, b) => b.like - a.like), ...words]
      .filter((t) => owner.has(t.a) && owner.has(t.b))
      .slice(0, MAX_PAIRS);
    for (let i = 0; i < open.length; i += PAIRS_A_REQUEST) {
      check();
      const images: string[] = [];
      const pairs: Twin[] = [];
      const prompt: string[] = [];
      for (const t of open.slice(i, i + PAIRS_A_REQUEST)) {
        const [a, b] = await Promise.all([o.photo(t.a), o.photo(t.b)]);
        if (!a || !b) continue;
        pairs.push(t);
        prompt.push(
          `CẶP ${pairs.length}: hình ${images.push(a.data)} và hình ${images.push(b.data)}.`,
        );
      }
      if (!pairs.length) continue;
      const reply = await o.ask({
        task: "photo",
        system: TWIN_SYSTEM,
        prompt: prompt.join("\n"),
        images,
        model: o.model,
        onStatus: (t) => o.onStatus(`Xem kĩ các cặp ảnh giống nhau, ${i}/${open.length}. ${t}`),
        stopped: o.stopped,
      });
      const seen = readSeen(reply.text, pairs.length);
      const told = new Map(
        pairs.flatMap((t, k) => (seen[k] ? [[pairOf(t.a, t.b), { ...t, seen: seen[k]! }]] : [])),
      );
      await set({
        twins: pairs.flatMap((t) => told.get(pairOf(t.a, t.b)) ?? []),
      });
    }
  }
}

/** About how many requests are still needed, for the teacher to know beforehand. */
export function requestsLeft(d: AiData, r: Record_): number {
  const answers = Math.ceil(needAnswer(d, r).length / ANSWERS_A_REQUEST) * 2;
  return answers + taskBatches(openTasks(d, r)).length;
}
export const modelName = (m: FreeModel) => FREE[m].name;
