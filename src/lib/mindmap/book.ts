// The maps the site brings: every lesson of Toán 10, 11, 12 (Kết nối tri thức), written as
// outlines in book/toan1x.txt ("# chapter", "## lesson", "- " branches). They are fetched only when
// a grade is opened. A teacher's changes never touch them: the changed copy is the teacher's own.
import { parseOutline, type MapNode } from "./map";

export const GRADES = [10, 11, 12] as const;
export type Grade = (typeof GRADES)[number];
export interface BookLesson {
  /** never changes: the teacher's changed copy is found by it */
  id: string;
  number: number;
  title: string;
  root: MapNode;
}
export interface BookChapter {
  id: string;
  number: number;
  /** "Chương I. Mệnh đề và tập hợp" */
  title: string;
  lessons: BookLesson[];
}
export interface Book {
  grade: Grade;
  chapters: BookChapter[];
}

export function readBook(grade: Grade, text: string): Book {
  const chapters: BookChapter[] = [];
  let body: string[] = [];
  const close = () => {
    const l = chapters.at(-1)?.lessons.at(-1);
    if (l) {
      let n = 0;
      l.root.children = parseOutline(body.join("\n"), () => `g${++n}`);
    }
    body = [];
  };
  for (const line of text.split("\n")) {
    const lesson = /^## (\d+)\. (.+)$/.exec(line);
    const chapter = /^# ([IVX]+)\. (.+)$/.exec(line);
    if (chapter) {
      close();
      const number = chapters.length + 1;
      chapters.push({
        id: `${grade}-c${number}`,
        number,
        title: `Chương ${chapter[1]}. ${chapter[2]!.trim()}`,
        lessons: [],
      });
    } else if (lesson) {
      close();
      const number = Number(lesson[1]);
      const title = `Bài ${number}. ${lesson[2]!.trim()}`;
      chapters.at(-1)!.lessons.push({
        id: `${grade}-b${number}`,
        number,
        title,
        root: { id: "goc", text: title, children: [] },
      });
    } else body.push(line);
  }
  close();
  return { grade, chapters };
}

const texts: Record<Grade, () => Promise<{ default: string }>> = {
  10: () => import("./book/toan10.txt?raw"),
  11: () => import("./book/toan11.txt?raw"),
  12: () => import("./book/toan12.txt?raw"),
};
const read = new Map<Grade, Promise<Book>>();
export function loadBook(grade: Grade): Promise<Book> {
  let b = read.get(grade);
  if (!b) {
    b = texts[grade]().then((m) => readBook(grade, m.default));
    b.catch(() => read.delete(grade));
    read.set(grade, b);
  }
  return b;
}

/** Ids of a lesson inside a bigger map must not meet those of another lesson. */
function under(root: MapNode, mark: string): MapNode {
  return { ...root, id: `${mark}.${root.id}`, children: root.children.map((c) => under(c, mark)) };
}
/** One chapter on one map: its lessons with their main branches, the rest folded. */
export function chapterRoot(title: string, lessons: { id: string; root: MapNode }[]): MapNode {
  return {
    id: "goc",
    text: title,
    children: lessons.map((l) => {
      const r = under(l.root, l.id);
      const { folded: _f, ...open } = r;
      return {
        ...open,
        children: r.children.map((b) => (b.children.length ? { ...b, folded: true } : b)),
      };
    }),
  };
}
/** The whole grade: chapters and the names of their lessons; each lesson opens further. */
export function gradeRoot(
  grade: Grade,
  chapters: { id: string; title: string; lessons: { id: string; root: MapNode }[] }[],
): MapNode {
  return {
    id: "goc",
    text: `Toán ${grade}\nKết nối tri thức`,
    children: chapters.map((c) => ({
      id: c.id,
      text: c.title,
      children: chapterRoot("", c.lessons).children.map((l) =>
        l.children.length ? { ...l, folded: true } : l,
      ),
    })),
  };
}
