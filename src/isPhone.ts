/**
 * Whether to lay out for touch — a phone or a tablet — rather than for a TV.
 *
 * One APK serves all three: a phone, a tablet and an Android TV box run the
 * same bundle, so the layout is chosen at runtime instead of at build time.
 * A tablet gets the phone layout unchanged, just wider.
 *
 * WHY NOT WIDTH. The obvious test — coarse pointer AND a narrow viewport — is
 * wrong, and was. A 1080p TV at the density Android TV uses reports about
 * 960 CSS PIXELS, which is NARROWER than a 10-inch tablet's 800x1280 and
 * narrower than most tablets in landscape. Width cannot separate them because
 * the TV is on the small side of the range, not the large one.
 *
 * WHY NOT `Mobile` EITHER. The first attempt at fixing that required Chrome's
 * `Mobile` marker in the user agent, on the assumption it appears for phones
 * AND tablets. It does not: Android tablets routinely OMIT it — that absence
 * is part of how Android signals "tablet" — so a real tablet failed the test
 * and fell through to the TV layout, which is exactly what it did on device.
 *
 * So the rule is now the narrowest one that holds: identify the TV, and treat
 * everything else with a coarse pointer as touch. That is the only reliable
 * distinction here, because every other signal — width, `Mobile`, screen size —
 * has a device on the wrong side of it.
 *
 * Read once at startup rather than watched: a phone does not become a TV, and
 * re-laying out the whole app on an orientation change would lose the picker's
 * scroll position for no gain.
 */

/**
 * Android TV, Google TV and Fire TV, which run the leanback build.
 *
 * `Android TV` and `Google TV` appear in the agent outright. Fire TV's is a
 * model prefix — `AFTKA`, `AFTMM` and so on — hence the trailing letter, which
 * keeps it from matching an unrelated word beginning "aft".
 */
const TV_AGENT = /\bAndroid TV\b|\bGoogle TV\b|\bAFT[A-Z]/i;

/**
 * A TV with no marker in its agent, identified by having no touchscreen.
 *
 * `any-pointer: coarse` is true when ANY input is coarse, which on a TV means
 * the remote. `hover: none` separates them: a phone or tablet cannot hover,
 * while a TV's D-pad focus model reports that it can. Belt and braces behind
 * the agent test, for a box whose WebView identifies itself as plain Android.
 */
const canHover = (): boolean => matchMedia('(hover: hover)').matches;

export const isPhone = (): boolean => {
  // A TV is a TV however wide it claims to be, and whatever else it reports.
  if (TV_AGENT.test(navigator.userAgent)) return false;

  /*
   * Everything else with a coarse pointer is a phone or a tablet.
   *
   * No user-agent test here on purpose: `Mobile` is absent on many tablets,
   * and there is no positive marker they all share. The pointer is the one
   * signal every touch device gets right, and a desktop — which would
   * otherwise want the TV layout — reports a fine pointer.
   */
  if (!matchMedia('(pointer: coarse)').matches) return false;

  // A coarse pointer that can also hover is a remote, not a finger.
  return !canHover();
};
