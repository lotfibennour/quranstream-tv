import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  isStillBackground,
  stackingOrder,
  textWidth,
  wrapsNever,
  type Design,
  type ElementId,
} from '../design/design';
import { panelStyle, panelTextStyle } from '../design/shapeStyle';
import { packLines } from '../engine/lines';
import { translationDrop } from '../design/presets';
import { BackgroundMotion } from './BackgroundMotion';
import { TranslationDrift } from './TranslationDrift';
import type { Verse } from '../api/types';
import './DesignDisplay.css';

/**
 * The display, rendering a design.
 *
 * Copied from the desktop app rather than shared, so that app cannot break
 * when this one changes. Two differences, both because there is no server on
 * a TV: the design arrives as a prop instead of being fetched from
 * /api/design/active, and its files are resolved by `assetUrl` against the
 * design's own bundled folder instead of an asset endpoint.
 *
 * Read-only by construction: there is no edit mode, no drag handles and no
 * local state to diverge from the design.
 *
 * The canvas is a fixed pixel size scaled to fit by a CSS transform, so what
 * is on screen is a true scale model of the design.
 */

interface Props {
  design: Design;
  /** Resolves a design's own file — font, background video, image shape. */
  assetUrl: (file: string) => string;
  /**
   * Called once the background is actually showing moving picture — or
   * immediately, for a design whose background is a still.
   *
   * The caller holds the recitation until then. Starting the audio against a
   * background that has not decoded means the first ayahs are recited over an
   * empty screen, which on a TV looks like the app failed.
   */
  onBackgroundReady?: () => void;
  verses: Verse[];
  activeVerseKey: string | null;
  activeWordIndex: number;
  chapterName: string;
  reciterName: string;
  ayahNumber: number | null;
  translation: string | null;
  /**
   * The active verse's audio span, for the translation's drift. Null when
   * nothing is playing, which simply means no drift.
   */
  translationSpan?: { startMs: number; endMs: number } | null;
  /** Read directly by the drift loop, for a continuously advancing clock. */
  audioEl?: HTMLAudioElement | null;
}

/**
 * Loads a design's own faces, and removes them when the design changes.
 *
 * Accepts null so a caller can hold off rendering until its design has
 * loaded, rather than seeding with a placeholder whose fonts would be fetched
 * and immediately discarded.
 */
export function useDesignFonts(design: Design | null, assetUrl: (file: string) => string) {
  const fonts = design?.fonts;
  useEffect(() => {
    if (!fonts) return;
    const loaded: FontFace[] = [];
    for (const [family, font] of Object.entries(fonts)) {
      const face = new FontFace(family, `url(${assetUrl(font.file)})`);
      face
        .load()
        .then((f) => {
          document.fonts.add(f);
          loaded.push(f);
        })
        .catch(() => {});
    }
    return () => {
      for (const f of loaded) document.fonts.delete(f);
    };
  }, [fonts, assetUrl]);
}

export function DesignDisplay({
  design,
  assetUrl,
  onBackgroundReady,
  verses,
  activeVerseKey,
  activeWordIndex,
  chapterName,
  reciterName,
  ayahNumber,
  translation,
  translationSpan = null,
  audioEl = null,
}: Props) {
  const [zoom, setZoom] = useState(1);
  /** Extra scale on the background so it fills the panel; see `.dd-fill`. */
  const [fill, setFill] = useState(1);
  const [frameRef, setFrameRef] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!frameRef) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect.width ?? 0;
      const h = entry?.contentRect.height ?? 0;
      if (w > 0 && h > 0) {
        const contain = Math.min(w / design.canvas.w, h / design.canvas.h);
        setZoom(contain);
        /*
         * How much further the background must scale to cover the frame.
         *
         * The canvas is drawn at `contain`; `cover / contain` is what takes it
         * the rest of the way. 1 when the aspects already match, which is the
         * TV case, so nothing there changes.
         */
        const cover = Math.max(w / design.canvas.w, h / design.canvas.h);
        setFill(cover / contain);
      }
    });
    observer.observe(frameRef);
    return () => observer.disconnect();
  }, [frameRef, design.canvas.w, design.canvas.h]);

  const arabic = design.elements.arabic;

  /*
   * Lines are packed against the element's CANVAS width and font size — the
   * design's own numbers, the same ones the renderer packs with. Packing
   * against the on-screen size would break lines differently at every zoom.
   */
  const lines = useMemo(() => {
    if (!verses.length) return [];
    const canvasEl = document.createElement('canvas');
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return [];
    ctx.font = `${arabic.fontSize}px "${arabic.fontFamily}"`;

    const cache = new Map<string, number>();
    const measure = (text: string) => {
      const hit = cache.get(text);
      if (hit !== undefined) return hit;
      const w = ctx.measureText(text).width;
      cache.set(text, w);
      return w;
    };

    // 0.32em between words, matching WORD_GAP_EM in the renderer.
    return packLines(verses, textWidth(arabic), measure, arabic.fontSize * 0.32);
    // `arabic.panel.opacity` is a dependency because it decides whether the
    // panel's inset applies — see `textWidth`.
  }, [verses, arabic.w, arabic.fontSize, arabic.fontFamily, arabic.panel.opacity]);

  const activeLine = useMemo(() => {
    if (!activeVerseKey) return lines[0] ?? null;
    return (
      lines.find((l) =>
        l.words.some(
          (w) => w.verseKey === activeVerseKey && w.spokenIndex === activeWordIndex
        )
      ) ??
      lines[0] ??
      null
    );
  }, [lines, activeVerseKey, activeWordIndex]);

  const text: Record<ElementId, string> = {
    arabic: '',
    translation: translation ?? '',
    surah: chapterName,
    reciter: reciterName,
    ayah: ayahNumber ? String(ayahNumber) : '',
  };

  const backgroundUrl = design.background.file ? assetUrl(design.background.file) : null;
  /** A wallpaper rather than footage, decided by extension. */
  const still = isStillBackground(design.background.file);

  /*
   * Shown while the video buffers its first frame.
   *
   * The background is a 28MB mp4 read off internal storage, and on a TV that
   * takes a second or two — during which the element paints nothing and the
   * screen reads as broken. Every design folder carries a preview.jpg of
   * itself, so the still frame stands in until the motion starts. A design
   * without one falls back to the CSS colour and simply behaves as before.
   */
  // Empty when the design carries no preview — an imported .qsd need not — and
  // an empty poster attribute is a request for "", so it is dropped instead.
  const posterUrl = (backgroundUrl && assetUrl('preview.jpg')) || null;

  /*
   * A design with no video has nothing to wait for, so the caller is released
   * on mount rather than never.
   */
  useEffect(() => {
    // A still has nothing to decode into motion, so the gate opens at once —
    // otherwise the recitation would wait on a `playing` event that an <img>
    // never fires.
    if (!backgroundUrl || still) onBackgroundReady?.();
  }, [backgroundUrl, still, onBackgroundReady]);

  return (
    <div className="dd-frame" ref={setFrameRef}>
      {/*
        The background, zoomed to fill the display.

        On the frame rather than inside the canvas because the canvas clips to
        its own 1920x1080 bounds — a video scaled up in there would be cropped
        straight back to the letterbox. Out here it is free to overflow the
        canvas and cover the panel.

        A second decode of the same file: one element cannot be in two places,
        and the canvas's own copy is what fires the `playing` that releases the
        loading gate. Muted and inert, so it is picture only.
      */}
      {backgroundUrl && !still && (
        <video
          className="dd-fill"
          style={{ '--dd-fill': fill } as CSSProperties}
          src={backgroundUrl}
          poster={posterUrl ?? undefined}
          autoPlay
          loop
          muted
          playsInline
          aria-hidden="true"
          tabIndex={-1}
          /*
           * `playing`, not `canplay`: canplay fires when enough is buffered to
           * begin, which is still before a frame is on screen. playing fires
           * once it is actually rendering.
           *
           * This is the ONLY element that decodes the background. It used to
           * be the canvas copy below, which is `opacity: 0` and so decoded a
           * 36MB mp4 nobody ever saw — two elements looping the same file
           * through Tauri's asset protocol, each restart racing the other for
           * range requests. On device that starved the decoder: the input
           * interval stretched from 33ms to 2176ms and then to nothing, and
           * the picture froze while the recitation played on.
           */
          onPlaying={onBackgroundReady}
          // A background that fails must not hold the recitation hostage.
          onError={onBackgroundReady}
        />
      )}
      {/*
        A still wallpaper fills the frame the same way, and carries whatever
        motion the design asked for. `fill` rather than the CSS class, because
        the treatments animate `transform` themselves and would overwrite it.
      */}
      {backgroundUrl && still && (
        <div className="dd-fill dd-fill--still" aria-hidden="true">
          <BackgroundMotion
            motion={design.background.motion}
            strength={design.background.motionStrength}
            src={backgroundUrl}
            fill={fill}
          />
        </div>
      )}
      {/*
        The dim, over the WHOLE frame rather than inside the canvas.

        It used to live on the canvas, which is contain-fitted — so on a panel
        whose aspect differs from the design's, the filling background spilling
        past the canvas stayed at full brightness and the dim appeared to apply
        only to a band across the middle. The dim is a property of the
        background, and the background covers the frame, so this does too.

        Under the canvas in DOM order, so it darkens the picture without
        touching the scripture drawn above it.
      */}
      {backgroundUrl && (
        <div
          className="dd-dim"
          style={{ background: `rgba(0, 0, 0, ${design.background.dim})` }}
        />
      )}

      <div
        className="dd-canvas"
        style={{
          width: design.canvas.w,
          height: design.canvas.h,
          transform: `scale(${zoom})`,
        }}
      >
        {backgroundUrl && !still ? (
          /*
             Nothing. The background is painted on the frame behind this
             canvas, which is transparent, and the canvas copy that used to sit
             here was `opacity: 0` — a second decode of the same file for a
             picture nobody could see. It is the fill element above that
             decodes now, and that reports readiness.
          */
          null
        ) : backgroundUrl ? (
          <img className="dd-bg dd-bg--behind" src={backgroundUrl} alt="" />
        ) : (
          <>
            <div className="dd-bg dd-bg--empty" />
            {/* No video, so the gradient is painted inside the canvas and its
                dim belongs there too — the frame-wide one above is only for a
                background that spills past these bounds. */}
            <div
              className="dd-dim"
              style={{ background: `rgba(0, 0, 0, ${design.background.dim})` }}
            />
          </>
        )}

        {/*
          Walked in the design's own stacking order, the same function the
          designer and the renderer use — so a box placed behind the translation
          is behind it here and in the recording too. Mapping over ELEMENT_IDS
          instead is what used to drop every shape from the display.
        */}
        {stackingOrder(design).map((entry) => {
          if (entry.kind === 'shape') {
            const shape = design.shapes.find((s) => s.id === entry.id);
            if (!shape?.visible) return null;

            return (
              <div
                key={`shape:${shape.id}`}
                className="dd-shape"
                style={{
                  left: shape.x,
                  top: shape.y,
                  width: shape.w,
                  height: shape.h,
                  // Top-left origin, because that is where Konva rotates from.
                  ...(shape.rotation
                    ? {
                        transform: `rotate(${shape.rotation}deg)`,
                        transformOrigin: '0 0',
                      }
                    : {}),
                }}
              >
                <img
                  className="dd-shape-img"
                  src={assetUrl(shape.file)}
                  alt=""
                  style={{ opacity: shape.opacity }}
                />
              </div>
            );
          }

          const id = entry.id;
          const el = design.elements[id];
          if (!el.visible) return null;

          /*
           * An element with nothing to say draws NOTHING — not an empty box
           * with a panel behind it.
           *
           * Switching the translation off leaves `translation` null, which
           * used to empty the text but keep painting the plate and border it
           * sits on: a tinted rectangle hanging under the recitation with
           * nothing in it. The same applies to the ayah number before the
           * first verse is active.
           *
           * Keyed on the CONTENT rather than on the translation setting
           * specifically, so it holds for any element that happens to be
           * empty rather than encoding one screen's rule here. `arabic` is
           * exempt: its text is drawn from `activeLine` below, not from
           * `text`, so an empty string there says nothing about whether it
           * has a line to show.
           */
          if (id !== 'arabic' && !text[id]) return null;

          const panel = panelStyle(el.panel);

          return (
            <div
              key={id}
              className="dd-el"
              /* So a test — and anyone reading the DOM — can tell which element
                 is which. The display itself never reads it. */
              data-el={id}
              style={{
                left: el.x,
                /*
                 * Dropped into the translation's slot when there is no
                 * translation, for a design a preset arranged. Applied here
                 * rather than stored, so switching the translation off moves
                 * the block immediately — see `translationDrop`.
                 */
                top: el.y + translationDrop(design, id, !!text.translation),
                width: el.w,
                height: el.h,
                fontSize: el.fontSize,
                fontFamily: `"${el.fontFamily}", serif`,
                color: el.color,
                justifyContent: el.align,
                textAlign:
                  el.align === 'start' ? 'start' : el.align === 'end' ? 'end' : 'center',
                textShadow:
                  el.shadowIntensity > 0
                    ? `0 2px ${el.shadowBlur}px rgba(0,0,0,${el.shadowIntensity})`
                    : undefined,
                lineHeight: id === 'arabic' ? 1.9 : 1.5,
                direction: id === 'translation' ? 'ltr' : 'rtl',
                whiteSpace: wrapsNever(id, el) ? 'nowrap' : undefined,
                /*
                 * The element's own height, for the translation's drift
                 * viewport to clip against — see `.dd-drift`. In canvas
                 * pixels, like every other number here.
                 */
                ['--dd-el-h' as string]: `${el.h}px`,
              }}
            >
              {/* The panel behind the text — same styling vocabulary the renderer draws,
                  one implementation. */}
              {panel && <div style={panel} />}
              <span style={panel ? panelTextStyle(el.fontSize) : undefined}>
              {id === 'arabic' ? (
                <span className="dd-line">
                  {activeLine?.words.map((w, i) => {
                    const isActive =
                      !w.isEnd &&
                      w.verseKey === activeVerseKey &&
                      w.spokenIndex === activeWordIndex;
                    return (
                      <span
                        key={`${w.verseKey}:${w.spokenIndex}:${i}`}
                        className={isActive ? 'dd-word is-active' : 'dd-word'}
                        style={
                          isActive
                            ? {
                                color: el.highlightColor,
                                textShadow: `0 0 ${10 * el.highlightIntensity}px ${el.highlightColor}`,
                              }
                            : undefined
                        }
                      >
                        {w.text}
                        {w.waqf ? ` ${w.waqf}` : ''}
                      </span>
                    );
                  })}
                </span>
              ) : id === 'translation' ? (
                /*
                 * Drifts upward when the verse is longer than its box. The
                 * element clips, so without this the tail of a long verse is
                 * simply cut off with no way to read it.
                 */
                <TranslationDrift text={text[id]} span={translationSpan} audioEl={audioEl} />
              ) : (
                text[id]
              )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
