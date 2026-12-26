// Notices on students' phones. A phone that asked for them is kept in app-data
// "<owner>/push/<student>.json" (at most three a student); the sender's key pair is made once.
import { z } from "zod";
import { readKept, readMany, writeKept } from "@/lib/kept/kept.server";
import {
  encrypt,
  newVapidKeys,
  subscriptionSchema,
  vapidHeader,
  type Subscription,
  type VapidKeys,
} from "./webpush";

const CONTACT = "https://lophoc3d.lovable.app";
const KEYS = "vapid.json";
const MOST = 3;
const listSchema = z.array(subscriptionSchema);
const keysSchema = z.object({ publicKey: z.string(), privateJwk: z.record(z.string(), z.any()) });

let known: Promise<VapidKeys> | null = null;
/** The key pair, made on first use: a new one would silence every phone, so it is never replaced. */
export function vapidKeys(): Promise<VapidKeys> {
  known ??= (async () => {
    const kept = keysSchema.safeParse(await readKept(KEYS));
    if (kept.success) return kept.data as VapidKeys;
    await writeKept(KEYS, await newVapidKeys());
    // two first uses at once: both go by what is kept in the end
    return keysSchema.parse(await readKept(KEYS)) as VapidKeys;
  })().catch((e) => {
    known = null;
    throw e;
  });
  return known;
}

interface Student {
  id: string;
  owner_id: string;
}
const file = (owner: string, student: string) => `${owner}/push/${student}.json`;
const parse = (v: unknown): Subscription[] => {
  const r = listSchema.safeParse(v);
  return r.success ? r.data : [];
};

export async function addPhone(s: Student, phone: Subscription): Promise<void> {
  const had = parse(await readKept(file(s.owner_id, s.id)));
  await writeKept(
    file(s.owner_id, s.id),
    [phone, ...had.filter((x) => x.endpoint !== phone.endpoint)].slice(0, MOST),
  );
}
export async function dropPhone(s: Student, endpoint: string): Promise<void> {
  const had = parse(await readKept(file(s.owner_id, s.id)));
  const left = had.filter((x) => x.endpoint !== endpoint);
  if (left.length !== had.length) await writeKept(file(s.owner_id, s.id), left);
}

export interface PushMessage {
  title: string;
  body: string;
  /** a newer notice with the same tag takes the place of the older one */
  tag: string;
  /** what opens on a tap: a tab of the student page */
  tab?: "assigned" | "info" | "homework" | "history" | "notices" | "home";
}

async function send(
  phone: Subscription,
  text: string,
  keys: VapidKeys,
): Promise<"ok" | "gone" | "failed"> {
  try {
    const res = await fetch(phone.endpoint, {
      method: "POST",
      headers: {
        Authorization: await vapidHeader(phone.endpoint, keys, CONTACT),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "86400",
        Urgency: "high",
      },
      body: (await encrypt(text, phone)) as BodyInit,
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status === 404 || res.status === 410) return "gone";
    return res.ok ? "ok" : "failed";
  } catch {
    return "failed";
  }
}

/** To every phone of these students; how many students have one, and how many were reached. */
export async function notify(
  owner: string,
  studentIds: readonly string[],
  message: PushMessage,
): Promise<{ withPhone: number; reached: number }> {
  const phones = await readMany(`${owner}/push`, [...new Set(studentIds)]);
  const jobs = [...phones].flatMap(([student, v]) => parse(v).map((phone) => ({ student, phone })));
  if (!jobs.length) return { withPhone: 0, reached: 0 };
  const keys = await vapidKeys();
  const text = JSON.stringify({ ...message, body: message.body.slice(0, 300) });
  const { inParallel } = await import("@/lib/offline/offline");
  const done = await inParallel(jobs, 20, async (j) => ({
    ...j,
    how: await send(j.phone, text, keys),
  }));
  // phones that turned notices off are forgotten
  await inParallel(
    done.filter((d) => d.how === "gone"),
    5,
    (d) => dropPhone({ id: d.student, owner_id: owner }, d.phone.endpoint).catch(() => undefined),
  );
  return {
    withPhone: new Set(jobs.map((j) => j.student)).size,
    reached: new Set(done.filter((d) => d.how === "ok").map((d) => d.student)).size,
  };
}

/** Beside something already done (giving an exam…): never fails it, never holds it up long. */
export async function notifyQuietly(
  owner: string,
  studentIds: readonly string[],
  message: PushMessage,
): Promise<void> {
  await Promise.race([
    notify(owner, studentIds, message).catch(() => undefined),
    new Promise((r) => setTimeout(r, 6_000)),
  ]);
}

/** Students of the class not locked out; `only`: these. */
export async function classIds(classId: string, only: readonly string[] | null = null) {
  const { examDb } = await import("@/lib/exam/db.server");
  const { data } = await examDb()
    .from("exam_students")
    .select("id")
    .eq("class_id", classId)
    .eq("locked", false);
  return ((data ?? []) as { id: string }[])
    .map((s) => s.id)
    .filter((id) => !only || only.includes(id));
}
