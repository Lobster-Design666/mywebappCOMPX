"use client";

/**
 * Keeps the original clip on this device so a report can replay it.
 *
 * Videos are far too big for localStorage, so they go in IndexedDB, keyed by
 * analysis id. They never leave the device and aren't part of backups. Only
 * the most recent few are kept; everything here is best effort, and a report
 * without its video simply falls back to the stills.
 */

const DB_NAME = "compx-videos";
const STORE = "clips";
/** Phone clips can be hundreds of MB each, so keep only the latest few. */
const MAX_VIDEOS = 5;

interface StoredClip {
  id: string;
  blob: Blob;
  savedAt: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Save a clip for a report, then drop the oldest beyond the limit. Never throws. */
export async function saveVideo(id: string, blob: Blob): Promise<boolean> {
  try {
    await run("readwrite", (store) => store.put({ id, blob, savedAt: Date.now() } satisfies StoredClip));
    const all = (await run<StoredClip[]>("readonly", (store) => store.getAll())) ?? [];
    const stale = all.sort((a, b) => b.savedAt - a.savedAt).slice(MAX_VIDEOS);
    if (stale.length) await run("readwrite", (store) => stale.forEach((c) => store.delete(c.id)));
    return true;
  } catch {
    return false; // out of space, private mode, etc.
  }
}

export async function loadVideo(id: string): Promise<Blob | null> {
  try {
    const clip = await run<StoredClip | undefined>("readonly", (store) => store.get(id));
    return clip?.blob ?? null;
  } catch {
    return null;
  }
}

export async function deleteVideo(id: string): Promise<void> {
  try {
    await run("readwrite", (store) => store.delete(id));
  } catch {
    /* nothing to clean up */
  }
}

export async function clearVideos(): Promise<void> {
  try {
    await run("readwrite", (store) => store.clear());
  } catch {
    /* nothing to clean up */
  }
}
