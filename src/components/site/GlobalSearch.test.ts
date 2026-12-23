import { expect, it, vi } from "vitest";
vi.mock("@/lib/exam/insights.functions", () => ({ getSearchIndex: vi.fn() }));
const { findHits } = await import("./GlobalSearch");
const { studentTodo } = await import("@/lib/exam/todo");

it("finds by every word, without marks, and links to where the thing is", () => {
  const index = {
    students: [{ id: "s", name: "Nguyễn Văn Đạt", username: "datnv1", className: "11A1" }],
    exams: [{ id: "e", title: "Ôn tập giới hạn", className: "11A2", at: new Date().toISOString() }],
    homework: [],
    questions: [
      { id: "q1", stem: "Giới hạn của dãy", bankId: "b", source: "Dạng 1", inBank: true },
      { id: "q2", stem: "Giới hạn của dãy", bankId: "w", source: "Đề", inBank: false },
    ],
  };
  expect(findHits("van dat 11a1", index, [])).toMatchObject([{ href: "/thong-ke?hs=s" }]);
  expect(findHits("gioi han", index, []).map((h) => h.href)).toEqual([
    "/giao-bai?bai=e",
    "/ngan-hang-de?dang=b&cau=q1",
  ]);
  expect(findHits("  ", index, [])).toEqual([]);
  expect(findHits("so diem", null, [{ label: "Sổ điểm cá nhân", href: "/so-diem" }])).toHaveLength(
    1,
  );
});

it("lists what a student still has to do, soonest first", () => {
  const h = 3600_000;
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const exam = {
    opensAt: at(-h),
    closesAt: at(30 * h),
    canStart: true,
    attemptsUsed: 0,
    grant: null,
  };
  const hw = { state: "open", done: 1, total: 3, closesAt: at(2 * h), correction: true };
  const todo = studentTodo(
    [
      { ...exam, id: "1", title: "A" },
      { ...exam, id: "2", title: "đã làm", attemptsUsed: 1 },
      { ...exam, id: "3", title: "chưa mở", opensAt: at(h) },
    ] as never,
    [
      { ...hw, id: "4", title: "B" },
      { ...hw, id: "5", title: "xong", done: 3 },
    ] as never,
  );
  expect(todo.map((t) => [t.title, t.what, t.soon])).toEqual([
    ["B", "fix", true],
    ["A", "exam", false],
  ]);
});
