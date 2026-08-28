/**
 * The design format: what a `.qsd` container's `design.json` holds.
 *
 * This is the single source of truth for appearance. It exists because the
 * previous model described the display twice — once in the browser (CSS pixels
 * derived from whatever window the editor happened to be in) and once in the
 * renderer (derived from the encoder's output size) — and reconciled the two
 * with scale factors that had to stay in step. Every "the recording doesn't
 * match the display" bug was those factors disagreeing.
 *
 * The rule that replaces them:
 *
 *   Geometry is ABSOLUTE PIXELS against a stated canvas, and the renderer
 *   draws them verbatim. The only scale is `output / canvas`, it is uniform on
 *   both axes, and it has exactly one call site.
 *
 * Design at 1920x1080 and record at 1920x1080 — the normal case — and that
 * scale is exactly 1.0, so nothing is multiplied at all. Record the same design
 * at 1280x720 and everything shrinks by 0.667 together: a photographic
 * reduction, not two formulas drifting apart.
 *
 * Shared by the browser and the server, so both read one definition.
 */

/**
 * Bumped only for a change old readers cannot safely interpret.
 *
 * Still 1 after shapes and `z` were added: both are additive and default
 * cleanly, so a design written by this build opens in an older one as the same
 * layout minus the images — degraded, but not misread. Bumping would have made
 * every older build refuse the file outright for no safety gained.
 */
export const DESIGN_VERSION = 1;

export type ElementId = 'arabic' | 'translation' | 'surah' | 'reciter' | 'ayah';

export const ELEMENT_IDS: ElementId[] = [
  'arabic',
  'translation',
  'surah',
  'reciter',
  'ayah',
];

export const ELEMENT_LABELS: Record<ElementId, string> = {
  arabic: 'Arabic text',
  translation: 'Translation',
  surah: 'Surah name',
  reciter: 'Reciter name',
  ayah: 'Ayah number',
};

export interface Canvas {
  w: number;
  h: number;
}

export interface DesignElement {
  /** Absolute pixels against the canvas. Never percentages. */
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  /** Absolute pixels against the canvas, like the geometry. */
  fontSize: number;
  /**
   * A face named in `Design.fonts`, or one the renderer ships
   * (see BUILTIN_FONTS). Carried per element so the recording uses the font
   * that was designed with, rather than the renderer's default sans.
   */
  fontFamily: string;
  color: string;
  align: 'start' | 'center' | 'end';
  /** Colour of the word currently being recited. Arabic only. */
  highlightColor: string;
  /** 0..1 — glow strength on the active word. */
  highlightIntensity: number;
  shadowColor: string;
  /** 0..1 */
  shadowIntensity: number;
  /** Pixels against the canvas. */
  shadowBlur: number;
  /**
   * The panel drawn behind the text — the SAME styling vocabulary as a box
   * shape (fill, gradient, border, corners, shadow), not just an opacity.
   *
   * Reusing `BoxStyle` rather than inventing panel-specific fields is what
   * lets all three renderers draw the panel with the code they already use for
   * boxes, which is the only way the preview and the recording stay in step.
   * The panel's GEOMETRY is the element's own x/y/w/h, so `BoxStyle` carries
   * no position. `opacity: 0` means no panel at all.
   */
  panel: BoxStyle;
  /**
   * Keep the text on one line, shrinking nothing — it simply does not wrap.
   *
   * For the labels (surah, reciter) a wrapped second line reflows the whole
   * layout mid-recitation as the name changes length, which is worse than the
   * name running past its box.
   */
  noWrap: boolean;
  /**
   * Stacking order against the other elements and the shapes. Higher draws
   * later, so it sits on top. See `stackingOrder`.
   */
  z: number;
}

/**
 * Geometry and stacking shared by everything placeable on the canvas.
 *
 * Absolute canvas pixels, exactly like an element's, so the same "designed at
 * 1920x1080, recorded at any size" reduction applies without a second rule.
 */
interface ShapeBase {
  /** Stable within a design; how the UI and the renderers refer to a shape. */
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  /**
   * 0..1. Declared here as well as on `BoxStyle` (identical type, so the two
   * merge) because image shapes need it and boxes get it from the style.
   */
  opacity: number;
  z: number;
  /** Degrees clockwise about the box's top-left corner. */
  rotation: number;
}

/**
 * An imported PNG or SVG — a frame, a logo, an ornament.
 *
 * The bytes live in the container (`file` is an entry path) rather than at a
 * URL. A remote image would render in the designer's browser and be a blank
 * gap in a recording drawn on a server that cannot reach it — the same class of
 * failure that carrying fonts prevents.
 */
export interface DesignImageShape extends ShapeBase {
  kind: 'image';
  /** Entry path within the container, e.g. `shapes/frame.png`. */
  file: string;
}

/**
 * The styling vocabulary for an element's PANEL: fill, border, corner radius,
 * shadow — the CSS-like decoration layer, expressed as data rather than as a
 * stylesheet.
 *
 * WHY NOT LITERAL CSS. Recordings are drawn by Konva on Skia in Node, with no
 * DOM and no CSS engine anywhere on the render path (see server/render/scene.ts
 * — headless Chromium was removed precisely because it cost ~83% of the
 * pipeline's CPU and ~400MB RSS). A `style` string would therefore apply in the
 * designer's browser and be ignored in the recording: the exact
 * "display and recording disagree" failure this whole format exists to prevent,
 * and the one bug class that is worst here because it is invisible until you
 * watch the output back.
 *
 * So the properties below are a fixed vocabulary that BOTH renderers implement
 * natively — every field maps to a CSS declaration on one side and a Konva
 * attribute on the other. That is what keeps the preview honest. The set covers
 * what decoration actually needs: solid or gradient fills, borders (including
 * dashed), rounded corners and drop shadows. For anything beyond a rectangle,
 * import an SVG as an image shape.
 */
export interface BoxStyle {
  /** Solid fill. Ignored when `gradient` is set. */
  fill: string;
  /**
   * Two-stop linear gradient, or null for a solid `fill`.
   * `angle` is degrees clockwise from "left to right".
   */
  gradient: { from: string; to: string; angle: number } | null;
  borderColor: string;
  /** 0 disables the border entirely. */
  borderWidth: number;
  /** Dash pattern in pixels; empty is a solid line. */
  borderDash: number[];
  /** Pixels. Uniform on all four corners. */
  cornerRadius: number;
  shadowColor: string;
  /** 0..1 */
  shadowIntensity: number;
  shadowBlur: number;
  shadowOffsetY: number;
  /** 0..1. Zero is fully transparent, i.e. no panel/box drawn at all. */
  opacity: number;
}

/*
 * A standalone styled BOX used to be a shape kind of its own. It is gone: every
 * element carries a `panel` with this exact vocabulary, which does the same job
 * and travels with the text it sits behind instead of being a second object to
 * keep aligned with it. `validateDesign` drops any box a stored or imported
 * design still carries.
 */
export type DesignShape = DesignImageShape;

/** A font carried inside the container. */
export interface DesignFont {
  /** Entry path within the container, e.g. `fonts/thuluth.woff2`. */
  file: string;
}

/**
 * A moving treatment applied to a still wallpaper.
 *
 * Only meaningful when the background is an IMAGE. A video already moves, and
 * layering a drift on top of it fights the footage.
 *
 * Deliberately a small, fixed vocabulary rather than a free parameter set:
 * every one of these has to look considered at 1920x1080 on a TV across a
 * whole surah, which is minutes of screen time. A slider that can be set to
 * something ugly is a slider that will be.
 */
export type BackgroundMotion =
  | 'none'
  /** Slow push in. The classic documentary treatment. */
  | 'zoom-in'
  /** Slow pull out, revealing more of the frame. */
  | 'zoom-out'
  /** Zoom in and out on one long cycle, so it never settles or hits an edge. */
  | 'breathe'
  /** Slow horizontal drift across a frame wider than the panel. */
  | 'pan'
  /** Drifting motes, lit from within. Reads as dust in a light shaft. */
  | 'dust'
  /** Snow: heavier, faster, with lateral sway. */
  | 'snow'
  /** Slow twinkle, for a night sky. */
  | 'stars'
  /** A soft light sweep crossing the frame, like sun through a window. */
  | 'beams'
  /** A barely-moving luminance wash. The subtlest of these. */
  | 'glow';

export interface DesignBackground {
  /** Entry path within the container, e.g. `background.mp4` or `bg.jpg`. */
  file: string | null;
  /** Dim the video so text stays legible; 0..1. */
  dim: number;
  /**
   * How a still wallpaper is animated. Ignored when the background is a video.
   *
   * NOT reproduced in a server-side recording: that path composites the
   * background with FFmpeg, which loops the file and knows nothing about this
   * field, so a recording shows the still image. The designer says so on the
   * control rather than letting it be discovered by watching output back.
   */
  motion: BackgroundMotion;
  /** 0..1, scaling the motion's amplitude and speed. */
  motionStrength: number;
}

/** Every motion, in the order the designer offers them. */
export const BACKGROUND_MOTIONS: BackgroundMotion[] = [
  'none',
  'zoom-in',
  'zoom-out',
  'breathe',
  'pan',
  'dust',
  'snow',
  'stars',
  'beams',
  'glow',
];

/**
 * Whether a background file is a still image rather than a video.
 *
 * By extension, because that is all any of the three renderers has: the file
 * is a name in a container, not something with a MIME type attached.
 */
export function isStillBackground(file: string | null): boolean {
  return !!file && /\.(jpe?g|png|webp|avif|gif)$/i.test(file);
}

export interface Design {
  version: number;
  /** Shown in the control panel's design list. */
  name: string;
  canvas: Canvas;
  background: DesignBackground;
  /** Faces carried in the container, by the family name elements reference. */
  fonts: Record<string, DesignFont>;
  elements: Record<ElementId, DesignElement>;
  /** Imported images, in no particular order — `z` decides what draws on top. */
  shapes: DesignShape[];
  /**
   * The preset that arranged this design, if one did.
   *
   * Recorded for ONE reason: a preset's arrangement leaves a slot for the
   * translation, and when the viewer has no translation selected the other
   * three elements drop into it so the block does not carry a hole. That has
   * to follow the setting LIVE — switching the translation off after applying
   * a preset must move them too — so it cannot be baked into the stored
   * geometry. `translationDrop` computes the offset at render time, and this
   * field is how a renderer knows the design is arranged in a way that offset
   * makes sense for.
   *
   * Null for a design laid out by hand, which is never moved on its own: what
   * someone dragged is where they wanted it.
   */
  preset: string | null;
}

/**
 * A box's gradient as its two endpoints, in the box's own coordinates.
 *
 * Shared so the browser's `linear-gradient(Ndeg, ...)` and Konva's
 * start/end points describe the SAME line. CSS measures its angle clockwise
 * from "pointing up" while this format measures from "left to right", and
 * getting that conversion in one place is the difference between a preview that
 * matches the recording and one that mirrors it.
 */
export function gradientLine(
  angleDeg: number,
  w: number,
  h: number
): { start: { x: number; y: number }; end: { x: number; y: number } } {
  const rad = (angleDeg * Math.PI) / 180;
  // Half-extent along the gradient direction, so the line spans the box.
  const dx = (Math.cos(rad) * w) / 2;
  const dy = (Math.sin(rad) * h) / 2;
  return {
    start: { x: w / 2 - dx, y: h / 2 - dy },
    end: { x: w / 2 + dx, y: h / 2 + dy },
  };
}

/**
 * A box's CSS angle, for the designer's `linear-gradient()`.
 *
 * CSS angles run clockwise from "to top"; this format's run from "to right".
 * The +90 is that offset, and it lives here so only one place knows it.
 */
export const cssGradientAngle = (angleDeg: number): number => angleDeg + 90;

/** Anything the canvas stacks: the text elements and the imported shapes. */
export type StackEntry =
  | { kind: 'element'; id: ElementId; z: number }
  | { kind: 'shape'; id: string; z: number };

/**
 * Everything on the canvas in draw order, back to front.
 *
 * One function because the designer's DOM order and the renderer's Konva order
 * must agree — if they sorted separately, a shape could sit behind the Arabic
 * on screen and in front of it in the recording, which is precisely the class
 * of two-implementations-drifting bug this format exists to remove.
 *
 * Ties break by kind then by id, so the order is total and stable rather than
 * dependent on whichever sort the runtime happens to use.
 */
export function stackingOrder(design: Design): StackEntry[] {
  const entries: StackEntry[] = [
    ...ELEMENT_IDS.map(
      (id): StackEntry => ({ kind: 'element', id, z: design.elements[id].z })
    ),
    ...design.shapes.map(
      (s): StackEntry => ({ kind: 'shape', id: s.id, z: s.z })
    ),
  ];

  return entries.sort(
    (a, b) => a.z - b.z || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id)
  );
}

/**
 * Move an entry one step up or down the stack.
 *
 * Works on the ORDER, not on the z values: the list from `stackingOrder` is
 * spliced to put the mover one place along, and then every item is renumbered
 * 0..n-1 to match. Adjusting only the mover's z cannot work, because items
 * routinely share a z — every text element defaults to 10 — and within a tie
 * the position is decided by `stackingOrder`'s tiebreak rather than by the
 * number. Any single z that clears one tied neighbour clears the whole tie
 * group, which is how a one-step click ended up jumping five places.
 *
 * Renumbering makes the stored z say exactly what the order is, so the next
 * move has no ties left to trip over.
 */
export function reorder(design: Design, entry: StackEntry, dir: -1 | 1): Design {
  const order = stackingOrder(design);
  const at = order.findIndex((e) => e.kind === entry.kind && e.id === entry.id);
  // Missing, or already at the end of the stack: a move is a no-op, not a wrap.
  if (at < 0 || !order[at + dir]) return design;

  const moved = [...order];
  const [self] = moved.splice(at, 1);
  moved.splice(at + dir, 0, self!);

  const elements = { ...design.elements };
  const shapes = [...design.shapes];

  moved.forEach((e, z) => {
    if (e.kind === 'element') {
      elements[e.id] = { ...elements[e.id], z };
    } else {
      const i = shapes.findIndex((s) => s.id === e.id);
      if (i >= 0) shapes[i] = { ...shapes[i]!, z };
    }
  });

  return { ...design, elements, shapes };
}

/**
 * Faces the renderer already has on disk, referenceable without being carried
 * in the container.
 *
 * Anything else an element names MUST appear in `Design.fonts`, or the
 * recording would silently fall back to a different face — which is exactly
 * the bug this format exists to prevent. `validateDesign` enforces it.
 */
export const BUILTIN_FONTS = ['UthmanicHafs', 'ArefRuqaa'] as const;

/**
 * The Quranic body face, which the `arabic` element is FIXED to.
 *
 * Not a stylistic default — a correctness constraint. The verses are fetched as
 * `text_qpc_hafs` (see fetchVerses), the field the Quran Foundation's
 * font-rendering guide matches to this face specifically: it encodes the marks
 * UthmanicHafs actually implements and avoids the codepoints other faces draw
 * as placeholder ornaments. Rendering that text in any other font does not
 * merely look different, it misdraws the Quran — harakat land in the wrong
 * places and some glyphs come out as empty boxes.
 *
 * So the designer offers no font choice for the Arabic element, and
 * `validateDesign` overrides any other value a hand-edited or imported design
 * names rather than trusting it. Every other element stays freely choosable.
 */
export const ARABIC_FONT = 'UthmanicHafs';

/**
 * The canvas every design defaults to.
 *
 * 1920x1080 rather than the 1280x720 default capture size: designing at the
 * larger canvas keeps quality headroom, and recording smaller is a clean
 * uniform reduction.
 */
export const DEFAULT_CANVAS: Canvas = { w: 1920, h: 1080 };

/**
 * Element ids that must NEVER break across lines.
 *
 * The surah and reciter names are labels of unpredictable length, and a
 * wrapped second line reflows the layout mid-recitation as the name changes —
 * worse than a long name running past its box. So this is a property of WHICH
 * ELEMENT it is, not a per-design setting: a stored design with the flag off,
 * or one written before the flag existed, must still not wrap these two.
 *
 * `noWrap` remains on `DesignElement` for the elements where wrapping is a
 * genuine choice; `wrapsNever` is what every renderer actually asks.
 */
const NEVER_WRAP: ReadonlySet<ElementId> = new Set<ElementId>(['surah', 'reciter']);

/** Whether this element draws on one line, whatever the design says. */
export function wrapsNever(id: ElementId, el: DesignElement): boolean {
  return NEVER_WRAP.has(id) || el.noWrap;
}

/**
 * How far a panel holds its text off its own edge, as a share of font size.
 *
 * In em rather than pixels so it holds at any font size and any canvas: the
 * gap that looks right behind 26px type is not the one that looks right behind
 * 90px, and a design is authored at 1920x1080 but recorded at whatever size is
 * asked for.
 *
 * Lives here, in the format, rather than beside the CSS that applies it —
 * the browser and the Konva renderer must inset by the SAME amount or a
 * recording will not match the design, which is the one bug class this whole
 * module exists to prevent.
 *
 * 1em rather than something smaller. The panels these sit in are rounded —
 * 18 to 30px in the presets — and a corner that curves in by 30px eats the
 * first 30px of the line's own row, so a 0.6em (about a space's width) inset
 * left the recitation visibly closer to its border than the short labels were.
 * At the recitation's usual 51px that is ~51px a side, which clears the corner
 * and the border and still leaves ~94% of the box for text.
 *
 * In em, so it holds at any font size: a label at 26px gets a proportionally
 * smaller inset than the recitation at 51px, which is what keeps them looking
 * like the same design rather than two different margins.
 */
export const PANEL_PAD_EM = 1;

/**
 * The width text actually gets inside an element, after its panel's inset.
 *
 * The one number line packing must use. Packing against the element's full
 * `w` while the text is drawn inside `PANEL_PAD_EM` of padding fills lines to
 * a width the text never has — so a full line runs under the panel's own
 * border, which is exactly the crowding the padding was added to prevent.
 *
 * Lives here with `PANEL_PAD_EM` because four call sites pack lines — the two
 * displays, the designer preview and the recorder — and they must all subtract
 * the same amount or lines break in different places in the recording than on
 * screen.
 *
 * An element with no visible panel has no inset, so its full width is returned
 * unchanged and existing designs pack exactly as before.
 */
export function textWidth(el: DesignElement): number {
  if (el.panel.opacity <= 0) return el.w;
  return Math.max(1, el.w - el.fontSize * PANEL_PAD_EM * 2);
}

/**
 * A box's styling defaults, shared by imported box shapes and element panels.
 *
 * `opacity` is the caller's business: a box shape is added to be seen (1),
 * while an element's panel starts invisible (0) so existing designs look
 * unchanged until someone asks for a panel.
 */
export function defaultBoxStyle(opacity: number): BoxStyle {
  return {
    fill: '#050b1f',
    gradient: null,
    borderColor: '#d4af5f',
    borderWidth: 0,
    borderDash: [],
    cornerRadius: 8,
    shadowColor: '#000000',
    shadowIntensity: 0,
    shadowBlur: 0,
    shadowOffsetY: 0,
    opacity,
  };
}

function element(over: Partial<DesignElement> = {}): DesignElement {
  return {
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    visible: true,
    fontSize: 46,
    fontFamily: ARABIC_FONT,
    color: '#ffffff',
    align: 'center',
    highlightColor: '#f6e6b4',
    highlightIntensity: 0.6,
    shadowColor: '#000000',
    // Video backgrounds are unpredictable, so text carries a shadow by default.
    shadowIntensity: 0.75,
    shadowBlur: 12,
    /*
     * Invisible by default, and carrying the same 8px corner radius the panel
     * has always been drawn with, so switching it on reproduces the old look.
     */
    panel: defaultBoxStyle(0),
    noWrap: false,
    /*
     * Text defaults above imported shapes (which start at 0), so dropping in a
     * frame or an ornament does not silently cover the recitation.
     */
    z: 10,
    ...over,
  };
}

/**
 * The starting arrangement, in canvas pixels.
 *
 * Mirrors the common Quran-video layout: recitation across the lower-middle,
 * translation beneath it, labels above. These are the previous percentage
 * defaults resolved against a 1920x1080 canvas, so an existing display looks
 * unchanged.
 */
export function defaultDesign(name = 'Default'): Design {
  return {
    version: DESIGN_VERSION,
    name,
    canvas: { ...DEFAULT_CANVAS },
    background: { file: null, dim: 0.35, motion: 'none', motionStrength: 0.5 },
    fonts: {},
    shapes: [],
    // Laid out by hand until a preset says otherwise.
    preset: null,
    elements: {
      arabic: element({ x: 154, y: 594, w: 1613, h: 173, fontSize: 46 }),
      translation: element({
        x: 230,
        y: 788,
        w: 1459,
        h: 151,
        fontSize: 22,
        color: '#eef3ff',
        fontFamily: 'ArefRuqaa',
      }),
      surah: element({
        x: 1190,
        y: 65,
        w: 614,
        h: 130,
        fontSize: 42,
        color: '#f6e6b4',
        align: 'end',
        fontFamily: 'ArefRuqaa',
      }),
      reciter: element({
        x: 115,
        y: 65,
        w: 614,
        h: 108,
        fontSize: 26,
        color: '#e9cf86',
        align: 'start',
        fontFamily: 'ArefRuqaa',
      }),
      ayah: element({
        x: 115,
        y: 194,
        w: 269,
        h: 86,
        fontSize: 26,
        color: '#f6e6b4',
        align: 'start',
        fontFamily: 'ArefRuqaa',
      }),
    },
  };
}

export class DesignError extends Error {}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Parse and check a design, filling anything absent from the defaults.
 *
 * Strict where being wrong would produce a recording that silently differs
 * from the design — an unknown version, or a font no renderer can resolve —
 * and forgiving about missing fields, which simply take their default. That
 * split matters: a design saved by an older build should still open, but one
 * that would render with the wrong font must not pass quietly.
 */
const str = (v: unknown, fallback: string): string =>
  typeof v === 'string' && v !== '' ? v : fallback;
const unit = (v: unknown, fallback: number): number =>
  num(v) ? Math.min(1, Math.max(0, v)) : fallback;

/**
 * Read a box's styling from untrusted input, filling anything absent.
 *
 * Shared by imported box shapes and element panels so the two can never
 * disagree about what a missing or malformed field means — the same reason
 * both draw through the same renderer code.
 */
function boxStyleFrom(s: Record<string, unknown>, fallback: BoxStyle): BoxStyle {
  /*
   * A gradient needs both stops to mean anything, so a half-specified one
   * falls back to the solid fill rather than rendering an arbitrary colour.
   */
  const g = (s.gradient ?? null) as Record<string, unknown> | null;

  return {
    fill: str(s.fill, fallback.fill),
    gradient:
      g && typeof g.from === 'string' && typeof g.to === 'string'
        ? { from: g.from, to: g.to, angle: num(g.angle) ? g.angle : 0 }
        : null,
    borderColor: str(s.borderColor, fallback.borderColor),
    borderWidth:
      num(s.borderWidth) && s.borderWidth >= 0 ? s.borderWidth : fallback.borderWidth,
    borderDash: Array.isArray(s.borderDash)
      ? s.borderDash.filter((n): n is number => num(n) && n > 0)
      : [],
    cornerRadius:
      num(s.cornerRadius) && s.cornerRadius >= 0 ? s.cornerRadius : fallback.cornerRadius,
    shadowColor: str(s.shadowColor, fallback.shadowColor),
    shadowIntensity: unit(s.shadowIntensity, fallback.shadowIntensity),
    shadowBlur: num(s.shadowBlur) && s.shadowBlur >= 0 ? s.shadowBlur : fallback.shadowBlur,
    shadowOffsetY: num(s.shadowOffsetY) ? s.shadowOffsetY : fallback.shadowOffsetY,
    opacity: unit(s.opacity, fallback.opacity),
  };
}

export function validateDesign(input: unknown): Design {
  if (!input || typeof input !== 'object') {
    throw new DesignError('Design is not an object');
  }
  const d = input as Partial<Design>;

  if (num(d.version) && d.version > DESIGN_VERSION) {
    throw new DesignError(
      `Design version ${d.version} is newer than this build understands (${DESIGN_VERSION}). Update QuranStream.`
    );
  }

  const base = defaultDesign(typeof d.name === 'string' ? d.name : 'Untitled');

  const canvas: Canvas =
    d.canvas && num(d.canvas.w) && num(d.canvas.h) && d.canvas.w > 0 && d.canvas.h > 0
      ? { w: d.canvas.w, h: d.canvas.h }
      : base.canvas;

  const fonts: Record<string, DesignFont> = {};
  for (const [family, font] of Object.entries(d.fonts ?? {})) {
    if (font && typeof font === 'object' && typeof font.file === 'string') {
      fonts[family] = { file: font.file };
    }
  }

  const elements = {} as Record<ElementId, DesignElement>;
  for (const id of ELEMENT_IDS) {
    const incoming = (d.elements?.[id] ?? {}) as Partial<DesignElement>;
    const fallback = base.elements[id];

    const pick = <K extends keyof DesignElement>(
      key: K,
      ok: (v: unknown) => boolean
    ): DesignElement[K] =>
      ok(incoming[key]) ? (incoming[key] as DesignElement[K]) : fallback[key];

    elements[id] = {
      x: pick('x', num),
      y: pick('y', num),
      w: pick('w', (v) => num(v) && (v as number) > 0),
      h: pick('h', (v) => num(v) && (v as number) > 0),
      visible: pick('visible', (v) => typeof v === 'boolean'),
      fontSize: pick('fontSize', (v) => num(v) && (v as number) > 0),
      /*
       * The Arabic element is pinned to the Quranic face and ignores whatever
       * the input names. Overridden rather than refused: an imported design
       * that set another face is otherwise unopenable, and the right outcome is
       * to open it with the verses drawn correctly. See ARABIC_FONT.
       */
      fontFamily:
        id === 'arabic'
          ? ARABIC_FONT
          : pick('fontFamily', (v) => typeof v === 'string' && v !== ''),
      color: pick('color', (v) => typeof v === 'string'),
      align: pick('align', (v) => v === 'start' || v === 'center' || v === 'end'),
      highlightColor: pick('highlightColor', (v) => typeof v === 'string'),
      highlightIntensity: pick('highlightIntensity', num),
      shadowColor: pick('shadowColor', (v) => typeof v === 'string'),
      shadowIntensity: pick('shadowIntensity', num),
      shadowBlur: pick('shadowBlur', num),
      /*
       * `backgroundOpacity` was the panel's only control before it gained the
       * full box vocabulary. Honoured as the panel's opacity so designs saved
       * by an older build open with the panel they were drawn with, rather
       * than silently losing it.
       */
      panel: boxStyleFrom(
        (incoming.panel ?? {}) as Record<string, unknown>,
        num((incoming as { backgroundOpacity?: unknown }).backgroundOpacity)
          ? { ...fallback.panel, opacity: unit((incoming as { backgroundOpacity?: unknown }).backgroundOpacity, 0) }
          : fallback.panel
      ),
      noWrap: pick('noWrap', (v) => typeof v === 'boolean'),
      z: pick('z', num),
    };

    /*
     * A font the renderer cannot resolve is refused rather than defaulted.
     * Falling back would reproduce the exact failure this format prevents:
     * the design shows one face and the recording draws another.
     */
    const family = elements[id].fontFamily;
    if (!fonts[family] && !BUILTIN_FONTS.includes(family as (typeof BUILTIN_FONTS)[number])) {
      throw new DesignError(
        `Element "${id}" uses font "${family}", which is neither built in nor carried by the design.`
      );
    }
  }

  /*
   * Shapes are dropped individually when malformed rather than failing the
   * whole design. Unlike a font, a missing decoration cannot make the recording
   * draw the WRONG thing — only fewer things — so refusing the file would be a
   * harsher trade than the risk warrants. A shape whose bytes are absent from
   * the container is still caught at import, in store.ts.
   */
  const shapes: DesignShape[] = [];
  for (const raw of Array.isArray(d.shapes) ? d.shapes : []) {
    /*
     * Read as a loose record rather than `Partial<DesignShape>`: untrusted
     * input is shapeless until validated, and this loop still has to inspect
     * fields — `kind` — that the validated type no longer carries a case for.
     */
    const s = (raw ?? {}) as unknown as Record<string, unknown>;
    if (typeof s.id !== 'string' || !s.id) continue;
    if (shapes.some((existing) => existing.id === s.id)) continue;

    /*
     * Box shapes are gone from the format, so any a stored or imported design
     * still carries is dropped here rather than refused. An element's `panel`
     * replaced them; a design written before that keeps its text and loses its
     * standalone plates, which is a degraded layout rather than a broken one.
     *
     * Identified the same way it always was: everything that is not a box
     * carries a `file`, and nothing else did.
     */
    if (s.kind === 'box' || (!s.kind && !s.file)) continue;
    if (typeof s.file !== 'string' || !s.file) continue;

    const common: ShapeBase = {
      id: s.id,
      x: num(s.x) ? s.x : 0,
      y: num(s.y) ? s.y : 0,
      w: num(s.w) && s.w > 0 ? s.w : 200,
      h: num(s.h) && s.h > 0 ? s.h : 200,
      visible: typeof s.visible === 'boolean' ? s.visible : true,
      opacity: unit(s.opacity, 1),
      z: num(s.z) ? s.z : 0,
      rotation: num(s.rotation) ? s.rotation : 0,
    };

    shapes.push({ ...common, kind: 'image', file: s.file });
  }

  const bg = d.background;
  return {
    version: DESIGN_VERSION,
    name: base.name,
    canvas,
    shapes,
    // A design written before presets existed was laid out by hand.
    preset: typeof d.preset === 'string' && d.preset ? d.preset : null,
    background: {
      file: bg && typeof bg.file === 'string' ? bg.file : null,
      dim: bg && num(bg.dim) ? Math.min(1, Math.max(0, bg.dim)) : base.background.dim,
      /*
       * An unknown motion falls back to `none` rather than being refused: a
       * design written by a newer build should still open, just without an
       * effect this one cannot draw. Absent means `none` too, which is what
       * every design written before this field says.
       */
      motion: BACKGROUND_MOTIONS.includes(bg?.motion as BackgroundMotion)
        ? (bg!.motion as BackgroundMotion)
        : 'none',
      motionStrength: bg && num(bg.motionStrength) ? unit(bg.motionStrength, 0.5) : 0.5,
    },
    fonts,
    elements,
  };
}

/**
 * Clamp a box so it can never be dragged fully off the canvas.
 *
 * Generic over the box type so elements and shapes share one rule — they are
 * dragged by the same component, and two clamps would eventually disagree about
 * what "off the canvas" means.
 */
export function clampElement<T extends { x: number; y: number; w: number; h: number }>(
  el: T,
  canvas: Canvas
): T {
  const w = Math.max(24, Math.min(el.w, canvas.w));
  const h = Math.max(16, Math.min(el.h, canvas.h));
  return {
    ...el,
    w,
    h,
    // Keep a sliver on screen so a mislaid element stays grabbable.
    x: Math.max(-w + 24, Math.min(el.x, canvas.w - 24)),
    y: Math.max(-h + 16, Math.min(el.y, canvas.h - 16)),
  };
}
