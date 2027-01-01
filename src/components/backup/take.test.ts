import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { planParts, TABLE_NAMES, type StoredFile } from "@/lib/backup/backup";

const fn = vi.hoisted(() => ({
  backupList: vi.fn(),
  backupFolders: vi.fn(),
  backupLinks: vi.fn(),
  backupRows: vi.fn(),
}));
vi.mock("@/lib/backup/backup.functions", () => fn);
const { listSite, takeDatabase, takePart } = await import("./take");

const saved: { name: string; blob: Blob }[] = [];
let last: Blob;
beforeEach(() => {
  saved.length = 0;
  vi.resetAllMocks();
  URL.createObjectURL = (b) => {
    last = b as Blob;
    return "blob:x";
  };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ name: this.download, blob: last });
  });
});

const bytesOf = async (b: Blob) =>
  new Promise<Uint8Array>((done, no) => {
    const r = new FileReader();
    r.onload = () => done(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => no(r.error);
    r.readAsArrayBuffer(b);
  });
const job = { stopped: () => false, onStatus: () => undefined };
const files: StoredFile[] = ["a", "b", "c"].map((n) => ({
  bucket: "homework-photos",
  path: `o/${n}.jpg`,
  size: 4,
  at: "2026-12-30",
}));

describe("taking files", () => {
  it("puts every file whole into the .zip, each under its own name", async () => {
    fn.backupLinks.mockImplementation(async ({ data }: { data: { paths: string[] } }) =>
      data.paths.map((p) => `https://s/${p}`),
    );
    vi.stubGlobal("fetch", async (u: string) => new Response(`=${u.at(-5)}.=`.padEnd(4)));
    const lost = await takePart(planParts(files)[0]!, "x.zip", job);
    expect(lost).toEqual([]);
    const got = unzipSync(await bytesOf(saved[0]!.blob));
    expect(Object.keys(got).sort()).toEqual([
      "tep/homework-photos/o/a.jpg",
      "tep/homework-photos/o/b.jpg",
      "tep/homework-photos/o/c.jpg",
    ]);
    expect(strFromU8(got["tep/homework-photos/o/b.jpg"]!)).toBe("=b.=");
  });

  it("tells which file could not be taken whole", async () => {
    fn.backupLinks.mockResolvedValue(["https://s/a", "https://s/b", null]);
    vi.stubGlobal("fetch", async (u: string) => new Response(u.endsWith("b") ? "12" : "1234"));
    const lost = await takePart(planParts(files)[0]!, "x.zip", job);
    expect(lost.map((f) => f.path).sort()).toEqual(["o/b.jpg", "o/c.jpg"]);
    expect(Object.keys(unzipSync(await bytesOf(saved[0]!.blob)))).toHaveLength(1);
  }, 20_000);
});

it("reads all rows of every table, page after page, and counts them", async () => {
  fn.backupRows.mockImplementation(async ({ data }: { data: { table: string; from: number } }) =>
    data.table !== "lessons"
      ? { json: "", rows: 0, total: 0 }
      : data.from === 0
        ? { json: '{"id":1},{"id":2}', rows: 2, total: 3 }
        : { json: '{"id":3}', rows: 1, total: 3 },
  );
  expect(await takeDatabase("db.zip", files, [], job)).toBe(3);
  const got = unzipSync(await bytesOf(saved[0]!.blob));
  expect(JSON.parse(strFromU8(got["du-lieu/lessons.json"]!))).toEqual([
    { id: 1 },
    { id: 2 },
    { id: 3 },
  ]);
  expect(JSON.parse(strFromU8(got["du-lieu/exam_answers.json"]!))).toEqual([]);
  expect(Object.keys(got)).toHaveLength(TABLE_NAMES.length + 2);
  const made = JSON.parse(strFromU8(got["ke-khai.json"]!));
  expect(made.tables.lessons).toBe(3);
  expect(made.stores["homework-photos"]).toEqual({ files: 3, bytes: 12 });
});

it("falls back to folders when the store has no flat list", async () => {
  fn.backupList.mockImplementation(async ({ data }: { data: { bucket: string } }) =>
    data.bucket === "hand-marking"
      ? { flat: false, files: [], next: null }
      : { flat: true, files: [], next: null },
  );
  fn.backupFolders.mockImplementation(async ({ data }: { data: { folders: string[] } }) =>
    data.folders[0] === ""
      ? { files: [], folders: ["o"] }
      : { files: [{ ...files[0], bucket: "hand-marking" }], folders: [] },
  );
  expect(await listSite(job)).toHaveLength(1);
});
