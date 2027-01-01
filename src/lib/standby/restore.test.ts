import { Blob as NodeBlob } from "node:buffer";
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { entriesInZip, readEntry, TABLE_NAMES } from "@/lib/backup/backup";
import { inLoads, LEFT_OUT, ownersOf, passwordsIn, RESTORE_ORDER, uselessFile } from "./restore";

describe("putting tables back", () => {
  it("takes every table once, or says it is left out", () => {
    expect([...RESTORE_ORDER, ...LEFT_OUT].sort()).toEqual([...TABLE_NAMES].sort());
  });
  it("puts a table after the ones its rows point at", () => {
    const types = readFileSync("src/integrations/supabase/types.ts", "utf8");
    const tables = types.slice(types.indexOf("    Tables: {"), types.indexOf("    Views: {"));
    let table = "";
    let links = 0;
    for (const line of tables.split("\n")) {
      table = /^ {6}(\w+): \{$/.exec(line)?.[1] ?? table;
      const to = /referencedRelation: "(\w+)"/.exec(line)?.[1];
      if (!to || to === table) continue;
      const from = RESTORE_ORDER.indexOf(table as never);
      if (from < 0) continue;
      links++;
      expect(RESTORE_ORDER.indexOf(to as never), `${table} → ${to}`).toBeLessThan(from);
      expect(RESTORE_ORDER.indexOf(to as never), `${table} → ${to}`).toBeGreaterThanOrEqual(0);
    }
    expect(links).toBeGreaterThan(40);
  });
  it("the standby database is made with every table, each locked by row", () => {
    const schema = readFileSync("du-phong/schema.sql", "utf8");
    for (const t of TABLE_NAMES) {
      expect(schema).toContain(`create table public.${t} (`);
      expect(schema).toContain(`alter table public.${t} enable row level security;`);
    }
  });
  it("cuts rows by number and by size, leaving none out", () => {
    const rows = Array.from({ length: 1201 }, (_, i) => ({ i }));
    const loads = inLoads(rows);
    expect(loads).toHaveLength(3);
    expect(loads.flatMap((l) => JSON.parse(l) as unknown[])).toEqual(rows);
    expect(inLoads([{ a: "x".repeat(60) }, { a: "y".repeat(60) }], 100)).toHaveLength(2);
    expect(inLoads([])).toEqual([]);
  });
});

it("finds whose copy it is", () => {
  expect(ownersOf([{ owner_id: "b" }, { owner_id: "a" }, { owner_id: "a" }, {}])).toEqual([
    "a",
    "b",
  ]);
});

it("leaves out what only works at the old address", () => {
  expect(uselessFile("app-data", "vapid.json")).toBe(true);
  expect(uselessFile("app-data", "o/ai-keys.json")).toBe(true);
  expect(uselessFile("app-data", "o/push/s.json")).toBe(true);
  expect(uselessFile("app-data", "o/ink/hw-1.json")).toBe(false);
  expect(uselessFile("homework-photos", "o/push/a.jpg")).toBe(false);
});

it("reads usernames and passwords by their headings", () => {
  expect(
    passwordsIn([
      ["STT", "Họ và tên", "Tên đăng nhập", "Mật khẩu"],
      [1, "An", "anv", 12345678],
      [2, "Bình", "binhtt", null],
    ]),
  ).toEqual([{ username: "anv", password: "12345678" }]);
  expect(passwordsIn([["a"], ["b"]])).toEqual([]);
});

it("reads single files out of a .zip, packed or not", async () => {
  const zip = new NodeBlob([
    zipSync({
      "a.txt": [strToU8("xin chào ".repeat(50)), { level: 9 }],
      "b.txt": [strToU8("b"), { level: 0 }],
    }),
  ]) as unknown as Blob;
  const list = await entriesInZip(zip);
  const text = async (n: string) => new TextDecoder().decode(await readEntry(zip, list.get(n)!));
  expect(await text("a.txt")).toBe("xin chào ".repeat(50));
  expect(await text("b.txt")).toBe("b");
});
