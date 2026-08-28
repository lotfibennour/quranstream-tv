import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchChapterAudio, fetchVerses } from '../api/endpoints';
import type { Verse } from '../api/types';
import { buildTimeline, type Timeline } from './timeline';

/**
 * Owns audio element state plus the loaded content for the current surah.
 *
 * Content loading and playback are coupled here because a surah change must
 * atomically swap audio, timeline and verses — doing it in separate effects
 * lets a stale timeline briefly drive a new audio file, which shows up as
 * wildly wrong highlighting for a frame or two.
 */

export interface PlayerContent {
  timeline: Timeline | null;
  verses: Verse[];
  loading: boolean;
  error: string | null;
}

export function usePlayer(
  reciterId: number,
  chapterId: number,
  translationIds: number[]
) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [content, setContent] = useState<PlayerContent>({
    timeline: null,
    verses: [],
    loading: true,
    error: null,
  });

  // --- load surah content ---------------------------------------------------
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    setContent((c) => ({ ...c, loading: true, error: null }));

    (async () => {
      try {
        const [audio, verses] = await Promise.all([
          fetchChapterAudio(reciterId, chapterId, controller.signal),
          fetchVerses(chapterId, translationIds, controller.signal),
        ]);
        if (cancelled) return;

        setContent({
          timeline: buildTimeline(audio),
          verses,
          loading: false,
          error: null,
        });
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setContent({
          timeline: null,
          verses: [],
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to load surah',
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // translationIds is an array; join it so a new array with equal contents
    // does not retrigger the whole surah load.
  }, [reciterId, chapterId, translationIds.join(',')]);

  /*
   * Keep isPlaying in sync with the element, which can change state on its own
   * (autoplay rejection, end of track, media keys).
   *
   * Keyed on `audioEl`, not on the timeline: the <audio> tag is rendered
   * conditionally and, in compositing mode, mounts AFTER the timeline resolves.
   * An effect keyed on the timeline would run while audioRef.current was still
   * null, silently attach nothing, and leave isPlaying stuck at false — which
   * stops the rAF clock and freezes every element.
   */
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!audioEl) return;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);

    /*
     * Audio can fail after loading starts — the CDN occasionally drops an HTTP/2
     * stream mid-transfer (ERR_HTTP2_PROTOCOL_ERROR). Without this the element
     * simply stops and the display freezes with no indication why.
     */
    const onError = () => {
      setIsPlaying(false);
      setContent((c) => ({
        ...c,
        error:
          'Audio failed to load. The recitation CDN may be unreachable — press Space to retry.',
      }));
    };

    audioEl.addEventListener('play', onPlay);
    audioEl.addEventListener('pause', onPause);
    audioEl.addEventListener('ended', onEnded);
    audioEl.addEventListener('error', onError);

    // Adopt whatever state the element is already in.
    setIsPlaying(!audioEl.paused);

    return () => {
      audioEl.removeEventListener('play', onPlay);
      audioEl.removeEventListener('pause', onPause);
      audioEl.removeEventListener('ended', onEnded);
      audioEl.removeEventListener('error', onError);
    };
  }, [audioEl]);

  /** Attach to the <audio> element; keeps audioRef and audioEl in step. */
  const setAudio = useCallback((el: HTMLAudioElement | null) => {
    audioRef.current = el;
    setAudioEl(el);
  }, []);

  const play = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      // Clear a previous load failure so a retry is not shown as still-broken.
      setContent((c) => (c.error ? { ...c, error: null } : c));
      // Re-fetch after a failed load; without this the element stays errored.
      if (audio.error) audio.load();
      await audio.play();
    } catch {
      // Browsers reject play() until the page has been interacted with.
      // The keypress that triggered this counts, so this is rare — but a
      // rejected promise must not surface as an unhandled rejection.
      setIsPlaying(false);
    }
  }, []);

  const pause = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void play();
    else audio.pause();
  }, [play]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
  }, []);

  const seekBy = useCallback((deltaSeconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const max = Number.isFinite(audio.duration) ? audio.duration : Infinity;
    audio.currentTime = Math.min(Math.max(0, audio.currentTime + deltaSeconds), max);
  }, []);

  /** Jump to a verse by its index in the timeline. */
  const seekToVerse = useCallback(
    (verseIndex: number) => {
      const audio = audioRef.current;
      const tl = content.timeline;
      if (!audio || !tl || !tl.verses.length) return;

      const clamped = Math.min(Math.max(0, verseIndex), tl.verses.length - 1);
      audio.currentTime = tl.verses[clamped].timestamp_from / 1000;
    },
    [content.timeline]
  );

  return {
    audioRef,
    /** Ref callback for the <audio> element — use instead of audioRef. */
    setAudio,
    /**
     * The mounted element, or null. Effects that attach listeners must depend
     * on THIS, not on audioRef — a ref's identity never changes, so an effect
     * keyed on it does not re-run when the element finally mounts.
     */
    audioEl,
    isPlaying,
    content,
    play,
    pause,
    togglePlay,
    stop,
    seekBy,
    seekToVerse,
  };
}
