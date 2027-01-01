import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-supabase";

let db: FakeDb;
vi.mock("@/lib/exam/db.server", () => ({ examDb: () => db }));
const store = {
  listV2: vi.fn(),
  list: vi.fn(),
  createSignedUrls: vi.fn(),
};
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { storage: { from: () => store } },
}));
const m = await import("./backup.server");

beforeEach(() => {
  db = new FakeDb();
  vi.resetAllMocks();
});

const obj = (name: string, size = 3) => ({
  name,
  id: name,
  updated_at: "2026-12-30T00:00:00Z",
  metadata: { size },
});

describe("listing files", () => {
  it("gives a page and where the next one starts", async () => {
    store.listV2.mockResolvedValue({
      data: { objects: [obj("o/a.jpg")], folders: [], hasNext: true, nextCursor: "c1" },
      error: null,
    });
    const got = await m.listFlat("homework-photos", "c0");
    expect(store.listV2.mock.calls[0]![0]).toMatchObject({ cursor: "c0", with_delimiter: false });
    expect(got).toMatchObject({ flat: true, next: "c1" });
    expect(got.files[0]).toMatchObject({ bucket: "homework-photos", path: "o/a.jpg", size: 3 });
  });
  it("says so when the store cannot, or would leave files out", async () => {
    store.listV2.mockResolvedValueOnce({ data: null, error: { message: "Route not found" } });
    expect((await m.listFlat("app-data")).flat).toBe(false);
    store.listV2.mockResolvedValueOnce({
      data: { objects: [obj("a")], folders: [], hasNext: true },
      error: null,
    });
    expect((await m.listFlat("app-data")).flat).toBe(false);
  });
  it("a store that was never made holds nothing", async () => {
    store.listV2.mockResolvedValue({ data: null, error: { message: "Bucket not found" } });
    expect(await m.listFlat("teacher-avatars")).toEqual({ flat: true, files: [], next: null });
  });
  it("goes through folders, telling files from folders", async () => {
    store.list.mockResolvedValue({ data: [obj("a.jpg"), { name: "sub", id: null }], error: null });
    const got = await m.listFolders("hand-marking", ["o"]);
    expect(got.files.map((f) => f.path)).toEqual(["o/a.jpg"]);
    expect(got.folders).toEqual(["o/sub"]);
  });
  it("a folder that cannot be read is an error, never an empty one", async () => {
    store.list.mockResolvedValue({ data: null, error: { message: "timeout" } });
    await expect(m.listFolders("hand-marking", ["o"])).rejects.toThrow();
  });
});

it("links come in the order asked, with null for what is gone", async () => {
  store.createSignedUrls.mockResolvedValue({
    data: [
      { path: "b", signedUrl: "https://s/b", error: null },
      { path: "a", signedUrl: "", error: "not found" },
    ],
    error: null,
  });
  expect(await m.linksTo("hand-marking", ["a", "b"])).toEqual([null, "https://s/b"]);
});
