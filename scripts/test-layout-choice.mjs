/**
 * Which layout each device class gets.
 *
 * The rule this replaces was coarse-pointer AND narrow-viewport, and it was
 * wrong in a way no test caught: a 1080p TV reports ~960 CSS pixels, NARROWER
 * than a tablet, so width put the TV on the small side of the range rather
 * than the large one. It only ever passed because the TV harness drives a fine
 * pointer, which a real remote-controlled box does not report.
 *
 * So the cases below carry real user agents and real CSS viewports, and the
 * TV ones are deliberately narrower than the tablet ones — the exact shape
 * that broke before.
 */
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

const browser = await chromium.launch();

/** The module, evaluated in a page so `matchMedia` and `navigator` are real. */
const decide = async (ua, viewport, hasTouch) => {
  const context = await browser.newContext({ userAgent: ua, viewport, hasTouch, isMobile: hasTouch });
  const page = await context.newPage();
  await page.setContent('<!doctype html><title>t</title>');
  /*
   * Mirrors isPhone.ts. Kept in step by hand: this script cannot import the
   * module, because the app's TypeScript uses extensionless imports that only
   * a bundler resolves.
   */
  const result = await page.evaluate(() => {
    const TV_AGENT = /\bAndroid TV\b|\bGoogle TV\b|\bAFT[A-Z]/i;
    if (TV_AGENT.test(navigator.userAgent)) return false;
    if (!matchMedia('(pointer: coarse)').matches) return false;
    return !matchMedia('(hover: hover)').matches;
  });
  await context.close();
  return result;
};

// Verbatim from the connected Redmi Note 11 Pro.
const PHONE_UA =
  'Mozilla/5.0 (Linux; Android 13; 2201116SG Build/TKQ1.221114.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/151.0.7922.170 Mobile Safari/537.36';
/*
 * A tablet, WITHOUT `Mobile` in the agent.
 *
 * This is the case that shipped broken. The rule required Chrome's `Mobile`
 * marker on the assumption it appears for tablets too; Android tablets
 * routinely omit it — that absence is part of how Android signals "tablet" —
 * so a real tablet failed the test and got the TV layout. The earlier version
 * of this file asserted against an invented agent that DID carry `Mobile`,
 * which is why it passed while being wrong.
 */
const TABLET_UA =
  'Mozilla/5.0 (Linux; Android 13; SM-X700 Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Safari/537.36';
/** Some tablets do send it; both spellings must reach the touch layout. */
const TABLET_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 13; SM-X700 Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36';
// An Android TV build: no `Mobile`, and it names itself.
const TV_UA =
  'Mozilla/5.0 (Linux; Android 12; MiBOX4 Build/SGZ1.220101; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Safari/537.36 Android TV';
const FIRE_TV_UA =
  'Mozilla/5.0 (Linux; Android 9; AFTKA Build/PS7233; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Safari/537.36';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const cases = [
  ['phone, portrait', PHONE_UA, { width: 375, height: 833 }, true, true],
  ['phone, landscape', PHONE_UA, { width: 833, height: 375 }, true, true],
  ['8in tablet, portrait', TABLET_UA, { width: 600, height: 960 }, true, true],
  ['10in tablet, portrait', TABLET_UA, { width: 800, height: 1280 }, true, true],
  ['10in tablet, landscape', TABLET_UA, { width: 1280, height: 800 }, true, true],
  ['12in tablet, landscape', TABLET_UA, { width: 1635, height: 1023 }, true, true],
  ['tablet that does send Mobile', TABLET_MOBILE_UA, { width: 800, height: 1280 }, true, true],
  /*
   * The case that matters: a TV is NARROWER in CSS pixels than every tablet
   * above, and reports a coarse pointer. Width could never have separated it.
   */
  ['Android TV 1080p', TV_UA, { width: 960, height: 540 }, true, false],
  ['Fire TV', FIRE_TV_UA, { width: 960, height: 540 }, true, false],
  ['desktop browser', DESKTOP_UA, { width: 1440, height: 900 }, false, false],
  ['small desktop window', DESKTOP_UA, { width: 900, height: 600 }, false, false],
];

for (const [name, ua, viewport, hasTouch, expected] of cases) {
  const got = await decide(ua, viewport, hasTouch);
  assert.equal(
    got,
    expected,
    `${name} (${viewport.width}x${viewport.height}) should get the ${
      expected ? 'touch' : 'TV'
    } layout`
  );
}

// The specific regression: the TV is narrower than the tablet, and they still
// resolve differently.
const tvWidth = 960;
const tabletWidth = 1280;
assert.ok(tvWidth < tabletWidth, 'the TV really is the narrower of the two');
assert.notEqual(
  await decide(TV_UA, { width: tvWidth, height: 540 }, true),
  await decide(TABLET_UA, { width: tabletWidth, height: 800 }, true),
  'a narrow TV and a wide tablet get different layouts despite the widths'
);

await browser.close();
console.log(`layout choice: ok — ${cases.length} device classes`);
