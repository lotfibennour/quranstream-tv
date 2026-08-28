import { useEffect, useRef, useState } from 'react';
import { findVerseAt, findWordAt, type Timeline } from './timeline';

/**
 * Drives word highlighting from audio playback position.
 *
 * `timeupdate` fires only ~4x/second, which reads as visibly late highlighting.
 * Instead we sample `audio.currentTime` on requestAnimationFrame (~60Hz) and
 * resolve the position against the prebuilt timeline.
 *
 * The rAF loop only runs while audio is playing; it is torn down on pause so a
 * paused page costs nothing.
 */

export interface ClockState {
  /** Index into `timeline.words`, or -1 during silence between words. */
  segmentIndex: number;
  /** Index into `timeline.verses`, or -1 before the first verse. */
  verseIndex: number;
}

const IDLE: ClockState = { segmentIndex: -1, verseIndex: -1 };

/**
 * Highlight slightly ahead of the measured timestamp.
 *
 * Perceptually, a highlight that lands exactly on a word's start reads as
 * late — the eye needs a moment to travel. A small lead makes it feel on-beat.
 */
const LEAD_MS = 60;

/**
 * @param audioEl The mounted element. Pass the element, not a ref: a ref's
 *   identity never changes, so effects keyed on it do not re-run when the
 *   <audio> tag mounts — which leaves the seek handler unattached.
 */
export function useAudioClock(
  audioEl: HTMLAudioElement | null,
  timeline: Timeline | null,
  isPlaying: boolean
): ClockState {
  const [state, setState] = useState<ClockState>(IDLE);

  // Kept in a ref so the rAF loop reads them without re-subscribing per frame.
  const hintRef = useRef(-1);
  const stateRef = useRef<ClockState>(IDLE);

  useEffect(() => {
    hintRef.current = -1;
    stateRef.current = IDLE;
    setState(IDLE);
  }, [timeline]);

  useEffect(() => {
    const audio = audioEl;
    if (!audio || !timeline || !isPlaying) return;

    let frame = 0;

    const tick = () => {
      frame = requestAnimationFrame(tick);

      const timeMs = audio.currentTime * 1000 + LEAD_MS;
      const segmentIndex = findWordAt(timeline, timeMs, hintRef.current);
      hintRef.current = segmentIndex;

      // Hold the last verse through inter-word silence so the verse text does
      // not flicker away during pauses.
      const verseIndex =
        segmentIndex === -1
          ? Math.max(findVerseAt(timeline, timeMs), stateRef.current.verseIndex)
          : findVerseAt(timeline, timeMs);

      const prev = stateRef.current;
      if (prev.segmentIndex === segmentIndex && prev.verseIndex === verseIndex) {
        return; // nothing changed — skip the render
      }

      const next = { segmentIndex, verseIndex };
      stateRef.current = next;
      setState(next);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [audioEl, timeline, isPlaying]);

  // A seek while paused should still move the highlight.
  useEffect(() => {
    const audio = audioEl;
    if (!audio || !timeline) return;

    const onSeek = () => {
      const timeMs = audio.currentTime * 1000 + LEAD_MS;
      const segmentIndex = findWordAt(timeline, timeMs, -1);
      const next = {
        segmentIndex,
        verseIndex: findVerseAt(timeline, timeMs),
      };
      hintRef.current = segmentIndex;
      stateRef.current = next;
      setState(next);
    };

    audio.addEventListener('seeked', onSeek);
    return () => audio.removeEventListener('seeked', onSeek);
  }, [audioEl, timeline]);

  return state;
}
