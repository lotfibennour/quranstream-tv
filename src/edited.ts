/**
 * Designs the viewer edited on the device.
 *
 * A bundled design lives in the APK, which is read-only, so an edit cannot be
 * written back to it. Instead the edit is stored here as an OVERLAY keyed by
 * the same slug: `design.json` plus only those files the viewer replaced —
 * a background video picked from the phone's storage, an imported font, an
 * image shape. Anything not overlaid still resolves to the bundled folder.
 *
 * That is why this is a second store rather than a copy into `imported`:
 * copying would duplicate a 28MB video into IndexedDB the moment someone
 * nudged a text box, and the slug the session already holds would have to
 * change to point at the copy.
 *
 * Shares one database connection with `imported.ts` through `db.ts`. That is
 * not tidiness: two modules opening the same database at different versions
 * deadlock, because an upgrade cannot run while another connection is open.
 */

import { validateDesign, type Design } from './design/design';
import { dbRequest } from './db';

const STORE = 'edited';

export interface EditedDesign {
  /** The slug this overlays — a bundled one, or an imported one. */
  slug: string;
  design: Design;
  /** Only the files the viewer supplied. Bundled files are not copied in. */
  files: Record<string, Blob>;
  editedAt: number;
}

/** One request against this store. The connection is shared; see `db.ts`. */
function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return dbRequest(STORE, mode, run);
}

/**
 * The viewer's edit of a slug, if there is one.
 *
 * Validated on the way out rather than trusted: a stored design can predate a
 * change to the format, and a design that fails to render is worse here than
 * on import — this one is what the player opens with.
 */
export async function getEdited(slug: string): Promise<EditedDesign | undefined> {
  try {
    const rec = await tx<EditedDesign | undefined>('readonly', (s) => s.get(slug));
    if (!rec) return undefined;
    return { ...rec, design: validateDesign(rec.design) };
  } catch {
    // Storage disabled, or an unreadable edit: fall back to the original.
    return undefined;
  }
}

export async function listEditedSlugs(): Promise<string[]> {
  try {
    return await tx<string[]>('readonly', (s) => s.getAllKeys() as IDBRequest<string[]>);
  } catch {
    return [];
  }
}

export async function putEdited(
  slug: string,
  design: Design,
  files: Record<string, Blob>
): Promise<void> {
  await tx('readwrite', (s) =>
    s.put({ slug, design, files, editedAt: Date.now() } satisfies EditedDesign)
  );
}

/** Drops the overlay, so the slug renders as the APK ships it again. */
export async function clearEdited(slug: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(slug));
}
