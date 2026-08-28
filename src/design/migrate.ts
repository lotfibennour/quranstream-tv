import {
  DEFAULT_CANVAS,
  defaultDesign,
  type Design,
  type ElementId,
} from './design.js';

/**
 * Convert a legacy `preset.json` layout into a design.
 *
 * The old format stored geometry as PERCENTAGES of the stage and font sizes as
 * pixels against an implicit 1920-wide reference. Resolving both against the
 * 1920x1080 canvas reproduces the arrangement exactly, so an operator who has
 * spent time positioning elements keeps that work.
 *
 * Fonts are the one thing that cannot be carried over faithfully. The old
 * display styled every layer with `--font-display`
 * (`ThuluthDisplay, ArefRuqaa, UthmanicHafs`), but ThuluthDisplay was a
 * `local()`-only face — present only if installed on the operator's machine,
 * and never available to the renderer, which silently drew sans-serif instead.
 * Migration therefore maps to the faces that actually ship. The result matches
 * what recordings really produced, and the designer can now carry a real font
 * file if a different face is wanted.
 */

interface LegacyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface LegacyStyle {
  visible?: boolean;
  fontSize?: number;
  color?: string;
  highlightColor?: string;
  highlightIntensity?: number;
  shadowColor?: string;
  shadowIntensity?: number;
  shadowBlur?: number;
  backgroundOpacity?: number;
  align?: 'start' | 'center' | 'end';
}

export interface LegacyPreset {
  composite?: {
    layout?: Partial<Record<ElementId, { rect?: Partial<LegacyRect>; style?: LegacyStyle }>>;
    videoDim?: number;
  };
  videoFile?: string | null;
}

/** Arabic keeps the Quranic face; everything else the bundled calligraphic one. */
function faceFor(id: ElementId): string {
  return id === 'arabic' ? 'UthmanicHafs' : 'ArefRuqaa';
}

export function designFromPreset(
  preset: LegacyPreset,
  name = 'Imported layout'
): Design {
  const canvas = { ...DEFAULT_CANVAS };
  const base = defaultDesign(name);
  const layout = preset.composite?.layout ?? {};

  for (const id of Object.keys(base.elements) as ElementId[]) {
    const legacy = layout[id];
    if (!legacy) continue;

    const rect = legacy.rect;
    const style = legacy.style ?? {};
    const fallback = base.elements[id];

    // Percent of stage -> absolute canvas pixels.
    const pct = (v: number | undefined, total: number, or: number): number =>
      typeof v === 'number' && Number.isFinite(v) ? (v / 100) * total : or;

    base.elements[id] = {
      ...fallback,
      x: pct(rect?.x, canvas.w, fallback.x),
      y: pct(rect?.y, canvas.h, fallback.y),
      w: pct(rect?.w, canvas.w, fallback.w),
      h: pct(rect?.h, canvas.h, fallback.h),
      /*
       * Font size needs no conversion. The old value was already pixels
       * against a 1920-wide reference, and the canvas is that reference.
       */
      fontSize: style.fontSize ?? fallback.fontSize,
      fontFamily: faceFor(id),
      visible: style.visible ?? fallback.visible,
      color: style.color ?? fallback.color,
      align: style.align ?? fallback.align,
      highlightColor: style.highlightColor ?? fallback.highlightColor,
      highlightIntensity: style.highlightIntensity ?? fallback.highlightIntensity,
      shadowColor: style.shadowColor ?? fallback.shadowColor,
      shadowIntensity: style.shadowIntensity ?? fallback.shadowIntensity,
      shadowBlur: style.shadowBlur ?? fallback.shadowBlur,
      /*
       * The legacy format's panel was an opacity and nothing else, so it maps
       * onto the panel's opacity and leaves the rest of the box styling at its
       * default — reproducing the old look exactly.
       */
      panel: { ...fallback.panel, opacity: style.backgroundOpacity ?? fallback.panel.opacity },
    };
  }

  base.background = {
    // Renamed into the container on import; the caller supplies the bytes.
    file: preset.videoFile ? 'background.mp4' : null,
    dim: preset.composite?.videoDim ?? base.background.dim,
    // A legacy preset only ever carried video, which needs no added motion.
    motion: 'none',
    motionStrength: base.background.motionStrength,
  };

  return base;
}
