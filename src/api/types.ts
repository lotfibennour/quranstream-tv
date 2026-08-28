/** Response shapes for the Quran Foundation Content API v4. */

export interface Chapter {
  id: number;
  name_simple: string;
  name_arabic: string;
  revelation_place: string;
  verses_count: number;
  translated_name: { name: string; language_name: string };
}

export interface Recitation {
  id: number;
  reciter_name: string;
  style?: string;
  translated_name?: { name: string; language_name: string };
}

export interface TranslationResource {
  id: number;
  name: string;
  author_name: string;
  language_name: string;
  slug?: string;
  translated_name?: { name: string; language_name: string };
}

export interface Word {
  id: number;
  position: number;
  /** Text matched to the UthmanicHafs font — prefer this for rendering. */
  text_qpc_hafs?: string;
  /**
   * Alternative encoding. Uses codepoints (U+06DF, and U+06ED in a different
   * context) that the shipped font renders as placeholder ornaments, so it is
   * NOT used for display. See src/styles/fonts.css.
   */
  text_uthmani?: string;
  /** 'word' for recited words; 'end' for the verse-number glyph. */
  char_type_name: string;
  translation?: { text: string; language_name: string };
  transliteration?: { text: string; language_name: string };
}

export interface VerseTranslation {
  resource_id: number;
  resource_name?: string;
  text: string;
}

export interface Verse {
  id: number;
  verse_key: string;
  verse_number: number;
  text_uthmani?: string;
  words?: Word[];
  translations?: VerseTranslation[];
}

/** `[word_index, start_ms, end_ms]` */
export type Segment = [number, number, number];

export interface VerseTimestamp {
  verse_key: string;
  timestamp_from: number;
  timestamp_to: number;
  duration?: number;
  segments?: Segment[];
}

export interface AudioFile {
  id: number;
  chapter_id: number;
  file_size?: number;
  format?: string;
  audio_url: string;
  timestamps?: VerseTimestamp[];
}
