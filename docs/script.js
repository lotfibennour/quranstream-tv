/*
 * Language switching and the preset grid.
 *
 * Arabic is the default: the document ships as lang="ar" dir="rtl", so the page
 * is already correct before this file runs and stays correct if it never does.
 * Switching rewrites the two attributes and swaps every element carrying
 * data-ar / data-en. No framework, no build step — the site is three files.
 */

const STORE_KEY = 'quranstream-lang';

/** Every translatable node declares both languages on itself. */
const nodes = () => document.querySelectorAll('[data-ar][data-en]');

function apply(lang) {
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === 'ar' ? 'rtl' : 'ltr';

  for (const el of nodes()) {
    const text = lang === 'ar' ? el.dataset.ar : el.dataset.en;
    // innerHTML rather than textContent: the copy carries entities such as
    // &rsquo; that would otherwise show as literal text.
    if (text !== undefined) el.innerHTML = text;
  }

  document.title =
    lang === 'ar' ? 'قرآن ستريم — عارض قرآني للهاتف والتلفاز' : 'QuranStream — a Qur’an display for phone and TV';

  try {
    localStorage.setItem(STORE_KEY, lang);
  } catch {
    /* Private browsing refuses storage; the choice simply will not persist. */
  }
}

/*
 * Arabic unless the visitor has chosen otherwise before. Deliberately not
 * navigator.language: Arabic is this project's first language, and an English
 * browser should still land on the Arabic page.
 */
let current = 'ar';
try {
  const saved = localStorage.getItem(STORE_KEY);
  if (saved === 'en' || saved === 'ar') current = saved;
} catch {
  /* Storage unavailable — the default stands. */
}
apply(current);

document.getElementById('lang-toggle')?.addEventListener('click', () => {
  current = current === 'ar' ? 'en' : 'ar';
  apply(current);
});

/*
 * The design presets, taken from src/design/presets.ts so the site shows the
 * real thing: [id, Arabic name, English name, panel colour, border colour,
 * body-text colour].
 */
const PRESETS = [
  ['midnight-gold', 'ذهبُ الليل', 'Midnight Gold', '#151467', '#d4af5f', '#fdf6e3'],
  ['obsidian', 'السَّبَج', 'Obsidian', '#0b0d12', '#c8a24a', '#fdf6e3'],
  ['desert-night', 'ليلُ الصحراء', 'Desert Night', '#1d1508', '#c9a227', '#f3e7c9'],
  ['kaaba', 'الكعبة', 'Kaaba', '#0a0a0c', '#b8912f', '#f5efe0'],
  ['sepia', 'بُنّيّ', 'Sepia', '#2b2118', '#a9803f', '#f0e2cc'],
  ['bronze', 'برونز', 'Bronze', '#241a12', '#a2703a', '#f2e6d6'],
  ['emerald', 'زُمرّد', 'Emerald', '#06281f', '#4ea87e', '#eaf6f0'],
  ['sapphire', 'ياقوت أزرق', 'Sapphire', '#0a1c3d', '#5b8ede', '#eaf1ff'],
  ['plum', 'برقوق', 'Plum', '#221033', '#a173c7', '#f4ecfb'],
  ['garnet', 'عقيق', 'Garnet', '#2a0a11', '#c05563', '#fbeaed'],
  ['deep-teal', 'أزرقُ عميق', 'Deep Teal', '#03212a', '#3f9fb0', '#eaf6f8'],
  ['forest', 'غابة', 'Forest', '#101c11', '#6f9d5c', '#eef6ea'],
  ['dusk', 'غَسَق', 'Dusk', '#1b1035', '#3d1f4d', '#f0eaf7'],
  ['dawn', 'فَجْر', 'Dawn', '#2a1526', '#5c2f2a', '#f9ecec'],
  ['ocean', 'محيط', 'Ocean', '#04182e', '#0d3a52', '#e8f1f8'],
  ['ember', 'جَمْر', 'Ember', '#1c0a06', '#4d1a0d', '#f8e9e2'],
  ['aurora', 'شَفَق', 'Aurora', '#04231f', '#123a52', '#e9f5f2'],
  ['royal', 'مَلَكيّ', 'Royal', '#0d1338', '#2a1b5e', '#eceaf8'],
  ['sandstone', 'حَجَرٌ رمليّ', 'Sandstone', '#2e2318', '#59422a', '#f4ebdd'],
  ['nightfall', 'مَغيب', 'Nightfall', '#01060f', '#0b1b33', '#e6ecf5'],
  ['jade-fade', 'يَشْم', 'Jade Fade', '#041a16', '#0d3329', '#e8f4f0'],
  ['parchment', 'رَقّ', 'Parchment', '#f2e8d5', '#8a6d3f', '#3a2f1c'],
  ['porcelain', 'خَزَف', 'Porcelain', '#eef2f6', '#6d8296', '#243240'],
  ['mist', 'ضَباب', 'Mist', '#eef3f6', '#7d8f9c', '#26333b'],
  ['hairline', 'خيطٌ رفيع', 'Hairline', '#1a1a1a', '#fdf6e3', '#fdf6e3'],
  ['gold-rule', 'حَدٌّ ذهبيّ', 'Gold Rule', '#1a1a1a', '#d4af5f', '#fdf6e3'],
  ['scrim', 'حِجاب', 'Scrim', '#000000', '#3a3a3a', '#f0f0f0'],
  ['dashed', 'مُتَقطِّع', 'Dashed', '#0c0f16', '#cbb173', '#f3eddd'],
  ['pill', 'مُستَدير', 'Pill', '#12161f', '#8e97a8', '#eef1f6'],
  ['lifted', 'مَرفوع', 'Lifted', '#141822', '#2f3648', '#eceff5'],
];

/** A short phrase of Qur'anic text, so each swatch shows real scripture. */
const SAMPLE = 'بِسْمِ اللَّهِ';

const grid = document.getElementById('preset-grid');
if (grid) {
  const frag = document.createDocumentFragment();

  for (const [id, ar, en, panel, border, body] of PRESETS) {
    const card = document.createElement('div');
    card.className = 'preset';
    card.id = `preset-${id}`;

    const swatch = document.createElement('div');
    swatch.className = 'preset-swatch';
    swatch.style.background = panel;
    swatch.style.color = body;
    // The preset's border colour drawn as the app draws it: an inset rule.
    swatch.style.boxShadow = `inset 0 0 0 2px ${border}`;
    swatch.textContent = SAMPLE;

    const name = document.createElement('span');
    name.className = 'preset-name';
    name.dataset.ar = ar;
    name.dataset.en = en;
    name.textContent = current === 'ar' ? ar : en;

    card.append(swatch, name);
    frag.append(card);
  }

  grid.append(frag);
}
