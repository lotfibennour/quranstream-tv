import { useEffect, useRef } from 'react';

/**
 * The translation element's text, drifting upward when a verse is too long for
 * its box.
 *
 * A verse that overflows would otherwise be cut off at the element's edge with
 * no way to read the rest — the element clips, and there is no scrollbar on a
 * TV or a recording. This drifts the text like film credits, timed so it
 * arrives at the end exactly as the verse's audio does.
 *
 * The algorithm is the desktop translation panel's, kept deliberately
 * identical: hold, travel at constant velocity, settle. It is proven against
 * real recitation, and two drift implementations would eventually disagree
 * about where the text is partway through a verse.
 *
 * Nothing moves when the text fits, which is the common case — a short verse
 * simply sits where the element's own alignment puts it.
 */

interface Props {
  text: string;
  /** The active verse's audio span, in ms. Null while nothing is playing. */
  span: { startMs: number; endMs: number } | null;
  /** Read directly for a continuously advancing clock; see the loop below. */
  audioEl: HTMLAudioElement | null;
}

/** Read the first line before anything moves. */
const HOLD_FRACTION = 0.15;
/** Arrive slightly early, then rest, rather than still moving as it ends. */
const SETTLE_FRACTION = 0.1;

export function TranslationDrift({ text, span, audioEl }: Props) {
  const viewportRef = useRef<HTMLSpanElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);

  /*
   * Kept in a ref so the loop sees the current verse without restarting.
   * Restarting on every verse would reset the position mid-drift.
   */
  const spanRef = useRef(span);
  spanRef.current = span;

  useEffect(() => {
    const viewport = viewportRef.current;
    const inner = innerRef.current;
    if (!viewport || !inner || !audioEl) return;

    // Reduced motion: no drift at all, text from the top.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      inner.style.transform = 'none';
      return;
    }

    let frame = 0;
    let last = performance.now();
    let pos = 0;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);

      // Ignore huge gaps, e.g. after the app was backgrounded.
      const dt = Math.min(now - last, 100);
      last = now;

      const max = inner.offsetHeight - viewport.clientHeight;
      const s = spanRef.current;
      // Nothing to travel, or no timing to travel against.
      if (max <= 0 || !s || s.endMs <= s.startMs) {
        inner.style.transform = 'none';
        return;
      }

      // Frozen while paused, so the text cannot drift away from the audio.
      if (audioEl.paused) return;

      const verseMs = s.endMs - s.startMs;
      const travelMs = verseMs * (1 - HOLD_FRACTION - SETTLE_FRACTION);
      if (travelMs <= 0) return;

      const elapsed = audioEl.currentTime * 1000 - s.startMs;
      if (elapsed < verseMs * HOLD_FRACTION) return; // still holding at the top

      // px per ms, constant for the whole verse.
      pos = Math.min(pos + (max / travelMs) * dt, max);

      /*
       * A transform, not scrollTop. At these speeds a frame advances a
       * fraction of a pixel, and scrollTop is quantised to integers in most
       * engines — which turns smooth drift into a visible step every few
       * frames. A translate runs at sub-pixel precision on the compositor.
       */
      inner.style.transform = `translate3d(0, ${(-pos).toFixed(2)}px, 0)`;
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    /*
     * Restarted per VERSE, not per span object: `text` changing is what means
     * a new verse is on screen, and the position must go back to the top for
     * it. `span` is read through the ref instead, so a new object identity for
     * the same verse does not reset a drift already under way.
     */
  }, [audioEl, text]);

  return (
    <span className="dd-drift" ref={viewportRef}>
      <span className="dd-drift-inner" ref={innerRef}>
        {text}
      </span>
    </span>
  );
}
