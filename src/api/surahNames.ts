/**
 * Surah names WITH tashkil (harakat), by chapter id.
 *
 * WHY THIS TABLE EXISTS. The Quran Foundation API's `name_arabic` is bare
 * consonants — "الفاتحة", with not a single diacritic codepoint in any of the
 * 114 — and no field it returns carries a vocalised form. So the marks cannot
 * be fetched; they have to be shipped. The renderer draws the surah name in a
 * Quranic face at display size, where unvocalised text next to fully-marked
 * recitation looks conspicuously unfinished.
 *
 * FORM. Each entry is the name alone, without the "سُورَة" prefix, and in the
 * PAUSAL form — no case vowel on the final letter. A surah name here is a
 * standalone label, not part of a sentence, so it is read as one would say it
 * in isolation (الْفَاتِحَة, not الْفَاتِحَةُ); a case ending would imply a
 * grammatical role the label does not have.
 *
 * Note this strips only the case vowels and tanwin. A final sukun stays, and so
 * do the dagger alif of الرَّحْمَٰن and the madda of the muqattaʿat — those are
 * long vowels and letter-names, part of the word rather than an inflection, and
 * removing them would change what is written.
 *
 * The definite article's lam carries sukun before a moon letter
 * ("الْفَاتِحَة") and none before a sun letter, where it assimilates into the
 * following shadda ("النِّسَاء") — that distinction is the one most likely to
 * be got wrong by adding marks mechanically.
 *
 * The muqattaʿat (20 طه, 36 يسٓ) keep their letter-names unmarked, which is how
 * they are written in the mushaf.
 *
 * Derived from a vocalised mushaf source and verified rendered in
 * UthmanicHafs — the face that actually draws them — rather than transcribed by
 * hand.
 */
export const SURAH_NAMES_TASHKIL: readonly string[] = [
  "الْفَاتِحَة", "الْبَقَرَة", "آلِ عِمْرَان", "النِّسَاء", // 1–4
  "الْمَائِدَة", "الْأَنْعَام", "الْأَعْرَاف", "الْأَنْفَال", // 5–8
  "التَّوْبَة", "يُونُس", "هُود", "يُوسُف", // 9–12
  "الرَّعْد", "إِبْرَاهِيم", "الْحِجْر", "النَّحْل", // 13–16
  "الْإِسْرَاء", "الْكَهْف", "مَرْيَم", "طه", // 17–20
  "الْأَنْبِيَاء", "الْحَجّ", "الْمُؤْمِنُون", "النُّور", // 21–24
  "الْفُرْقَان", "الشُّعَرَاء", "النَّمْل", "الْقَصَص", // 25–28
  "الْعَنْكَبُوت", "الرُّوم", "لُقْمَان", "السَّجْدَة", // 29–32
  "الْأَحْزَاب", "سَبَإ", "فَاطِر", "يسٓ", // 33–36
  "الصَّافَّات", "صْٓ", "الزُّمَر", "غَافِر", // 37–40
  "فُصِّلَتْ", "الشُّورَىٰ", "الزُّخْرُف", "الدُّخَان", // 41–44
  "الْجَاثِيَة", "الْأَحْقَاف", "مُحَمَّد", "الْفَتْح", // 45–48
  "الْحُجُرَات", "قْٓ", "الذَّارِيَات", "الطُّور", // 49–52
  "النَّجْم", "الْقَمَر", "الرَّحْمَٰن", "الْوَاقِعَة", // 53–56
  "الْحَدِيد", "الْمُجَادْلَة", "الْحَشْر", "الْمُمْتَحْنَة", // 57–60
  "الصَّفّ", "الْجُمُعَة", "الْمُنَافِقُون", "التَّغَابُن", // 61–64
  "الطَّلَاق", "التَّحْرِيم", "الْمُلْك", "الْقَلَم", // 65–68
  "الْحَاقَّة", "الْمَعَارِج", "نُوح", "الْجِنّ", // 69–72
  "الْمُزَّمِّل", "الْمُدَّثِّر", "الْقِيَامَة", "الْإِنْسَان", // 73–76
  "الْمُرْسَلَات", "النَّبَإ", "النَّازِعَات", "عَبَس", // 77–80
  "التَّكْوِير", "الْانْفِطَار", "الْمُطَفِّفِين", "الْانْشِقَاق", // 81–84
  "الْبُرُوج", "الطَّارِق", "الْأَعْلَىٰ", "الْغَاشِيَة", // 85–88
  "الْفَجْر", "الْبَلَد", "الشَّمْس", "اللَّيْل", // 89–92
  "الضُّحَىٰ", "الشَّرْح", "التِّين", "الْعَلَق", // 93–96
  "الْقَدْر", "الْبَيِّنَة", "الزَّلْزَلَة", "الْعَادِيَات", // 97–100
  "الْقَارِعَة", "التَّكَاثُر", "الْعَصْر", "الْهُمَزَة", // 101–104
  "الْفِيل", "قُرَيْش", "الْمَاعُون", "الْكَوْثَر", // 105–108
  "الْكَافِرُون", "النَّصْر", "الْمَسَد", "الْإِخْلَاص", // 109–112
  "الْفَلَق", "النَّاس", // 113–114
];

/**
 * The vocalised name for a chapter, falling back to whatever the API gave.
 *
 * The fallback matters: an id outside 1..114 (or a future API change) should
 * degrade to the unvocalised name rather than drawing an empty surah label.
 */
export function surahNameTashkil(chapterId: number, fallback: string): string {
  return SURAH_NAMES_TASHKIL[chapterId - 1] ?? fallback;
}

/**
 * The name to SHOW an operator, in their interface language.
 *
 * Arabic gets the vocalised name; every other interface language gets the
 * transliteration, which is what a non-Arabic reader can actually pick out of a
 * list of 114. Display only — the name stored on a job (and thus in filenames
 * and metadata) stays `name_simple`, or switching the panel's language would
 * silently rename output files.
 */
export function surahNameForLang(
  lang: string,
  chapterId: number,
  nameSimple: string
): string {
  return lang === 'ar' ? surahNameTashkil(chapterId, nameSimple) : nameSimple;
}
