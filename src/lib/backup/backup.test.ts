import { readFileSync } from "node:fs";
import { Blob as NodeBlob } from "node:buffer";
import { strToU8, Zip, ZipDeflate } from "fflate";
import { describe, expect, it } from "vitest";
import {
  BUCKET_NAMES,
  compareCopy,
  namesInZip,
  placeOf,
  planParts,
  TABLE_NAMES,
  TABLES,
  tablePlace,
  type StoredFile,
} from "./backup";

const file = (bucket: StoredFile["bucket"], n: number, size: number): StoredFile => ({
  bucket,
  path: `o/${n}.jpg`,
  size,
  at: `2026-12-${String(10 + n).padStart(2, "0")}T00:00:00Z`,
});

function zipOf(files: Record<string, string>): Blob {
  const pieces: Uint8Array[] = [];
  const zip = new Zip((e, c) => {
    if (e) throw e;
    pieces.push(c);
  });
  for (const [name, body] of Object.entries(files)) {
    const entry = new ZipDeflate(name, { level: 0 });
    zip.add(entry);
    entry.push(strToU8(body), true);
  }
  zip.end();
  // jsdom's own Blob cannot be read
  return new NodeBlob(pieces) as unknown as Blob;
}

describe("what a copy is made of", () => {
  it("leaves no table of the database out", () => {
    const types = readFileSync("src/integrations/supabase/types.ts", "utf8");
    const tables = types.slice(types.indexOf("    Tables: {"), types.indexOf("    Views: {"));
    const names = [...tables.matchAll(/^ {6}(\w+): \{$/gm)].map((m) => m[1]!);
    expect([...TABLE_NAMES].sort()).toEqual(names.sort());
    // the columns the rows are ordered by exist
    for (const t of TABLE_NAMES) {
      const own = tables.slice(tables.indexOf(`      ${t}: {`));
      const row = own.slice(0, own.indexOf("Insert: {"));
      for (const c of TABLES[t]) expect(row, `${t}.${c}`).toMatch(new RegExp(`\\b${c}\\??:`));
    }
  });

  it("knows every store the code puts files in", () => {
    const used = [
      "src/lib/teacher-profile.functions.ts",
      "src/lib/exam/paper.server.ts",
      "src/lib/board/board.server.ts",
      "src/lib/marking/marking.server.ts",
      "src/lib/slides/media-store.ts",
      "src/lib/slides/versions.functions.ts",
      "src/lib/homework/homework.server.ts",
      "src/lib/kept/kept.server.ts",
      "src/lib/offline/offline.server.ts",
    ].map((f) => /BUCKET = "([a-z-]+)"/.exec(readFileSync(f, "utf8"))?.[1]);
    expect([...BUCKET_NAMES].sort()).toEqual(used.sort());
  });
});

describe("cutting into parts", () => {
  const files = [1, 2, 3, 4, 5].map((n) => file("homework-photos", n, 40));
  it("keeps every file once and no part over the limit", () => {
    const parts = planParts([...files].reverse(), 100);
    expect(parts.map((p) => p.files.length)).toEqual([2, 2, 1]);
    expect(parts.flatMap((p) => p.files)).toEqual(files);
    expect(parts.every((p) => p.bytes <= 100)).toBe(true);
  });
  it("a file larger than a part stands alone", () => {
    expect(
      planParts([file("offline-tests", 1, 500), file("offline-tests", 2, 5)], 100),
    ).toHaveLength(2);
  });
  it("new photos change only the last part", () => {
    const before = planParts(files, 100).map((p) => p.key);
    const after = planParts([...files, file("homework-photos", 6, 40)], 100).map((p) => p.key);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after[2]).not.toBe(before[2]);
  });
  it("puts the small stores together", () => {
    const parts = planParts([file("lesson-media", 1, 5), file("app-data", 2, 5)], 100);
    expect(parts).toHaveLength(1);
    expect(parts[0]!.label).toBe("Tệp khác");
  });
});

describe("checking a copy", () => {
  it("reads names and sizes from the end of the .zip", async () => {
    const names = await namesInZip(zipOf({ "tep/a/ảnh 1.jpg": "12345", "b.json": "[]" }));
    expect([...names]).toEqual([
      ["tep/a/ảnh 1.jpg", 5],
      ["b.json", 2],
    ]);
  });
  it("refuses a download that was cut off", async () => {
    const whole = zipOf({ "a.jpg": "1234567890" });
    await expect(namesInZip(whole.slice(0, whole.size - 30))).rejects.toThrow(/chưa tải xong/);
    await expect(namesInZip(new NodeBlob(["x"]) as unknown as Blob)).rejects.toThrow(
      /chưa tải xong/,
    );
  });
  it("names what is missing or of another size", () => {
    const a = file("homework-photos", 1, 10);
    const b = file("homework-photos", 2, 10);
    const kept = new Map(TABLE_NAMES.map((t) => [tablePlace(t), 2]));
    kept.set(placeOf(a), 10);
    kept.set(placeOf(b), 9);
    expect(compareCopy([a, b], kept)).toEqual({
      files: 1,
      tables: TABLE_NAMES.length,
      missing: [placeOf(b)],
    });
  });
});
