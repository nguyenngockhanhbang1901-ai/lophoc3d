// Keeps the student page and its files on the device so an exam survives a reload without a
// network. It only ever answers for /hoc-sinh (network first) and for the files that page uses;
// every other request goes straight to the network as if this file did not exist.
const CACHE = "lam-bai-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((n) => n.startsWith("lam-bai-") && n !== CACHE).map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const isFile = (url) =>
  (url.origin === self.location.origin && url.pathname.startsWith("/assets/")) ||
  url.hostname === "fonts.googleapis.com" ||
  url.hostname === "fonts.gstatic.com";

self.addEventListener("message", (e) => {
  if (!e.data || e.data.type !== "keep") return;
  e.waitUntil(keep(e.data.page, e.data.files || []));
});

async function keep(page, files) {
  const cache = await caches.open(CACHE);
  const wanted = [...new Set(files)].filter((f) => isFile(new URL(f)));
  const res = await fetch(page, { cache: "no-store" });
  if (res.ok) await cache.put(page, res);
  await Promise.all(
    wanted
      .map(async (f) => {
        if (await cache.match(f)) return;
        const url = new URL(f);
        const r = await fetch(f, url.origin === self.location.origin ? {} : { mode: "no-cors" });
        if (r.ok || r.type === "opaque") await cache.put(f, r);
      })
      .map((p) => p.catch(() => undefined)),
  );
  // files of older versions of the site are dropped
  const now = new Set([new URL(page, self.location.origin).href, ...wanted]);
  for (const req of await cache.keys()) if (!now.has(req.url)) await cache.delete(req);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (req.mode === "navigate") {
    if (url.origin !== self.location.origin || url.pathname !== "/hoc-sinh") return;
    e.respondWith(pageFirst(req));
  } else if (isFile(url)) {
    e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req)));
  }
});

async function pageFirst(req) {
  const kept = await caches.match("/hoc-sinh");
  if (!kept) return fetch(req);
  try {
    return await Promise.race([
      fetch(req),
      new Promise((_, no) => setTimeout(() => no(new Error("slow")), 5000)),
    ]);
  } catch {
    return kept;
  }
}

// Notices sent by the teacher's site (new exam, homework, marks…).
self.addEventListener("push", (e) => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch {
    /* shown without its text */
  }
  e.waitUntil(
    self.registration.showNotification(m.title || "Lớp Học Số", {
      body: m.body || "Em có thông báo mới.",
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      tag: m.tag || "lop-hoc-so",
      renotify: true,
      data: { tab: m.tab || "notices" },
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const tab = encodeURIComponent((e.notification.data && e.notification.data.tab) || "notices");
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      // an open student page only comes to the front: an exam may be under way in it
      const open = list.find((c) => new URL(c.url).pathname === "/hoc-sinh");
      return open ? open.focus() : self.clients.openWindow("/hoc-sinh?xem=" + tab);
    }),
  );
});
