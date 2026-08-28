import { useEffect } from 'react';

/**
 * Holds the player in landscape on a phone, and lets go on the way out.
 *
 * The designs are 1920x1080 and the player scales one to fit the panel, so a
 * portrait phone shows it letterboxed into a strip with most of the screen
 * black. Landscape is the shape the content is actually in.
 *
 * This does NOT use `requestFullscreen()` + `screen.orientation.lock()`, and
 * that is not a preference. wry's `RustWebChromeClient.onShowCustomView` calls
 * `callback.onCustomViewHidden()` immediately, so fullscreen is cancelled the
 * moment the page asks for it — and Android only grants the orientation lock
 * while fullscreen. Both calls are refused silently, which makes the web route
 * look like a gesture-timing bug rather than a dead end.
 *
 * So the activity is asked directly, through the `AndroidOrientation` bridge
 * added in MainActivity.kt. The activity declares
 * `configChanges="orientation|screenSize"`, so rotating does not restart it and
 * the recitation continues across the change.
 *
 * Best-effort throughout: the bridge is absent in a browser and on any build
 * whose `gen/android` predates it, and a failure here must not take playback
 * down. The web API is still tried as a fallback for a webview that does
 * support it.
 */

interface OrientationBridge {
  landscape: () => void;
  unlock: () => void;
}

const bridge = (): OrientationBridge | undefined =>
  (globalThis as { AndroidOrientation?: OrientationBridge }).AndroidOrientation;

export function useLandscape(on: boolean) {
  useEffect(() => {
    if (!on) return;

    try {
      const b = bridge();
      if (b) b.landscape();
      // No bridge: a plain browser, or a webview that honours the web API.
      else void screen.orientation?.lock?.('landscape').catch(() => {});
    } catch {
      /* Orientation is a nicety, not a requirement for playback. */
    }

    return () => {
      try {
        const b = bridge();
        if (b) b.unlock();
        else screen.orientation?.unlock?.();
      } catch {
        /* Already unlocked, or never locked. */
      }
    };
  }, [on]);
}
