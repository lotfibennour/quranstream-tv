import type { Verse } from '../api/types.js';
import type { Timeline } from './timeline.js';

/**
 * Packs the surah into fixed-width display lines.
 *
 * The font size never changes. Instead the line is the unit of display: words
 * flow in one continuous stream and a line is closed as soon as the next word
 * would overflow the fixed width. Consequences, both intended:
 *
 *   - Short verses combine, so a 1-word verse never sits alone on a line.
 *   - Long verses split across several lines, each shown in turn.
 *
 * Because a line can span verses, verse boundaries are tracked per word rather
 * than per line.
 */

export interface LineWord {
  verseKey: string;
  verseNumber: number;
  /** 0-based index among the verse's spoken words — matches audio segments. */
  spokenIndex: number;
  text: string;
  /** True for the ayah-number glyph, which is punctuation and never recited. */
  isEnd: boolean;
  /**
   * Waqf (pause) mark trailing this word, e.g. ۖ ۚ ۗ — rendered as separate
   * punctuation so it is not glued into the word's own span.
   */
  waqf?: string;
}

/**
 * Quranic pause marks. The API appends these to `text_uthmani` after a space
 * (471 occurrences in Al-Baqarah alone), but they are notation rather than part
 * of the word: they must not be highlighted, and gluing them inside the word's
 * inline-block span collapses the separating space and misplaces the mark.
 */
const WAQF_MARKS = /[ۖ-ۜ۞۩]/;

/** Split a raw word into its spoken text and any trailing waqf notation. */
export function splitWaqf(raw: string): { text: string; waqf?: string } {
  const trimmed = raw.trim();
  const space = trimmed.lastIndexOf(' ');
  if (space === -1) return { text: trimmed };

  const tail = trimmed.slice(space + 1);
  // Only split when the tail is purely pause notation. A few entries contain
  // two real words separated by a space; those must stay intact.
  if (tail.length <= 2 && WAQF_MARKS.test(tail)) {
    return { text: trimmed.slice(0, space), waqf: tail };
  }
  return { text: trimmed };
}

export interface DisplayLine {
  words: LineWord[];
  /** Verse keys appearing on this line, in order. */
  verseKeys: string[];
}

/**
 * Measures rendered text width using the real font.
 *
 * Injected rather than created here so this module stays free of DOM APIs: the
 * browser supplies a canvas-backed measurer (see engine/measure.ts) and the
 * server supplies a Skia-backed one, and both share this packing logic instead
 * of reimplementing it.
 */
export type Measurer = (text: string) => number;

/**
 * Flatten verses into one word stream, then greedily fill lines up to
 * `maxWidth`.
 *
 * `measure` must be built from the same font and size the DOM will use, or the
 * packing will not match what is rendered.
 */
export function packLines(
  verses: Verse[],
  maxWidth: number,
  measure: (text: string) => number,
  wordGap: number
): DisplayLine[] {
  const stream: LineWord[] = [];

  for (const verse of verses) {
    let spoken = 0;
    for (const word of verse.words ?? []) {
      const isEnd = word.char_type_name === 'end';
      const { text, waqf } = splitWaqf(word.text_qpc_hafs ?? word.text_uthmani ?? '');
      stream.push({
        verseKey: verse.verse_key,
        verseNumber: verse.verse_number,
        spokenIndex: isEnd ? -1 : spoken,
        text,
        isEnd,
        waqf,
      });
      if (!isEnd) spoken++;
    }
  }

  const lines: DisplayLine[] = [];
  let current: LineWord[] = [];
  let width = 0;

  for (const word of stream) {
    // Waqf marks render alongside the word, so they count toward line width.
    const w =
      measure(word.text) + (word.waqf ? measure(word.waqf) + wordGap : 0) + wordGap;

    // Close the line when the next word would overflow. A single word wider
    // than the line still gets its own line rather than looping forever.
    if (current.length && width + w > maxWidth) {
      lines.push({ words: current, verseKeys: uniqueKeys(current) });
      current = [];
      width = 0;
    }

    current.push(word);
    width += w;
  }

  if (current.length) {
    lines.push({ words: current, verseKeys: uniqueKeys(current) });
  }

  return lines;
}

function uniqueKeys(words: LineWord[]): string[] {
  const seen: string[] = [];
  for (const w of words) {
    if (seen[seen.length - 1] !== w.verseKey) seen.push(w.verseKey);
  }
  return seen;
}

/**
 * Index of the line containing a given verse word.
 *
 * Returns -1 when the word is not found, which happens legitimately while a
 * new surah's lines are still being packed.
 */
export function findLineFor(
  lines: DisplayLine[],
  verseKey: string,
  spokenIndex: number
): number {
  for (let i = 0; i < lines.length; i++) {
    for (const w of lines[i].words) {
      if (w.verseKey === verseKey && w.spokenIndex === spokenIndex) return i;
    }
  }
  return -1;
}

/**
 * Build a lookup from "verseKey:spokenIndex" to line index, so highlight
 * changes do not rescan every line on each frame.
 */
export function buildLineIndex(lines: DisplayLine[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < lines.length; i++) {
    for (const w of lines[i].words) {
      if (!w.isEnd) map.set(`${w.verseKey}:${w.spokenIndex}`, i);
    }
  }
  return map;
}

/** First line whose words include any part of the given verse. */
export function firstLineOfVerse(lines: DisplayLine[], verseKey: string): number {
  return lines.findIndex((l) => l.verseKeys.includes(verseKey));
}

/**
 * Sanity check that a packed layout covers every word exactly once.
 * Exported for tests; cheap enough to assert in development.
 */
export function totalWords(lines: DisplayLine[]): number {
  return lines.reduce((n, l) => n + l.words.length, 0);
}

/** Unused here but kept alongside: total spoken words in a timeline. */
export function timelineWordCount(timeline: Timeline): number {
  return timeline.words.length;
}
