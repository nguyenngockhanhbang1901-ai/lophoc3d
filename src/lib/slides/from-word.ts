// A Word lesson plan as slides: headings start activities and slides, long text runs on to more
// slides, pictures get room of their own, equations stay equations. Pure (text is measured by the
// function passed in, as in fit.ts).
import type { DocParagraph, DocxContent } from "@/lib/exam/docx-reader";
import { imageMime } from "@/lib/exam/docx-reader";
import type { Measure } from "./fit";
import { slotOf } from "./layouts";
import { newSlide } from "./model";
import {
  MAX_ACTIVITIES,
  MAX_SLIDES_PER_ACTIVITY,
  SLIDE_CONTENT_VERSION,
  randomId,
  type Activity,
  type IdFactory,
  type Slide,
  type SlideContent,
} from "./types";

/** Read from the back of the room; the layouts' own 24 is for a page of notes. */
const SIZE = 28;

/** Pictures are named like this until they are stored: "word:<path in the file>". */
export const WORD_MEDIA = "word:";

export interface WordLesson {
  title: string;
  content: SlideContent;
  /** pictures used, in order */
  pictures: string[];
  /** formulas or pictures the browser cannot show */
  lost: number;
}

/** Parts of a lesson plan: each opens an activity. */
const PART =
  /^(hoạt động\s*\d*\s*[:.–-]|khởi động|mở đầu|hình thành kiến thức|luyện tập|vận dụng|củng cố|dặn dò|hướng dẫn về nhà|[IVX]{1,5}\s*[.)]\s)/i;
/** Lines that name what follows. */
const NAMED =
  /^(\d+(\.\d+)*\s*[.)]\s|[a-z]\)\s|(ví dụ|bài tập|bài toán|định nghĩa|định lí|định lý|tính chất|hệ quả|chú ý|nhận xét|quy tắc|công thức|câu hỏi|câu|bài|dạng|hđ|mục tiêu|kết luận)(\s*\d+)?\s*([.:–-]|$))/i;

const plain = (p: DocParagraph) =>
  p
    .map((t) =>
      t.kind === "text" ? t.text : t.kind === "math" ? `$${t.tex.replace(/\$/g, "")}$` : "",
    )
    .join("")
    .replace(/[ \t]+/g, " ")
    .trim();

export function lessonFromWord(
  doc: DocxContent,
  fileName: string,
  measure: Measure,
  id: IdFactory = randomId,
): WordLesson {
  const pictures: string[] = [];
  let lost = 0;
  const activities: { title: string; slides: Slide[] }[] = [];
  let title = "";
  let heading = "";
  let lines: string[] = [];
  let shots: string[] = [];
  const body = slotOf("title-content", "content")!.box;
  const half = slotOf("text-media", "text")!.box;

  const activity = () => {
    if (!activities.length) activities.push({ title: "Nội dung", slides: [] });
    return activities[activities.length - 1]!;
  };
  const fits = (text: string, w: number, h: number) =>
    measure({ id: "do", type: "text", text, fontSize: SIZE, anim: "enter", x: 0, y: 0, w, h }) <= h;
  const make = (layout: string, name: string, text: string, picture?: string) => {
    const s = newSlide(layout, id);
    return {
      ...s,
      elements: s.elements.map((e) =>
        e.type === "title"
          ? { ...e, text: name }
          : e.type === "text"
            ? {
                ...e,
                text,
                ...(layout === "cover" ? {} : { fontSize: SIZE }),
                ...(text.includes("\n") ? { byParagraph: true } : {}),
              }
            : e.type === "image"
              ? { ...e, src: `${WORD_MEDIA}${picture ?? ""}` }
              : e,
      ),
    };
  };
  const push = (s: Slide) => {
    let a = activity();
    if (a.slides.length >= MAX_SLIDES_PER_ACTIVITY) {
      if (activities.length >= MAX_ACTIVITIES) return;
      activities.push({ title: `${a.title} (tiếp)`.slice(0, 150), slides: [] });
      a = activity();
    }
    a.slides.push(s);
  };
  /** what was gathered under one heading, on as many slides as it takes */
  const flush = () => {
    const rest = [...lines];
    const images = [...shots];
    lines = [];
    shots = [];
    if (!rest.length && !images.length && !heading) return;
    // the name of a part alone, before its first heading
    if (!rest.length && !images.length) {
      push(make("cover", heading, ""));
      heading = "";
      return;
    }
    let first = true;
    const name = () => {
      const n = heading ? (first ? heading : `${heading} (tiếp)`) : "";
      first = false;
      return n;
    };
    do {
      const picture = images.shift();
      const box = picture ? half : body;
      const part: string[] = [];
      while (rest.length && fits([...part, rest[0]!].join("\n"), box.w, box.h))
        part.push(rest.shift()!);
      // one paragraph taller than a slide goes on alone, its letters made smaller by the editor
      if (!part.length && rest.length) part.push(rest.shift()!);
      push(
        picture && !part.length
          ? make("media-caption", name(), "", picture)
          : make(picture ? "text-media" : "title-content", name(), part.join("\n"), picture),
      );
    } while (rest.length || images.length);
    heading = "";
  };

  doc.paragraphs.forEach((p, i) => {
    const look = doc.looks.get(i);
    const text = plain(p);
    lost += p.filter((t) => t.kind === "unsupported").length;
    const images = p.flatMap((t) => (t.kind === "image" && imageMime(t.path) ? [t.path] : []));
    const short = text.length > 0 && text.length <= 120 && !text.includes("\n");
    if (!title && short && (look?.heading === 1 || look?.bold || /^bài\s+\d+/i.test(text))) {
      title = text.replace(/\$/g, "");
    } else if (
      short &&
      (look?.heading === 1 || (PART.test(text) && (look?.bold || look?.heading)))
    ) {
      flush();
      if (activities.length < MAX_ACTIVITIES)
        activities.push({ title: text.replace(/\$/g, "").slice(0, 150), slides: [] });
      heading = text;
    } else if (short && (look?.heading || (NAMED.test(text) && look?.bold))) {
      flush();
      heading = text;
    } else if (text) lines.push(text);
    for (const path of images) {
      pictures.push(path);
      shots.push(path);
    }
  });
  flush();

  const name = title || fileName.replace(/\.docx$/i, "");
  const cover = make("cover", name, "");
  const list = activities.filter((a) => a.slides.length);
  if (!list.length) throw new Error("File Word này không có nội dung để làm slide");
  list[0]!.slides.unshift(cover);
  return {
    title: name.slice(0, 150),
    pictures,
    lost,
    content: {
      kind: "slides",
      version: SLIDE_CONTENT_VERSION,
      activities: list.map((a): Activity => ({ id: id(), title: a.title, slides: a.slides })),
    },
  };
}
