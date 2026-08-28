import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchChapters, fetchRecitations } from './api/endpoints';
import { surahNameTashkil } from './api/surahNames';
import type { Chapter, Recitation } from './api/types';
import { DesignDisplay, useDesignFonts } from './components/DesignDisplay';
import { defaultDesign, type Design } from './design/design';
import { assetUrlFor, fetchDesign } from './designs';
import { getImported, importedDesign, isImported, objectUrls } from './imported';
import { getEdited } from './edited';
import { usePrelude } from './engine/usePrelude';
import { useAudioClock } from './engine/useAudioClock';
import { usePlayer } from './engine/usePlayer';
import type { Session } from './session';
import { isPhone } from './isPhone';
// The touch controls below are styled here; this screen renders without
// PhoneSetup ever mounting, so it cannot rely on that import.
import './phone.css';

/**
 * Fullscreen playback.
 *
 * The design is the screen. There is no progress bar, no control row and no
 * header over it — the point of the app is to show the design as recorded, and
 * chrome on top of it would be chrome in the recording's place. What feedback
 * there is appears as a brief toast on a key press.
 *
 * Audio streams from the CDN url in the segment file, so this screen is the
 * one part of the app that needs the network.
 */

/** Fixed for the life of the process, same as in `App`. */
const PHONE = isPhone();

/**
 * How far a pointer must travel to count as a swipe rather than a tap, in CSS
 * pixels. Low enough that a deliberate flick always registers, high enough
 * that a thumb rolling on a tap does not seek by accident.
 */
const SWIPE = 40;

interface Props {
  session: Session;
  onExit: () => void;
  /** Move to the next surah when this one ends. Same reciter, 114 wraps to 1. */
  onAdvance: () => void;
}

export function Play({ session, onExit, onAdvance }: Props) {
  /*
   * Null until the chosen design is loaded — deliberately not seeded with
   * `defaultDesign()`.
   *
   * The default carries no background file, so seeding with it announced "no
   * video to wait for" on the first render and released the gate before the
   * real design had been read. The recitation then started over a blank
   * screen, which is the exact thing the gate exists to prevent.
   */
  const [design, setDesign] = useState<Design | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [reciters, setReciters] = useState<Recitation[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [audioFailed, setAudioFailed] = useState(false);
  /** Whether the design's background is actually on screen. Gates playback. */
  const [backgroundReady, setBackgroundReady] = useState(false);
  // Stable: DesignDisplay keeps this in an effect's dependencies.
  const onBackgroundReady = useCallback(() => setBackgroundReady(true), []);

  /*
   * How the chosen design's files are reached.
   *
   * A bundled design is a folder in the APK, so its files are plain relative
   * URLs. An imported one lives in IndexedDB as Blobs, so its files are object
   * URLs minted here and revoked when the design changes — a TV left running
   * would otherwise leak a video's worth of memory per switch.
   */
  const [assetUrl, setAssetUrl] = useState<(file: string) => string>(
    () => assetUrlFor(session.designSlug)
  );
  useDesignFonts(design, assetUrl);

  const translationIds = useMemo(
    () => (session.translationId === null ? [] : [session.translationId]),
    [session.translationId]
  );

  const { setAudio, audioEl, isPlaying, content, togglePlay, seekBy, seekToVerse } = usePlayer(
    session.reciterId,
    session.chapterId,
    translationIds
  );

  const timeline = content.timeline;
  const clock = useAudioClock(audioEl, timeline, isPlaying);

  useEffect(() => {
    let cancelled = false;
    let release: (() => void) | undefined;

    (async () => {
      try {
        /*
         * The viewer's own edit of this design, if there is one.
         *
         * Checked FIRST, and for every slug: an overlay can sit on a bundled
         * design as easily as an imported one, and it is what the designer
         * writes. Its `files` hold only what the viewer supplied, so anything
         * it does not carry still resolves to the original — which is why the
         * fallback resolver below is chained rather than replaced.
         */
        const edit = await getEdited(session.designSlug);
        if (edit) {
          const urls = objectUrls({
            slug: session.designSlug,
            name: edit.design.name,
            importedAt: edit.editedAt,
            files: edit.files,
          });
          release = urls.release;
          if (cancelled) return urls.release();

          // Overlaid file first, then the bundled folder — the same chain the
          // designer's own `assetUrl` builds, so the preview and playback
          // resolve every filename identically.
          const bundled = assetUrlFor(session.designSlug);
          setAssetUrl(() => (file: string) => urls.assetUrl(file) || bundled(file));
          setDesign(edit.design);
          return;
        }

        if (isImported(session.designSlug)) {
          const rec = await getImported(session.designSlug);
          if (!rec) throw new Error('that design is no longer stored');
          const urls = objectUrls(rec);
          release = urls.release;
          const d = await importedDesign(rec);
          if (cancelled) return urls.release();
          setAssetUrl(() => urls.assetUrl);
          setDesign(d);
        } else {
          const d = await fetchDesign(session.designSlug);
          if (cancelled) return;
          setAssetUrl(() => assetUrlFor(session.designSlug));
          setDesign(d);
        }
      } catch {
        /*
         * Fall back to a bare design rather than nothing: without one the
         * loader would never lift and the surah would never play. The
         * scripture still renders, just without the chosen background.
         */
        if (!cancelled) setDesign(defaultDesign());
      }
    })();

    return () => {
      cancelled = true;
      release?.();
    };
  }, [session.designSlug]);

  useEffect(() => {
    Promise.all([fetchChapters(), fetchRecitations()])
      .then(([c, r]) => {
        setChapters(c);
        setReciters(r);
      })
      .catch(() => {});
  }, []);

  /*
   * The Istiaadha and Basmalah, before the recitation.
   *
   * Gated on the background like the recitation is, so the first sound of the
   * session does not arrive over an undecoded frame either.
   */
  const prelude = usePrelude({ chapterId: session.chapterId, ready: backgroundReady });

  /*
   * Start once the surah is loaded AND the design's background is on screen.
   *
   * Waiting on the background too is the difference between a recitation that
   * begins over a black screen and one that begins over the design. The 28MB
   * video takes a second or two to decode its first frame on a TV, and the
   * audio used to win that race every time.
   *
   * A viewer pressed Start already, so it plays itself rather than asking for
   * OK a second time.
   */
  /*
   * Where in the surah to begin, applied ONCE per surah.
   *
   * A ref rather than state, and keyed on the chapter: the seek must happen
   * when the timeline first arrives and never again, or pausing — or the
   * clock ticking — would drag the recitation back to the chosen verse every
   * time something re-rendered.
   */
  const sought = useRef<number | null>(null);

  useEffect(() => {
    // `prelude.done` is the third gate: the recitation follows the Basmalah
    // rather than talking over it.
    if (!audioEl || !timeline || !backgroundReady || !prelude.done) return;

    /*
     * Seek before playing, not after. Starting at zero and then jumping is
     * audible — a fraction of a second of the wrong verse — and on a slow
     * device it is longer than that.
     */
    if (sought.current !== session.chapterId) {
      sought.current = session.chapterId;
      if (session.startAyah > 1) seekToVerse(session.startAyah - 1);
    }

    void audioEl.play().catch(() => {});
  }, [
    audioEl,
    timeline,
    backgroundReady,
    prelude.done,
    session.chapterId,
    session.startAyah,
    seekToVerse,
  ]);

  /*
   * The background must never strand the recitation.
   *
   * `onPlaying` is the normal release and `onError` covers a broken file, but
   * a TV that stalls mid-buffer fires neither. After this long the app starts
   * anyway: reciting over a still poster is a far better failure than silence.
   */
  useEffect(() => {
    if (backgroundReady) return;
    const t = setTimeout(() => setBackgroundReady(true), 8000);
    return () => clearTimeout(t);
  }, [backgroundReady]);

  /*
   * On to the next surah when this one ends, so the app keeps reciting through
   * the whole Quran unattended — which is what a TV left on is for.
   *
   * Listening on the element rather than on `isPlaying`: `ended` is the only
   * signal that separates a finished surah from a pause.
   */
  useEffect(() => {
    if (!audioEl) return;
    audioEl.addEventListener('ended', onAdvance);
    return () => audioEl.removeEventListener('ended', onAdvance);
  }, [audioEl, onAdvance]);

  /*
   * A new surah means a new background to wait for.
   *
   * Without this the gate would still be open from the previous one and the
   * next recitation would start against a frame that has not decoded yet —
   * the same fault the gate was added to fix, one surah later.
   */
  useEffect(() => {
    setBackgroundReady(false);
  }, [session.chapterId]);

  /*
   * Keep the screen awake while reciting.
   *
   * Nothing here otherwise tells Android the app is doing anything: audio
   * plays through a bare <audio> element with no media session, and the
   * background video is muted, so the screensaver starts on its usual idle
   * timer. Once it does, the app is backgrounded and becomes a cached process
   * — and a 2GB TV box reclaims those. The logs show exactly that:
   * "Process app.quranstream.tv has died: cch".
   *
   * A wake lock via the Screen Wake Lock API, which Android's webview supports
   * and which needs no permission. Released on leaving the play screen, so the
   * setup screen does not hold the TV awake.
   */
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        lock = await navigator.wakeLock?.request('screen');
      } catch {
        /* Refused or unsupported; playback still works, the TV may sleep. */
      }
    };
    void acquire();

    /*
     * A lock is dropped whenever the page is hidden, and is not restored on
     * its own. Without this, one glance away from the app permanently loses
     * the wake lock for the rest of the session.
     */
    const onVisible = () => {
      if (!cancelled && document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => {});
    };
  }, []);

  /*
   * The CDN is the one thing here that can fail, and a silent stall on a TV is
   * indistinguishable from a broken app. Surfaced rather than swallowed.
   */
  useEffect(() => {
    if (!audioEl) return;
    const onError = () => setAudioFailed(true);
    audioEl.addEventListener('error', onError);
    return () => audioEl.removeEventListener('error', onError);
  }, [audioEl]);

  /** Where the current pointer went down, for the gesture layer below. */
  const gesture = useRef<{ x: number; y: number; t: number } | null>(null);

  const flash = (msg: string) => setToast(msg);
  useEffect(() => {
    if (toast === null) return;
    const t = setTimeout(() => setToast(null), 1400);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Enter':
        case ' ':
        case 'MediaPlayPause':
        case 'MediaPlay':
        case 'MediaPause':
          e.preventDefault();
          togglePlay();
          flash(isPlaying ? 'Paused' : 'Playing');
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekBy(10);
          flash('+10s');
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekBy(-10);
          flash('−10s');
          break;
        // Android delivers the remote's Back button as Escape in the webview.
        case 'Escape':
        case 'Backspace':
        case 'GoBack':
          e.preventDefault();
          onExit();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, seekBy, onExit, isPlaying]);

  /*
   * Which verse and word to light.
   *
   * Indices are read defensively: `clock` and `timeline` are separate state,
   * so for one render after a surah change the clock still holds indices from
   * the previous (possibly much longer) timeline.
   */
  const activeVerseKey = useMemo(() => {
    if (!timeline) return null;
    const word = timeline.words[clock.segmentIndex];
    if (clock.segmentIndex >= 0 && word) return word.verseKey;
    const verse = timeline.verses[clock.verseIndex];
    if (clock.verseIndex >= 0 && verse) return verse.verse_key;
    return timeline.verses[0]?.verse_key ?? null;
  }, [timeline, clock.segmentIndex, clock.verseIndex]);

  const activeVerse = useMemo(
    () => content.verses.find((v) => v.verse_key === activeVerseKey) ?? null,
    [content.verses, activeVerseKey]
  );

  /*
   * The active verse's audio span, for the translation's drift.
   *
   * Taken from the TIMELINE rather than the verse record: the timeline is what
   * the audio clock is built from, so its times and `audioEl.currentTime` are
   * the same scale by construction.
   */
  const translationSpan = useMemo(() => {
    if (!timeline) return null;
    const v = timeline.verses.find((t) => t.verse_key === activeVerseKey);
    if (!v) return null;
    return { startMs: v.timestamp_from, endMs: v.timestamp_to };
  }, [timeline, activeVerseKey]);

  /*
   * Resolved from the SEGMENT, never inferred from a word position: reciters
   * repeat phrases, so one word maps to several segments at different times.
   */
  const activeWordIndex =
    (timeline && clock.segmentIndex >= 0
      ? timeline.words[clock.segmentIndex]?.wordIndex
      : undefined) ?? -1;

  const chapter = chapters.find((c) => c.id === session.chapterId);
  const reciter = reciters.find((r) => r.id === session.reciterId);

  if (content.error || audioFailed) {
    return (
      <div className="tv-msg">
        <b>{audioFailed ? 'The recitation could not be played' : 'Could not load this surah'}</b>
        <div>
          {audioFailed
            ? 'The audio is streamed and needs an internet connection.'
            : content.error}
        </div>
        <div>Press Back to choose again.</div>
      </div>
    );
  }

  return (
    <div className="tv-play">
      {timeline && <audio ref={setAudio} src={timeline.audioUrl} preload="auto" />}
      {design && (
        <DesignDisplay
          design={design}
          assetUrl={assetUrl}
          onBackgroundReady={onBackgroundReady}
          verses={content.verses}
          activeVerseKey={activeVerseKey}
          activeWordIndex={activeWordIndex}
          chapterName={chapter ? surahNameTashkil(chapter.id, chapter.name_arabic) : ''}
          reciterName={
            reciter?.translated_name?.language_name === 'arabic'
              ? reciter.translated_name.name
              : (reciter?.reciter_name ?? '')
          }
          ayahNumber={activeVerse?.verse_number ?? null}
          translation={activeVerse?.translations?.[0]?.text?.replace(/<[^>]*>/g, '') ?? null}
          translationSpan={translationSpan}
          audioEl={audioEl}
        />
      )}
      {/*
        Covers the screen until the background is showing and the surah has
        loaded. Rendered OVER the display rather than instead of it, so the
        video underneath keeps buffering — swapping the tree out would restart
        it and the wait would never end.
      */}
      {(!design || !backgroundReady || content.loading) && (
        <div className="tv-loading">
          <div className="tv-spinner" />
          <div>{chapter?.name_simple ?? 'Loading'}</div>
        </div>
      )}
      {toast && <div className="tv-toast">{toast}</div>}

      {/*
        Gestures, in place of buttons.

        Same four actions the remote has, for a device with no remote — but
        nothing is drawn: the design is the screen, and a control sitting over
        it is chrome in the recording's place. The toast already reports what
        happened, so each gesture is legible without a permanent overlay.

          tap          play/pause
          swipe left   back 10s      swipe right  forward 10s
          swipe down   leave

        Pointer events, not touch events: they cover a stylus too and are what
        this webview reports first.
      */}
      {PHONE && (
        <div
          className="ph-gestures"
          onPointerDown={(e) => {
            gesture.current = { x: e.clientX, y: e.clientY, t: Date.now() };
          }}
          onPointerUp={(e) => {
            const g = gesture.current;
            gesture.current = null;
            if (!g) return;

            const dx = e.clientX - g.x;
            const dy = e.clientY - g.y;

            /*
             * Below the threshold in both axes it is a tap, not a sloppy
             * swipe — a finger never lands and lifts on exactly one pixel.
             */
            if (Math.abs(dx) < SWIPE && Math.abs(dy) < SWIPE) {
              togglePlay();
              flash(isPlaying ? 'Paused' : 'Playing');
              return;
            }

            // Whichever axis moved further wins, so a diagonal still does one
            // thing rather than both.
            if (Math.abs(dx) > Math.abs(dy)) {
              seekBy(dx > 0 ? 10 : -10);
              flash(dx > 0 ? '+10s' : '−10s');
            } else if (dy > 0) {
              onExit();
            }
          }}
        />
      )}
    </div>
  );
}
