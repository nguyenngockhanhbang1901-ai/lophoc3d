import katex from "katex";
import { expect, it } from "vitest";
import { katexReady } from "@/lib/katex-text";
import { GRADES, chapterRoot, gradeRoot, loadBook } from "./book";
import { countNodes, newDoc, parseMapDoc, parseOutline, toOutline, walk } from "./map";

it.each(GRADES)("Toán %i: every lesson in order, every formula can be set", async (grade) => {
  const book = await loadBook(grade);
  const lessons = book.chapters.flatMap((c) => c.lessons);
  const count = { 10: 27, 11: 33, 12: 19 }[grade];
  expect(lessons.map((l) => l.number)).toEqual(Array.from({ length: count }, (_, i) => i + 1));
  expect(book.chapters).toHaveLength(grade === 12 ? 6 : 9);
  for (const l of lessons) {
    expect(l.root.children.length, l.title).toBeGreaterThanOrEqual(3);
    expect(parseMapDoc(newDoc(l.root)), l.title).not.toBeNull();
    const nodes = walk(l.root);
    expect(new Set(nodes.map((n) => n.node.id)).size).toBe(nodes.length);
    for (const { node } of nodes) {
      const parts = node.text.split("$");
      expect(parts.length % 2, node.text).toBe(1);
      parts.forEach((tex, i) => {
        if (i % 2)
          expect(
            () =>
              katex.renderToString(katexReady(tex), {
                throwOnError: true,
                strict: (code: string) => (code === "unicodeTextInMathMode" ? "error" : "ignore"),
                macros: { "\\ss": "\\mathrel{/\\mkern-5mu/}" },
              }),
            node.text,
          ).not.toThrow();
        // TeX left outside of $…$
        else expect(part(tex), node.text).toBe(false);
      });
    }
    expect(toOutline({ ...l.root, children: parseOutline(toOutline(l.root)) })).toBe(
      toOutline(l.root),
    );
  }
  const all = gradeRoot(
    grade,
    book.chapters.map((c) => ({ id: c.id, title: c.title, lessons: c.lessons })),
  );
  const ids = walk(all).map((n) => n.node.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(parseMapDoc(newDoc(all))).not.toBeNull();
  const chapter = chapterRoot(book.chapters[0]!.title, book.chapters[0]!.lessons);
  expect(chapter.children[0]!.children[0]!.folded).toBe(true);
  expect(countNodes(all)).toBeLessThan(1500);
});
const part = (t: string) => /\\[a-z]|[_^]/i.test(t);
