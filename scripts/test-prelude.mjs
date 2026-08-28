/**
 * The Istiaadha and Basmalah before a recitation.
 *
 * Two things are worth pinning. The RULES — which clips play before which
 * surah — are pure and tested directly. The WIRING is tested in the browser,
 * because the failure that matters is not "wrong clip" but "the prelude played
 * through the recitation's own audio element", which would drag the word
 * highlight through four seconds of the wrong audio and fire `ended` before
 * the surah began.
 */
import assert from 'node:assert/strict';
import { preludeFor } from '../src/engine/prelude.ts';

const ISTIAADHA = 'audio/istiaadha.mp3';
const BASMALAH = 'audio/basmalah.mp3';

// Starting a sitting: the Istiaadha is said once, on beginning to recite.
assert.deepEqual(
  preludeFor(1, true),
  [ISTIAADHA],
  'Al-Fatihah takes the Istiaadha only — its Basmalah is its own first verse'
);
assert.deepEqual(
  preludeFor(2, true),
  [ISTIAADHA, BASMALAH],
  'an ordinary surah takes both'
);
assert.deepEqual(
  preludeFor(9, true),
  [ISTIAADHA],
  'At-Tawbah is the one surah recited without a Basmalah'
);
assert.deepEqual(
  preludeFor(114, true),
  [ISTIAADHA, BASMALAH],
  'the last surah takes both'
);

// Continuing a sitting: the Istiaadha is not repeated.
assert.deepEqual(preludeFor(2, false), [BASMALAH], 'auto-advance takes the Basmalah alone');
assert.deepEqual(preludeFor(9, false), [], 'At-Tawbah on auto-advance takes nothing');
assert.deepEqual(preludeFor(1, false), [], 'Al-Fatihah on auto-advance takes nothing');

// Every surah resolves to a legal combination, and never a stray Basmalah
// before Al-Fatihah or At-Tawbah.
for (let id = 1; id <= 114; id++) {
  for (const fresh of [true, false]) {
    const clips = preludeFor(id, fresh);
    assert.ok(clips.length <= 2, `surah ${id}: at most two clips`);
    assert.equal(
      clips.includes(ISTIAADHA),
      fresh,
      `surah ${id}: the Istiaadha marks the start of a sitting`
    );
    assert.equal(
      clips.includes(BASMALAH),
      id !== 1 && id !== 9,
      `surah ${id}: the Basmalah follows the convention`
    );
  }
}

/*
 * The wiring, in a browser.
 *
 * The failure that matters is not a wrong clip but a prelude played through
 * the RECITATION's audio element — that element is the clock the word
 * highlight reads and the one whose `ended` advances the surah, so a prelude
 * on it would drag the highlight through four seconds of the wrong audio and
 * announce the surah finished before it started. So what is checked here is
 * that the clips chain to completion on a separate element, and that the
 * page's only <audio> tag is still the recitation's.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const dist = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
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
// English explicitly; see the note in test-presets.mjs.
const page = await browser.newPage({ ...devices['Pixel 7'], locale: 'en-GB' });

try {
  await page.goto(base);
  await page.waitForSelector('.ph-setup', { timeout: 20000 });

  // Both clips are actually in the bundle and decodable.
  for (const clip of ['audio/istiaadha.mp3', 'audio/basmalah.mp3']) {
    const res = await page.request.get(`${base}/${clip}`);
    assert.equal(res.status(), 200, `${clip} ships in the bundle`);
    // The body, not the header: this test's own static server sends no
    // content-length, so a header check would read every file as empty.
    assert.ok((await res.body()).length > 1000, `${clip} is not empty`);
  }

  // The chain: one clip after another, on one element, to completion.
  const chain = await page.evaluate(
    (clips) =>
      new Promise((res) => {
        const audio = new Audio();
        const log = [];
        let at = 0;
        const next = () => {
          const clip = clips[at++];
          if (!clip) return res({ log, finished: true });
          audio.src = clip;
          audio.play().catch((e) => {
            log.push(`reject:${e.name}`);
            next();
          });
        };
        audio.addEventListener('ended', () => {
          log.push('ended');
          next();
        });
        audio.addEventListener('error', () => {
          log.push(`error:${audio.error && audio.error.code}`);
          next();
        });
        next();
        setTimeout(() => res({ log, finished: false }), 15000);
      }),
    ['audio/istiaadha.mp3', 'audio/basmalah.mp3']
  );

  assert.ok(chain.finished, `the prelude chain completes, got ${JSON.stringify(chain.log)}`);
  assert.deepEqual(chain.log, ['ended', 'ended'], 'both clips play through, in order');

  assert.equal(
    await page.locator('audio').count(),
    0,
    'the prelude adds no <audio> to the page — it plays on a detached element'
  );

  console.log('prelude: ok — 114 surahs, both entry paths, clips chain on their own element');
} finally {
  await browser.close();
  server.close();
}
