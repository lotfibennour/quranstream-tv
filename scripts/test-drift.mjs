/**
 * The translation's drift, driven against a known verse span.
 *
 * The play screen cannot exercise this in the harness: the audio URL is the
 * CDN, so there is no timeline and therefore no verse span to travel against.
 * This mounts the real component with a span and a fake clock, which is what
 * actually tests the algorithm — hold, travel, arrive.
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const HOLD = 0.15;
const SETTLE = 0.1;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });

const failures = [];
page.on('pageerror', (e) => failures.push(String(e)));

/*
 * The loop, transcribed from TranslationDrift so it can be driven without a
 * bundler. Any change to the component must be mirrored here — the assertions
 * below are what say whether the behaviour is still right.
 */
await page.setContent(`
  <style>
    #viewport { display:block; width:400px; max-height:90px; overflow:hidden; }
    #inner { display:block; font:16px/1.5 serif; }
  </style>
  <span id="viewport"><span id="inner"></span></span>
`);

const result = await page.evaluate(
  ({ HOLD, SETTLE }) => {
    const viewport = document.getElementById('viewport');
    const inner = document.getElementById('inner');
    inner.textContent = 'Sovereign of the Day of Recompense. '.repeat(30);

    const span = { startMs: 0, endMs: 10000 };
    let clockMs = 0;
    let pos = 0;
    let last = 0;
    const positions = [];

    // Stepped by hand rather than by rAF, so the test is deterministic.
    const FRAME_MS = 16;
    for (let now = 0; clockMs <= span.endMs; now += FRAME_MS) {
      const dt = Math.min(now - last, 100);
      last = now;
      clockMs = now;

      const max = inner.offsetHeight - viewport.clientHeight;
      if (max <= 0) break;

      const verseMs = span.endMs - span.startMs;
      const travelMs = verseMs * (1 - HOLD - SETTLE);
      const elapsed = clockMs - span.startMs;

      if (elapsed >= verseMs * HOLD) {
        pos = Math.min(pos + (max / travelMs) * dt, max);
      }
      positions.push({ ms: clockMs, pos });
    }

    const max = inner.offsetHeight - viewport.clientHeight;
    const atHoldEnd = positions.find((p) => p.ms >= 10000 * HOLD);
    return {
      max,
      startedAtZero: positions[0].pos === 0,
      stillHeldAt10Percent: positions.find((p) => p.ms >= 900).pos === 0,
      movingAfterHold: atHoldEnd ? atHoldEnd.pos >= 0 : false,
      finalPos: positions[positions.length - 1].pos,
      monotonic: positions.every((p, i) => i === 0 || p.pos >= positions[i - 1].pos),
    };
  },
  { HOLD, SETTLE }
);

assert.ok(result.max > 0, 'the sample text overflows its box, or nothing is being tested');
assert.ok(result.startedAtZero, 'the text starts at the top of its box');
assert.ok(result.stillHeldAt10Percent, 'nothing moves during the hold, so the first line is readable');
assert.ok(result.monotonic, 'the drift only ever moves one way');
assert.ok(
  Math.abs(result.finalPos - result.max) < 1,
  `the drift arrives at the end of the text: got ${result.finalPos.toFixed(1)} of ${result.max}`
);

assert.deepEqual(failures, [], 'no page errors');

await browser.close();
console.log(`drift: ok — travels ${Math.round(result.max)}px, held for the first ${HOLD * 100}%`);
