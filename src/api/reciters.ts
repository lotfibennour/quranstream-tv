import type { Recitation } from './types';

/**
 * Reciters that actually expose word-level segments.
 *
 * Offering a reciter without segments would play audio with no word
 * highlighting — a silent failure — so the picker is filtered through
 * `withWordTiming()`.
 *
 * Verified exhaustively against the frozen snapshot: every one of these
 * carries segments on all 114 chapters, and al-Tablawi (11), the only reciter
 * excluded, carries them on none. Re-run `npm run fetch:data`, which reports
 * the same fact, if the coverage ever changes.
 */
export const RECITERS_WITH_SEGMENTS = new Set([
  1, // AbdulBaset AbdulSamad — Mujawwad
  2, // AbdulBaset AbdulSamad — Murattal
  3, // Abdur-Rahman as-Sudais
  4, // Abu Bakr al-Shatri
  5, // Hani ar-Rifai
  6, // Mahmoud Khalil Al-Husary
  7, // Mishari Rashid al-`Afasy
  8, // Mohamed Siddiq al-Minshawi — Mujawwad
  9, // Mohamed Siddiq al-Minshawi — Murattal
  10, // Sa`ud ash-Shuraym
  12, // Mahmoud Khalil Al-Husary — Muallim
]);

/** Al-Afasy — the reciter in the design reference. */
export const DEFAULT_RECITER_ID = 7;

export function withWordTiming(recitations: Recitation[]): Recitation[] {
  return recitations.filter((r) => RECITERS_WITH_SEGMENTS.has(r.id));
}

/**
 * How to name a reciter in the UI, for an operator reading `lang`.
 *
 * `translated_name` holds the Arabic form (مشاري راشد العفاسي), which names the
 * reciter only to someone who reads Arabic; everyone else needs the Latin
 * `reciter_name`. This is a question about the panel's reader, and so is
 * separate from what the renderer draws into the video — that stays Arabic in
 * every language, because it is a property of the design.
 *
 * Falls back in both directions: the snapshot has a Latin name for every
 * reciter but not necessarily an Arabic one.
 */
export function reciterLabel(reciter: Recitation, lang: string): string {
  if (lang === 'ar') return reciter.translated_name?.name || reciter.reciter_name;
  return reciter.reciter_name || reciter.translated_name?.name || '';
}
