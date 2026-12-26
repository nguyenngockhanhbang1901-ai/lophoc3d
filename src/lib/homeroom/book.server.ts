// Homeroom books in app-data: "<owner>/hr-books/<id>.json"; "mau" is the teacher's template.
import { dropKept, namesKept, readKept, writeKept } from "@/lib/kept/kept.server";
import { bookSchema, firstTemplate, TEMPLATE_ID, type HomeBook } from "./book";

const folder = (owner: string) => `${owner}/hr-books`;
const file = (owner: string, id: string) => `${folder(owner)}/${id}.json`;

export async function readBook(owner: string, id: string): Promise<HomeBook | null> {
  const v = await readKept(file(owner, id));
  if (v === null) return id === TEMPLATE_ID ? firstTemplate() : null;
  const r = bookSchema.safeParse(v);
  if (!r.success) throw new Error("Sổ này bị lỗi, chưa đọc được");
  return r.data;
}
export interface BookHead {
  id: string;
  name: string;
  className: string;
  schoolYear: string;
  classId: string | null;
  updatedAt: string;
}
export async function listBooks(owner: string): Promise<BookHead[]> {
  const ids = (await namesKept(folder(owner)))
    .filter((n) => n.endsWith(".json") && n !== `${TEMPLATE_ID}.json`)
    .map((n) => n.slice(0, -5));
  const { inParallel } = await import("@/lib/offline/offline");
  const all = await inParallel(ids, 8, (id) => readBook(owner, id));
  return all
    .filter((b): b is HomeBook => !!b)
    .map(({ id, name, className, schoolYear, classId, updatedAt }) => ({
      id,
      name,
      className,
      schoolYear,
      classId,
      updatedAt,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
/** `book.rev` is the version the page started from; another one in between is not written over. */
export async function saveBook(
  owner: string,
  book: HomeBook,
  force: boolean,
): Promise<{ rev: number; updatedAt: string } | { conflict: true }> {
  let had = await readBook(owner, book.id);
  // the storage may answer with an older copy for a moment
  for (let i = 0; i < 4 && (had?.rev ?? 0) < book.rev; i++) {
    await new Promise((r) => setTimeout(r, 200 * (i + 1)));
    had = await readBook(owner, book.id);
  }
  if (!force && had && had.rev > book.rev) return { conflict: true };
  const rev = Math.max(had?.rev ?? 0, book.rev) + 1;
  const updatedAt = new Date().toISOString();
  await writeKept(file(owner, book.id), { ...book, rev, updatedAt });
  return { rev, updatedAt };
}
export const dropBook = (owner: string, id: string) => dropKept([file(owner, id)]);
