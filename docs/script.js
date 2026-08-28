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
 * The presets come from presets.js, generated out of src/design/presets.ts —
 * the app's own data, panel styling and text colours included.
 */
const PRESETS = window.PRESETS ?? [];

/** A short phrase of Qur'anic text, so each swatch shows real scripture. */
const SAMPLE = 'بِسْمِ اللَّهِ';

/*
 * The preview's contents: the opening of al-Fatihah, the reciter and the surah,
 * exactly the four things the app puts on screen. The middle word carries the
 * highlight, which is what the app does at the instant it is recited.
 */
const PREVIEW = {
  reciter: { ar: 'مشاري راشد العفاسي', en: 'Mishary Rashid Alafasy' },
  surah: { ar: 'الفاتحة', en: 'Al-Fatihah' },
  arabicBefore: 'الْحَمْدُ ',
  arabicWord: 'لِلَّهِ',
  arabicAfter: ' رَبِّ الْعَالَمِينَ',
  translation: {
    ar: 'الحمد لله رب العالمين',
    en: 'All praise is due to Allah, Lord of the worlds',
  },
};

/** `#rrggbb` plus an alpha, as the rgba() the panel fill needs. */
function rgba(hex, alpha) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Paint one preset onto the preview.
 *
 * Panels are drawn the way the app draws them: the fill at the preset's own
 * opacity, its border colour and width, its corner radius — all scaled to the
 * preview, since the app's numbers are pixels against a 1920-wide canvas.
 */
function showPreset(p) {
  const stage = document.getElementById('preview');
  if (!stage || !p) return;

  const { panel, text } = p;
  const els = {
    reciter: document.getElementById('pv-reciter'),
    surah: document.getElementById('pv-surah'),
    arabic: document.getElementById('pv-arabic'),
    translation: document.getElementById('pv-translation'),
  };

  // Panel geometry is authored against 1920px wide; the preview is narrower, so
  // radius and border shrink by the same ratio the layout already does in CSS.
  const k = stage.clientWidth / 1920;
  const radius = `${Math.max(2, (panel.cornerRadius ?? 18) * k)}px`;
  const border = `${Math.max(1, (panel.borderWidth ?? 2) * k)}px ${
    panel.borderStyle === 'dashed' ? 'dashed' : 'solid'
  } ${panel.borderColor}`;

  /*
   * The panel's opacity belongs to its FILL, not to the element: the app draws
   * a translucent plate with fully opaque text on top. Setting `opacity` on the
   * box would fade the scripture with it, so the alpha goes into the colour.
   */
  const alpha = panel.opacity ?? 0.85;
  const fill = panel.gradient
    ? `linear-gradient(${90 - panel.gradient.angle}deg, ${rgba(panel.gradient.from, alpha)}, ${rgba(panel.gradient.to, alpha)})`
    : rgba(panel.fill, alpha);

  for (const el of Object.values(els)) {
    if (!el) continue;
    el.style.background = fill;
    el.style.border = border;
    el.style.borderRadius = radius;
  }

  if (els.reciter) els.reciter.style.color = text.label;
  if (els.surah) els.surah.style.color = text.label;
  if (els.arabic) els.arabic.style.color = text.body;
  if (els.translation) els.translation.style.color = text.translation;
  stage.style.setProperty('--pv-highlight', text.highlight);

  fillPreviewText();
}

/** The words themselves, in whichever language is showing. */
function fillPreviewText() {
  const lang = document.documentElement.lang === 'en' ? 'en' : 'ar';
  const set = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  set('pv-reciter', PREVIEW.reciter[lang]);
  set('pv-surah', PREVIEW.surah[lang]);
  set(
    'pv-arabic',
    `<span>${PREVIEW.arabicBefore}<span class="pv-word-on">${PREVIEW.arabicWord}</span>${PREVIEW.arabicAfter}</span>`
  );
  set('pv-translation', PREVIEW.translation[lang]);
}

/** Build the grid, and wire each card to the preview. */
const grid = document.getElementById('preset-grid');
let chosen = PRESETS[0];

if (grid) {
  const frag = document.createDocumentFragment();

  for (const p of PRESETS) {
    // A button, not a div: choosing a design is an action, and this way it is
    // reachable by keyboard and announced as pressable.
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'preset';
    card.id = `preset-${p.id}`;
    card.setAttribute('aria-pressed', String(p === chosen));

    const swatch = document.createElement('span');
    swatch.className = 'preset-swatch';
    swatch.style.background = p.panel.gradient
      ? `linear-gradient(${90 - p.panel.gradient.angle}deg, ${p.panel.gradient.from}, ${p.panel.gradient.to})`
      : p.panel.fill;
    swatch.style.color = p.text.body;
    swatch.style.boxShadow = `inset 0 0 0 2px ${p.panel.borderColor}`;
    swatch.textContent = SAMPLE;

    const name = document.createElement('span');
    name.className = 'preset-name';
    name.dataset.ar = p.nameAr;
    name.dataset.en = p.name;
    name.textContent = current === 'ar' ? p.nameAr : p.name;

    card.append(swatch, name);
    card.addEventListener('click', () => {
      chosen = p;
      for (const el of grid.querySelectorAll('.preset')) el.setAttribute('aria-pressed', 'false');
      card.setAttribute('aria-pressed', 'true');
      showPreset(p);
      updateCaption();
    });

    frag.append(card);
  }

  grid.append(frag);
}

function updateCaption() {
  const el = document.getElementById('preview-caption');
  if (!el || !chosen) return;
  const lang = document.documentElement.lang === 'en' ? 'en' : 'ar';
  el.textContent =
    lang === 'ar'
      ? `التصميم المعروض: ${chosen.nameAr} — اختر أيَّ تصميمٍ أدناه`
      : `Showing: ${chosen.name} — pick any design below`;
}

showPreset(chosen);
updateCaption();

// Language changes rewrite the preview's own words and caption too.
document.getElementById('lang-toggle')?.addEventListener('click', () => {
  fillPreviewText();
  updateCaption();
});

// The panel radius and border are sized from the stage's width, so a resize
// has to redraw them.
addEventListener('resize', () => showPreset(chosen));
