// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, afterEach, beforeEach, expect, it, vi } from "vitest";
import { newPaper, type Job, type Paper } from "@/lib/marking/marking";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const kept = vi.hoisted(() => ({
  papers: [] as unknown[],
  classId: null as string | null,
  refuse: false,
  saved: new Map<string, unknown>(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ uploadToSignedUrl: async () => ({ error: null }) }) } },
}));
const web = vi.hoisted(() => ({
  hold: vi.fn(async () => ({ ok: true })),
  start: vi.fn(async (_: { data: { id: string; papers: string[] } }) => ({ ok: true })),
  stop: vi.fn(async () => ({ ok: true })),
  going: false,
}));
vi.mock("@/lib/exam/essay.functions", () => ({
  holdEssays: web.hold,
  startEssays: web.start,
  stopEssays: web.stop,
  essayStates: async ({ data }: { data: { ids: string[] } }) => ({
    [data.ids[0]!]: {
      papers: 2,
      approved: 0,
      key: true,
      text: web.going ? "AI đang chấm 0/2 bài" : "",
      going: web.going,
    },
  }),
  openEssayMarking: async () => ({
    owner: "o",
    points: 10,
    closesAt: "2026-12-30T05:15:00Z",
    students: [],
    text: "",
  }),
}));
vi.mock("@/lib/offline/offline.functions", () => ({
  offlineQrRoster: async () => ({
    students: ["Nguyễn An", "Trần Bình", "Lê Chi"].map((fullName, i) => ({
      id: `00000000-0000-4000-8000-00000000010${i}`,
      fullName,
    })),
  }),
}));
vi.mock("@/components/ai/KeyManager", () => ({ AiKeyField: () => null }));
vi.mock("../homeroom/AiDraft", () => ({ useHomeroomAi: () => ({ apiKey: "AIza-test" }) }));
vi.mock("./photos", () => ({
  base64Of: async () => "x".repeat(200),
  turned: async (_: Blob, k: number) => ({ blob: new Blob(), url: `turned-${k}`, w: 10, h: 10 }),
}));
vi.mock("./paint", () => ({
  fontsReady: async () => undefined,
  measure: (t: string) => t.length * 10,
  paperPdf: vi.fn(),
}));
vi.mock("../site/PhrasePicker", () => ({ PhrasePicker: () => null }));
vi.mock("./MistakesDialog", () => ({ MistakesDialog: () => null }));
vi.mock("@/lib/marking/marking.functions", () => ({
  readMarking: async () => ({
    job: {
      title: "15 phút",
      classId: kept.classId,
      wishes: "",
      model: "careful",
      confirmed: true,
      sheets: [{ code: "", items: [{ id: "1", kind: "short", max: 10, key: "5", guide: "" }] }],
    } satisfies Job,
    papers: kept.papers,
    urls: {},
  }),
  saveMarkedPaper: async ({ data }: { data: { paper: Paper } }) => {
    if (kept.refuse) throw new Error('[{"code":"too_small"}]');
    kept.saved.set(data.paper.id, data.paper);
  },
  askMarkingAi: vi.fn(),
  markingPhotoSlots: async () => [{ path: "new", token: "t" }],
}));
import { MarkingRoom } from "./MarkingRoom";

const refused = {
  error: {
    status: "RESOURCE_EXHAUSTED",
    details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerModel", quotaValue: "20" }] }],
  },
};
/** Google with so many requests left for each model; `odd`: the first reply is no JSON. */
function google(left: Record<string, number>, odd = false) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const model = /models\/([^:]+)/.exec(url)?.[1];
    if (!model) return new Response("photo");
    asked.push(model);
    if (!(left[model]! > 0)) return new Response(JSON.stringify(refused), { status: 429 });
    left[model]!--;
    // several papers in one request: "BÀI 1: ảnh 1", … ; each is told by its own answer
    const many = [...String(init?.body).matchAll(/BÀI (\d+): ảnh/g)].map((m) => Number(m[1]));
    const one = { cau: [{ id: "1", doc: "5" }] };
    const text =
      odd && asked.length === 1
        ? "xin lỗi"
        : JSON.stringify(
            // the last of three is forgotten when `odd`
            many.length
              ? { bai: many.filter((n) => !odd || n < 3).map((so) => ({ so, ...one })) }
              : one,
          );
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
  });
  return asked;
}
async function markAll(n: number) {
  kept.saved.clear();
  kept.papers = Array.from({ length: n }, (_, i) =>
    newPaper(uuid(i + 1), [{ path: `p${i}`, w: 10, h: 10 }], i),
  );
  render(<MarkingRoom id={uuid(999)} onBack={() => undefined} />);
  await act(() => vi.advanceTimersByTimeAsync(100));
  fireEvent.click(screen.getByRole("button", { name: `Chấm ${n} bài` }));
  await act(() => vi.advanceTimersByTimeAsync(20 * 60_000));
  return [...kept.saved.values()] as Paper[];
}
beforeEach(() => {
  Element.prototype.scrollTo = () => undefined;
  kept.classId = null;
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("21 papers take seven requests, and other models when one has nothing left", async () => {
  const asked = google({
    "gemini-3.6-flash": 3,
    "gemini-3.8-flash": 2,
    "gemini-3.5-flash-lite": 500,
  });
  const saved = await markAll(21);
  expect(saved.filter((p) => p.status === "done")).toHaveLength(21);
  expect(saved.filter((p) => p.by === "gemini-3.6-flash")).toHaveLength(9);
  // seven, and the refusals
  expect(asked.length).toBeLessThanOrEqual(11);
  expect(screen.getAllByText(/3.5 Flash-Lite chấm vì bản tốt hơn đã hết lượt/)).toHaveLength(6);
});

it("an unreadable answer is asked again by itself, from another model", async () => {
  const asked = google({ "gemini-3.6-flash": 9, "gemini-3.8-flash": 9 }, true);
  expect((await markAll(1))[0]).toMatchObject({ status: "done", by: "gemini-3.8-flash" });
  expect(asked).toHaveLength(2);
});

it("a paper left out of the answer is asked for alone", async () => {
  const asked = google({ "gemini-3.6-flash": 20 }, true);
  const saved = await markAll(6);
  expect(saved.filter((p) => p.status === "done")).toHaveLength(6);
  // the first reply cannot be read: its three one by one; the second forgot one
  expect(asked).toHaveLength(2 + 3 + 1);
});

it("nothing left at all: the papers not marked are not called wrong", async () => {
  google({ "gemini-3.6-flash": 1 });
  const saved = await markAll(5);
  expect(saved.map((p) => p.status)).toEqual(["done", "done", "done"]);
  expect(screen.getByRole("alert").textContent).toMatch(/hết lượt Gemini.*Còn 2 bài/);
});

it("marks the whole class once more, keeps old marks when nothing is left, and goes on later", async () => {
  const left: Record<string, number> = { "gemini-3.6-flash": 3 };
  const asked = google(left);
  await markAll(6);
  expect(asked).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "AI chấm lại" }));
  fireEvent.click(screen.getByRole("button", { name: "Chấm lại 6 bài" }));
  await act(() => vi.advanceTimersByTimeAsync(20 * 60_000));
  expect(screen.getByRole("alert").textContent).toMatch(/Còn 3 bài chưa chấm lại.*giữ điểm cũ/);
  expect([...kept.saved.values()].every((p) => (p as Paper).status === "done")).toBe(true);
  // the next day
  localStorage.clear();
  left["gemini-3.6-flash"] = 9;
  fireEvent.click(screen.getByRole("button", { name: "AI chấm lại" }));
  fireEvent.click(screen.getByLabelText("Tiếp tục 3 bài còn lại của lần trước"));
  fireEvent.click(screen.getByRole("button", { name: "Chấm lại 3 bài" }));
  await act(() => vi.advanceTimersByTimeAsync(20 * 60_000));
  expect(screen.getByText(/Đã chấm lại 3 bài/)).toBeTruthy();
});

describe("the written part of a paper exam", () => {
  const openExam = async () => {
    kept.saved.clear();
    kept.papers = [1, 2].map((n) => newPaper(uuid(n), [{ path: `p${n}`, w: 10, h: 10 }], n));
    render(<MarkingRoom id={uuid(999)} exam onBack={() => undefined} />);
    await act(() => vi.advanceTimersByTimeAsync(100));
  };
  beforeEach(() => {
    web.going = false;
    web.start.mockClear();
    web.stop.mockClear();
    web.hold.mockClear();
  });

  it("is marked only after the press, with a word about turned photos before it", async () => {
    const asked = google({ "gemini-3.6-flash": 9 });
    await openExam();
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));
    expect(asked).toHaveLength(0);
    expect(screen.getByText(/xem ảnh đã đúng chiều chưa, ảnh nằm ngang/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu chấm 2 bài" }));
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
    expect(web.start.mock.calls[0]![0].data.papers).toEqual([uuid(1), uuid(2)]);
    expect(web.hold).toHaveBeenCalled();
    expect([...kept.saved.values()].map((p) => (p as Paper).status)).toEqual(["done", "done"]);
    expect(web.start).toHaveBeenCalledTimes(1);
  });

  it("leaves it to the web when that is at it, and can stop it", async () => {
    const asked = google({ "gemini-3.6-flash": 9 });
    web.going = true;
    await openExam();
    expect(screen.getByText(/AI đang chấm 0\/2 bài. Không cần mở trang này/)).toBeTruthy();
    const button = screen.getByRole("button", { name: "Web đang chấm…" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    web.going = false;
    fireEvent.click(screen.getByRole("button", { name: "Dừng" }));
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(web.stop).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Bắt đầu chấm 2 bài" })).toBeTruthy();
    expect(asked).toHaveLength(0);
  });
});

it("the table of points: one student, the whole class, and back", async () => {
  google({ "gemini-3.6-flash": 3 });
  await markAll(3);
  fireEvent.click(screen.getByRole("button", { name: "Điều chỉnh điểm" }));
  const box = (n: string) => screen.getByLabelText(n) as HTMLInputElement;
  fireEvent.change(box("Câu 1 của Bài 2"), { target: { value: "7.5" } });
  fireEvent.blur(box("Câu 1 của Bài 2"));
  expect(box("Tổng điểm của Bài 2").value).toBe("7.5");
  fireEvent.click(screen.getByRole("button", { name: "−0,5" }));
  expect([1, 2, 3].map((n) => box(`Tổng điểm của Bài ${n}`).value)).toEqual(["9.5", "7", "9.5"]);
  fireEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
  expect(box("Tổng điểm của Bài 2").value).toBe("7.5");
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect((kept.saved.get(uuid(2)) as Paper).results[0]!.score).toBe(7.5);
});

const student = (n: number) => uuid(100 + n);
async function openClass() {
  kept.saved.clear();
  kept.classId = uuid(50);
  kept.papers = [0, 1].map((n) => ({
    ...newPaper(uuid(n + 1), [{ path: `p${n}`, w: 10, h: 20 }], n),
    status: "done",
    studentId: student(n),
    name: n ? "Nguyễn An" : "Trần Bình",
    checked: true,
    results: [{ id: "1", got: "5", score: 4 + n, note: `lời ${n}`, sure: true }],
    marks: [{ id: "m", item: "1", page: 0, kind: "cross", x0: 0.1, x1: 0.2, y0: 0.3, y1: 0.4 }],
  }));
  render(<MarkingRoom id={uuid(999)} onBack={() => undefined} />);
  await act(() => vi.advanceTimersByTimeAsync(100));
}
const saved = (n: number) => kept.saved.get(uuid(n)) as Paper;

it("two papers in each other's place change places, points and all", async () => {
  await openClass();
  fireEvent.click(screen.getByRole("button", { name: "Đổi chỗ bài Nguyễn An" }));
  // the name read on the paper is offered at once
  fireEvent.click(screen.getByRole("button", { name: "Đổi chỗ hai bài" }));
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(saved(1)).toMatchObject({ studentId: student(1), checked: true });
  expect(saved(2)).toMatchObject({ studentId: student(0), checked: true });
  expect(saved(1).results[0]!.score).toBe(4);
  expect(screen.queryByText(/Trên giấy ghi/)).toBeNull();
});

it("a marked paper is turned without losing its marks", async () => {
  vi.stubGlobal("fetch", async () => new Response("photo"));
  await openClass();
  fireEvent.click(screen.getByRole("button", { name: "Xoay ảnh" }));
  const pic = screen.getByRole("button", { name: "Xoay ảnh của Nguyễn An" });
  fireEvent.click(pic);
  fireEvent.click(pic);
  fireEvent.click(screen.getByRole("button", { name: "Lưu 1 ảnh đã xoay" }));
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(saved(1)).toMatchObject({ status: "done", checked: true, pages: [{ path: "new" }] });
  expect(saved(1).marks[0]!.x1).toBeCloseTo(0.9);
  expect(saved(2)).toBeUndefined();
});

it("a turned photo is seen at once, and turned back it is the photo it was", async () => {
  // the photo never arrives
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  await openClass();
  const turn = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(screen.getByText("Nguyễn An"));
  await act(() => vi.advanceTimersByTimeAsync(100));
  turn("Xoay phải trang 1");
  turn("Xoay phải trang 1");
  const drawn = () => document.querySelector(".marked-paper image")!.getAttribute("transform");
  expect(drawn()).toContain("rotate(180)");
  turn("Xoay trái trang 1");
  turn("Xoay trái trang 1");
  expect(drawn()).toContain("rotate(0)");
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(saved(1).pages[0]!.path).toBe("p0");
  expect(saved(1).marks[0]!.x0).toBeCloseTo(0.1);
});

it("a paper the server refuses is never called saved, and is sent again", async () => {
  await openClass();
  kept.refuse = true;
  fireEvent.click(screen.getByRole("button", { name: "Điều chỉnh điểm" }));
  fireEvent.click(screen.getByRole("button", { name: "+0,25" }));
  await act(() => vi.advanceTimersByTimeAsync(8000));
  expect(screen.queryByText("Đã lưu")).toBeNull();
  expect(screen.getByText(/Chưa lưu được 2 thay đổi/)).toBeTruthy();
  kept.refuse = false;
  await act(() => vi.advanceTimersByTimeAsync(25_000));
  expect(screen.getByText("Đã lưu")).toBeTruthy();
  expect(saved(1).results[0]!.score).toBe(4.25);
});
