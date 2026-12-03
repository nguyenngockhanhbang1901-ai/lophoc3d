// The signed-in student's own marks from the teacher's gradebooks of their class: read only.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { StudentBook } from "./student-view";

const token = z.string().regex(/^[0-9a-f]{64}$/);

export const myGrades = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token }))
  .handler(async ({ data }): Promise<{ books: StudentBook[] }> => {
    const { sessionStudent } = await import("@/lib/exam/db.server");
    const { student } = await sessionStudent(data.token);
    const { studentGrades } = await import("./student-view.server");
    return { books: await studentGrades(student) };
  });
