import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newSlideContent } from "@/lib/slides/model";

type Row = {
  lesson_key: string;
  title: string;
  content: unknown;
  owner_id: string;
  created_at: string;
  id: string;
};
const rows: Row[] = [
  {
    lesson_key: "old-text",
    title: "Bài chữ cũ",
    content: { text: "xin chào" },
    owner_id: "me",
    created_at: "1",
    id: "1",
  },
  {
    lesson_key: "img:pic",
    title: "Ảnh trong thư viện",
    content: { kind: "media", type: "image", src: "data:x", thumb: "" },
    owner_id: "me",
    created_at: "0",
    id: "0",
  },
  {
    lesson_key: "slides:abc",
    title: "Bài slide mới",
    content: newSlideContent(),
    owner_id: "me",
    created_at: "2",
    id: "2",
  },
];
const asked = vi.hoisted(() => [] as string[]);
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: (columns: string) => {
        asked.push(columns);
        const names = columns.split(",");
        const only = (r: Row) =>
          Object.fromEntries(Object.entries(r).filter(([k]) => names.includes(k)));
        // the catalogue asks the database to leave library rows out; this fake honours that
        const skip: string[] = [];
        let id = "";
        const chain = {
          not: (_c: string, _op: string, pattern: string) => {
            skip.push(pattern.replace("%", ""));
            return chain;
          },
          eq: (_c: string, v: string) => {
            id = v;
            return chain;
          },
          maybeSingle: () => {
            const r = rows.find((x) => x.id === id);
            return Promise.resolve({ data: r ? only(r) : null, error: null });
          },
          order: () =>
            Promise.resolve({
              data: rows.filter((r) => !skip.some((p) => r.lesson_key.startsWith(p))).map(only),
              error: null,
            }),
        };
        return chain;
      },
    }),
  },
}));

import { LessonCatalogue } from "./LessonCatalogue";

afterEach(() => {
  cleanup();
  rows.splice(3);
});
const labels = () =>
  within(screen.getByLabelText("Chọn bài học"))
    .getAllByRole("option")
    .map((o) => o.textContent);

describe("LessonCatalogue (Bài học page)", () => {
  it("lists the built-in lessons, old text lessons and the slide lessons from the database", async () => {
    render(<LessonCatalogue userId="me" value="12" disabled={false} onChange={() => {}} />);
    await waitFor(() => expect(labels()).toHaveLength(6));
    expect(labels()).toEqual([
      "Bài 11: Hai đường thẳng song song",
      "Bài 11.1: Hai đường thẳng song song",
      "Bài 12: Đường thẳng và mặt phẳng song song",
      "Bài 12.1: Đường thẳng và mặt phẳng song song",
      "Bài chữ cũ",
      "Bài slide mới",
    ]);
  });

  it("passes the stored slide content to the classroom when the lesson is chosen", async () => {
    const onChange = vi.fn();
    render(<LessonCatalogue userId="me" value="12" disabled={false} onChange={onChange} />);
    await waitFor(() => expect(labels()).toHaveLength(6));
    fireEvent.change(screen.getByLabelText("Chọn bài học"), { target: { value: "slides:abc" } });
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith("slides:abc", "Bài slide mới", rows[2]!.content),
    );
  });

  it("reads names only for the list, and what is in a lesson only for the one chosen", async () => {
    asked.length = 0;
    const onChange = vi.fn();
    render(<LessonCatalogue userId="me" value="12" disabled={false} onChange={onChange} />);
    await waitFor(() => expect(labels()).toHaveLength(6));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(asked.length).toBeGreaterThan(1);
    expect(asked.every((c) => c === "id,lesson_key,title,created_at")).toBe(true);
    const pick = screen.getByLabelText("Chọn bài học");
    fireEvent.change(pick, { target: { value: "old-text" } });
    fireEvent.change(pick, { target: { value: "slides:abc" } });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(asked.filter((c) => c === "content")).toHaveLength(2);
    // of two chosen quickly only the last one opens
    expect(onChange.mock.calls.map((c) => c[0] as string)).toEqual(["slides:abc"]);
  });

  it("says so when a lesson cannot be read, and opens nothing", async () => {
    const onChange = vi.fn();
    render(<LessonCatalogue userId="me" value="12" disabled={false} onChange={onChange} />);
    await waitFor(() => expect(labels()).toHaveLength(6));
    rows[2]!.id = "gone";
    fireEvent.change(screen.getByLabelText("Chọn bài học"), { target: { value: "slides:abc" } });
    expect((await screen.findByRole("alert")).textContent).toContain("Không mở được bài giảng");
    rows[2]!.id = "2";
    expect(onChange).not.toHaveBeenCalled();
  });

  it("a lesson saved in Soạn bài giảng appears when this page regains focus, without a reload", async () => {
    render(<LessonCatalogue userId="me" value="12" disabled={false} onChange={() => {}} />);
    await waitFor(() => expect(labels()).toHaveLength(6));
    rows.push({
      lesson_key: "slides:new",
      title: "Bài vừa soạn",
      content: newSlideContent(),
      owner_id: "me",
      created_at: "3",
      id: "3",
    });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(labels()).toContain("Bài vừa soạn"));
  });

  it("the pencil for a slide lesson opens Soạn bài giảng, never the plain-text editor", async () => {
    render(<LessonCatalogue userId="me" value="slides:abc" disabled={false} onChange={() => {}} />);
    await waitFor(() => expect(labels()).toHaveLength(6));
    const pencil = screen.getByLabelText("Sửa bài học");
    expect(pencil.tagName).toBe("A");
    expect(pencil.getAttribute("href")).toBe("/soan-bai?lesson=slides%3Aabc");
  });

  it("the pencil for an old text lesson still opens the text editor", async () => {
    render(<LessonCatalogue userId="me" value="old-text" disabled={false} onChange={() => {}} />);
    await waitFor(() => expect(labels()).toHaveLength(6));
    fireEvent.click(screen.getByLabelText("Sửa bài học"));
    expect(await screen.findByText("Sửa bài học", { selector: "h2" })).toBeTruthy();
    expect((screen.getByLabelText("Nội dung bài học") as HTMLTextAreaElement).value).toBe(
      "xin chào",
    );
  });

  it("shows only the built-in lessons to a signed-out visitor (no database read)", () => {
    render(<LessonCatalogue disabled={false} value="12" onChange={() => {}} />);
    expect(labels()).toEqual([
      "Bài 11: Hai đường thẳng song song",
      "Bài 11.1: Hai đường thẳng song song",
      "Bài 12: Đường thẳng và mặt phẳng song song",
      "Bài 12.1: Đường thẳng và mặt phẳng song song",
    ]);
  });
});
