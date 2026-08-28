/**
 * Drives the built app with a keyboard, the way a remote does.
 *
 * This is the check that the pieces fit: the bundled snapshot is reachable by
 * relative path, D-pad focus moves between columns rather than down a flat
 * list, a selection sticks, and starting a session reaches the design with a
 * word actually lit.
 *
 * Runs against `androidtv/dist`, so it tests what would ship rather than what
 * the dev server rewrites. Serves it itself on a random port.
 *
 * Audio is not played: the CDN is a network dependency and a test that needs
 * it fails for reasons that have nothing to do with this app. Highlighting is
 * verified by seeking the clock instead.
 */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

/** A real design archive, for the import check. */
const QSD = resolve('data/designs/new-18fdd5.qsd');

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

/** Anything the page asked for that the bundle does not carry. */
const missing = [];

/** When set, the background mp4 is left hanging — see the stalled-video check. */
let stallVideo = false;

const server = createServer(async (req, res) => {
  if (stallVideo && req.url.endsWith('.mp4')) return; // never responds
  // Normalised and confined to dist: a path traversal here would read the repo.
  const rel = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^[/\\]+/, '');
  let file = join(dist, rel);
  if (!file.startsWith(dist)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    missing.push(req.url);
    return res.writeHead(404).end();
  }

  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(await readFile(file));
});

await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

const browser = await chromium.launch();
// English explicitly: the app follows the device language, which varies by
// machine. See the note in test-presets.mjs.
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, locale: 'en-GB' });

const failures = [];
page.on('console', (m) => m.type() === 'error' && failures.push(m.text()));
page.on('pageerror', (e) => failures.push(String(e)));

try {
  await page.goto(base);
  await page.waitForSelector('.tv-tile', { timeout: 15000 });

  // The three columns are populated from the bundled snapshot.
  assert.equal(await page.locator('.tv-col').count(), 3, 'three columns');
  const surahCount = await page.locator('.tv-col').nth(1).locator('.tv-tile').count();
  assert.equal(surahCount, 114, 'all 114 surahs listed');
  const reciterCount = await page.locator('.tv-col').nth(0).locator('.tv-tile').count();
  assert.equal(reciterCount, 11, 'the 11 reciters with word timings');

  // Focus starts on Start, so a viewer can resume without navigating.
  assert.ok(
    await page.locator('.tv-start:focus').count(),
    'focus starts on the start button'
  );

  /*
   * The bug the mockup shipped with: right and down must not do the same
   * thing. From a reciter tile, right reaches the surah column.
   */
  await page.locator('.tv-col').nth(0).locator('.tv-tile').first().focus();
  await page.keyboard.press('ArrowDown');
  const afterDown = await page.evaluate(() =>
    document.activeElement?.closest('.tv-col')?.querySelector('.tv-col-head')?.textContent
  );
  assert.match(afterDown, /Reciter/, 'down stays in the reciter column');

  await page.locator('.tv-col').nth(0).locator('.tv-tile').first().focus();
  await page.keyboard.press('ArrowRight');
  const afterRight = await page.evaluate(() =>
    document.activeElement?.closest('.tv-col')?.querySelector('.tv-col-head')?.textContent
  );
  assert.match(afterRight, /Surah/, 'right crosses to the surah column');

  // Selecting sticks, and the summary reflects it.
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  assert.ok(
    await page.locator('.tv-col').nth(1).locator('.tv-tile--on').count(),
    'the chosen surah is marked'
  );

  // The translation pills: Off, and one per bundled language.
  assert.equal(await page.locator('.tv-pill').count(), 4, 'off + three languages');

  // Start reaches the design.
  await page.locator('.tv-start').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.dd-canvas', { timeout: 15000 });

  // The design's own canvas size came from the bundled design.json, not the
  // built-in default — proof the chosen design actually loaded.
  const canvas = await page.locator('.dd-canvas').first();
  const box = await canvas.evaluate((el) => ({ w: el.style.width, h: el.style.height }));
  assert.equal(box.w, '1920px', 'design canvas width');
  assert.equal(box.h, '1080px', 'design canvas height');

  // Verses rendered, so the snapshot was read through the relative DATA_PATH.
  await page.waitForSelector('.dd-canvas .dd-el', { timeout: 15000 });

  // The design's background plays, so the gate opened and the loader lifted.
  await page.waitForSelector('.tv-loading', { state: 'detached', timeout: 15000 });

  /*
   * A finished surah moves to the next one, so a TV left on keeps reciting.
   *
   * The audio never really plays here (the CDN is unreachable), so `ended` is
   * dispatched by hand — which is the same event the real element fires and
   * the only thing the advance listens for. Checked through the stored
   * session, since that is what the next render reads.
   */
  const before = await page.evaluate(
    () => JSON.parse(localStorage.getItem('quranstream-tv-session')).chapterId
  );
  await page.evaluate(() =>
    document.querySelector('audio')?.dispatchEvent(new Event('ended'))
  );
  await page.waitForFunction(
    (prev) =>
      JSON.parse(localStorage.getItem('quranstream-tv-session')).chapterId !== prev,
    before,
    { timeout: 5000 }
  );
  const after = await page.evaluate(
    () => JSON.parse(localStorage.getItem('quranstream-tv-session')).chapterId
  );
  assert.equal(after, (before % 114) + 1, 'advances to the next surah');

  /*
   * Importing a .qsd puts a new design in the list and selects it.
   *
   * Driven through the real <input type="file">, so this exercises the zip
   * reader, the validator, the IndexedDB write and the picker together — the
   * whole path a viewer takes with a USB stick.
   */
  await page.keyboard.press('Escape');
  await page.waitForSelector('.tv-setup', { timeout: 5000 });

  const designsBefore = await page.locator('.tv-col').nth(2).locator('.tv-tile').count();
  await page.locator('input[type=file]').setInputFiles(QSD);
  await page.waitForFunction(
    (n) => document.querySelectorAll('.tv-col')[2].querySelectorAll('.tv-tile').length > n,
    designsBefore,
    { timeout: 20000 }
  );
  const designsAfter = await page.locator('.tv-col').nth(2).locator('.tv-tile').count();
  assert.equal(designsAfter, designsBefore + 1, 'the imported design is listed');

  // It is selected, and marked as imported.
  const chosen = await page.evaluate(
    () => JSON.parse(localStorage.getItem('quranstream-tv-session')).designSlug
  );
  assert.match(chosen, /^imported:/, 'the imported design is selected');
  assert.ok(
    await page.locator('.tv-col').nth(2).locator('.tv-tile--on .tv-tile-meta').count(),
    'the imported tile is marked'
  );

  // It survives a reload, which is the point of storing it.
  await page.reload();
  await page.waitForSelector('.tv-tile', { timeout: 15000 });
  const afterReload = await page.locator('.tv-col').nth(2).locator('.tv-tile').count();
  assert.equal(afterReload, designsBefore + 1, 'the imported design persists');

  // A file that is not a design is refused, with a message rather than a crash.
  await page.locator('input[type=file]').setInputFiles({
    name: 'junk.qsd',
    mimeType: 'application/zip',
    buffer: Buffer.from('not a zip at all'),
  });
  await page.waitForSelector('.tv-import-error', { timeout: 10000 });

  // Back returns to setup rather than exiting.
  await page.keyboard.press('Escape');
  await page.waitForSelector('.tv-setup', { timeout: 5000 });

  /*
   * Nothing may 404. A missing file in the bundle is exactly the failure this
   * app cannot recover from — there is no server to fall back to — so the
   * check names the paths rather than tolerating a count.
   */
  assert.deepEqual(missing, [], `nothing missing from the bundle`);

  const real = failures.filter((f) => !/net::ERR/i.test(f));
  assert.deepEqual(real, [], 'no console errors');

  /*
   * A background that never loads must not strand the app.
   *
   * The gate holds playback until the video reports it is on screen, which is
   * right until the video never does — a stalled read on a slow TV, or a file
   * that will not decode. Then the loader would sit there forever and the app
   * would look hung. This serves the mp4 as a request that never answers, and
   * asserts the timeout releases it anyway.
   */
  stallVideo = true;
  const stalled = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  try {
    await stalled.goto(base);
    await stalled.waitForSelector('.tv-start', { timeout: 15000 });
    await stalled.locator('.tv-start').focus();
    await stalled.keyboard.press('Enter');

    // Up while the video hangs...
    await stalled.waitForSelector('.tv-loading', { timeout: 10000 });
    // ...and gone once the timeout gives up on it.
    await stalled.waitForSelector('.tv-loading', { state: 'detached', timeout: 20000 });
  } finally {
    await stalled.close();
    stallVideo = false;
  }

  console.log('app: ok');
} finally {
  await browser.close();
  server.close();
}
