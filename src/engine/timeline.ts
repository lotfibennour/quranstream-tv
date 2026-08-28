import type { AudioFile, Segment, VerseTimestamp } from '../api/types.js';

/**
 * Flattened, time-sorted index of every word in a chapter's recitation.
 *
 * Building this once up front turns "which word is playing?" into a binary
 * search over a flat array, which stays cheap even for Al-Baqarah (~6k words)
 * at 60 lookups per second.
 */

/**
 * One sung segment of audio, pointing at the word being recited.
 *
 * Not one-per-word: when a reciter repeats a phrase, several TimedWords share
 * a `wordIndex` at different times. Identify a playback position by its index
 * into `Timeline.words`, never by `wordIndex` alone.
 */
export interface TimedWord {
  verseKey: string;
  /** Word's position within its verse's spoken words, normalized to 0-based. */
  wordIndex: number;
  startMs: number;
  endMs: number;
}

export interface Timeline {
  words: TimedWord[];
  verses: VerseTimestamp[];
  /** Start time of each verse, sorted — parallel to `verses`. */
  verseStarts: number[];
  audioUrl: string;
  /** True when at least one verse carried usable segment data. */
  hasWordTiming: boolean;
}

/**
 * Segment indices are normalized to 0-based here so the rest of the app never
 * has to care about the API's base.
 *
 * `indexBase` defaults to 1, which scripts/spike-segments.mjs verified against
 * the live API: segment index 1 is the verse's first spoken word.
 *
 * Two data realities this must survive, both measured by the spikes:
 *
 * 1. Malformed triplets. Some segments carry undefined timings (e.g. 1:3 for
 *    Al-Afasy). They are dropped rather than rendered as a wrong highlight.
 *
 * 2. Repeated phrases. Reciters commonly repeat a passage, so the SAME word
 *    index legitimately appears in several segments at different times —
 *    ~22% of verses for Al-Afasy, ~16% for Al-Husary. Segments are therefore
 *    the unit of playback, and a word index is merely what a segment points
 *    at. Never assume segment count equals word count, nor that indices are
 *    unique or ascending within a verse.
 */
export function buildTimeline(audio: AudioFile, indexBase: 0 | 1 = 1): Timeline {
  const stamps = audio.timestamps ?? [];
  const words: TimedWord[] = [];

  for (const t of stamps) {
    for (const seg of t.segments ?? []) {
      const [rawIndex, startMs, endMs] = (seg ?? []) as Segment;
      // Guard against malformed triplets rather than rendering a wrong word.
      if (
        !Number.isFinite(rawIndex) ||
        !Number.isFinite(startMs) ||
        !Number.isFinite(endMs) ||
        endMs <= startMs
      ) {
        continue;
      }
      words.push({
        verseKey: t.verse_key,
        wordIndex: rawIndex - indexBase,
        startMs,
        endMs,
      });
    }
  }

  words.sort((a, b) => a.startMs - b.startMs);

  const verses = [...stamps].sort((a, b) => a.timestamp_from - b.timestamp_from);

  return {
    words,
    verses,
    verseStarts: verses.map((v) => v.timestamp_from),
    audioUrl: audio.audio_url,
    hasWordTiming: words.length > 0,
  };
}

/**
 * Rightmost entry whose start is <= t. Returns -1 when t precedes everything.
 * Standard upper-bound binary search.
 */
function findFloor(starts: number[], t: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * Locate the word playing at `timeMs`.
 *
 * `hint` is the previously returned index. Because playback is overwhelmingly
 * forward and monotonic, checking the hint and its immediate successor first
 * resolves almost every frame in O(1); the binary search is the fallback for
 * seeks and jumps.
 *
 * Returns -1 during gaps between words (pauses, basmala, silence).
 */
export function findWordAt(
  timeline: Timeline,
  timeMs: number,
  hint = -1
): number {
  const { words } = timeline;
  if (!words.length) return -1;

  const covers = (i: number) =>
    i >= 0 && i < words.length && timeMs >= words[i].startMs && timeMs < words[i].endMs;

  if (covers(hint)) return hint;
  if (covers(hint + 1)) return hint + 1;

  // Fall back to search, then confirm the candidate actually spans `timeMs`.
  let idx = -1;
  let lo = 0;
  let hi = words.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].startMs <= timeMs) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return covers(idx) ? idx : -1;
}

/** Index into `timeline.verses` for the verse playing at `timeMs`. */
export function findVerseAt(timeline: Timeline, timeMs: number): number {
  return findFloor(timeline.verseStarts, timeMs);
}
