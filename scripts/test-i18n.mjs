/**
 * The interface languages: complete, consistent, and interpolating the same.
 *
 * What rots here is coverage. A key added to English and forgotten in the
 * other three falls back silently, so the screen is half-translated and
 * nothing says so — which is exactly the failure a person notices last and a
 * test notices instantly.
 *
 * The placeholder check matters as much: `{n}` missing from a translated
 * string does not throw, it just quietly drops the number, leaving "Size ·"
 * with nothing after it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('androidtv/src/i18n.ts', 'utf8');

/** The keys of one dictionary literal, by the name it is declared under. */
function dictionary(name) {
  const start = src.indexOf(`const ${name}`);
  assert.ok(start > 0, `no dictionary named ${name}`);
  const open = src.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const body = src.slice(open, end);

  const out = new Map();
  // Keys are always quoted in this file, and values are single-quoted strings
  // that may run across lines.
  const re = /'([\w.-]+)':\s*\n?\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;
  let m;
  while ((m = re.exec(body))) out.set(m[1], m[2]);
  return out;
}

const langs = ['en', 'ar', 'fr', 'es'];
const dicts = Object.fromEntries(langs.map((l) => [l, dictionary(l)]));

const enKeys = [...dicts.en.keys()];
assert.ok(enKeys.length > 40, `English carries the keys, got ${enKeys.length}`);

for (const lang of langs.slice(1)) {
  const d = dicts[lang];

  const missing = enKeys.filter((k) => !d.has(k));
  assert.deepEqual(missing, [], `${lang} is missing: ${missing.join(', ')}`);

  const extra = [...d.keys()].filter((k) => !dicts.en.has(k));
  assert.deepEqual(extra, [], `${lang} has keys English does not: ${extra.join(', ')}`);

  /*
   * Placeholders must survive translation. A `{n}` dropped from a string does
   * not throw — the number simply vanishes from the label.
   */
  for (const key of enKeys) {
    const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
    assert.deepEqual(
      holes(d.get(key)),
      holes(dicts.en.get(key)),
      `${lang}:${key} does not carry the same placeholders as English`
    );
  }
}

/*
 * Every motion has a label, and every element has a name — those two sets are
 * defined elsewhere, so a new one added there must not leave a raw key on
 * screen here.
 */
const motions = ['none', 'zoom-in', 'zoom-out', 'breathe', 'pan', 'dust', 'snow', 'stars', 'beams', 'glow'];
for (const m of motions) {
  assert.ok(dicts.en.has(`motion.${m}`), `no label for the ${m} motion`);
}
for (const el of ['arabic', 'translation', 'surah', 'reciter', 'ayah']) {
  assert.ok(dicts.en.has(`el.${el}`), `no name for the ${el} element`);
}

console.log(`i18n: ok — ${enKeys.length} keys × ${langs.length} languages`);
