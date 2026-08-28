/**
 * The app's IndexedDB connection, opened once for every store.
 *
 * There are two stores — `designs` (imported .qsd archives) and `edited` (the
 * viewer's changes to a design) — and they MUST share one open. An
 * `indexedDB.open` at a higher version cannot upgrade while another connection
 * to the same database is still open, and a browser connection stays open
 * until the page unloads. Two modules each doing their own open at different
 * versions is therefore not two connections, it is a deadlock: the setup
 * screen lists imported designs at version 1, and the designer then waits
 * forever for a version 2 that can never run.
 *
 * So the version and the schema live here, in one place, and the promise is
 * memoised — every caller gets the same connection.
 */

const DB = 'quranstream-tv';

/**
 * Version 2, adding `edited` beside `designs`.
 *
 * Both stores are created unconditionally rather than per-version: a device
 * that never opened version 1 upgrades straight from nothing to here, and the
 * `contains` guards make that harmless.
 */
const VERSION = 2;

export const STORES = ['designs', 'edited'] as const;
export type Store = (typeof STORES)[number];

let opening: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (opening) return opening;

  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      for (const name of STORES) {
        if (!req.result.objectStoreNames.contains(name)) {
          req.result.createObjectStore(name, { keyPath: 'slug' });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    /*
     * Another tab holds an older version open. Rejected rather than left
     * hanging: a caller that gets an error falls back to "no stored designs",
     * which is wrong but usable, whereas a promise that never settles leaves
     * a screen on its loading state forever.
     */
    req.onblocked = () => reject(new Error('Another window has the design store open.'));
  });

  // Not cached on failure, so a later call can retry rather than inheriting
  // a permanently rejected promise.
  opening.catch(() => {
    opening = null;
  });

  return opening;
}

/** One request against one store, as a promise. */
export function dbRequest<T>(
  store: Store,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = run(db.transaction(store, mode).objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}
