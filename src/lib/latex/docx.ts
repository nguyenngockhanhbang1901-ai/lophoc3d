// Blocks (parse.ts) as a Word file (pure): formulas are Word's own Equation, tables are Word
// tables, pictures are pictures. Times New Roman 12, A4 with 2 cm margins.
import { strToU8, zipSync } from "fflate";
import { texToTree } from "@/lib/docconv/math-tree";
import { writeOmml } from "@/lib/docconv/omml-write";
import {
  TEXT_WIDTH,
  type Align,
  type Block,
  type Cell,
  type Figure,
  type Inline,
  type Look,
  type Para,
  type Table,
} from "./parse";

export interface Drawn {
  data: Uint8Array;
  type: "png" | "jpeg";
  /** points */
  w: number;
  h: number;
}
export interface Written {
  file: Uint8Array;
  formulas: number;
  /** formulas left as TeX, in red */
  failed: string[];
  tables: number;
  pictures: number;
  /** figures without a picture */
  missing: number;
}
export interface WriteOptions {
  pictures?: Map<Figure, Drawn>;
  /** right options underlined and red */
  marks?: boolean;
  title?: string;
}

const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const tw = (pt: number) => Math.round(pt * 20);
const emu = (pt: number) => Math.round(pt * 12700);
const RED = "FF0000";

/** Roughly how wide something is, in letters. */
export function inlineLength(l: readonly Inline[]): number {
  return l.reduce((n, x) => {
    if (x.t === "text") return n + x.s.length;
    if (x.t === "fig") return n + 40;
    if (x.t === "br") return n + 40;
    const tex = x.tex
      .replace(
        /\\(?:dfrac|tfrac|frac)\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,
        (_, a: string, b: string) => (a.length > b.length ? a : b),
      )
      .replace(
        /\\(?:left|right|displaystyle|limits|mathrm|text|overrightarrow|vec|widehat)(?![a-z])/g,
        "",
      )
      .replace(/\\[A-Za-z]+/g, "x")
      .replace(/[{}^_\\\s]/g, "");
    return n + tex.length * 1.25 + 1;
  }, 0);
}
const blockLength = (l: readonly Block[]): number =>
  Math.max(0, ...l.map((b) => (b.k === "p" ? inlineLength(b.inl) : 200)));

export function writeDocx(blocks: Block[], o: WriteOptions = {}): Written {
  const files: Record<string, Uint8Array> = {};
  const rels: string[] = [];
  const count = { formulas: 0, tables: 0, pictures: 0, missing: 0 };
  const failed: string[] = [];
  const media = new Map<Figure, string>();
  let ids = 0;

  const rPr = (l: Look) => {
    const p =
      (l.mono ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : "") +
      (l.b ? "<w:b/><w:bCs/>" : "") +
      (l.i ? "<w:i/><w:iCs/>" : "") +
      (l.color ? `<w:color w:val="${l.color}"/>` : "") +
      (l.size
        ? `<w:sz w:val="${Math.round(l.size * 2)}"/><w:szCs w:val="${Math.round(l.size * 2)}"/>`
        : "") +
      (l.u ? '<w:u w:val="single"/>' : "") +
      (l.va ? `<w:vertAlign w:val="${l.va === "sup" ? "superscript" : "subscript"}"/>` : "");
    return p ? `<w:rPr>${p}</w:rPr>` : "";
  };
  const text = (s: string, l: Look = {}) =>
    s
      .split("\t")
      .map((t) => (t ? `<w:r>${rPr(l)}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>` : ""))
      .join(`<w:r><w:tab/></w:r>`);

  function picture(f: Figure, width: number): string {
    const p = o.pictures?.get(f);
    if (!p) {
      count.missing++;
      return text(f.kind === "file" ? `[Thiếu hình: ${f.name}]` : "[Hình chưa vẽ được]", {
        color: RED,
      });
    }
    count.pictures++;
    let rid = media.get(f);
    if (!rid) {
      const name = `image${media.size + 1}.${p.type}`;
      rid = `rIdImg${media.size + 1}`;
      media.set(f, rid);
      files[`word/media/${name}`] = p.data;
      rels.push(
        `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`,
      );
    }
    let { w, h } = p;
    if (f.kind === "file") {
      if (f.width) [w, h] = [f.width, f.height ?? (p.h * f.width) / p.w];
      else if (f.height) [w, h] = [(p.w * f.height) / p.h, f.height];
      else if (f.scale) [w, h] = [p.w * f.scale, p.h * f.scale];
    }
    const fit = Math.min(1, width / w, 680 / h);
    const size = `cx="${emu(w * fit)}" cy="${emu(h * fit)}"`;
    const id = ++ids;
    return (
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ${size}/>` +
      `<wp:docPr id="${id}" name="Hình ${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
      `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Hình ${id}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
      `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
    );
  }

  function math(tex: string, color?: string): string | null {
    try {
      const xml = writeOmml(texToTree(tex), color ? `<w:color w:val="${color}"/>` : "");
      count.formulas++;
      return xml;
    } catch {
      failed.push(tex);
      return null;
    }
  }
  function inline(l: readonly Inline[], width: number): string {
    // a formula alone on its line is set as one
    if (l.length === 1 && l[0]!.t === "math" && l[0]!.display) {
      const x = l[0]!;
      const m = math(x.tex, x.color);
      if (m) return `<m:oMathPara>${m}</m:oMathPara>`;
    }
    return l
      .map((x) => {
        if (x.t === "text") return text(x.s, x);
        if (x.t === "br") return "<w:r><w:br/></w:r>";
        if (x.t === "fig") return picture(x.fig, width);
        return math(x.tex, x.color) ?? text(`$${x.tex}$`, { color: RED });
      })
      .join("");
  }

  const jc = (a: Align) => (a === "left" ? "" : `<w:jc w:val="${a}"/>`);
  const STEP = 21;
  function para(p: Para, width: number, keep = false): string {
    const left = p.indent * STEP;
    const pPr =
      (p.style
        ? `<w:pStyle w:val="${{ title: "Title", h1: "Heading1", h2: "Heading2", h3: "Heading3" }[p.style]}"/>`
        : "") +
      (keep ? "<w:keepNext/>" : "") +
      (p.mark
        ? `<w:tabs><w:tab w:val="left" w:pos="${tw(left)}"/></w:tabs><w:ind w:left="${tw(left)}" w:hanging="${tw(STEP)}"/>`
        : left
          ? `<w:ind w:left="${tw(left)}"/>`
          : "") +
      jc(p.align);
    return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${p.mark ? inline(p.mark, width) + "<w:r><w:tab/></w:r>" : ""}${inline(p.inl, width - left)}</w:p>`;
  }

  const LINE = 'w:val="single" w:sz="4" w:space="0" w:color="auto"';
  function table(t: Table, width: number): string {
    count.tables++;
    // as wide as the longest thing in the column, within the page
    const n = Math.max(1, t.widths.length);
    const want = Array.from({ length: n }, (_, c) => {
      if (t.widths[c]) return t.widths[c]!;
      let longest = 0;
      for (const row of t.rows) {
        let at = 0;
        for (const cell of row) {
          if (at === c && cell.span === 1) longest = Math.max(longest, blockLength(cell.blocks));
          at += cell.span;
        }
      }
      return Math.min(260, Math.max(26, longest * 6.2 + 14));
    });
    const sum = want.reduce((a, b) => a + b, 0);
    const scale = t.full || sum > width ? width / sum : 1;
    const widths = want.map((w) => w * scale);
    // rows a cell covers go on below it
    const rows = t.rows.map((row) => {
      let at = 0;
      const cells = row.map((cell) => {
        const w = widths.slice(at, at + cell.span).reduce((a, b) => a + b, 0);
        at += cell.span;
        return tableCell(cell, w);
      });
      return `<w:tr><w:trPr><w:cantSplit/>${t.align === "center" ? '<w:jc w:val="center"/>' : ""}</w:trPr>${cells.join("")}</w:tr>`;
    });
    return (
      `<w:tbl><w:tblPr><w:tblW w:w="${tw(widths.reduce((a, b) => a + b, 0))}" w:type="dxa"/>` +
      `${t.align === "center" || t.align === "right" ? `<w:jc w:val="${t.align}"/>` : ""}` +
      `<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${tw(w)}"/>`).join("")}</w:tblGrid>${rows.join("")}</w:tbl>`
    );
  }
  function tableCell(c: Cell, width: number): string {
    const side = (name: string, on: boolean) => (on ? `<w:${name} ${LINE}/>` : "");
    const borders =
      side("top", c.top) + side("left", c.left) + side("bottom", c.bottom) + side("right", c.right);
    const tcPr =
      `<w:tcW w:w="${tw(width)}" w:type="dxa"/>` +
      (c.span > 1 ? `<w:gridSpan w:val="${c.span}"/>` : "") +
      (c.covered ? "<w:vMerge/>" : c.rows > 1 ? '<w:vMerge w:val="restart"/>' : "") +
      (borders ? `<w:tcBorders>${borders}</w:tcBorders>` : "") +
      (c.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/>` : "") +
      '<w:vAlign w:val="center"/>';
    return `<w:tc><w:tcPr>${tcPr}</w:tcPr>${inCell(c.blocks, width - 8)}</w:tc>`;
  }
  /** A cell ends with a paragraph, always. */
  function inCell(l: Block[], width: number): string {
    const xml = write(l, width);
    return !l.length || l.at(-1)!.k !== "p" ? `${xml}<w:p/>` : xml;
  }
  function beside(cells: Block[][], shares: number[], width: number): string {
    const sum = shares.reduce((a, b) => a + b, 0);
    const widths = shares.map((s) => (s / Math.max(sum, 1)) * width);
    return (
      `<w:tbl><w:tblPr><w:tblW w:w="${tw(widths.reduce((a, b) => a + b, 0))}" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
      `<w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${tw(w)}"/>`).join("")}</w:tblGrid><w:tr>` +
      cells
        .map(
          (c, i) =>
            `<w:tc><w:tcPr><w:tcW w:w="${tw(widths[i]!)}" w:type="dxa"/></w:tcPr>${inCell(c, widths[i]! - 5)}</w:tc>`,
        )
        .join("") +
      `</w:tr></w:tbl>`
    );
  }

  function choices(b: Extract<Block, { k: "choices" }>, width: number): string {
    const mark = (i: number): Inline => {
      const hit = o.marks !== false && b.options[i]!.right;
      return {
        t: "text",
        s: b.tf ? `${"abcd"[i]})` : `${"ABCD"[i]}.`,
        b: true,
        ...(hit ? { u: true, color: RED } : {}),
      };
    };
    const own = (i: number): Para | null => {
      const l = b.options[i]!.blocks;
      return l.length === 1 && l[0]!.k === "p" ? (l[0] as Para) : l.length ? null : emptyPara;
    };
    const simple = b.options.every((_, i) => own(i));
    const pictures = b.options.some((x) =>
      x.blocks.some((y) => y.k === "p" && y.inl.some((z) => z.t === "fig")),
    );
    if (!b.tf && pictures) {
      // each picture under its own letter, two or four on a line
      const cells = b.options.map((x, i): Block[] => {
        const [first, ...rest] = x.blocks;
        return first?.k === "p"
          ? [
              { ...first, align: "left", inl: [mark(i), { t: "text", s: " " }, ...first.inl] },
              ...rest,
            ]
          : [{ ...emptyPara, inl: [mark(i)] }, ...x.blocks];
      });
      const two = [cells.slice(0, 2), cells.slice(2)].filter((r) => r.length);
      return two
        .map(
          (r) =>
            beside(
              r,
              r.map(() => 1 / r.length),
              width,
            ) + SMALL,
        )
        .join("");
    }
    if (b.tf || !simple)
      return b.options
        .map((x, i) => {
          const [first, ...rest] = x.blocks;
          return first?.k === "p"
            ? para({ ...first, inl: [mark(i), { t: "text", s: " " }, ...first.inl] }, width) +
                write(rest, width)
            : para({ ...emptyPara, inl: [mark(i)] }, width) + write(x.blocks, width);
        })
        .join("");
    const longest = Math.max(...b.options.map((_, i) => inlineLength(own(i)!.inl)));
    const room = width / 6; // letters on a line
    const columns = longest + 5 <= room / 4 ? 4 : longest + 5 <= room / 2 ? 2 : 1;
    let out = "";
    for (let i = 0; i < b.options.length; i += columns) {
      const tabs = Array.from(
        { length: columns - 1 },
        (_, k) => `<w:tab w:val="left" w:pos="${tw((width / columns) * (k + 1))}"/>`,
      ).join("");
      out += `<w:p><w:pPr>${i + columns < b.options.length ? "<w:keepNext/>" : ""}${tabs ? `<w:tabs>${tabs}</w:tabs>` : ""}</w:pPr>${b.options
        .slice(i, i + columns)
        .map((_, k) =>
          inline([mark(i + k), { t: "text", s: " " }, ...own(i + k)!.inl.map(plain)], width),
        )
        .join("<w:r><w:tab/></w:r>")}</w:p>`;
    }
    return out;
  }
  const plain = (x: Inline): Inline => (x.t === "math" ? { ...x, display: false } : x);

  function write(l: Block[], width: number): string {
    return l
      .map((b, i) => {
        switch (b.k) {
          case "p":
            return para(b, width, l[i + 1]?.k === "choices");
          case "table":
            // two tables without a paragraph between them become one
            return table(b, width) + (isTable(l[i + 1]) ? SMALL : "");
          case "side":
            return beside(b.cells, b.widths, width) + (isTable(l[i + 1]) ? SMALL : "");
          case "choices":
            return choices(b, width);
          case "page":
            return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
        }
      })
      .join("");
  }
  const isTable = (b: Block | undefined) => b?.k === "table" || b?.k === "side";

  const body = write(blocks, TEXT_WIDTH);
  files["word/document.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}` +
      `${isTable(blocks.at(-1)) ? "<w:p/>" : ""}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>` +
      `<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  files["word/styles.xml"] = strToU8(STYLES);
  files["word/_rels/document.xml.rels"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG}/relationships">` +
      `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels.join("")}</Relationships>`,
  );
  files["_rels/.rels"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG}/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
      `<Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  files["docProps/core.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(o.title ?? "")}</dc:title></cp:coreProperties>`,
  );
  const types =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${PKG}/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
    `<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  return {
    file: zipSync({ "[Content_Types].xml": strToU8(types), ...files }, { level: 6 }),
    failed,
    ...count,
  };
}

export const emptyPara: Para = { k: "p", inl: [], align: "left", indent: 0 };
const PKG = "http://schemas.openxmlformats.org/package/2006";
const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const SMALL =
  '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="120" w:lineRule="exact"/></w:pPr></w:p>';
const heading = (id: string, name: string, size: number, level: number | null, center = false) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/>${center ? '<w:jc w:val="center"/>' : ""}${level === null ? "" : `<w:outlineLvl w:val="${level}"/>`}</w:pPr>` +
  `<w:rPr><w:b/><w:bCs/><w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/></w:rPr></w:style>`;
const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
  `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault>` +
  `<w:pPrDefault><w:pPr><w:spacing w:before="40" w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  heading("Title", "Title", 16, null, true) +
  heading("Heading1", "heading 1", 14, 0) +
  heading("Heading2", "heading 2", 13, 1) +
  heading("Heading3", "heading 3", 12, 2) +
  `</w:styles>`;
