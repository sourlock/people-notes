// Saves everything on the phone using IndexedDB (the browser's built-in storage).
// The whole data set is small (under ~100 people), so it is stored as one record.

import { emptyState } from "./data.js";

const DB_NAME = "people-notes";
const STORE = "kv";
const KEY = "state";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise;
function db() {
  dbPromise ??= openDb();
  return dbPromise;
}

export async function loadState() {
  const d = await db();
  const value = await new Promise((resolve, reject) => {
    const req = d.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return value ? { ...emptyState(), ...value } : emptyState();
}

export async function saveState(state) {
  const d = await db();
  await new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(structuredClone(state), KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Ask the browser not to clear our data when the phone runs low on space. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    /* Not supported everywhere; the backup reminder covers this case. */
  }
}
