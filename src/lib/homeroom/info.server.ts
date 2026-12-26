// Collected information in app-data: the form "<owner>/hr-info/<class>/form.json", each student's
// answer "<owner>/hr-info/<class>/<student>.json" and the large portrait in ".../photos/".
import { examDb } from "@/lib/exam/db.server";
import { namesKept, readKept, writeKept } from "@/lib/kept/kept.server";
import {
  answerSchema,
  canWrite,
  cleanValues,
  formSchema,
  missing,
  noteOf,
  stateOf,
  type InfoAnswer,
  type InfoForm,
} from "./info";
import { vnToday } from "./periods";

interface Student {
  id: string;
  class_id: string;
  owner_id: string;
}
const folder = (owner: string, classId: string) => `${owner}/hr-info/${classId}`;
const mine = (s: Student) => `${folder(s.owner_id, s.class_id)}/${s.id}.json`;
const large = (s: Student) => `${folder(s.owner_id, s.class_id)}/photos/${s.id}.json`;

export async function readForm(owner: string, classId: string): Promise<InfoForm | null> {
  const v = await readKept(`${folder(owner, classId)}/form.json`);
  if (v === null) return null;
  const r = formSchema.safeParse(v);
  if (!r.success) throw new Error("Phiếu thông tin bị lỗi, chưa đọc được");
  return r.data;
}
export const saveForm = (owner: string, classId: string, form: InfoForm) =>
  writeKept(`${folder(owner, classId)}/form.json`, form);

async function readAnswer(s: Student): Promise<InfoAnswer | null> {
  const v = await readKept(mine(s));
  return v === null ? null : answerSchema.parse(v);
}
/** Every answer of the class. One that cannot be read is an error, not "chưa nhập". */
export async function readAnswers(owner: string, classId: string, ids: readonly string[]) {
  const there = new Set(await namesKept(folder(owner, classId)));
  const { inParallel } = await import("@/lib/offline/offline");
  const list = await inParallel(
    ids.filter((id) => there.has(`${id}.json`)),
    12,
    async (id) => {
      const s = { id, class_id: classId, owner_id: owner };
      const a = await readAnswer(s).catch(() => readAnswer(s));
      return [id, a] as const;
    },
  );
  return new Map(list.filter((x): x is readonly [string, InfoAnswer] => !!x[1]));
}

export async function writeAnswer(
  s: Student,
  form: InfoForm,
  data: { values: Record<string, string>; photo?: { small: string; large: string } | undefined },
  byTeacher: boolean,
): Promise<InfoAnswer> {
  const { values, wrong } = cleanValues(form, data.values);
  if (wrong.length) throw new Error(wrong.join(". "));
  const had = await readAnswer(s);
  if (data.photo) await writeKept(large(s), { photo: data.photo.large });
  // what was typed for a question since taken off the form is kept
  const asked = new Set(form.fields.map((x) => x.id));
  const old = Object.entries(had?.values ?? {}).filter(([k]) => !asked.has(k));
  const next: InfoAnswer = {
    values: { ...Object.fromEntries(old), ...values },
    photo: data.photo?.small ?? had?.photo ?? null,
    at: new Date().toISOString(),
    byTeacher,
  };
  await writeKept(mine(s), next);
  return next;
}

export async function myInfo(s: Student) {
  const form = await readForm(s.owner_id, s.class_id);
  if (!form) return null;
  const answer = await readAnswer(s);
  return { form, answer, open: canWrite(form, vnToday()), missing: missing(form, answer) };
}
export async function saveMyInfo(
  s: Student,
  data: { values: Record<string, string>; photo?: { small: string; large: string } | undefined },
) {
  const form = await readForm(s.owner_id, s.class_id);
  if (!form) throw new Error("Thầy cô đã đóng phiếu thông tin này");
  if (!canWrite(form, vnToday()))
    throw new Error("Đã hết hạn nhập thông tin. Em hãy báo thầy cô nếu cần sửa.");
  const answer = await writeAnswer(s, form, data, false);
  return { answer, missing: missing(form, answer) };
}

export async function largePhoto(owner: string, classId: string, id: string) {
  const v = (await readKept(large({ id, class_id: classId, owner_id: owner }))) as {
    photo?: string;
  } | null;
  return v?.photo ?? null;
}

/** For the overview: who is not finished, without the pictures. */
export async function infoLeft(owner: string, classId: string, ids: readonly string[]) {
  const form = await readForm(owner, classId);
  if (!form) return null;
  const answers = await readAnswers(owner, classId, ids);
  return ids
    .map((id) => {
      const a = answers.get(id) ?? null;
      return { id, state: stateOf(form, a), note: noteOf(form, a) };
    })
    .filter((x) => x.state !== "done");
}

/**
 * Copies answers into the empty places of the students' profiles; what the teacher wrote stays.
 * Returns how many profiles got something.
 */
export async function intoProfiles(owner: string, classId: string, ids: readonly string[]) {
  const answers = await readAnswers(owner, classId, ids);
  if (!answers.size) return 0;
  const db = examDb();
  const who = [...answers.keys()];
  const [profiles, guardians] = await Promise.all([
    db
      .from("hr_student_profiles")
      .select("student_id,gender,ethnicity,permanent_address,current_address,photo")
      .in("student_id", who),
    db.from("hr_guardians").select("student_id").in("student_id", who),
  ]);
  if (profiles.error || guardians.error) throw new Error("Không đọc được hồ sơ học sinh");
  const had = new Map(
    ((profiles.data ?? []) as Record<string, string | null>[]).map((r) => [r["student_id"]!, r]),
  );
  const guarded = new Set(
    ((guardians.data ?? []) as { student_id: string }[]).map((g) => g.student_id),
  );
  let changed = 0;
  for (const [id, a] of answers) {
    const v = a.values;
    const old = had.get(id);
    const fill: Record<string, string> = {};
    const put = (column: string, value: string | null | undefined, max: number) => {
      if (value?.trim() && !old?.[column]) fill[column] = value.trim().slice(0, max);
    };
    put("gender", { Nam: "nam", Nữ: "nu" }[v["gender"] ?? ""], 3);
    put("ethnicity", v["ethnicity"], 30);
    put("permanent_address", v["permanent"], 200);
    put("current_address", v["current"], 200);
    put("photo", a.photo, 60_000);
    let did = false;
    if (Object.keys(fill).length) {
      const { error } = await db.from("hr_student_profiles").upsert({
        student_id: id,
        owner_id: owner,
        ...fill,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error("Không ghi được hồ sơ học sinh");
      did = true;
    }
    if (!guarded.has(id)) {
      const people = [
        ["father", "Bố", "father_phone"],
        ["mother", "Mẹ", "mother_phone"],
        ["guardian", "Người giám hộ", "guardian_phone"],
      ].flatMap(([k, relation, phone]) =>
        v[k!]?.trim()
          ? [{ full_name: v[k!]!.slice(0, 100), relation, phone: v[phone!]?.slice(0, 20) ?? "" }]
          : [],
      );
      if (people.length) {
        const first = Math.max(
          0,
          people.findIndex((p) => p.phone),
        );
        const { error } = await db.from("hr_guardians").insert(
          people.map((p, i) => ({
            ...p,
            student_id: id,
            owner_id: owner,
            zalo: "",
            is_primary: i === first,
            position: i,
          })),
        );
        if (error) throw new Error("Không ghi được người giám hộ");
        did = true;
      }
    }
    if (did) changed++;
  }
  return changed;
}
