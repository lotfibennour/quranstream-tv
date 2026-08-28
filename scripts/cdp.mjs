/**
 * Evaluates an expression in the running Android WebView.
 *
 * Debug aid, not part of the test suite. `adb forward tcp:9333
 * localabstract:webview_devtools_remote_<pid>` exposes the WebView's devtools
 * socket; Playwright attaches to it over CDP, which is the same protocol
 * Chrome's inspector uses. Usage: node cdp.mjs "<js expression>"
 *
 * This is how the video bug gets diagnosed on the DEVICE rather than in a
 * desktop Chromium that behaves differently.
 */
import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP('http://localhost:9333');
const context = browser.contexts()[0];
const page = context.pages()[0];

page.on('console', (m) => console.log('CONSOLE', m.type(), m.text()));
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));

const result = await page.evaluate(process.argv[2]);
console.log(JSON.stringify(result, null, 2));

await browser.close();
