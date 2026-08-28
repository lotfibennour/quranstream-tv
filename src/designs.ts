import { listImported } from './imported';
import { validateDesign, type Design } from './design/design';

/**
 * The designs bundled into the APK.
 *
 * `prepare-assets.mjs` copies each design folder from data/designs into
 * public/designs and writes the manifest. So there is no zip to open here and
 * no server to ask: a design is a folder, and its files are fetched from it
 * directly.
 */

export interface DesignEntry {
  slug: string;
  name: string;
}

/** Resolves one of a design's own files — font, background video, image. */
export function assetUrlFor(slug: string): (file: string) => string {
  return (file) => `designs/${slug}/${encodeURIComponent(file)}`;
}

export async function fetchDesignList(): Promise<DesignEntry[]> {
  const res = await fetch('designs/designs.json');
  if (!res.ok) throw new Error('the design manifest is missing from the bundle');
  return res.json();
}

export async function fetchDesign(slug: string): Promise<Design> {
  const res = await fetch(`designs/${slug}/design.json`);
  if (!res.ok) throw new Error(`design "${slug}" is missing from the bundle`);
  return validateDesign(await res.json());
}

/**
 * Every design the viewer can choose: bundled, then imported.
 *
 * The two kinds differ only in where their files come from, so they are
 * flattened into one list here and the pickers never branch. `Play` resolves
 * the files by slug when it comes to render.
 */
export async function allDesigns(): Promise<DesignEntry[]> {
  const [bundled, imported] = await Promise.all([
    fetchDesignList().catch(() => [] as DesignEntry[]),
    listImported(),
  ]);
  return [...bundled, ...imported.map((d) => ({ slug: d.slug, name: d.name }))];
}
