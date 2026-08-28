import { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultDesign,
  reorder,
  type BackgroundMotion,
  type Design,
  type DesignImageShape,
  type DesignElement,
  type DesignShape,
  type ElementId,
  type StackEntry,
} from './design/design';
import { assetUrlFor, fetchDesign } from './designs';
import { clearEdited, getEdited, putEdited } from './edited';

/**
 * Editing state for the design the player is set to use.
 *
 * Deliberately NOT the desktop app's `useDesign`, which is a view onto a Node
 * server: there is no server on a phone, so the design is loaded from the APK
 * and the edit is stored as an overlay in IndexedDB (see `edited.ts`).
 *
 * The overlay is what makes this work against a read-only bundle. A file the
 * viewer supplies — a video from their storage, a font, an image — is kept as
 * a Blob here; everything else still resolves to the design's bundled folder.
 * `assetUrl` below hides that split, so the stage and the player both just ask
 * for a filename.
 */

interface Props {
  /** The slug the session is set to, i.e. what the player will open. */
  slug: string;
}

/** Debounce, so dragging an element is one write rather than one per frame. */
const SAVE_DEBOUNCE_MS = 600;

export interface Editor {
  design: Design | null;
  /** Resolves a design file to a URL — overlaid Blob first, then the bundle. */
  assetUrl: (file: string) => string;
  /** The viewer-supplied files, so an export can carry them. */
  files: Record<string, Blob>;
  saving: boolean;
  error: string | null;
  setElement: (id: ElementId, el: DesignElement) => void;
  patchElement: (id: ElementId, patch: Partial<DesignElement>) => void;
  setShape: (id: string, shape: DesignShape) => void;
  patchShape: (id: string, patch: Partial<Omit<DesignImageShape, 'kind' | 'id'>>) => void;
  restack: (entry: StackEntry, dir: -1 | 1) => void;
  /**
   * Replace the whole design, for an edit that touches many elements at once.
   *
   * Takes an updater rather than a value so a caller cannot act on a stale
   * copy — applying a preset reads every element and writes every element,
   * which is exactly where a stale read would silently drop a concurrent edit.
   */
  replace: (update: (d: Design | null) => Design | null) => void;
  setDim: (dim: number) => void;
  /** How a still wallpaper is animated. Ignored for a video background. */
  setMotion: (motion: BackgroundMotion) => void;
  setMotionStrength: (strength: number) => void;
  setName: (name: string) => void;
  /** Store a file the viewer picked and point the design at it. */
  addAsset: (kind: 'background' | 'font' | 'shape', file: File) => Promise<void>;
  removeAsset: (kind: 'background' | 'font' | 'shape', name?: string) => void;
  /** Back to the bundled design: the overlay is dropped entirely. */
  revert: () => Promise<void>;
}

/**
 * A stored name for a picked file, unique within the design.
 *
 * The viewer's own filename is kept (so an exported .qsd is legible) but
 * stripped to a flat, safe name: the archive is flat, and `writeQsd` refuses
 * a path separator rather than writing something the reader would drop.
 */
function assetName(kind: string, file: File, taken: (n: string) => boolean): string {
  const clean = file.name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  const base = clean || `${kind}.bin`;
  let name = `${kind}-${base}`;
  let n = 1;
  while (taken(name)) name = `${kind}-${++n}-${base}`;
  return name;
}

export function useEditor({ slug }: Props): Editor {
  const [design, setDesign] = useState<Design | null>(null);
  const [files, setFiles] = useState<Record<string, Blob>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /*
   * The current file set, readable outside a state updater.
   *
   * `addAsset` has to know which names are taken before it can name the file
   * it is adding, and it cannot ask by nesting one updater inside another —
   * see the comment there.
   */
  const filesRef = useRef<Record<string, Blob>>({});
  filesRef.current = files;

  /*
   * Object URLs for the overlaid Blobs, minted IN THE SAME UPDATE that stores
   * the Blob — never in an effect that runs afterwards.
   *
   * That ordering is the whole point. `addAsset` sets the files and the design
   * together, so React renders once with the design already naming the new
   * file. If the URL for it were minted by a later effect, that render would
   * find nothing here and fall through to the bundled folder — asking for
   * `designs/<slug>/background-my.mp4`, which does not exist. The 404 that
   * follows is what left the picked video as a grey placeholder: desktop
   * Chromium retries when the src changes a moment later, the Android WebView
   * does not.
   *
   * Held in a ref rather than state because it is not rendered from directly;
   * `files` changing is what re-renders, and this is read during that render.
   */
  /*
   * These URLs also require `blob:` on `media-src`, `img-src` and `font-src`
   * in the CSP (androidtv/src-tauri/tauri.conf.json). Without it the Android
   * WebView refuses to load them — a picked background video fails with
   * "Media load rejected by URL safety check" and shows as a grey panel, while
   * a picked font silently falls back to a system face. Desktop Chromium is
   * more permissive, so this failure appears only on the device.
   */
  const blobUrls = useRef<Record<string, string>>({});

  const rememberUrl = useCallback((name: string, blob: Blob): void => {
    const prev = blobUrls.current[name];
    if (prev) URL.revokeObjectURL(prev);
    blobUrls.current[name] = URL.createObjectURL(blob);
  }, []);

  /**
   * Drop every minted URL.
   *
   * Object URLs live until revoked or the page unloads, so without this a
   * phone left in the designer leaks a video's worth of memory per design
   * switch.
   */
  const releaseUrls = useCallback((): void => {
    for (const u of Object.values(blobUrls.current)) URL.revokeObjectURL(u);
    blobUrls.current = {};
  }, []);

  // On unmount only. Switching designs releases through `releaseUrls` at the
  // point the new set is loaded, which is where the old one stops being live.
  useEffect(() => releaseUrls, [releaseUrls]);

  const assetUrl = useCallback(
    (file: string) => blobUrls.current[file] ?? assetUrlFor(slug)(file),
    [slug]
  );

  /*
   * What is believed to be stored, so merely opening the designer — or the
   * load below arriving as a state change — is not written straight back.
   */
  const lastSaved = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    lastSaved.current = null;
    setDesign(null);

    (async () => {
      const edit = await getEdited(slug);
      if (cancelled) return;
      if (edit) {
        lastSaved.current = JSON.stringify(edit.design);
        // Minted before the design that names them is rendered, so the first
        // paint already resolves every overlaid file.
        releaseUrls();
        for (const [name, blob] of Object.entries(edit.files)) rememberUrl(name, blob);
        setFiles(edit.files);
        setDesign(edit.design);
        return;
      }
      /*
       * No overlay yet: the bundled design is the starting point. A slug that
       * cannot be read still opens — on the built-in default — because a
       * designer that refuses to load leaves no way to fix the design that
       * broke it.
       */
      const base = await fetchDesign(slug).catch(() => defaultDesign());
      if (cancelled) return;
      lastSaved.current = JSON.stringify(base);
      releaseUrls();
      setFiles({});
      setDesign(base);
    })();

    return () => {
      cancelled = true;
    };
  }, [slug, releaseUrls, rememberUrl]);

  // Persist edits, debounced.
  useEffect(() => {
    if (!design) return;
    const payload = JSON.stringify(design);
    if (lastSaved.current === payload) return;

    const timer = setTimeout(() => {
      setSaving(true);
      putEdited(slug, design, files)
        .then(() => {
          lastSaved.current = payload;
          setError(null);
        })
        // Left unsaved so the next edit retries. A full store is the likely
        // cause, and it must not take the screen down with it.
        .catch((e: Error) => setError(e.message))
        .finally(() => setSaving(false));
    }, SAVE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [design, files, slug]);

  const setElement = useCallback((id: ElementId, el: DesignElement) => {
    setDesign((d) => (d ? { ...d, elements: { ...d.elements, [id]: el } } : d));
  }, []);

  const patchElement = useCallback((id: ElementId, patch: Partial<DesignElement>) => {
    setDesign((d) =>
      d ? { ...d, elements: { ...d.elements, [id]: { ...d.elements[id], ...patch } } } : d
    );
  }, []);

  const setShape = useCallback((id: string, shape: DesignShape) => {
    setDesign((d) => (d ? { ...d, shapes: d.shapes.map((s) => (s.id === id ? shape : s)) } : d));
  }, []);

  /*
   * `Omit<..., 'kind' | 'id'>`, so a patch cannot rewrite what a shape IS or
   * what it is called — only where it sits and how it looks.
   */
  const patchShape = useCallback<Editor['patchShape']>((id, patch) => {
    setDesign((d) =>
      d
        ? {
            ...d,
            shapes: d.shapes.map((s) => (s.id === id ? ({ ...s, ...patch } as DesignShape) : s)),
          }
        : d
    );
  }, []);

  const restack = useCallback((entry: StackEntry, dir: -1 | 1) => {
    setDesign((d) => (d ? reorder(d, entry, dir) : d));
  }, []);

  const replace = useCallback((update: (d: Design | null) => Design | null) => {
    setDesign(update);
  }, []);

  const setDim = useCallback((dim: number) => {
    setDesign((d) => (d ? { ...d, background: { ...d.background, dim } } : d));
  }, []);

  const setMotion = useCallback((motion: BackgroundMotion) => {
    setDesign((d) => (d ? { ...d, background: { ...d.background, motion } } : d));
  }, []);

  const setMotionStrength = useCallback((motionStrength: number) => {
    setDesign((d) => (d ? { ...d, background: { ...d.background, motionStrength } } : d));
  }, []);

  const setName = useCallback((name: string) => {
    setDesign((d) => (d ? { ...d, name } : d));
  }, []);

  /**
   * Take a file the viewer picked and point the design at it.
   *
   * The bytes go into the overlay rather than anywhere on disk: Android gives
   * the app a content URI that is not readable after the picker closes, so a
   * design referring to it would render once and be a blank gap on the next
   * launch. Copying it in is what makes the choice survive a restart — and
   * what lets an export carry it.
   */
  const addAsset = useCallback(
    async (kind: 'background' | 'font' | 'shape', file: File) => {
      setError(null);
      try {
        const blob = new Blob([await file.arrayBuffer()], { type: file.type });
        /*
         * The name is settled against the CURRENT file set rather than inside
         * a `setFiles` updater. Calling `setDesign` from within another
         * updater is a side effect in a reducer, which React is free to run
         * twice — and did, adding a picked image to the design twice over.
         */
        const name = assetName(kind, file, (n) => n in filesRef.current);

        // Before the state updates below, so the render that first names this
        // file can already resolve it. See `blobUrls`.
        rememberUrl(name, blob);
        setFiles((prev) => ({ ...prev, [name]: blob }));
        setDesign((d) => {
          if (!d) return d;
          if (kind === 'background') return { ...d, background: { ...d.background, file: name } };
          if (kind === 'font') {
            /*
             * The family is the filename without its extension. A font's
             * internal name would be truer, but reading it needs a parser for
             * four container formats; the element only has to name the same
             * string this does, and both sides read it from here.
             */
            const family = file.name.replace(/\.[^.]+$/, '') || name;
            return { ...d, fonts: { ...d.fonts, [family]: { file: name } } };
          }
          let id = 'image';
          let n = 1;
          while (d.shapes.some((s) => s.id === id)) id = `image-${++n}`;
          const w = 400;
          return {
            ...d,
            shapes: [
              ...d.shapes,
              {
                kind: 'image',
                id,
                file: name,
                x: Math.round((d.canvas.w - w) / 2),
                y: Math.round((d.canvas.h - w) / 2),
                w,
                h: w,
                visible: true,
                opacity: 1,
                z: 0,
                rotation: 0,
              },
            ],
          };
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'That file could not be read.');
      }
    },
    [rememberUrl]
  );

  /**
   * Drop an asset from the design.
   *
   * The Blob is left in the overlay rather than deleted: a shape removed by
   * mistake is otherwise a re-pick from the phone's storage, and the bytes are
   * dropped anyway the next time the overlay is written without a reference to
   * them. `revert` is what actually clears storage.
   */
  const removeAsset = useCallback((kind: 'background' | 'font' | 'shape', name?: string) => {
    setDesign((d) => {
      if (!d) return d;
      if (kind === 'background') return { ...d, background: { ...d.background, file: null } };
      if (kind === 'font') {
        if (!name) return d;
        const fonts = { ...d.fonts };
        delete fonts[name];
        /*
         * Any element still naming the dropped face falls back to the design's
         * own default rather than keeping a family nothing can resolve, which
         * would render as the browser's serif with no indication why.
         */
        const fallback = defaultDesign().elements.translation.fontFamily;
        const elements = { ...d.elements };
        for (const id of Object.keys(elements) as ElementId[]) {
          if (elements[id].fontFamily === name) {
            elements[id] = { ...elements[id], fontFamily: fallback };
          }
        }
        return { ...d, fonts, elements };
      }
      return { ...d, shapes: d.shapes.filter((s) => s.id !== name) };
    });
  }, []);

  const revert = useCallback(async () => {
    await clearEdited(slug);
    const base = await fetchDesign(slug).catch(() => defaultDesign());
    lastSaved.current = JSON.stringify(base);
    // The overlay's files are gone, so their URLs are too.
    releaseUrls();
    setFiles({});
    setDesign(base);
  }, [slug, releaseUrls]);

  return {
    design,
    assetUrl,
    files,
    saving,
    error,
    setElement,
    patchElement,
    setShape,
    patchShape,
    restack,
    replace,
    setDim,
    setMotion,
    setMotionStrength,
    setName,
    addAsset,
    removeAsset,
    revert,
  };
}
