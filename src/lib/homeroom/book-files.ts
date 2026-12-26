// Browser: the PDF and the Word file of a "Sổ chủ nhiệm".
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { emptyPara, writeDocx } from "@/lib/latex/docx";
import type { Block, Cell } from "@/lib/latex/parse";
import type { DocNode } from "./book-doc";

/** pdfmake's own description of a document: plain objects */
type Content = Record<string, unknown>;
type TDocumentDefinitions = Record<string, unknown>;

const FONT = 13;
const SMALL = 11;
/** of the template: 2,79 and 1,79 cm at the sides, 2 cm above and below */
const PAGE = { left: 79, right: 51, top: 57, bottom: 57, width: 595.28 - 79 - 51 };

export function pdfContent(nodes: readonly DocNode[]): Content[] {
  const out: Content[] = [];
  let page = false;
  for (const [i, n] of nodes.entries()) {
    if (n.k === "break") {
      page = true;
      continue;
    }
    const start = page ? ({ pageBreak: "before" } as const) : {};
    page = false;
    if (n.k === "space") out.push({ text: " ", margin: [0, 0, 0, (n.lines - 1) * 18], ...start });
    else if (n.k === "p")
      out.push({
        text: n.t.map((b) => ({ text: b.s, bold: !!b.b, italics: !!b.i })),
        alignment: n.a === "both" ? "justify" : (n.a ?? "left"),
        fontSize: n.size ?? FONT,
        margin: [0, n.gap ?? 0, 0, 2.5],
        ...(n.first ? { leadingIndent: 21 } : {}),
        // one at the end of its page anyway has nothing to stay with
        ...(n.head && nodes[i + 1] && nodes[i + 1]!.k !== "break" ? { headlineLevel: 1 } : {}),
        ...start,
      });
    else {
      const total = n.widths.reduce((a, b) => a + b, 0);
      // cells take 3 points at each side and a line between them
      const free = PAGE.width - n.widths.length * 6 - (n.widths.length + 1) * 0.6;
      out.push({
        margin: [0, 2, 0, 6],
        table: {
          headerRows: n.head,
          dontBreakRows: true,
          keepWithHeaderRows: 1,
          widths: n.widths.map((w) => (w / total) * free),
          heights: (i: number) => (n.tall && i >= n.head ? n.tall : "auto"),
          body: n.rows.map((r) =>
            r.map((x): Content =>
              x
                ? {
                    text: x.t,
                    bold: !!x.b,
                    italics: !!x.i,
                    alignment: x.a ?? "left",
                    fontSize: SMALL,
                    ...(x.span ? { colSpan: x.span } : {}),
                    ...(x.rows ? { rowSpan: x.rows } : {}),
                  }
                : {},
            ),
          ),
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          paddingLeft: () => 3,
          paddingRight: () => 3,
          paddingTop: () => 2,
          paddingBottom: () => 2,
        },
        ...start,
      });
    }
  }
  return out;
}
export function pdfDefinition(nodes: readonly DocNode[], title: string): TDocumentDefinitions {
  return {
    pageSize: "A4",
    pageMargins: [PAGE.left, PAGE.top, PAGE.right, PAGE.bottom],
    info: { title },
    defaultStyle: { font: "So", fontSize: FONT, lineHeight: 1.06 },
    // the number at the top, none on the first page
    header: (page: number) =>
      page > 1
        ? { text: `${page}`, alignment: "center", margin: [0, 28, 0, 0], fontSize: 12 }
        : null,
    content: pdfContent(nodes),
    // a heading does not stand alone at the foot of a page
    pageBreakBefore: (
      node: { headlineLevel?: number },
      q: { getFollowingNodesOnPage: () => unknown[] },
    ) => node.headlineLevel === 1 && q.getFollowingNodesOnPage().length === 0,
  };
}

const NAMES = { normal: "regular", bold: "bold", italics: "italic", bolditalics: "bolditalic" };
let ready: Promise<{
  createPdf: (d: TDocumentDefinitions) => { getBlob: () => Promise<Blob> };
}> | null = null;
function engine() {
  ready ??= (async () => {
    const [mod, ...fonts] = await Promise.all([
      import("pdfmake/build/pdfmake"),
      ...Object.values(NAMES).map(async (n) => {
        const r = await fetch(`/fonts/so-${n}.ttf`);
        if (!r.ok) throw new Error("Không tải được phông chữ, hãy kiểm tra mạng rồi thử lại");
        const b = new Uint8Array(await r.arrayBuffer());
        let s = "";
        for (let i = 0; i < b.length; i += 8192)
          s += String.fromCharCode(...b.subarray(i, i + 8192));
        return [`so-${n}.ttf`, btoa(s)] as const;
      }),
    ]);
    const lib = ((mod as { default?: unknown }).default ?? mod) as {
      addVirtualFileSystem: (v: Record<string, string>) => void;
      addFonts: (f: Record<string, Record<string, string>>) => void;
      createPdf: (d: TDocumentDefinitions) => { getBlob: () => Promise<Blob> };
    };
    lib.addVirtualFileSystem(Object.fromEntries(fonts));
    lib.addFonts({
      So: Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [k, `so-${n}.ttf`])),
    });
    return lib;
  })();
  ready.catch(() => (ready = null));
  return ready;
}
export async function bookPdf(nodes: readonly DocNode[], title: string): Promise<Blob> {
  return (await engine()).createPdf(pdfDefinition(nodes, title)).getBlob();
}

export function bookDocx(nodes: readonly DocNode[], title: string): Uint8Array {
  const blocks: Block[] = nodes.flatMap((n): Block[] => {
    if (n.k === "break") return [{ k: "page" }];
    if (n.k === "space") return Array.from({ length: n.lines }, () => ({ ...emptyPara }));
    if (n.k === "p")
      return [
        {
          ...emptyPara,
          align: n.a ?? "left",
          inl: [
            ...(n.first ? [{ t: "text" as const, s: "      ", size: FONT }] : []),
            ...n.t.map((b) => ({
              t: "text" as const,
              s: b.s,
              size: n.size ?? FONT,
              ...(b.b ? { b: true } : {}),
              ...(b.i ? { i: true } : {}),
            })),
          ],
        },
      ];
    const total = n.widths.reduce((a, b) => a + b, 0);
    const rows = n.rows.map((r): Cell[] => {
      const out: Cell[] = [];
      let skip = 0;
      for (const x of r) {
        // beside a cell that spans columns there is nothing in Word; below one that spans rows
        // there is an empty cell
        if (!x && skip) {
          skip--;
          continue;
        }
        const align = x?.a ?? "left";
        skip = (x?.span ?? 1) - 1;
        out.push({
          blocks: [
            {
              ...emptyPara,
              align,
              inl: x?.t
                ? [
                    {
                      t: "text",
                      s: x.t,
                      size: SMALL,
                      ...(x.b ? { b: true } : {}),
                      ...(x.i ? { i: true } : {}),
                    },
                  ]
                : [],
            },
            ...(n.tall && x && r !== n.rows[0] && x === r[0]
              ? [{ ...emptyPara }, { ...emptyPara }]
              : []),
          ],
          span: x?.span ?? 1,
          rows: x?.rows ?? 1,
          covered: !x,
          align,
          left: true,
          right: true,
          top: true,
          bottom: true,
        });
      }
      return out;
    });
    return [
      {
        k: "table",
        widths: n.widths.map((w) => (w / total) * 482),
        full: true,
        align: "center",
        rows,
      },
    ];
  });
  return withNumbers(writeDocx(blocks, { title }).file);
}

/** Page numbers at the top, none on the first page. */
export function withNumbers(file: Uint8Array): Uint8Array {
  const files = unzipSync(file);
  const edit = (name: string, fn: (s: string) => string) => {
    files[name] = strToU8(fn(strFromU8(files[name]!)));
  };
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  files["word/headerSo.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="${W}"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:hdr>`,
  );
  edit("word/document.xml", (s) => {
    const at = s.lastIndexOf("<w:sectPr>");
    const end = s.indexOf("</w:sectPr>", at);
    return (
      `${s.slice(0, at)}<w:sectPr><w:headerReference w:type="default" r:id="rIdSo"/>` +
      `${s.slice(at + "<w:sectPr>".length, end)}<w:titlePg/>${s.slice(end)}`
    );
  });
  edit("word/_rels/document.xml.rels", (s) =>
    s.replace(
      "</Relationships>",
      `<Relationship Id="rIdSo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="headerSo.xml"/></Relationships>`,
    ),
  );
  edit("[Content_Types].xml", (s) =>
    s.replace(
      "</Types>",
      `<Override PartName="/word/headerSo.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>`,
    ),
  );
  const { "[Content_Types].xml": first, ...rest } = files;
  return zipSync({ "[Content_Types].xml": first!, ...rest }, { level: 6 });
}
