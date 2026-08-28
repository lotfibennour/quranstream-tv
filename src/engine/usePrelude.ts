import { useEffect, useRef, useState } from 'react';
import { preludeFor } from './prelude';

/**
 * Plays the Istiaadha and Basmalah before a surah, and says when it is done.
 *
 * On its OWN audio element, never the recitation's. That element is the clock
 * the whole screen runs on — the word highlight reads its `currentTime`, and
 * `ended` on it is what advances to the next surah — so putting a prelude
 * through it would drag the highlight through four seconds of the wrong audio
 * and then announce the surah had finished before it began.
 *
 * The element is created here rather than rendered, because nothing on screen
 * corresponds to it: it is sound only, it must not be styled, and a stray
 * re-render must not restart it mid-clip.
 */

export interface Prelude {
  /** True once the prelude has finished (or had nothing to play). */
  done: boolean;
  /** Which clip is playing, for a caption. Null when none is. */
  playing: string | null;
}

interface Options {
  chapterId: number;
  /**
   * Hold the prelude until the screen is ready — the same gate the recitation
   * waits on. Starting audio over a background that has not decoded is the
   * failure the gate exists to prevent, and the prelude is the first sound.
   */
  ready: boolean;
}

export function usePrelude({ chapterId, ready }: Options): Prelude {
  const [done, setDone] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);

  /*
   * Whether a sitting has already begun.
   *
   * The Istiaadha belongs to the sitting, not to the surah, so only the first
   * surah after this screen opens gets one — an auto-advance continues the
   * same sitting. A ref rather than state: reading it must not re-run the
   * effect that sets it.
   */
  const started = useRef(false);

  useEffect(() => {
    if (!ready) return;

    const clips = preludeFor(chapterId, !started.current);
    started.current = true;

    if (!clips.length) {
      setDone(true);
      return;
    }

    setDone(false);

    const audio = new Audio();
    let cancelled = false;
    let at = 0;

    /*
     * One clip after another, and the gate opens when the last one ends.
     *
     * A failed clip advances rather than stopping: a missing or unplayable
     * file must delay the recitation, never replace it. Same reasoning as the
     * background video's error path.
     */
    const next = () => {
      if (cancelled) return;
      const clip = clips[at++];
      if (!clip) {
        setPlaying(null);
        setDone(true);
        return;
      }
      setPlaying(clip);
      audio.src = clip;
      void audio.play().catch(() => next());
    };

    audio.addEventListener('ended', next);
    audio.addEventListener('error', next);
    next();

    return () => {
      cancelled = true;
      audio.removeEventListener('ended', next);
      audio.removeEventListener('error', next);
      // Stops the sound immediately; without this, leaving the screen mid-clip
      // leaves the Istiaadha playing over the setup screen.
      audio.pause();
      audio.src = '';
      setPlaying(null);
    };
  }, [chapterId, ready]);

  return { done, playing };
}
