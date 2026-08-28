/**
 * Animated wallpapers: choosing one, and every effect drawing what it should.
 *
 * The failure worth guarding is not "the effect looks wrong" — no test judges
 * that — but "the effect is not running at all", which is silent: a still
 * wallpaper with a dead animation looks exactly like one with motion set to
 * None. So each treatment is checked for the thing that proves it is live: a
 * running CSS animation for the transforms, painted and CHANGING pixels for
 * the particle fields, and a present overlay for the two washes.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

const dist = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const WALLPAPER = resolve('data/designs/masjid-al-haram/preview.jpg');

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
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

const openTab = async (name) => {
  await page.locator('.dz-tab', { hasText: name }).tap();
  await page.waitForTimeout(200);
};

const pickMotion = async (label) => {
  await page.locator('.dz-motion', { hasText: new RegExp(`^${label}$`) }).tap();
  await page.waitForTimeout(400);
};

try {
  await page.goto(base);
  await page.waitForSelector('.ph-setup', { timeout: 20000 });
  // The designer is the Design TAB now, not a button on the setup screen.
  await page.locator('.ph-tabbtn', { hasText: 'Design' }).tap();
  await page.waitForSelector('.de-canvas', { timeout: 20000 });

  await openTab('Background');

  /*
   * Motion is offered for a wallpaper only. A video already moves, and a drift
   * laid over footage fights it — so the controls must not be there yet.
   */
  assert.equal(
    await page.locator('.dz-motion').count(),
    0,
    'no motion controls while the background is a video'
  );

  await page
    .locator('input[type=file][accept^="image"]')
    .first()
    .setInputFiles(WALLPAPER);
  await page.waitForFunction(() => !!document.querySelector('.bgm-img'), null, {
    timeout: 15000,
  });

  assert.equal(await page.locator('.dz-motion').count(), 10, 'ten motions are offered');
  assert.ok(
    await page.locator('.de-bg--still').count(),
    'the wallpaper replaces the video element rather than sitting beside it'
  );

  // The transform treatments run a real, named animation on the image itself.
  for (const [label, keyframes] of [
    ['Zoom in', 'bgm-zoom-in'],
    ['Zoom out', 'bgm-zoom-out'],
    ['Breathe', 'bgm-breathe'],
    ['Pan', 'bgm-pan'],
  ]) {
    await pickMotion(label);
    const anim = await page
      .locator('.bgm-img')
      .evaluate((el) => getComputedStyle(el).animationName);
    assert.equal(anim, keyframes, `${label} animates the wallpaper`);
  }

  // The washes are overlays, and must not also animate the picture.
  for (const [label, selector] of [
    ['Beams', '.bgm-beams'],
    ['Glow', '.bgm-glow'],
  ]) {
    await pickMotion(label);
    assert.equal(await page.locator(selector).count(), 1, `${label} draws its overlay`);
    assert.equal(
      await page.locator('.bgm-img').evaluate((el) => getComputedStyle(el).animationName),
      'none',
      `${label} leaves the picture itself alone`
    );
  }

  /*
   * The particle fields: painted, and still changing a moment later.
   *
   * Both halves matter. A canvas that paints once and freezes looks identical
   * to a working one in a screenshot, and is the exact way this feature dies
   * quietly.
   */
  for (const label of ['Dust', 'Snow', 'Stars']) {
    await pickMotion(label);
    await page.waitForTimeout(600);

    const field = await page.evaluate(
      () =>
        new Promise((res) => {
          const c = document.querySelector('.bgm-canvas');
          if (!c) return res(null);
          const ctx = c.getContext('2d', { willReadFrequently: true });
          const lit = () => {
            const d = ctx.getImageData(0, 0, c.width, c.height).data;
            let n = 0;
            for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++;
            return n;
          };
          const first = lit();
          setTimeout(() => res({ first, second: lit() }), 1200);
        })
    );

    assert.ok(field, `${label} draws onto a canvas`);
    assert.ok(field.first > 0, `${label} actually paints particles`);
    assert.notEqual(field.second, field.first, `${label} keeps moving`);
  }

  // None means none: no canvas, no overlay, no animation.
  await pickMotion('None');
  assert.equal(await page.locator('.bgm-canvas').count(), 0, 'None draws no particles');
  assert.equal(await page.locator('.bgm-beams, .bgm-glow').count(), 0, 'None draws no wash');
  assert.equal(
    await page.locator('.bgm-img').evaluate((el) => getComputedStyle(el).animationName),
    'none',
    'None leaves the wallpaper still'
  );

  assert.deepEqual(failures, [], 'no page errors');
  console.log('motion: ok — 10 treatments, particles verified moving');
} finally {
  await browser.close();
  server.close();
}
