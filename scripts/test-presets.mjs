/**
 * The 30 presets: shape, uniqueness, contrast, and what applying one does.
 *
 * Driven through the real designer in a browser rather than by importing the
 * module. Presets are browser-only — nothing on the server imports them, so
 * the server build never emits them, and `--experimental-strip-types` cannot
 * load the source either, because the shared design modules use extensionless
 * imports that only a bundler resolves. Tapping the actual tiles tests the
 * bundle that ships, which is the thing worth testing anyway.
 *
 * Contrast is the part most worth automating. A preset promises a legible
 * pairing — that is the whole reason its text colours travel with its panel —
 * and that promise rots silently the moment someone tweaks a fill.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

const dist = resolve(fileURLToPath(new URL('../dist', import.meta.url)));

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
};

const server = createServer(async (req, res) => {
  const rel = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^[/\\]+/, '');
  let file = join(dist, rel);
  if (!file.startsWith(dist)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(await readFile(file));
});

await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

const browser = await chromium.launch();
/*
 * English, explicitly.
 *
 * The app follows the device language, and this machine may be set to any of
 * the four it supports — so without pinning the locale these assertions would
 * pass or fail depending on whose computer ran them. The language switcher
 * itself is covered in test-phone.mjs.
 */
const context = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-GB' });
const page = await context.newPage();

const failures = [];
page.on('console', (m) => m.type() === 'error' && failures.push(m.text()));
page.on('pageerror', (e) => failures.push(String(e)));

/** sRGB hex to relative luminance, per WCAG 2.1. */
function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  assert.ok(m, `not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  const channel = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
}

const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** `rgb(r, g, b)` as computed by the browser, back to `#rrggbb`. */
function toHex(rgb) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb);
  if (!m) return null;
  return (
    '#' +
    [1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, '0')).join('')
  );
}

try {
  await page.goto(base);
  await page.waitForSelector('.ph-setup', { timeout: 20000 });
  // The designer is the Design TAB now, not a button on the setup screen.
  await page.locator('.ph-tabbtn', { hasText: 'Design' }).tap();
  await page.waitForSelector('.de-canvas', { timeout: 20000 });

  // Presets is the tab the designer opens on.
  await page.waitForSelector('.dz-presets', { timeout: 5000 });

  const tiles = page.locator('.dz-preset');
  const count = await tiles.count();
  assert.equal(count, 30, `there are 30 presets, got ${count}`);

  const names = await tiles.locator('.dz-preset-name').allTextContents();
  assert.equal(new Set(names).size, 30, 'every preset has a distinct name');

  /*
   * Every tile's sample letters against its own swatch.
   *
   * This is the picker's own promise made visible: the letters are drawn in
   * the preset's label colour on its own ground, so an unreadable tile is an
   * unreadable panel.
   */
  const swatches = await page.locator('.dz-preset-swatch').evaluateAll((nodes) =>
    nodes.map((n) => {
      const letters = n.querySelector('span');
      return {
        background: getComputedStyle(n).backgroundImage,
        colour: letters ? getComputedStyle(letters).color : null,
        borderColour: getComputedStyle(n).borderColor,
      };
    })
  );

  for (const [i, sw] of swatches.entries()) {
    assert.ok(
      sw.background.includes('gradient'),
      `${names[i]}: the swatch draws the preset's own colours`
    );
    // The first gradient stop is the panel's ground.
    const stop = /rgba?\([^)]+\)/.exec(sw.background);
    const ground = stop && toHex(stop[0]);
    const label = toHex(sw.colour);
    if (ground && label) {
      const ratio = contrast(label, ground);
      assert.ok(
        ratio >= 4.5,
        `${names[i]}: label text is legible on its panel — ${ratio.toFixed(2)}:1, want 4.5:1`
      );
    }
  }

  /*
   * Applying one: the fixed layout, and panels on all four elements.
   */
  await tiles.first().tap();
  await page.waitForTimeout(300);

  const applied = await page.evaluate(() => {
    const read = (label) => {
      const layer = [...document.querySelectorAll('.design-layer')].find(
        (l) => (l.querySelector('.design-layer-label') || {}).textContent === label
      );
      if (!layer) return null;
      const content = layer.querySelector('.design-layer-content');
      return {
        x: parseFloat(layer.style.left),
        y: parseFloat(layer.style.top),
        w: parseFloat(layer.style.width),
        h: parseFloat(layer.style.height),
        // The panel is a positioned div the element renders behind its text.
        hasPanel: !!(content && content.querySelector('div')),
      };
    };
    return {
      reciter: read('Reciter name'),
      surah: read('Surah name'),
      arabic: read('Arabic text'),
      translation: read('Translation'),
    };
  });

  for (const [id, box] of Object.entries(applied)) {
    assert.ok(box, `${id} is on the canvas after applying a preset`);
    assert.ok(box.hasPanel, `${id} gets the preset's panel`);
  }

  // The fixed arrangement the presets promise.
  assert.ok(
    applied.reciter.x < applied.surah.x,
    'the reciter name sits left of the surah name'
  );
  assert.equal(applied.reciter.y, applied.surah.y, 'the two labels share a baseline');
  assert.ok(
    applied.arabic.y > applied.reciter.y + applied.reciter.h,
    'the recitation is below both labels'
  );
  assert.ok(
    applied.translation.y >= applied.arabic.y + applied.arabic.h,
    'the translation is directly below the recitation'
  );

  /*
   * A second preset restyles without rearranging: that is what makes the 30
   * comparable rather than 30 different layouts.
   */
  const first = { ...applied.arabic };
  await tiles.nth(12).tap();
  await page.waitForTimeout(300);
  const second = await page.evaluate(() => {
    const layer = [...document.querySelectorAll('.design-layer')].find(
      (l) => (l.querySelector('.design-layer-label') || {}).textContent === 'Arabic text'
    );
    return { x: parseFloat(layer.style.left), y: parseFloat(layer.style.top) };
  });
  assert.equal(second.x, first.x, 'switching presets does not move anything');
  assert.equal(second.y, first.y, 'switching presets does not move anything');

  /*
   * The drop follows the translation setting LIVE.
   *
   * This is the part that has to be right: the preset is applied ONCE, with
   * the translation on, and the stored design never changes afterwards.
   * Switching the translation off must still move the block, because the
   * offset is computed when the design is drawn rather than written into its
   * geometry. An earlier version baked the shift in at the moment the preset
   * was tapped, which left the layout stale the moment the setting changed.
   */
  /*
   * Wait out the editor's 600ms save debounce before leaving.
   *
   * Tapping Back sooner navigates away before the overlay is written, so the
   * player opens the ORIGINAL bundled design and the drop cannot be observed
   * at all — which looked exactly like the drop being broken.
   */
  await page.waitForTimeout(1400);
  await page.locator('.ph-tabbtn', { hasText: 'Recitation' }).tap();
  await page.waitForTimeout(300);

  /** Play, read where each element is actually drawn, come back. */
  const played = async () => {
    await page.setViewportSize({ width: 900, height: 420 });
    await page.locator('.ph-start').tap();
    await page.waitForSelector('.dd-canvas', { timeout: 25000 });
    await page.waitForTimeout(2500);
    const seen = await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('.dd-el')].map((e) => [
          e.dataset.el,
          parseFloat(e.style.top),
        ])
      )
    );
    await page.keyboard.press('Escape');
    await page.waitForSelector('.ph-setup', { timeout: 10000 });
    await page.setViewportSize({ width: 412, height: 915 });
    return seen;
  };

  const on = await played();
  // The first pill is "Off".
  await page.locator('.ph-pill').first().tap();
  await page.waitForTimeout(300);
  const off = await played();

  assert.ok(off.reciter > on.reciter, 'the labels drop when the translation goes off');
  assert.equal(
    off.arabic - on.arabic,
    off.reciter - on.reciter,
    'everything drops by the same amount, so the block keeps its shape'
  );
  assert.equal(
    off.surah - on.surah,
    off.reciter - on.reciter,
    'both labels drop together'
  );
  assert.equal(on.translation, undefined, 'no translation is drawn either way');

  assert.deepEqual(failures, [], 'no page errors');
  console.log(
    'presets: ok — 30 tiles, contrast checked, layout fixed, drop follows the setting'
  );
} finally {
  await browser.close();
  server.close();
}
