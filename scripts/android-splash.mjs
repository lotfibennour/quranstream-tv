/**
 * Copies the branded splash resources into the generated Android project and
 * points the launch theme at them.
 *
 * src-tauri/gen/android is gitignored and rewritten by `tauri android init`, so
 * nothing edited there survives. The sources live in src-tauri/android-res,
 * which is tracked; this script replays them. Run it after any regen — and it
 * runs from the build scripts so a release build cannot forget.
 *
 * Idempotent: it strips what it added before adding it again, so repeated
 * builds do not accumulate duplicate theme items.
 */
import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../src-tauri/android-res');
const res = resolve(here, '../src-tauri/gen/android/app/src/main/res');

if (!existsSync(res)) {
  console.error(`No generated Android project at ${res}\nRun \`tauri android init\` first.`);
  process.exit(1);
}

// Drop splash art this script wrote on an earlier run before copying the
// current set in. `cp` only adds, so art that moved between qualifier folders
// would otherwise leave the old copy behind, still winning for its qualifier.
for (const d of await readdir(res)) {
  if (d.startsWith('drawable') && d !== 'drawable') {
    await rm(join(res, d, 'splash.png'), { force: true });
  }
}

await cp(src, res, { recursive: true });

const ICON = /[ \t]*<item name="windowSplashScreenAnimatedIcon">[^<]*<\/item>\r?\n/g;
const ADDED = /[ \t]*<item name="android:windowBackground">@drawable\/splash_screen<\/item>\r?\n/g;
const BG = /[ \t]*<item name="windowSplashScreenBackground">[^<]*<\/item>/g;

// Point the launch theme at the artwork.
//
// core-splashscreen draws its own window over android:windowBackground, filled
// with windowSplashScreenBackground plus a masked icon. Left at a flat colour
// that window is what is actually seen, so the art behind it reads as dimmed —
// white border measuring near-black on device. The icon is dropped because the
// API circle-masks it over art that already contains a logo.
for (const f of ['values/themes.xml', 'values-night/themes.xml']) {
  const p = join(res, f);
  if (!existsSync(p)) continue;
  const s = await readFile(p, 'utf8');
  const patched = s
    .replace(ICON, '')
    .replace(ADDED, '')
    .replace(
      BG,
      '        <item name="windowSplashScreenBackground">@color/splash_art_background</item>\n'
        + '        <item name="android:windowBackground">@drawable/splash_screen</item>',
    );
  await writeFile(p, patched);
  console.log(`patched ${f}`);
}
// Hold the splash on screen. MainActivity.kt is generated too, so this edit
// has to be replayed like the resources; installSplashScreen() alone dismisses
// as soon as the first frame is ready, which measured ~400ms on a phone.
const activity = join(
  res, '../java/app/quranstream/tv/MainActivity.kt',
);
if (existsSync(activity)) {
  const s = await readFile(activity, 'utf8');
  if (!s.includes('setKeepOnScreenCondition')) {
    const hold = `val splash = installSplashScreen()

    var holding = true
    window.decorView.postDelayed(
      { holding = false },
      resources.getInteger(R.integer.splash_hold_ms).toLong(),
    )
    splash.setKeepOnScreenCondition { holding }`;
    await writeFile(activity, s.replace('installSplashScreen()', hold));
    console.log('patched MainActivity.kt');
  }
}

console.log('splash resources installed');
