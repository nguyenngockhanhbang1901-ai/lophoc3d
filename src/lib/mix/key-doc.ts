// The key of every code as one Word table and as one Excel sheet.
import { emptyPara, writeDocx } from "@/lib/latex/docx";
import type { Block, Cell } from "@/lib/latex/parse";
import type { KeyRow } from "./mix";
import { KIND_NAME } from "./paper";

const cell = (s: string, bold = false): Cell => ({
  blocks: [
    { ...emptyPara, align: "center", inl: [{ t: "text", s, ...(bold ? { b: true } : {}) }] },
  ],
  span: 1,
  rows: 1,
  covered: false,
  align: "center",
  left: true,
  right: true,
  top: true,
  bottom: true,
});
/** Rows that belong together: one part, one kind. */
export function keyGroups(rows: readonly KeyRow[]): { name: string; rows: KeyRow[] }[] {
  const out: { name: string; id: string; rows: KeyRow[] }[] = [];
  for (const r of rows) {
    if (r.kind === "essay") continue;
    const id = `${r.part}${r.kind}`;
    if (out.at(-1)?.id !== id) {
      const part = /^\s*PH[ẦA]N\s+(\S+?)[.:]?(?:\s|$)/i.exec(r.title)?.[1];
      out.push({
        name: part ? `Phần ${part}. ${KIND_NAME[r.kind]}` : KIND_NAME[r.kind],
        id,
        rows: [],
      });
    }
    out.at(-1)!.rows.push(r);
  }
  return out;
}
export function keyDocx(
  title: string,
  codes: readonly string[],
  rows: readonly KeyRow[],
): Uint8Array {
  const blocks: Block[] = [
    { ...emptyPara, style: "title", align: "center", inl: [{ t: "text", s: "BẢNG ĐÁP ÁN" }] },
    { ...emptyPara, align: "center", inl: [{ t: "text", s: title }] },
  ];
  // a page holds ten codes side by side
  for (const g of keyGroups(rows)) {
    blocks.push({ ...emptyPara, inl: [{ t: "text", s: g.name, b: true }] });
    for (let i = 0; i < codes.length; i += 10)
      blocks.push(
        {
          k: "table",
          widths: [50, ...codes.slice(i, i + 10).map(() => (g.rows[0]!.kind === "mcq" ? 42 : 60))],
          full: false,
          align: "center",
          rows: [
            [cell("Câu", true), ...codes.slice(i, i + 10).map((c) => cell(c, true))],
            ...g.rows.map((r) => [
              cell(`${r.number}`, true),
              ...r.keys.slice(i, i + 10).map((k) => cell(k)),
            ]),
          ],
        },
        { ...emptyPara },
      );
  }
  return writeDocx(blocks, { title: `Đáp án ${title}` }).file;
}
export async function keyXlsx(
  codes: readonly string[],
  rows: readonly KeyRow[],
): Promise<Uint8Array> {
  const { default: write } = await import("write-excel-file/browser");
  const bold = (value: string) => ({ value, fontWeight: "bold" as const });
  const blob = await write(
    [
      [bold("Phần"), bold("Câu"), ...codes.map((c) => bold(`Mã ${c}`))],
      ...keyGroups(rows).flatMap((g) => g.rows.map((r) => [g.name, r.number, ...r.keys])),
    ],
    {
      columns: [{ width: 26 }, { width: 6 }, ...codes.map(() => ({ width: 10 }))],
      sheet: "Đáp án",
    },
  ).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}
