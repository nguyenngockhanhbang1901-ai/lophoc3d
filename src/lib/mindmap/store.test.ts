import { expect, it } from "vitest";
import { FakeDb } from "@/test/fake-supabase";
import type { SlideStore } from "@/lib/slides/storage";
import { newDoc, newNode } from "./map";
import { bookIdOf, bookKey, deleteMap, isMapKey, loadMaps, saveMap } from "./store";

it("keeps maps beside lessons without touching them", async () => {
  const db = new FakeDb();
  db.rows("lessons").push({ owner_id: "o", lesson_key: "slides:1", title: "Bài", content: {} });
  const client = db as unknown as SlideStore;
  const row = { key: bookKey("11-b16"), title: "Giới hạn", place: { grade: 11, chapter: 5 } };
  const doc = newDoc(newNode("Giới hạn"));
  await saveMap(client, "o", row, doc);
  expect((await loadMaps(client, "o", [row.key])).get(row.key)).toEqual(doc);
  expect((await loadMaps(client, "khac", [row.key])).size).toBe(0);
  await expect(deleteMap(client, "o", "slides:1")).rejects.toThrow("Chỉ xóa được sơ đồ");
  await expect(saveMap(client, "o", { ...row, key: "slides:1" }, doc)).rejects.toThrow();
  await deleteMap(client, "o", row.key);
  expect(db.rows("lessons").map((r) => r["lesson_key"])).toEqual(["slides:1"]);
  expect(bookIdOf(row.key)).toBe("11-b16");
  expect(bookIdOf("mindmap:goc-12-c3")).toBe("12-c3");
  expect(bookIdOf("mindmap:abc")).toBeNull();
  expect(isMapKey("11")).toBe(false);
});
