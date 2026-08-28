# QuranStream TV

A Quran recitation player for Android phones, tablets and TV devices. The
Arabic text is shown in full, and **each word is highlighted at the moment the
reciter says it** — word by word, not verse by verse — so you can follow along
while reading, memorising, or listening.

Built with [Tauri v2](https://tauri.app), React and TypeScript. One APK serves
phones, tablets and Android TV; the layout is chosen at runtime.

## What it does

- **Word-level synchronisation.** The current word lights up as it is recited,
  which is what makes it possible to keep your place through a long surah.
- **Translations in step.** English, French and Spanish, shown beneath the
  Arabic and following the recitation.
- **Works offline.** The complete Quran text, the translations and the word
  timings are bundled in the app. Only the recitation audio streams.
- **Designed backgrounds.** Still photography and gentle motion, adjustable, or
  bring your own.
- **Built for the remote.** Full screen and D-pad navigable on Android TV;
  turns to landscape automatically on a phone.
- **No accounts, no ads, no tracking.** Nothing is collected. See the
  [privacy policy](docs/privacy-policy.html).

## Building

Requires Node 20+, the Rust toolchain, and the Android SDK with NDK 28.

```sh
npm install
npm run dev            # browser, http://localhost:5174
npm run android        # on a connected device
```

### Release builds

Both are release-signed and need a keystore — see below.

```sh
npm run android:apk     # test APK, both ABIs, sideloadable
npm run android:bundle  # .aab for Play
```

Outputs land in `src-tauri/gen/android/app/build/outputs/`.

### Signing

`src-tauri/gen/` is generated and gitignored, so the signing material is not in
this repo. Create it once:

```sh
keytool -genkeypair -v -keystore src-tauri/gen/android/upload-keystore.jks \
  -alias upload -keyalg RSA -keysize 4096 -validity 10000
```

Then write `src-tauri/gen/android/keystore.properties`:

```properties
storeFile=upload-keystore.jks
storePassword=…
keyAlias=upload
keyPassword=…
```

> **Back the keystore up off-machine.** Lose it and the app can never be updated
> on Play under the same listing.

## Layout

| Path | What |
|---|---|
| `src/` | The app — player, designer, and the timing engine |
| `src/engine/` | Audio clock and word-timing lookup |
| `src-tauri/` | Tauri shell; `src/lib.rs` holds the Android entry point |
| `src-tauri/android-res/` | Splash artwork, replayed into the generated project |
| `scripts/android-splash.mjs` | Installs the splash — `gen/` is regenerated, so this reapplies it |
| `public/data/` | The Quran snapshot: text, translations, word timings |
| `public/designs/` | Bundled backgrounds |

### Why `android-splash.mjs` exists

`tauri android init` regenerates `src-tauri/gen/android` from scratch, which
wipes anything edited there — including the launch theme and `MainActivity.kt`.
The branded splash lives in `src-tauri/android-res/`, which is tracked, and that
script replays it into the generated project. It is chained onto every build
script so a release cannot ship the default splash by accident.

## Credits

Quran text, translations and recitation timings from
[Quran.com](https://quran.com). Recitation audio is streamed from their CDN.

## Licence

**GNU General Public License v3.0 or later** — see [LICENSE](LICENSE).

This program is free software: you may redistribute it and modify it under the
terms of the GPL as published by the Free Software Foundation, either version 3
or (at your option) any later version. It is distributed in the hope that it
will be useful, but **without any warranty** — without even the implied warranty
of merchantability or fitness for a particular purpose.

The Qur’an text, the translations and the recitation audio are not covered by
this licence; they remain under the terms of their own sources
([Quran.com](https://quran.com)).
