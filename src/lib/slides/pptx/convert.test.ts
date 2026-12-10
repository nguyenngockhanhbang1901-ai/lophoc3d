import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { customPath, importPptx, plainMathLetters } from "./convert";

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const rels = (items: [string, string, string][]) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items
    .map(
      ([id, type, target]) =>
        `<Relationship Id="${id}" Type="http://x/${type}" Target="${target}"/>`,
    )
    .join("")}</Relationships>`;
const xfrm = (x: number, y: number, w: number, h: number) =>
  `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function pptx(slideBody: string, timing = ""): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "ppt/presentation.xml": strToU8(
      `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    ),
    "ppt/_rels/presentation.xml.rels": strToU8(
      rels([
        ["rId1", "slideMaster", "slideMasters/slideMaster1.xml"],
        ["rId2", "slide", "slides/slide1.xml"],
      ]),
    ),
    "ppt/slideMasters/slideMaster1.xml": strToU8(
      `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></p:bgPr></p:bg><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="t"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>${xfrm(609600, 304800, 10972800, 1143000)}</p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:p/></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1"/><p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="4400" b="1"><a:solidFill><a:srgbClr val="1F3864"/></a:solidFill></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle/><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`,
    ),
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": strToU8(
      rels([["rId1", "theme", "../theme/theme1.xml"]]),
    ),
    "ppt/theme/theme1.xml": strToU8(
      `<a:theme ${NS}><a:themeElements><a:clrScheme name="x"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="DBEAFE"/></a:accent1></a:clrScheme><a:fontScheme name="f"><a:majorFont><a:latin typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`,
    ),
    "ppt/slideLayouts/slideLayout1.xml": strToU8(
      `<p:sldLayout ${NS}><p:cSld><p:spTree/></p:cSld></p:sldLayout>`,
    ),
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": strToU8(
      rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]]),
    ),
    "ppt/slides/slide1.xml": strToU8(
      `<p:sld ${NS} xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><p:cSld><p:spTree>${slideBody}</p:spTree></p:cSld>${timing}</p:sld>`,
    ),
    "ppt/slides/_rels/slide1.xml.rels": strToU8(
      rels([
        ["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"],
        ["rId2", "image", "../media/image1.png"],
      ]),
    ),
    "ppt/media/image1.png": PNG,
  };
  return zipSync(files);
}

const title = `<p:sp><p:nvSpPr><p:cNvPr id="10" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="vi"/><a:t>Hai mặt phẳng song song</a:t></a:r></a:p></p:txBody></p:sp>`;
const text = `<p:sp><p:nvSpPr><p:cNvPr id="11" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(1219200, 2057400, 6096000, 2286000)}<a:prstGeom prst="rect"/></p:spPr><p:txBody><a:bodyPr/><a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="2400" b="1"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:rPr><a:t>Định nghĩa</a:t></a:r><a:r><a:rPr sz="2400"/><a:t> và </a:t></a:r><a14:m><m:oMathPara><m:oMath><m:r><m:t>𝑎∥𝑏</m:t></m:r></m:oMath></m:oMathPara></a14:m></a:p><a:p><a:r><a:rPr sz="2400"/><a:t>Dòng hai</a:t></a:r></a:p></p:txBody></p:sp>`;
const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="20" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="6096000" y="3429000"/><a:ext cx="3048000" cy="1714500"/><a:chOff x="0" y="0"/><a:chExt cx="1000" cy="1000"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="21" name="S"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(0, 0, 500, 500)}<a:prstGeom prst="wedgeEllipseCallout"/><a:solidFill><a:srgbClr val="FFCC00"/></a:solidFill></p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:t>Giải</a:t></a:r></a:p></p:txBody></p:sp><p:pic><p:nvPicPr><p:cNvPr id="22" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:srcRect l="10000"/></p:blipFill><p:spPr>${xfrm(500, 500, 500, 500)}</p:spPr></p:pic></p:grpSp>`;
const line = `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="30" name="L"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(0, 6000000, 6096000, 0)}<a:prstGeom prst="straightConnector1"/><a:ln w="25400"><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill><a:prstDash val="dash"/><a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>`;
const free = `<p:sp><p:nvSpPr><p:cNvPr id="40" name="F"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(0, 0, 100, 100)}<a:custGeom><a:pathLst><a:path w="10" h="10"><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="10" y="0"/></a:lnTo><a:lnTo><a:pt x="10" y="10"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill></p:spPr></p:sp>`;
const effect = (id: number, spid: string, node: string, cls = "entr", para = "") =>
  `<p:par><p:cTn id="${id}" presetID="10" presetClass="${cls}" nodeType="${node}"><p:childTnLst><p:set><p:cBhvr><p:cTn id="${id + 100}"/><p:tgtEl><p:spTgt spid="${spid}">${para}</p:spTgt></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>`;
const timing = `<p:timing><p:tnLst><p:par><p:cTn id="1"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>${[
  effect(3, "11", "clickEffect", "entr", '<p:txEl><p:pRg st="0" end="0"/></p:txEl>'),
  effect(4, "11", "clickEffect", "entr", '<p:txEl><p:pRg st="1" end="1"/></p:txEl>'),
  effect(5, "20", "clickEffect"),
  effect(6, "30", "afterEffect"),
  effect(7, "40", "clickEffect", "emph"),
].join("")}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;

describe("PowerPoint import", () => {
  const r = importPptx(pptx(title + text + group + line + free, timing), "b13_bai.pptx");
  const slide = r.content.activities[0]!.slides[0]!;
  const byText = (t: string) => slide.elements.find((e) => e.text.includes(t))!;

  it("takes the title from its placeholder with the master's look", () => {
    const t = byText("Hai mặt phẳng");
    expect(t.type).toBe("title");
    expect(t).toMatchObject({ x: 5, y: 4.44, w: 90 });
    expect(t.rich![0]).toMatchObject({ align: "center" });
    expect(t.rich![0]!.runs[0]).toMatchObject({ b: true, color: "#1f3864", size: 58.67 });
    expect(r.title).toBe("Hai mặt phẳng song song");
    expect(slide.bg).toEqual({ color: "#dbeafe" });
  });
  it("keeps each run's format, bullets and formulas", () => {
    const t = byText("Định nghĩa");
    expect(t.rich![0]!.bullet).toEqual({ char: "•" });
    expect(t.rich![0]!.runs[0]).toMatchObject({
      t: "Định nghĩa",
      b: true,
      color: "#ff0000",
      size: 32,
    });
    expect(t.text).toContain("$a\\ss b$");
    // text without a font of its own takes the theme's; a formula inside a line stays line-sized
    expect(t.rich![0]!.runs[0]!.font).toBe("Calibri");
    expect(r.report.formulas).toBe(1);
  });
  it("takes groups apart, keeps pictures for upload, lines and free shapes", () => {
    const callout = byText("Giải");
    expect(callout).toMatchObject({
      type: "shape",
      shape: "ovalCallout",
      fill: "#ffcc00",
      x: 50,
      y: 50,
      w: 12.5,
      h: 12.5,
    });
    const pic = slide.elements.find((e) => e.type === "image")!;
    expect(pic).toMatchObject({
      src: "pptx:ppt/media/image1.png",
      crop: { l: 10, t: 0, r: 0, b: 0 },
    });
    expect(r.media.map((m) => m.path)).toEqual(["ppt/media/image1.png"]);
    const ln = slide.elements.find((e) => e.type === "line")!;
    expect(ln).toMatchObject({
      stroke: "#0000ff",
      dash: "dash",
      headEnd: "triangle",
      strokeW: 2.67,
    });
    const f = slide.elements.find((e) => e.shape === "path")!;
    expect(f.d).toBe("M0 0 L1000 0 L1000 1000 Z");
  });
  it("turns PowerPoint's effects into the web's order", () => {
    const by = new Map(slide.elements.map((e) => [e.id, e]));
    const listed = slide.order.map((id) => by.get(id)!);
    const anim = (t: string) => listed.find((e) => e.text.includes(t) || e.type === t)!;
    expect(anim("Hai mặt phẳng").anim).toBe("immediate");
    expect(anim("Định nghĩa")).toMatchObject({ anim: "enter", byParagraph: true });
    expect(anim("Giải").anim).toBe("enter");
    expect(anim("image").anim).toBe("with");
    expect(anim("line").anim).toBe("with");
    expect(slide.elements.find((e) => e.shape === "path")!.anim).toBe("immediate");
    expect(r.report.dropped["Hiệu ứng nhấn mạnh"]).toBe(1);
    const order = slide.order.indexOf(anim("Định nghĩa").id);
    expect(slide.order.indexOf(anim("Giải").id)).toBeGreaterThan(order);
  });
  it("refuses what is not a .pptx and reads math letters", () => {
    expect(() => importPptx(new Uint8Array([1, 2, 3]))).toThrow(/pptx/);
    expect(plainMathLetters("𝐴𝐵 𝑥")).toBe("AB x");
    expect(
      customPath(
        new DOMParser().parseFromString("<c><pathLst/></c>", "application/xml").documentElement,
      ),
    ).toBeUndefined();
  });
});
