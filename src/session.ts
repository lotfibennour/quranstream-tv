import { useCallback, useState } from 'react';
import { DEFAULT_RECITER_ID } from './api/reciters';

/**
 * What the viewer chose, persisted so the app reopens where it was.
 *
 * Deliberately not the desktop app's `Settings`: that carries auto-advance, a
 * list of translation ids and a flag tracking whether the catalog has been
 * consulted, none of which exist here. A TV session is four values.
 */

export interface Session {
  reciterId: number;
  chapterId: number;
  /** One of TRANSLATIONS, or null for Arabic only. */
  translationId: number | null;
  /**
   * The ayah to begin at, 1-based.
   *
   * 1 for the whole surah, which is what it resets to whenever the surah
   * changes — a verse number means nothing across two different surahs, and
   * carrying it over would silently start Al-Baqarah at verse 200 because
   * that is where the last one was left.
   */
  startAyah: number;
  designSlug: string;
}

/**
 * The bundled translations, one per language.
 *
 * Mirrors TRANSLATIONS in scripts/prepare-assets.mjs — the ids there decide
 * what is in the APK, the labels here decide what the pills say. Both lists
 * must name the same ids; `--check` fails the build if a listed id was never
 * copied.
 */
export const TRANSLATIONS = [
  { id: 20, label: 'English' },
  { id: 31, label: 'Français' },
  { id: 83, label: 'Español' },
];

const KEY = 'quranstream-tv-session';

/**
 * The design a viewer sees before choosing one.
 *
 * Named rather than left to whichever design the manifest happens to list
 * first — that is filesystem order, so adding a design could silently change
 * what the app opens with. Falls back to the first available if this one is
 * not in the build.
 */
export const DEFAULT_DESIGN_SLUG = 'masjid-al-haram';

const DEFAULTS: Session = {
  reciterId: DEFAULT_RECITER_ID,
  chapterId: 1,
  translationId: 20,
  startAyah: 1,
  designSlug: DEFAULT_DESIGN_SLUG,
};

/** Validated rather than trusted: stored state can predate a change here. */
function load(): Session {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const p = JSON.parse(raw) as Partial<Session>;
    return {
      reciterId: typeof p.reciterId === 'number' ? p.reciterId : DEFAULTS.reciterId,
      chapterId:
        typeof p.chapterId === 'number' && p.chapterId >= 1 && p.chapterId <= 114
          ? p.chapterId
          : DEFAULTS.chapterId,
      translationId:
        p.translationId === null || TRANSLATIONS.some((t) => t.id === p.translationId)
          ? (p.translationId ?? null)
          : DEFAULTS.translationId,
      designSlug: typeof p.designSlug === 'string' ? p.designSlug : DEFAULTS.designSlug,
      // Validated rather than trusted: a stored number can predate a change of
      // surah, and one past the end would seek nowhere.
      startAyah:
        typeof p.startAyah === 'number' && p.startAyah >= 1 ? Math.floor(p.startAyah) : 1,
    };
  } catch {
    return DEFAULTS;
  }
}

export function useSession() {
  const [session, setSession] = useState<Session>(load);

  const change = useCallback((patch: Partial<Session>) => {
    setSession((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* A full or disabled store must not stop playback. */
      }
      return next;
    });
  }, []);

  return { session, change };
}
