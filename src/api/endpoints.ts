import { apiGet, apiGetCached } from './client';
import type {
  AudioFile,
  Chapter,
  Recitation,
  TranslationResource,
  Verse,
  VerseTranslation,
} from './types';

/*
 * These read the frozen snapshot in public/data rather than calling Quran
 * Foundation; see client.ts. The signatures and return shapes are unchanged
 * from when they were live API calls, so callers do not care which it is.
 */

/** All 114 surahs. Static for the session. */
export async function fetchChapters(): Promise<Chapter[]> {
  return apiGetCached<Chapter[]>('/chapters.json');
}

/**
 * Every reciter in the snapshot.
 *
 * `translated_name` is the Arabic form (مشاري راشد العفاسي), which is what the
 * display chrome shows — the Latin `reciter_name` would render in a Latin face
 * and defeat the calligraphy.
 *
 * Not all of them expose word-level segments; pickers filter this through
 * `withWordTiming()` in ./reciters rather than offering the list directly.
 */
export async function fetchRecitations(): Promise<Recitation[]> {
  return apiGetCached<Recitation[]>('/recitations.json');
}

/** The full translation catalog, across every language in the snapshot. */
export async function fetchTranslationResources(): Promise<TranslationResource[]> {
  return apiGetCached<TranslationResource[]>('/translation-resources.json');
}

/**
 * Chapter audio with word-level timing.
 *
 * `timestamps[].segments` is what makes per-word highlighting possible; it is
 * absent for the reciters named above, and the player falls back to verse-level
 * timing when it is.
 */
export async function fetchChapterAudio(
  reciterId: number,
  chapterId: number,
  signal?: AbortSignal
): Promise<AudioFile> {
  return apiGet<AudioFile>(`/segments/${reciterId}/${chapterId}.json`, { signal });
}

/**
 * Verses for a chapter, with per-word text and any requested translations.
 *
 * The snapshot stores each translation separately from the Arabic text — one
 * file per translation per chapter — because storing them merged would mean a
 * copy of the whole Quran for each of the 145 translations. So they are
 * fetched alongside and merged back into the `translations` array that callers
 * already expect.
 *
 * A translation that fails to load is dropped rather than failing the verse
 * fetch: four of them are incomplete upstream, and a missing gloss must not
 * take the recitation down with it.
 */
export async function fetchVerses(
  chapterId: number,
  translationIds: number[],
  signal?: AbortSignal
): Promise<Verse[]> {
  /*
   * The words carry `text_qpc_hafs`, not `text_uthmani`.
   *
   * Per the Quran Foundation font-rendering guide, text_qpc_hafs is the field
   * matched to the UthmanicHafs font we ship. It also avoids U+06DF entirely
   * and encodes marks the font actually implements — text_uthmani leans on
   * codepoints that render as placeholder ornaments. It additionally omits the
   * stray spaces text_uthmani puts before waqf marks.
   */
  const [verses, ...translations] = await Promise.all([
    apiGet<Verse[]>(`/verses/${chapterId}.json`, { signal }),
    ...translationIds.map((id) =>
      apiGet<{ resource_id?: number; text: string }[]>(
        `/translations/${id}/${chapterId}.json`,
        { signal }
      )
        .then((rows) => ({ id, rows }))
        .catch(() => null)
    ),
  ]);

  const usable = translations.filter((t) => t !== null);
  if (!usable.length) return verses;

  /*
   * Matched by position: each translation file holds one row per verse in the
   * same order as the chapter. Guarded by length, since four translations are
   * short upstream and a positional merge on those would attach the wrong
   * gloss to every verse after the gap.
   */
  return verses.map((verse, i) => {
    const merged: VerseTranslation[] = [];
    for (const t of usable) {
      if (t.rows.length !== verses.length) continue;
      merged.push({ resource_id: t.id, text: t.rows[i].text });
    }
    return merged.length ? { ...verse, translations: merged } : verse;
  });
}
