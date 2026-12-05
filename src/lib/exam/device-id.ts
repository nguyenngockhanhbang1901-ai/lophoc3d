// The browser's device id for device login control: a random UUID created on first use and
// kept in IndexedDB, mirrored in localStorage so either copy can restore the other.
// It identifies this browser profile, not the hardware: another browser, a private window or
// clearing site data gives a new id (see docs/thi-online/kiem-soat-thiet-bi.md, giới hạn).
const DB_NAME = "lophoc3d-device";
const STORE = "kv";
const KEY = "device-id";
const LS_KEY = "lophoc3d-device-id";
const VALID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGet(db: IDBDatabase): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(typeof req.result === "string" ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbPut(db: IDBDatabase, value: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function lsGet(): string | null {
  try {
    return window.localStorage.getItem(LS_KEY);
  } catch {
    return null;
  }
}

function lsPut(value: string) {
  try {
    window.localStorage.setItem(LS_KEY, value);
  } catch {
    // private mode: IndexedDB copy only
  }
}

function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

let pending: Promise<string> | null = null;

/** This browser's device id (created and stored on first call). */
export function getDeviceId(): Promise<string> {
  if (!pending) {
    pending = (async () => {
      const db = await openDb();
      const fromIdb = db ? await idbGet(db) : null;
      const fromLs = lsGet();
      const id =
        (fromIdb && VALID.test(fromIdb) && fromIdb) ||
        (fromLs && VALID.test(fromLs) && fromLs) ||
        newId();
      if (db && fromIdb !== id) await idbPut(db, id);
      if (fromLs !== id) lsPut(id);
      db?.close();
      // ask the browser not to clear our storage under pressure (best effort)
      void navigator.storage?.persist?.().catch(() => false);
      return id;
    })();
    pending.catch(() => (pending = null));
  }
  return pending;
}
