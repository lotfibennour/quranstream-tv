/**
 * What is recited before a surah.
 *
 * The Istiaadha ("I seek refuge with Allah from the accursed Satan") is said
 * on beginning to recite, and the Basmalah ("In the name of Allah...") at the
 * start of each surah. Two conventions decide when each applies, and both are
 * encoded here rather than at the call site so there is one place to read them:
 *
 *   - AL-FATIHAH (1) takes no separate Basmalah. Its Basmalah IS its first
 *     verse, so the recitation itself supplies it and playing one first would
 *     say it twice.
 *   - AT-TAWBAH (9) is the sole surah that does not begin with a Basmalah, so
 *     it takes the Istiaadha alone.
 *
 * The Istiaadha also belongs to the SITTING rather than to the surah: it is
 * said once on starting to recite, so continuing into the next surah needs
 * only the Basmalah. A TV left running would otherwise repeat it 114 times.
 */

/** Files bundled into the APK; see `prepare-assets.mjs`. */
const ISTIAADHA = 'audio/istiaadha.mp3';
const BASMALAH = 'audio/basmalah.mp3';

/** Al-Fatihah opens with the Basmalah as its own first verse. */
const AL_FATIHAH = 1;
/** At-Tawbah is the one surah recited without a Basmalah. */
const AT_TAWBAH = 9;

/**
 * The clips to play before `chapterId`, in order.
 *
 * `fresh` distinguishes starting a sitting from continuing one: true when the
 * viewer pressed Start, false when the app advanced on its own.
 */
export function preludeFor(chapterId: number, fresh: boolean): string[] {
  const clips: string[] = [];
  if (fresh) clips.push(ISTIAADHA);
  if (chapterId !== AL_FATIHAH && chapterId !== AT_TAWBAH) clips.push(BASMALAH);
  return clips;
}
