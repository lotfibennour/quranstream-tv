import { useSyncExternalStore } from 'react';

/**
 * Interface language for the setup screen and the designer.
 *
 * No i18n library, for the same reason the desktop app has none: this is a
 * fixed set of static labels with no plurals worth a rule engine and no
 * catalogs worth lazy-loading. A frozen dictionary and one subscription is the
 * whole requirement.
 *
 * Its own module rather than an import of `src/i18n/i18n.ts`. That file's 700
 * lines of strings are the control panel's and the desktop designer's, none of
 * which exists here, and this app's strings do not exist there — sharing it
 * would mean shipping each app the other's vocabulary. The machinery below is
 * the same shape deliberately, so anyone who has read one recognises the other.
 *
 * Deliberately NOT applied to the PLAYER. What the display draws is the
 * design's business: the surah name, the reciter's name and the translation
 * come from the data and the design, and an interface language leaking into
 * them would change what is on screen during recitation. This translates the
 * chrome around it — the pickers, the designer's controls — and nothing else.
 */

export const LANGS = {
  en: 'English',
  ar: 'العربية',
  fr: 'Français',
  es: 'Español',
} as const;

export type Lang = keyof typeof LANGS;

/**
 * The languages the picker offers.
 *
 * French and Spanish are translated and kept — a device set to either still
 * starts in it, and the dictionaries stay covered by the tests — but they are
 * not offered as a choice. Hiding them here rather than deleting them means
 * restoring the option is one line, and no translation work is thrown away.
 */
export const OFFERED_LANGS: Lang[] = ['en', 'ar'];

const KEY = 'quranstream-tv-lang';

function isLang(v: string | null): v is Lang {
  return v !== null && v in LANGS;
}

/**
 * The language to start in.
 *
 * A stored choice wins; otherwise the device decides. `navigator.languages` is
 * in preference order, so a phone set to de-DE then fr-FR lands on French
 * rather than falling straight to English.
 */
function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* Storage can be disabled; the device's own preference still applies. */
  }
  for (const tag of navigator.languages ?? [navigator.language]) {
    const base = tag.split('-')[0]!;
    if (isLang(base)) return base;
  }
  return 'en';
}

let lang: Lang = initial();
const listeners = new Set<() => void>();

/** Whether the active language is written right to left. */
export const isRtl = (l: Lang): boolean => l === 'ar';

function applyToDocument(next: Lang): void {
  /*
   * `lang` is what makes the WebView choose Arabic faces and what a screen
   * reader takes its pronunciation from.
   *
   * `dir` is set too, unlike the desktop app, which leaves the layout LTR.
   * Here the whole screen is the interface — lists, pills, a bottom tab bar —
   * and an Arabic reader expects it laid out from the right. The PLAYER is
   * unaffected: its canvas positions everything in absolute design pixels, so
   * document direction cannot move it.
   */
  document.documentElement.lang = next;
  document.documentElement.dir = isRtl(next) ? 'rtl' : 'ltr';
}

applyToDocument(lang);

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* A full or disabled store must not stop the language from changing. */
  }
  applyToDocument(next);
  for (const l of listeners) l();
}

/** The active language, re-rendering every component that reads it. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => lang,
    () => 'en' as Lang
  );
}

/**
 * Translate a key, with `{name}`-style interpolation.
 *
 * A missing translation falls back to English rather than showing the key: a
 * half-translated screen is usable, a screen full of `dz.presets` is not.
 */
export function useT(): (key: TKey, vars?: Record<string, string | number>) => string {
  const current = useLang();
  return (key, vars) => {
    const s = STRINGS[current][key] ?? STRINGS.en[key] ?? key;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : s;
  };
}

export type TKey = keyof typeof en;

const en = {
  // Setup
  'app.name': 'Quran Stream',
  'tab.recitation': 'Recitation',
  'tab.design': 'Design',
  'setup.reciter': '1 · Reciter',
  'setup.surah': '2 · Surah',
  'setup.translation': 'Translation',
  'setup.start': 'Start recitation',
  'setup.ayahs': '{n} ayahs',
  'setup.off': 'Off',
  'setup.loading': 'Loading…',
  'setup.incomplete': "The app's data is incomplete",
  'setup.language': 'Language',
  'setup.startAt': 'Start at ayah',
  'setup.ayahOf': 'of {n}',
  'setup.ayahPrev': 'Previous ayah',
  'setup.ayahNext': 'Next ayah',
  'setup.ayahReset': 'From the start',

  // Designer chrome
  'dz.loading': 'Loading…',
  'dz.name': 'Design name',
  'dz.saving': 'Saving…',
  'dz.saved': 'Saved',
  'dz.presets': 'Presets',
  'dz.layers': 'Layers',
  'dz.style': 'Style',
  'dz.background': 'Background',

  // Presets tab
  'dz.design': 'Design',
  'dz.preset': 'Preset',
  'dz.presetHint':
    'A preset sets the arrangement — reciter left, surah right, recitation below, translation under it — and restyles all four panels at once. Everything stays editable afterwards.',

  // Layers tab
  'dz.forward': 'Bring forward',
  'dz.backward': 'Send backward',
  'dz.visible': '{name} visible',
  'dz.addImage': '+ Image',

  // Style tab
  'dz.tapToStyle': 'Tap something on the canvas to style it.',
  'dz.font': 'Font',
  'dz.fontFixed': 'Fixed — the Quranic text renders correctly in this face only.',
  'dz.size': 'Size · {n}',
  'dz.colour': 'Colour',
  'dz.align': 'Align',
  'dz.alignStart': 'Start',
  'dz.alignCenter': 'Centre',
  'dz.alignEnd': 'End',
  'dz.highlight': 'Highlight',
  'dz.glow': 'Glow · {n}%',
  'dz.textShadow': 'Text shadow · {n}%',
  'dz.panel': 'Panel · {n}%',
  'dz.noWrapAlways': 'Always drawn on one line — a name never wraps.',
  'dz.opacity': 'Opacity · {n}%',
  'dz.rotation': 'Rotation · {n}°',
  'dz.fixAspect': 'Fix aspect',
  'dz.remove': 'Remove',

  // Box styling
  'dz.fill': 'Fill',
  'dz.useSolid': 'Use solid',
  'dz.useGradient': 'Use gradient',
  'dz.gradientStart': 'Gradient start',
  'dz.gradientEnd': 'Gradient end',
  'dz.gradientAngle': 'Gradient angle · {n}°',
  'dz.cornerRadius': 'Corner radius · {n}',
  'dz.border': 'Border · {n}',
  'dz.borderColour': 'Border colour',
  'dz.dashed': 'Dashed',
  'dz.boxShadow': 'Box shadow · {n}%',
  'dz.shadowColour': 'Shadow colour',
  'dz.shadowBlur': 'Shadow blur · {n}',
  'dz.shadowOffset': 'Shadow offset · {n}',

  // Background tab
  'dz.dim': 'Dim · {n}%',
  'dz.video': 'Video',
  'dz.replaceVideo': 'Replace video',
  'dz.useVideo': 'Use a video',
  'dz.wallpaper': 'Wallpaper',
  'dz.replaceWallpaper': 'Replace wallpaper',
  'dz.motion': 'Motion',
  'dz.strength': 'Strength · {n}%',
  'dz.motionHint':
    'Motion plays here and in the app. A recording made on the desktop app composites the background with FFmpeg, which uses the still image — so the effect will not appear in one.',
  'dz.fileHint':
    'The file is copied into the design, so it keeps working after the picker closes and travels with an exported .qsd.',
  'dz.fonts': 'Fonts',
  'dz.builtIn': 'built in',
  'dz.removeLower': 'remove',
  'dz.addFont': '+ Font',
  'dz.thisDesign': 'This design',
  'dz.export': 'Export .qsd',
  'dz.exporting': 'Exporting…',
  'dz.exportFailed': 'Export failed.',
  'dz.revert': 'Revert to original',
  'dz.revertHint':
    'Reverting drops every change to this design and restores the one the app shipped with.',

  // Motion names
  'motion.none': 'None',
  'motion.zoom-in': 'Zoom in',
  'motion.zoom-out': 'Zoom out',
  'motion.breathe': 'Breathe',
  'motion.pan': 'Pan',
  'motion.dust': 'Dust',
  'motion.snow': 'Snow',
  'motion.stars': 'Stars',
  'motion.beams': 'Beams',
  'motion.glow': 'Glow',

  // Element names, for the layer list and the style heading.
  'el.arabic': 'Arabic text',
  'el.translation': 'Translation',
  'el.surah': 'Surah name',
  'el.reciter': 'Reciter name',
  'el.ayah': 'Ayah number',
} as const;

const ar: Record<TKey, string> = {
  'app.name': 'قرآن ستريم',
  'tab.recitation': 'التلاوة',
  'tab.design': 'التصميم',
  'setup.reciter': '١ · القارئ',
  'setup.surah': '٢ · السورة',
  'setup.translation': 'الترجمة',
  'setup.start': '▶ ابدأ التلاوة',
  'setup.ayahs': '{n} آية',
  'setup.off': 'بدون',
  'setup.loading': 'جارٍ التحميل…',
  'setup.incomplete': 'بيانات التطبيق غير مكتملة',
  'setup.language': 'اللغة',
  'setup.startAt': 'ابدأ من الآية',
  'setup.ayahOf': 'من {n}',
  'setup.ayahPrev': 'الآية السابقة',
  'setup.ayahNext': 'الآية التالية',
  'setup.ayahReset': 'من البداية',

  'dz.loading': 'جارٍ التحميل…',
  'dz.name': 'اسم التصميم',
  'dz.saving': 'جارٍ الحفظ…',
  'dz.saved': 'تم الحفظ',
  'dz.presets': 'الأنماط',
  'dz.layers': 'الطبقات',
  'dz.style': 'التنسيق',
  'dz.background': 'الخلفية',

  'dz.design': 'التصميم',
  'dz.preset': 'النمط',
  'dz.presetHint':
    'يضبط النمط الترتيب — اسم القارئ يسارًا، واسم السورة يمينًا، والتلاوة تحتهما، ثم الترجمة — ويعيد تنسيق الألواح الأربعة دفعة واحدة. يبقى كل شيء قابلًا للتعديل بعدها.',

  'dz.forward': 'إلى الأمام',
  'dz.backward': 'إلى الخلف',
  'dz.visible': 'إظهار {name}',
  'dz.addImage': '+ صورة',

  'dz.tapToStyle': 'اضغط على عنصر في اللوحة لتنسيقه.',
  'dz.font': 'الخط',
  'dz.fontFixed': 'ثابت — النص القرآني يُرسم بشكل صحيح بهذا الخط وحده.',
  'dz.size': 'الحجم · {n}',
  'dz.colour': 'اللون',
  'dz.align': 'المحاذاة',
  'dz.alignStart': 'البداية',
  'dz.alignCenter': 'الوسط',
  'dz.alignEnd': 'النهاية',
  'dz.highlight': 'التمييز',
  'dz.glow': 'التوهج · {n}٪',
  'dz.textShadow': 'ظل النص · {n}٪',
  'dz.panel': 'اللوح · {n}٪',
  'dz.noWrapAlways': 'يُرسم دائمًا في سطر واحد — لا يلتف الاسم أبدًا.',
  'dz.opacity': 'الشفافية · {n}٪',
  'dz.rotation': 'الدوران · {n}°',
  'dz.fixAspect': 'ضبط النسبة',
  'dz.remove': 'حذف',

  'dz.fill': 'التعبئة',
  'dz.useSolid': 'لون واحد',
  'dz.useGradient': 'تدرّج',
  'dz.gradientStart': 'بداية التدرّج',
  'dz.gradientEnd': 'نهاية التدرّج',
  'dz.gradientAngle': 'زاوية التدرّج · {n}°',
  'dz.cornerRadius': 'استدارة الزوايا · {n}',
  'dz.border': 'الإطار · {n}',
  'dz.borderColour': 'لون الإطار',
  'dz.dashed': 'متقطّع',
  'dz.boxShadow': 'ظل اللوح · {n}٪',
  'dz.shadowColour': 'لون الظل',
  'dz.shadowBlur': 'تنعيم الظل · {n}',
  'dz.shadowOffset': 'إزاحة الظل · {n}',

  'dz.dim': 'التعتيم · {n}٪',
  'dz.video': 'فيديو',
  'dz.replaceVideo': 'استبدال الفيديو',
  'dz.useVideo': 'استخدام فيديو',
  'dz.wallpaper': 'خلفية ثابتة',
  'dz.replaceWallpaper': 'استبدال الخلفية',
  'dz.motion': 'الحركة',
  'dz.strength': 'الشدّة · {n}٪',
  'dz.motionHint':
    'تعمل الحركة هنا وفي التطبيق. أما التسجيل من تطبيق سطح المكتب فيدمج الخلفية عبر FFmpeg الذي يستخدم الصورة الثابتة، فلا يظهر التأثير فيه.',
  'dz.fileHint':
    'يُنسخ الملف داخل التصميم، فيبقى يعمل بعد إغلاق المنتقي وينتقل مع ملف ‎.qsd‎ المُصدَّر.',
  'dz.fonts': 'الخطوط',
  'dz.builtIn': 'مضمّن',
  'dz.removeLower': 'حذف',
  'dz.addFont': '+ خط',
  'dz.thisDesign': 'هذا التصميم',
  'dz.export': 'تصدير ‎.qsd‎',
  'dz.exporting': 'جارٍ التصدير…',
  'dz.exportFailed': 'فشل التصدير.',
  'dz.revert': 'استعادة الأصل',
  'dz.revertHint': 'الاستعادة تلغي كل تغييرات هذا التصميم وتعيد النسخة الأصلية.',

  'motion.none': 'بدون',
  'motion.zoom-in': 'تقريب',
  'motion.zoom-out': 'إبعاد',
  'motion.breathe': 'تنفّس',
  'motion.pan': 'انزلاق',
  'motion.dust': 'غبار',
  'motion.snow': 'ثلج',
  'motion.stars': 'نجوم',
  'motion.beams': 'أشعة',
  'motion.glow': 'توهّج',

  'el.arabic': 'النص العربي',
  'el.translation': 'الترجمة',
  'el.surah': 'اسم السورة',
  'el.reciter': 'اسم القارئ',
  'el.ayah': 'رقم الآية',
};

const fr: Record<TKey, string> = {
  'app.name': 'Quran Stream',
  'tab.recitation': 'Récitation',
  'tab.design': 'Design',
  'setup.reciter': '1 · Récitateur',
  'setup.surah': '2 · Sourate',
  'setup.translation': 'Traduction',
  'setup.start': '▶ Lancer la récitation',
  'setup.ayahs': '{n} versets',
  'setup.off': 'Aucune',
  'setup.loading': 'Chargement…',
  'setup.incomplete': "Les données de l'application sont incomplètes",
  'setup.language': 'Langue',
  'setup.startAt': 'Commencer au verset',
  'setup.ayahOf': 'sur {n}',
  'setup.ayahPrev': 'Verset précédent',
  'setup.ayahNext': 'Verset suivant',
  'setup.ayahReset': 'Depuis le début',

  'dz.loading': 'Chargement…',
  'dz.name': 'Nom du design',
  'dz.saving': 'Enregistrement…',
  'dz.saved': 'Enregistré',
  'dz.presets': 'Styles',
  'dz.layers': 'Calques',
  'dz.style': 'Mise en forme',
  'dz.background': 'Arrière-plan',

  'dz.design': 'Design',
  'dz.preset': 'Style',
  'dz.presetHint':
    "Un style fixe la disposition — récitateur à gauche, sourate à droite, récitation en dessous, traduction sous elle — et remet en forme les quatre panneaux d'un coup. Tout reste modifiable ensuite.",

  'dz.forward': 'Vers l’avant',
  'dz.backward': 'Vers l’arrière',
  'dz.visible': 'Afficher {name}',
  'dz.addImage': '+ Image',

  'dz.tapToStyle': 'Touchez un élément du canevas pour le mettre en forme.',
  'dz.font': 'Police',
  'dz.fontFixed': 'Fixe — le texte coranique ne s’affiche correctement qu’avec cette police.',
  'dz.size': 'Taille · {n}',
  'dz.colour': 'Couleur',
  'dz.align': 'Alignement',
  'dz.alignStart': 'Début',
  'dz.alignCenter': 'Centre',
  'dz.alignEnd': 'Fin',
  'dz.highlight': 'Surbrillance',
  'dz.glow': 'Halo · {n} %',
  'dz.textShadow': 'Ombre du texte · {n} %',
  'dz.panel': 'Panneau · {n} %',
  'dz.noWrapAlways': 'Toujours sur une seule ligne — un nom ne se coupe jamais.',
  'dz.opacity': 'Opacité · {n} %',
  'dz.rotation': 'Rotation · {n}°',
  'dz.fixAspect': 'Corriger les proportions',
  'dz.remove': 'Supprimer',

  'dz.fill': 'Remplissage',
  'dz.useSolid': 'Couleur unie',
  'dz.useGradient': 'Dégradé',
  'dz.gradientStart': 'Début du dégradé',
  'dz.gradientEnd': 'Fin du dégradé',
  'dz.gradientAngle': 'Angle du dégradé · {n}°',
  'dz.cornerRadius': 'Arrondi des coins · {n}',
  'dz.border': 'Bordure · {n}',
  'dz.borderColour': 'Couleur de bordure',
  'dz.dashed': 'Tirets',
  'dz.boxShadow': 'Ombre du panneau · {n} %',
  'dz.shadowColour': 'Couleur de l’ombre',
  'dz.shadowBlur': 'Flou de l’ombre · {n}',
  'dz.shadowOffset': 'Décalage de l’ombre · {n}',

  'dz.dim': 'Assombrissement · {n} %',
  'dz.video': 'Vidéo',
  'dz.replaceVideo': 'Remplacer la vidéo',
  'dz.useVideo': 'Utiliser une vidéo',
  'dz.wallpaper': 'Image de fond',
  'dz.replaceWallpaper': 'Remplacer l’image',
  'dz.motion': 'Animation',
  'dz.strength': 'Intensité · {n} %',
  'dz.motionHint':
    "L'animation joue ici et dans l'application. Un enregistrement fait depuis l'application de bureau compose l'arrière-plan avec FFmpeg, qui utilise l'image fixe : l'effet n'y apparaîtra pas.",
  'dz.fileHint':
    "Le fichier est copié dans le design : il continue de fonctionner après la fermeture du sélecteur et voyage avec un .qsd exporté.",
  'dz.fonts': 'Polices',
  'dz.builtIn': 'intégrée',
  'dz.removeLower': 'supprimer',
  'dz.addFont': '+ Police',
  'dz.thisDesign': 'Ce design',
  'dz.export': 'Exporter en .qsd',
  'dz.exporting': 'Exportation…',
  'dz.exportFailed': 'Échec de l’exportation.',
  'dz.revert': 'Rétablir l’original',
  'dz.revertHint':
    'Rétablir annule toutes les modifications de ce design et restaure celui livré avec l’application.',

  'motion.none': 'Aucune',
  'motion.zoom-in': 'Zoom avant',
  'motion.zoom-out': 'Zoom arrière',
  'motion.breathe': 'Respiration',
  'motion.pan': 'Panoramique',
  'motion.dust': 'Poussière',
  'motion.snow': 'Neige',
  'motion.stars': 'Étoiles',
  'motion.beams': 'Faisceaux',
  'motion.glow': 'Lueur',

  'el.arabic': 'Texte arabe',
  'el.translation': 'Traduction',
  'el.surah': 'Nom de la sourate',
  'el.reciter': 'Nom du récitateur',
  'el.ayah': 'Numéro du verset',
};

const es: Record<TKey, string> = {
  'app.name': 'Quran Stream',
  'tab.recitation': 'Recitación',
  'tab.design': 'Diseño',
  'setup.reciter': '1 · Recitador',
  'setup.surah': '2 · Sura',
  'setup.translation': 'Traducción',
  'setup.start': '▶ Iniciar recitación',
  'setup.ayahs': '{n} aleyas',
  'setup.off': 'Ninguna',
  'setup.loading': 'Cargando…',
  'setup.incomplete': 'Los datos de la aplicación están incompletos',
  'setup.language': 'Idioma',
  'setup.startAt': 'Empezar en la aleya',
  'setup.ayahOf': 'de {n}',
  'setup.ayahPrev': 'Aleya anterior',
  'setup.ayahNext': 'Aleya siguiente',
  'setup.ayahReset': 'Desde el principio',

  'dz.loading': 'Cargando…',
  'dz.name': 'Nombre del diseño',
  'dz.saving': 'Guardando…',
  'dz.saved': 'Guardado',
  'dz.presets': 'Ajustes',
  'dz.layers': 'Capas',
  'dz.style': 'Estilo',
  'dz.background': 'Fondo',

  'dz.design': 'Diseño',
  'dz.preset': 'Ajuste',
  'dz.presetHint':
    'Un ajuste fija la disposición — recitador a la izquierda, sura a la derecha, recitación debajo y la traducción bajo ella — y reestiliza los cuatro paneles a la vez. Todo sigue siendo editable después.',

  'dz.forward': 'Traer adelante',
  'dz.backward': 'Enviar atrás',
  'dz.visible': 'Mostrar {name}',
  'dz.addImage': '+ Imagen',

  'dz.tapToStyle': 'Toca un elemento del lienzo para darle estilo.',
  'dz.font': 'Fuente',
  'dz.fontFixed': 'Fija: el texto coránico solo se representa bien con esta fuente.',
  'dz.size': 'Tamaño · {n}',
  'dz.colour': 'Color',
  'dz.align': 'Alineación',
  'dz.alignStart': 'Inicio',
  'dz.alignCenter': 'Centro',
  'dz.alignEnd': 'Fin',
  'dz.highlight': 'Resaltado',
  'dz.glow': 'Brillo · {n} %',
  'dz.textShadow': 'Sombra del texto · {n} %',
  'dz.panel': 'Panel · {n} %',
  'dz.noWrapAlways': 'Siempre en una línea: un nombre nunca se parte.',
  'dz.opacity': 'Opacidad · {n} %',
  'dz.rotation': 'Rotación · {n}°',
  'dz.fixAspect': 'Corregir proporción',
  'dz.remove': 'Quitar',

  'dz.fill': 'Relleno',
  'dz.useSolid': 'Color sólido',
  'dz.useGradient': 'Degradado',
  'dz.gradientStart': 'Inicio del degradado',
  'dz.gradientEnd': 'Fin del degradado',
  'dz.gradientAngle': 'Ángulo del degradado · {n}°',
  'dz.cornerRadius': 'Radio de esquina · {n}',
  'dz.border': 'Borde · {n}',
  'dz.borderColour': 'Color del borde',
  'dz.dashed': 'Discontinuo',
  'dz.boxShadow': 'Sombra del panel · {n} %',
  'dz.shadowColour': 'Color de la sombra',
  'dz.shadowBlur': 'Desenfoque de la sombra · {n}',
  'dz.shadowOffset': 'Desplazamiento de la sombra · {n}',

  'dz.dim': 'Atenuación · {n} %',
  'dz.video': 'Vídeo',
  'dz.replaceVideo': 'Cambiar el vídeo',
  'dz.useVideo': 'Usar un vídeo',
  'dz.wallpaper': 'Fondo fijo',
  'dz.replaceWallpaper': 'Cambiar el fondo',
  'dz.motion': 'Movimiento',
  'dz.strength': 'Intensidad · {n} %',
  'dz.motionHint':
    'El movimiento se reproduce aquí y en la aplicación. Una grabación hecha en la aplicación de escritorio compone el fondo con FFmpeg, que usa la imagen fija, así que el efecto no aparecerá en ella.',
  'dz.fileHint':
    'El archivo se copia dentro del diseño, así que sigue funcionando tras cerrar el selector y viaja con un .qsd exportado.',
  'dz.fonts': 'Fuentes',
  'dz.builtIn': 'incluida',
  'dz.removeLower': 'quitar',
  'dz.addFont': '+ Fuente',
  'dz.thisDesign': 'Este diseño',
  'dz.export': 'Exportar .qsd',
  'dz.exporting': 'Exportando…',
  'dz.exportFailed': 'Fallo al exportar.',
  'dz.revert': 'Restaurar el original',
  'dz.revertHint':
    'Restaurar descarta todos los cambios de este diseño y recupera el que venía con la aplicación.',

  'motion.none': 'Ninguno',
  'motion.zoom-in': 'Acercar',
  'motion.zoom-out': 'Alejar',
  'motion.breathe': 'Respiración',
  'motion.pan': 'Panorámica',
  'motion.dust': 'Polvo',
  'motion.snow': 'Nieve',
  'motion.stars': 'Estrellas',
  'motion.beams': 'Haces',
  'motion.glow': 'Resplandor',

  'el.arabic': 'Texto árabe',
  'el.translation': 'Traducción',
  'el.surah': 'Nombre de la sura',
  'el.reciter': 'Nombre del recitador',
  'el.ayah': 'Número de aleya',
};

const STRINGS: Record<Lang, Record<TKey, string>> = { en, ar, fr, es };
