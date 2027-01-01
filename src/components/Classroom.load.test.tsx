// What an open room costs: the screens of a class look at it every second or two, so the lesson
// (large: slides with pictures) must travel once, and still be on the screen.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import { newSlideContent } from "@/lib/slides/model";

const at = vi.hoisted(() => ({ db: null as unknown, bytes: 0, asked: 0 }));
const user = { id: "me", email: "a@b.c", created_at: "1", user_metadata: {} };
vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: (t: string) => (at.db as FakeDb).from(t),
      channel: () => channel,
      removeChannel: async () => {},
      auth: {
        getUser: async () => ({ data: { user } }),
        getSession: async () => ({ data: { session: { user } } }),
      },
    },
  };
});
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => (at.db as FakeDb).from(t) },
}));
// a server function as the screen calls it: the real handler with its checks, without a network
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createMiddleware: () => {
    const m = { middleware: () => m, server: () => m, client: () => m };
    return m;
  },
  createServerFn: () => {
    let check: { parse: (v: unknown) => unknown } | null = null;
    const f = {
      middleware: () => f,
      inputValidator: (s: { parse: (v: unknown) => unknown }) => {
        check = s;
        return f;
      },
      handler: (h: (x: unknown) => Promise<unknown>) => async (x?: { data?: unknown }) =>
        h({
          data: check ? check.parse(x?.data) : undefined,
          context: { userId: "me", supabase: at.db },
        }),
    };
    return f;
  },
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: unknown }) => <a href="/">{children as string}</a>,
  useNavigate: () => () => {},
}));
vi.mock("@/hooks/use-classroom-auth", () => ({ useClassroomAuth: () => signedIn.user }));
vi.mock("@/components/slides/use-teacher", () => ({ useTeacher: () => signedIn.user }));
vi.mock("@/components/gradebook/RecordsWaiting", () => ({ RecordsWaiting: () => null }));
vi.mock("./site/TodayPanel", () => ({ TodayPanel: () => null }));
vi.mock("@/lib/slides/game-run.functions", () => ({ listRoomGames: async () => ({}) }));
vi.mock("./lesson-parts", () => {
  const nothing = () => null;
  const Title = ({ content }: { content: unknown }) => (
    <p data-testid="lesson">
      {(content as { activities?: { title: string }[] }).activities?.[0]?.title ?? "trống"}
    </p>
  );
  return {
    ...Object.fromEntries(
      "CubePractice QuizSolo LinePairActivity GameHost PracticeAnswerResults ActivityThreeReview ActivityTwo PracticeFigure LessonSlides QuizResults QuizStudent QuizTeacher"
        .split(" ")
        .map((n) => [n, nothing]),
    ),
    CustomLesson: Title,
    StudentGame: ({ children }: { children: unknown }) => <>{children}</>,
  };
});
const signedIn = vi.hoisted(() => ({ user: null as unknown }));

import Classroom from "./Classroom";

const ROOM = "aaaaaaaa-0000-4000-8000-00000000000";
/** about 85 KB, as the rooms of Dec 28 and 29 */
function lesson(title: string) {
  const c = newSlideContent();
  c.activities[0]!.title = title;
  c.activities[0]!.slides[0]!.notes = "x".repeat(84_000);
  return c;
}
function room(n: number, title: string) {
  return {
    id: ROOM + n,
    owner_id: "me",
    title: `Lớp ${n}`,
    code: `MALOP${n}`,
    closed: false,
    created_at: `2026-12-2${n}`,
    team_count: 1,
    lesson_key: `slides:${n}`,
    lesson_title: title,
    lesson_content: lesson(title),
    lesson_mode: "default",
    current_activity: 1,
    current_step: 0,
    presentation_step: 0,
    presentation_review: false,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const db = new FakeDb();
  db.rows("classrooms").push(room(1, "Hàm số"), room(2, "Giới hạn"), room(3, "Đường thẳng"));
  for (const n of [1, 2, 3])
    db.rows("classroom_teams").push({
      id: `t${n}`,
      classroom_id: ROOM + n,
      number: 1,
      access_hash: "h",
      answers: [],
      timings: [],
      step: 0,
      goal_answers: [],
      goal_timings: [],
      goal_step: 0,
      practice_answers: [],
      practice_timings: [],
      quiz_answers: [],
      quiz_timings: [],
    });
  db.rows("lessons").push({
    id: "l1",
    owner_id: "me",
    lesson_key: "slides:1",
    title: "Hàm số",
    created_at: "1",
    content: lesson("Hàm số"),
  });
  // every answer of the database is weighed
  const from = db.from.bind(db);
  db.from = (t: string) => {
    const q = from(t);
    const then = q.then.bind(q);
    Object.assign(q, {
      not: () => q,
      then: (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
        then((v) => {
          at.asked++;
          at.bytes += JSON.stringify(v.data ?? null).length;
          return v;
        }).then(ok as never, fail as never),
    });
    return q;
  };
  at.db = db;
  signedIn.user = null;
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const measure = async (ms: number) => {
  at.bytes = at.asked = 0;
  await pass(ms);
  return { kb: Math.round(at.bytes / 1000), asked: at.asked };
};

it("a teacher's open room: the lesson is read once, the class is still followed", async () => {
  signedIn.user = user;
  render(<Classroom />);
  const open = await screen.findAllByRole("button", { name: /Điều khiển lớp/ });
  fireEvent.click(open[0]!);
  await waitFor(() => expect(screen.getByTestId("lesson").textContent).toBe("Đường thẳng"));
  await pass(3000);
  const minute = await measure(60_000);
  expect(minute.kb).toBeLessThan(150);
  expect(screen.getByTestId("lesson").textContent).toBe("Đường thẳng");
  // what changes elsewhere still arrives
  (at.db as FakeDb).rows("classrooms")[2]!["title"] = "Lớp 11A1";
  await pass(2500);
  expect(screen.getAllByText(/Lớp 11A1/).length).toBeGreaterThan(0);

  // another room brings its own lesson
  fireEvent.change(screen.getByLabelText("Chọn lớp"), { target: { value: ROOM + 2 } });
  await waitFor(() => expect(screen.getByTestId("lesson").textContent).toBe("Giới hạn"));
  await pass(2500);
  expect(screen.getByTestId("lesson").textContent).toBe("Giới hạn");
});

it("a room that is gone is said so, and nothing else opens", async () => {
  signedIn.user = user;
  render(<Classroom />);
  const open = await screen.findAllByRole("button", { name: /Điều khiển lớp/ });
  (at.db as FakeDb).tables.set("classrooms", []);
  fireEvent.click(open[0]!);
  expect((await screen.findByRole("alert")).textContent).toContain("Không mở được lớp học");
});

it("a phone in a room: the lesson is sent once, the room is still followed", async () => {
  render(<Classroom />);
  fireEvent.change(screen.getByLabelText("Mã lớp"), { target: { value: "MALOP3" } });
  fireEvent.click(screen.getByRole("button", { name: /Tham gia lớp học/ }));
  await screen.findByLabelText("Chọn tổ");
  fireEvent.click(screen.getByRole("button", { name: /Vào lớp học/ }));
  await waitFor(() => expect(screen.getByTestId("lesson").textContent).toBe("Đường thẳng"));
  await pass(2000);
  const minute = await measure(60_000);
  expect(minute.kb).toBeLessThan(150);
  expect(screen.getByTestId("lesson").textContent).toBe("Đường thẳng");
});

it("a phone watching a lecture: the lesson is sent once, and closing the room ends it", async () => {
  const r = (at.db as FakeDb).rows("classrooms")[2]!;
  r["lesson_mode"] = "lecture";
  render(<Classroom />);
  fireEvent.change(screen.getByLabelText("Mã lớp"), { target: { value: "MALOP3" } });
  fireEvent.click(screen.getByRole("button", { name: /Tham gia lớp học/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Vào lớp học/ }));
  await waitFor(() => expect(screen.getByTestId("lesson").textContent).toBe("Đường thẳng"));
  const minute = await measure(60_000);
  expect(minute.kb).toBeLessThan(50);
  r["closed"] = true;
  await pass(1500);
  expect(screen.queryByTestId("lesson")).toBeNull();
  expect(screen.getByText("Lớp học đã đóng")).toBeTruthy();
});
