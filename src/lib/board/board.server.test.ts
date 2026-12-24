import { beforeEach, expect, it, vi } from "vitest";
import type { BoardItem } from "./board";

const files = new Map<string, string>();
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      getBucket: async () => ({ data: { id: "board-lessons" } }),
      from: () => ({
        upload: async (p: string, b: Blob) => {
          const text = await new Promise<string>((done) => {
            const r = new FileReader();
            r.onload = () => done(String(r.result));
            r.readAsText(b);
          });
          files.set(p, text);
          return { error: null };
        },
        download: async (p: string) => ({
          data: files.has(p) ? { text: async () => files.get(p)! } : null,
        }),
        remove: async (ps: string[]) => {
          ps.forEach((p) => files.delete(p));
          return { error: null };
        },
      }),
    },
  },
}));
const m = await import("./board.server");
const item: BoardItem = {
  id: "c1",
  label: "Câu 1",
  pictures: [],
  solution: [],
  wrong: 60,
  body: {
    stem: "Đề",
    media: null,
    explanation: "Vì thế",
    data: { kind: "short", mode: "number", answers: ["5"], tolerance: null },
  } as BoardItem["body"],
};
beforeEach(() => files.clear());

it("saves, shares without the key, and closes the link", async () => {
  const { id } = await m.create("gv", "Đề 1", [item]);
  await expect(m.read("nguoi-khac", id)).rejects.toThrow("Không tìm thấy");
  const key = (await m.share("gv", id, true))!;
  let seen = await m.watch(key, "all");
  expect(seen.title).toBe("Đề 1");
  expect(JSON.stringify(seen)).not.toContain("Vì thế");
  expect(seen.items[0]!.wrong).toBeNull();
  const { state } = await m.read("gv", id);
  const stroke = { id: "s", p: [1, 2, 3, 4], c: "#dc2626", w: 4 };
  await m.saveState("gv", id, { ...state, shown: ["c1"], ink: { c1: { b: [stroke] } } });
  seen = await m.watch(key, "state");
  expect(seen.items[0]!.body!.explanation).toBe("Vì thế");
  expect(seen.state.ink["c1"]!.b).toEqual([stroke]);
  expect((await m.listOf("gv"))[0]).toMatchObject({ written: 1, count: 1, share: key });
  await m.share("gv", id, false);
  await expect(m.watch(key, "all")).rejects.toThrow("không còn");
  expect(await m.remove("gv", id)).toEqual([]);
  expect([...files.keys()]).toEqual(["gv/list.json"]);
});

it("a blank board needs no questions, and unreadable writing is never replaced by nothing", async () => {
  const { id } = await m.create("gv", "Bảng viết", []);
  const b = await m.read("gv", id);
  expect([b.items, b.state.current]).toEqual([[], "nhap"]);
  const stroke = { id: "s", p: [1, 2, 3, 4], c: "#dc2626", w: 4 };
  await m.saveState("gv", id, { ...b.state, ink: { nhap: { b: [stroke] } } });
  const key = (await m.share("gv", id, true))!;
  expect((await m.watch(key, "all")).state.ink["nhap"]!.b).toEqual([stroke]);
  files.set(`gv/${id}/state.json`, "{");
  await expect(m.read("gv", id)).rejects.toThrow("Chưa đọc được");
});
