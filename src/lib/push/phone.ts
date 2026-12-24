// The student's phone side of notices: what this browser can do, turning them on and off.
import { fromB64, toB64, type Subscription } from "./webpush";

export type PhoneState =
  /** ready to be asked */
  | "off"
  | "on"
  /** refused in the browser's own settings */
  | "blocked"
  /** iPhone: only from the home screen */
  | "install"
  | "none";

const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installed = () =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;

async function current(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function phoneState(): Promise<PhoneState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return isApple() && !installed() ? "install" : "none";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  return (await current().catch(() => null)) ? "on" : "off";
}

/** Must run inside the tap: iPhones refuse the question otherwise. */
export async function turnOn(getKey: () => Promise<string>): Promise<Subscription | null> {
  if ((await Notification.requestPermission()) !== "granted") return null;
  await navigator.serviceWorker.register("/lam-bai-sw.js");
  const reg = await navigator.serviceWorker.ready;
  const key = await getKey();
  let sub = await reg.pushManager.getSubscription();
  const used = sub?.options.applicationServerKey;
  if (sub && used && toB64(used) !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: fromB64(key) as BufferSource,
  });
  return phoneOf(sub);
}
function phoneOf(sub: PushSubscription): Subscription {
  return {
    endpoint: sub.endpoint,
    p256dh: toB64(sub.getKey("p256dh")!),
    auth: toB64(sub.getKey("auth")!),
  };
}
/** This phone as already signed up, or null. */
export async function thisPhone(): Promise<Subscription | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const sub = await current().catch(() => null);
  return sub ? phoneOf(sub) : null;
}
export async function turnOff(): Promise<void> {
  await (await current())?.unsubscribe();
}
