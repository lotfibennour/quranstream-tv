/**
 * Designs the viewer imported, kept in IndexedDB.
 *
 * Not localStorage: a design carries its background video, and this one is
 * 28MB against a 5-10MB quota. IndexedDB stores Blobs and has no practical
 * ceiling, which is the only reason it is worth the extra machinery here.
 *
 * Each design's files are stored as Blobs and handed to the player as object
 * URLs, so the rest of the app treats an imported design exactly like a
 * bundled one — both are just a `Design` plus a function that resolves a
 * filename to a URL.
 */

import { validateDesign, type Design } from './design/design';
import { readQsd } from './qsd';
import { dbRequest } from './db';

const STORE = 'designs';

export interface ImportedDesign {
  /** The slug the session stores. Prefixed so it cannot collide with a bundled one. */
  slug: string;
  name: string;
  importedAt: number;
  /** Every file from the archive, by name. */
  files: Record<string, Blob>;
}

/** One request against this store. The connection is shared; see `db.ts`. */
function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return dbRequest(STORE, mode, run);
}

/** Marks a slug as imported rather than bundled, for `assetUrlFor`. */
export const IMPORTED_PREFIX = 'imported:';

export function isImported(slug: string): boolean {
  return slug.startsWith(IMPORTED_PREFIX);
}

export async function listImported(): Promise<ImportedDesign[]> {
  try {
    const all = await tx<ImportedDesign[]>('readonly', (s) => s.getAll());
    return all.sort((a, b) => a.importedAt - b.importedAt);
  } catch {
    // A TV with storage disabled simply has no imported designs.
    return [];
  }
}

export async function getImported(slug: string): Promise<ImportedDesign | undefined> {
  return tx<ImportedDesign | undefined>('readonly', (s) => s.get(slug));
}

export async function deleteImported(slug: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(slug));
}

/**
 * Reads a .qsd and stores it.
 *
 * Validated before it is written, so a file that would fail to render is
 * rejected at import — when the viewer can still pick another one — rather
 * than halfway into a recitation.
 */
export async function importQsd(file: File): Promise<ImportedDesign> {
  const entries = readQsd(await file.arrayBuffer());

  const raw = entries.get('design.json');
  if (!raw) throw new Error('That file has no design in it.');
  const design: Design = validateDesign(JSON.parse(new TextDecoder().decode(raw)));

  // Every file the design refers to must actually be in the archive, or it
  // would render with a missing background or a fallback font.
  const needed = [design.background.file, ...Object.values(design.fonts).map((f) => f.file)];
  for (const shape of design.shapes) {
    if (shape.kind === 'image' && shape.file) needed.push(shape.file);
  }
  for (const name of needed) {
    if (name && !entries.has(name)) throw new Error(`That design is missing ${name}.`);
  }

  const files: Record<string, Blob> = {};
  for (const [name, data] of entries) {
    // Sliced into its own buffer: a subarray keeps the whole archive alive.
    files[name] = new Blob([data.slice()]);
  }

  const record: ImportedDesign = {
    slug: `${IMPORTED_PREFIX}${file.name.replace(/\.qsd$/i, '')}-${Date.now().toString(36)}`,
    name: design.name || file.name.replace(/\.qsd$/i, ''),
    importedAt: Date.now(),
    files,
  };

  await tx('readwrite', (s) => s.put(record));
  return record;
}

/**
 * Object URLs for one imported design's files.
 *
 * Returned with a `release` so the caller can revoke them; object URLs live
 * until revoked or the page unloads, and a TV left on for days would leak a
 * video's worth of memory per design switch.
 */
export function objectUrls(d: ImportedDesign): {
  assetUrl: (file: string) => string;
  release: () => void;
} {
  const urls = new Map<string, string>();
  for (const [name, blob] of Object.entries(d.files)) {
    urls.set(name, URL.createObjectURL(blob));
  }
  return {
    assetUrl: (file) => urls.get(file) ?? '',
    release: () => {
      for (const u of urls.values()) URL.revokeObjectURL(u);
      urls.clear();
    },
  };
}

/** The stored design.json, parsed. */
export async function importedDesign(d: ImportedDesign): Promise<Design> {
  const raw = d.files['design.json'];
  if (!raw) throw new Error('That imported design is incomplete.');
  return validateDesign(JSON.parse(await raw.text()));
}
