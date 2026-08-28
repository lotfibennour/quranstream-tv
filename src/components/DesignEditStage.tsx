import { useEffect, useState } from 'react';
import {
  ELEMENT_LABELS,
  isStillBackground,
  stackingOrder,
  textWidth,
  type Design,
  type DesignElement,
  type DesignShape,
  type ElementId,
  wrapsNever,
} from '../design/design';
import { panelStyle, panelTextStyle } from '../design/shapeStyle';
import { translationDrop } from '../design/presets';
import { BackgroundMotion } from './BackgroundMotion';
import { DesignLayer } from './DesignLayer';
import './DesignEditStage.css';

/**
 * The editable canvas, as a phone shows it.
 *
 * A scale model of the design, exactly like `DesignDisplay`: a fixed-pixel
 * canvas shown at whatever zoom fits, with every number in the design left
 * alone. The zoom is the only thing the screen size touches — the same rule
 * the format is built on, and the reason a design laid out on a 6" phone
 * records identically at 1920x1080.
 *
 * Separate from `DesignDisplay` rather than a flag on it, because the two
 * disagree about what they draw: this one shows sample text, hidden elements
 * at low opacity and drag handles, and the display must carry none of that
 * into playback.
 */

/** Matches WORD_GAP_EM in the renderer (`--word-gap-em: 0.16` on both sides). */
const WORD_GAP_EM = 0.32;

/**
 * Sample text, so an element is judged against realistic content.
 *
 * The same samples the desktop designer uses, and for the same reason: the
 * Arabic is a packed line filling ~98% of the default element, so the width
 * being set is actually exercised. A short sample makes an element look
 * comfortable at a size where real recitation runs past its edge.
 */
const PREVIEW: Record<ElementId, string> = {
  arabic:
    'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ ١ ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِينَ ٢ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ ٣ مَٰلِكِ يَوۡمِ ٱلدِّينِ ٤ إِيَّاكَ',
  translation: 'Sovereign of the Day of Recompense.',
  surah: 'ٱلْفَاتِحَة',
  reciter: 'مشاري راشد العفاسي',
  ayah: '4',
};

/**
 * Break the sample the way the renderer's packer will.
 *
 * The browser would otherwise wrap on its own rules, so a verse could look
 * like it fits here and break elsewhere in playback. Measured with a canvas at
 * the design's own font size, against the element's own width — the same two
 * numbers `packLines` is given.
 */
function useWrappedSample(
  text: string,
  width: number,
  fontSize: number,
  fontFamily: string
): string[][] {
  const [lines, setLines] = useState<string[][]>([]);

  useEffect(() => {
    let cancelled = false;

    const measure = () => {
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx || cancelled) return;
      ctx.font = `${fontSize}px "${fontFamily}"`;

      const gap = fontSize * WORD_GAP_EM;
      const out: string[][] = [];
      let line: string[] = [];
      let used = 0;

      for (const word of text.split(/\s+/).filter(Boolean)) {
        const w = ctx.measureText(word).width;
        const needed = line.length ? used + gap + w : w;
        if (line.length && needed > width) {
          out.push(line);
          line = [word];
          used = w;
        } else {
          line.push(word);
          used = needed;
        }
      }
      if (line.length) out.push(line);
      setLines(out);
    };

    measure();
    /*
     * Measured again once the face has actually loaded. `@font-face` files
     * arrive asynchronously, so the first pass runs against a fallback whose
     * metrics are nothing like UthmanicHafs — the sample then wraps where the
     * renderer would not, and the text reads as a different size than it is.
     */
    document.fonts
      .load(`${fontSize}px "${fontFamily}"`, text.slice(0, 32))
      .then(() => !cancelled && measure())
      .catch(() => {
        /* Fallback metrics are all there is; the layout still renders. */
      });

    return () => {
      cancelled = true;
    };
  }, [text, width, fontSize, fontFamily]);

  return lines;
}

/** Which thing on the canvas is selected. */
export type Selection =
  | { kind: 'element'; id: ElementId }
  | { kind: 'shape'; id: string };

const isSelected = (sel: Selection | null, kind: Selection['kind'], id: string) =>
  sel?.kind === kind && sel.id === id;

interface Props {
  design: Design;
  /**
   * Whether the session has a translation selected.
   *
   * The canvas shows sample text for every element, and showing a translation
   * the viewer switched off would misrepresent what plays — the display draws
   * nothing at all for an element with no content.
   */
  withTranslation?: boolean;
  /** Resolves a design file — overlaid pick first, then the bundle. */
  assetUrl: (file: string) => string;
  selected: Selection | null;
  onChange: (id: ElementId, el: DesignElement) => void;
  onChangeShape: (id: string, shape: DesignShape) => void;
  onSelect: (selection: Selection | null) => void;
}

export function DesignEditStage({
  design,
  withTranslation = true,
  assetUrl,
  selected,
  onChange,
  onChangeShape,
  onSelect,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [frameRef, setFrameRef] = useState<HTMLDivElement | null>(null);

  const arabic = design.elements.arabic;
  const arabicLines = useWrappedSample(
    PREVIEW.arabic,
    // The width the text actually gets, after the panel's inset — the same
    // number the display and the recorder pack against.
    textWidth(arabic),
    arabic.fontSize,
    arabic.fontFamily
  );

  /*
   * Zoom to fit. `contain` semantics — the smaller ratio — so the whole canvas
   * is visible and its aspect ratio holds. Uncapped, unlike the desktop
   * designer's: a phone is always smaller than a 1920-wide canvas, so the cap
   * would never bind, and there is no "actual size" mode here to fall back on.
   */
  useEffect(() => {
    if (!frameRef) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect.width ?? 0;
      const h = entry?.contentRect.height ?? 0;
      if (w > 0 && h > 0) setZoom(Math.min(w / design.canvas.w, h / design.canvas.h));
    });
    observer.observe(frameRef);
    return () => observer.disconnect();
  }, [frameRef, design.canvas.w, design.canvas.h]);

  const backgroundUrl = design.background.file ? assetUrl(design.background.file) : null;

  return (
    <div className="de-frame" ref={setFrameRef}>
      <div
        className="de-canvas"
        style={{
          width: design.canvas.w,
          height: design.canvas.h,
          transform: `scale(${zoom})`,
          // Divided by, so handles stay a constant screen size at any zoom.
          ['--inv-zoom' as string]: String(1 / (zoom || 1)),
        }}
        // A tap on bare canvas deselects, so the inspector can be dismissed
        // without hunting for a close button.
        onPointerDown={() => onSelect(null)}
      >
        {backgroundUrl && isStillBackground(design.background.file) ? (
          /*
             The wallpaper WITH its motion, so an effect is judged on the
             canvas rather than guessed at from its name. Keyed on the motion
             as well as the file, so switching effects restarts cleanly instead
             of leaving a half-finished transform behind.
          */
          <div className="de-bg de-bg--still">
            <BackgroundMotion
              key={`${backgroundUrl}:${design.background.motion}`}
              motion={design.background.motion}
              strength={design.background.motionStrength}
              src={backgroundUrl}
            />
          </div>
        ) : backgroundUrl ? (
          <video
            className="de-bg"
            src={backgroundUrl}
            autoPlay
            loop
            muted
            playsInline
            /*
             * Keyed on the URL so a newly picked video replaces the element
             * rather than being assigned to a `src` React considers unchanged
             * — an object URL for a different Blob is a different string, but
             * a reused one is not, and the old frame would stay on screen.
             */
            key={backgroundUrl}
          />
        ) : (
          <div className="de-bg de-bg--empty" />
        )}

        <div
          className="de-dim"
          style={{ background: `rgba(0, 0, 0, ${design.background.dim})` }}
        />

        {/*
          Drawn in the design's own stacking order — the same function playback
          and the renderer use, so a box behind the translation here is behind
          it there too.
        */}
        {stackingOrder(design).map((entry) => {
          if (entry.kind === 'shape') {
            const shape = design.shapes.find((s) => s.id === entry.id);
            if (!shape) return null;

            return (
              <DesignLayer
                key={`shape:${shape.id}`}
                el={shape}
                canvas={design.canvas}
                zoom={zoom}
                editing
                selected={isSelected(selected, 'shape', shape.id)}
                label={shape.id}
                onChange={(next) => onChangeShape(shape.id, next)}
                onSelect={() => onSelect({ kind: 'shape', id: shape.id })}
              >
                <img
                  className="design-shape"
                  src={assetUrl(shape.file)}
                  alt=""
                  draggable={false}
                  /* A hidden shape is shown faintly rather than removed, so it
                     can still be selected and switched back on. Playback draws
                     nothing at all for one. */
                  style={{ opacity: shape.visible ? shape.opacity : shape.opacity * 0.35 }}
                />
              </DesignLayer>
            );
          }

          const id = entry.id;
          const el = design.elements[id];
          const panel = panelStyle(el.panel);

          return (
            <DesignLayer
              key={id}
              el={el}
              canvas={design.canvas}
              zoom={zoom}
              editing
              selected={isSelected(selected, 'element', id)}
              label={ELEMENT_LABELS[id]}
              // Drawn at the offset the display would use, so the canvas shows
              // where the element actually lands. The offset is presentation
              // only; a drag still edits the stored `y`.
              drawOffsetY={translationDrop(design, id, withTranslation)}
              onChange={(next) => onChange(id, next)}
              onSelect={() => onSelect({ kind: 'element', id })}
            >
              <div
                className="design-layer-content"
                style={{
                  // Canvas pixels, exactly as the design states them. No scale.
                  fontSize: el.fontSize,
                  fontFamily: `"${el.fontFamily}", serif`,
                  color: el.color,
                  opacity: el.visible ? 1 : 0.35,
                  justifyContent: el.align,
                  textAlign:
                    el.align === 'start' ? 'start' : el.align === 'end' ? 'end' : 'center',
                  textShadow:
                    el.shadowIntensity > 0
                      ? `0 2px ${el.shadowBlur}px rgba(0,0,0,${el.shadowIntensity})`
                      : undefined,
                  // Matches the renderer's per-element line height.
                  lineHeight: id === 'arabic' ? 1.9 : 1.5,
                  direction: id === 'translation' ? 'ltr' : 'rtl',
                  whiteSpace: wrapsNever(id, el) ? 'nowrap' : undefined,
                }}
              >
                {panel && <div style={panel} />}
                <span style={panel ? panelTextStyle(el.fontSize) : undefined}>
                  {id === 'arabic' ? (
                    <span className="de-sample">
                      {arabicLines.map((words, i) => (
                        <span
                          className="de-sample-line"
                          key={i}
                          /*
                           * Words are separate spans with an explicit gap and
                           * NO space characters between them — how the renderer
                           * composes the row. Joining them would add the font's
                           * own space glyph on top of the gap, so the same font
                           * size would occupy a different width here than in
                           * playback.
                           */
                          style={{ gap: `${el.fontSize * WORD_GAP_EM}px` }}
                        >
                          {words.map((w, j) => (
                            <span key={j}>{w}</span>
                          ))}
                        </span>
                      ))}
                    </span>
                  ) : (
                    // Empty when the viewer has no translation selected, so
                    // the canvas shows what will actually be drawn.
                    (id === 'translation' && !withTranslation ? '' : PREVIEW[id])
                  )}
                </span>
              </div>
            </DesignLayer>
          );
        })}
      </div>
    </div>
  );
}
