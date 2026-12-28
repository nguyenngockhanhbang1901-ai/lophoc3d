import { describe, expect, it } from "vitest";
import type { FreeQuestion } from "@/lib/ai/gemini-free";
import {
  DRAW,
  EMPTY,
  JUDGE_SYSTEM,
  judgePrompt,
  likeness,
  openTasks,
  printOf,
  readJudged,
  reportOf,
  reportText,
  SAME,
  ALIKE,
  sameWords,
  taskBatches,
  TWIN_SYSTEM,
  type AiData,
  type Record_,
} from "./ai-mark";
import { runHomeworkAi, type LoadedPhoto } from "./ai-run";

const A = "a0000000-0000-4000-8000-000000000000";
const B = "b0000000-0000-4000-8000-000000000000";
const C = "c0000000-0000-4000-8000-000000000000";
const item = (questionId: string, share: number | null, answered: boolean) => ({
  questionId,
  ref: questionId,
  share,
  answered,
});
const photo = (id: string, studentId: string, at: string) => ({
  id,
  studentId,
  questionId: "q2",
  url: `u/${id}`,
  at,
});
const data = (record: Record_ = EMPTY): AiData => ({
  title: "BTVN 1",
  className: "11A1",
  closesAt: "2026-12-25T10:00:00Z",
  closed: true,
  questions: {
    q1: { label: "Câu 1", text: "1+1?", key: "B", solution: "", image: null },
    q2: { label: "Câu 2", text: "Giải $x+1=3$", key: "", solution: "", image: null },
  },
  students: [
    { id: A, name: "An", teacherScore: null, items: [item("q1", 1, true), item("q2", null, true)] },
    {
      id: B,
      name: "Bình",
      teacherScore: null,
      items: [item("q1", 0, true), item("q2", null, true)],
    },
    {
      id: C,
      name: "Chi",
      teacherScore: null,
      items: [item("q1", 0, false), item("q2", null, false)],
    },
  ],
  photos: [photo("p1", A, "2026-12-24T10:00:00Z"), photo("p2", B, "2026-12-24T11:00:00Z")],
  record,
});

/** A page of "handwriting": short dark strokes on lines, with light, shade, noise, shift and size. */
function page(
  seed: number,
  o: {
    gain?: number;
    shade?: number;
    dx?: number;
    dy?: number;
    scale?: number;
    noise?: number;
    turn?: boolean;
    ruled?: boolean;
  } = {},
) {
  let s = seed * 7919 + 13;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const strokes: [number, number, number, number][] = [];
  for (let line = 0; line < 12; line++) {
    const end = 0.25 + rnd() * 0.65;
    for (let x = 0.08; x < end; x += 0.02 + rnd() * 0.035)
      if (rnd() > 0.15)
        strokes.push([
          x,
          0.08 + line * 0.07 + rnd() * 0.02,
          0.006 + rnd() * 0.02,
          0.008 + rnd() * 0.03,
        ]);
  }
  const {
    gain = 1,
    shade = 0,
    dx = 0,
    dy = 0,
    scale = 1,
    noise = 0,
    turn = false,
    ruled = true,
  } = o;
  let t = 99991;
  const grain = () => ((t = (t * 48271) % 2147483647) / 2147483647 - 0.5) * noise;
  const out = new Uint8ClampedArray(DRAW * DRAW * 4);
  for (let y = 0; y < DRAW; y++)
    for (let x = 0; x < DRAW; x++) {
      let [u, v] = [x / DRAW, y / DRAW];
      if (turn) [u, v] = [v, 1 - u];
      u = (u - 0.5) * scale + 0.5 + dx;
      v = (v - 0.5) * scale + 0.5 + dy;
      let g = 235;
      if (ruled && Math.abs(((v * 100) % 7) - 3.5) < 0.35) g = 205;
      for (const [a, b, w, h] of strokes) if (u >= a && u <= a + w && v >= b && v <= b + h) g = 60;
      const value = g * gain - shade * (x / DRAW) * 90 + grain();
      const i = (y * DRAW + x) * 4;
      out[i] = out[i + 1] = out[i + 2] = value;
      out[i + 3] = 255;
    }
  return printOf(out);
}

describe("the same picture twice", () => {
  it("is found after other light, noise, a crop or a turn; other pages are not", () => {
    const first = page(1);
    for (const o of [
      { gain: 0.8, noise: 14 },
      { shade: 1, noise: 8 },
      { dx: 0.03, dy: -0.02 },
      { scale: 0.92 },
      { turn: true, noise: 8 },
    ])
      expect(likeness(first, page(1, o)), JSON.stringify(o)).toBeGreaterThan(SAME);
    // cut and turned at once: worth a second look
    const hard = { turn: true, scale: 0.86, dx: 0.03, shade: 1, noise: 10 };
    expect(likeness(first, page(1, hard))).toBeGreaterThan(ALIKE);
    let worst = 0;
    for (let i = 2; i < 40; i++) worst = Math.max(worst, likeness(first, page(i, { noise: 8 })));
    expect(worst).toBeLessThan(ALIKE);
    const empty = printOf(new Uint8ClampedArray(DRAW * DRAW * 4).fill(230));
    expect(likeness(empty, empty)).toBe(0);
  }, 30_000);
  it("the same words count only when there are enough of them", () => {
    const long =
      "Ta có $x^2-3x+2=0$ nên delta bằng 1, phương trình có hai nghiệm phân biệt là x=1 và x=2. Vậy tập nghiệm là {1;2}. ".repeat(
        2,
      );
    expect(sameWords(long, long.replace("Ta có", "Có"))).toBeGreaterThan(0.95);
    expect(sameWords("x=2", "x=2")).toBe(0);
    expect(
      sameWords(
        long,
        "Gọi M là trung điểm của BC, khi đó AM vuông góc với BC vì tam giác ABC cân tại A, suy ra khoảng cách cần tìm bằng AM và bằng 4".repeat(
          2,
        ),
      ),
    ).toBeLessThan(0.6);
  });
});

describe("judging", () => {
  it("few requests, never more than three students at once", () => {
    const d = data();
    d.photos = Array.from({ length: 10 }, (_, i) => photo(`x${i}`, `s${i}`, "t"));
    d.students = d.photos.map((p) => ({
      id: p.studentId,
      name: "",
      teacherScore: null,
      items: [item("q2", null, true)],
    }));
    expect(taskBatches(openTasks(d, EMPTY)).map((b) => b.length)).toEqual([3, 3, 3, 1]);
    const p = judgePrompt(openTasks(d, EMPTY).slice(0, 3), d, EMPTY);
    expect(p).toContain("MỤC 3: học sinh 3, bài làm ở hình 3.");
    expect(p.match(/ĐỀ:/g)).toHaveLength(1);
  });
  it("wrong comes with a reason: asked again without one, and said to be missing in the end", () => {
    const [t] = openTasks(data(), EMPTY);
    const say = (x: object, last = false) =>
      readJudged(
        JSON.stringify([{ so: 1, muc: "sai", doc: "x=4", ...x }]),
        [t!],
        "gemini-3.6-flash",
        last,
      )[0];
    expect(say({})).toBeNull();
    expect(say({}, true)!.note).toContain("không nêu được lý do");
    const j = say({ cho_sai: "$x=3+1$", ly_do: "Chuyển vế không đổi dấu", goi_y: "Đổi dấu số 1" })!;
    expect(j.note).toBe("Chỗ sai: $x=3+1$\nLý do: Chuyển vế không đổi dấu\nGợi ý: Đổi dấu số 1");
    // one kept without a reason is judged again; the teacher's own is not
    const kept = (over: object): Record_ => ({
      ...EMPTY,
      judged: { [A]: { q2: { ...j, note: "", ...over } } },
    });
    expect(openTasks(data(), kept({})).map((x) => x.studentId)).toEqual([A, B]);
    expect(openTasks(data(), kept({ ok: true })).map((x) => x.studentId)).toEqual([B]);
    expect(openTasks(data(), kept({ note: "Sai dấu" })).map((x) => x.studentId)).toEqual([B]);
  });
  it("what the AI leaves out is not taken for wrong, and unread is unclear", () => {
    const tasks = openTasks(data(), EMPTY);
    const got = readJudged('[{"so":1,"muc":"dung","doc":"","ti_le":1}]', tasks, "gemini-3.6-flash");
    expect(got[0]).toMatchObject({ verdict: "unclear", share: 0 });
    expect(got[1]).toBeNull();
  });
});

const loaded = (n: number, hash: string): LoadedPhoto => ({ data: `d${n}`, hash, print: page(n) });
function run(
  d: AiData,
  photos: Record<string, LoadedPhoto | null>,
  judge: (q: FreeQuestion) => string,
) {
  const asked: FreeQuestion[] = [];
  const saved: Record_[] = [];
  return {
    asked,
    saved,
    go: () =>
      runHomeworkAi(d, {
        ask: async (q) => {
          asked.push(q);
          const text =
            q.task === "solve"
              ? "\\begin{bai}\\so{1}\\de{x}\\loigiai{$x=2$.}\\dapan{$x=2$}\\luuy{}\\end{bai}"
              : q.system === JUDGE_SYSTEM
                ? judge(q)
                : q.system === TWIN_SYSTEM
                  ? '{"cau":[{"so":1,"cung_trang":true,"cung_tay":true,"vi_sao":"cùng vết gạch"}]}'
                  : '{"cau":[{"so":1,"giong":true,"ket_qua":"2"}]}';
          return { text, model: "gemini-3.6-flash" };
        },
        photo: async (id) => photos[id] ?? null,
        figure: async () => null,
        onPatch: (_, r) => void saved.push(r),
        onStatus: () => undefined,
        stopped: () => false,
        model: null,
      }),
  };
}
const both =
  '{"cau":[{"so":1,"doc":"$x=2$","ket_qua":"2","muc":"dung","ti_le":1},{"so":2,"doc":"$x=4$","ket_qua":"4","muc":"sai","ti_le":0,"nhan_xet":"Chuyển vế sai dấu","chua_ro":"dòng cuối mờ"}]}';

describe("a whole report", () => {
  it("solves once, judges, and tells who did what", async () => {
    const d = data();
    const w = run(d, { p1: loaded(1, "h1"), p2: loaded(2, "h2") }, () => both);
    const r = await w.go();
    expect(r.answers["q2"]).toMatchObject({ answer: "$x=2$", by: "ai", sure: true });
    // solved, compared, judged: two students in one request, no name in it
    expect(w.asked).toHaveLength(3);
    expect(w.asked[2]!.prompt).toContain("ĐÁP ÁN CHUẨN: $x=2$");
    expect(w.asked.every((q) => !/An|Bình/.test(q.prompt))).toBe(true);
    const rep = reportOf({ ...d, record: r }, r);
    expect([rep.full.length, rep.part.length, rep.none.map((l) => l.name)]).toEqual([
      2,
      0,
      ["Chi"],
    ]);
    expect(rep.lines.map((l) => l.suggested)).toEqual([10, 0, null]);
    expect(rep.questions[1]).toMatchObject({ label: "Câu 2", sent: 2, right: 1, wrong: 1 });
    // found wrong: waits for the teacher
    expect(rep.review).toBe(1);
    expect(rep.lines.map((l) => l.look)).toEqual([[], ["1 câu chờ duyệt"], []]);
    expect(reportText(d, rep)).toContain("Chưa nộp: Chi.");
    // nothing new: nothing is asked again
    const again = run({ ...d, record: r }, {}, () => both);
    await again.go();
    expect(again.asked).toHaveLength(0);
    // another answer from the teacher: judged again
    const own: Record_ = {
      ...r,
      answers: { q2: { answer: "4", solution: "", by: "teacher", sure: true, note: "" } },
    };
    expect(openTasks(d, own)).toHaveLength(2);
  });
  it("a photo sent again by another student is reported with who was first", async () => {
    const d = data();
    const same = run(d, { p1: loaded(1, "h"), p2: loaded(1, "h") }, () => both);
    const r = await same.go();
    expect(r.twins).toMatchObject([{ a: "p1", b: "p2", how: "file" }]);
    const rep = reportOf(d, r);
    expect(rep.twins).toHaveLength(1);
    expect(rep.lines[0]!.look).toContain("nghi trùng ảnh");
    expect(reportOf(d, { ...r, twins: [{ ...r.twins[0]!, fine: true }] }).twins).toHaveLength(0);
    // taken again: an AI sees both side by side
    const again = run(
      d,
      { p1: loaded(1, "h1"), p2: { ...loaded(1, "h2"), print: page(1, { dx: 0.03, noise: 10 }) } },
      () => both,
    );
    const s = await again.go();
    expect(s.twins[0]).toMatchObject({ how: "photo", seen: { photo: true } });
    expect(again.asked.at(-1)!.images).toHaveLength(2);
  });
});
