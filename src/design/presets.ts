import {
  defaultBoxStyle,
  type BoxStyle,
  type Design,
  type DesignElement,
  type ElementId,
} from './design';

/**
 * Ready-made looks: one tap sets the layout and restyles every panel.
 *
 * Two things are bundled deliberately. A palette applied to elements scattered
 * at whatever positions someone dragged them to does not read as a designed
 * screen — it reads as four differently-placed boxes that happen to share a
 * colour. So a preset carries BOTH the fixed arrangement and the styling, and
 * applying one produces a finished layout rather than a half-finished one.
 *
 * The arrangement is the same in every preset (see `LAYOUT`), which is what
 * makes them comparable: switching presets changes the palette and the frame,
 * never where anything sits. Positions stay editable afterwards — a preset is
 * a starting point, not a lock — but the next preset re-snaps them.
 *
 * Only the four elements the viewer reads are touched. The ayah number is left
 * alone: designs place it very differently, and it carries no panel by default.
 */

/**
 * The fixed arrangement, in canvas pixels against 1920x1080.
 *
 * Reciter upper left, surah upper right, the recitation across the middle and
 * the translation directly beneath it. The two labels share a baseline so they
 * read as a pair; the recitation is the widest and tallest block because it is
 * what the screen is for.
 *
 * Scaled proportionally for a canvas of another size — a design is absolute
 * pixels against its own canvas, so a preset authored at one size must be a
 * photographic reduction at another rather than a fixed number that lands off
 * the edge.
 */
const LAYOUT: Record<ElementId, { x: number; y: number; w: number; h: number } | null> = {
  /*
   * The two labels sit directly ABOVE the recitation, not up at the top of the
   * frame. Stranded in the far corners they read as page furniture belonging
   * to the video; tucked against the recitation they read as its heading —
   * who is reciting, and what — which is what they are.
   *
   * 32px of air between the panels. The panel fills its element's whole box,
   * so the gap between ELEMENTS is the gap between the plates that get drawn —
   * 16px looked like no gap at all once the panels were on.
   *
   * Their outer edges are flush with the recitation's own left and right, so
   * the three plates line up as one block rather than three loose cards.
   */
  reciter: { x: 140, y: 486, w: 560, h: 104 },
  surah: { x: 1220, y: 486, w: 560, h: 104 },
  arabic: { x: 140, y: 622, w: 1640, h: 210 },
  translation: { x: 260, y: 864, w: 1400, h: 104 },
  // Placed by hand in every design that uses it; a preset must not move it.
  ayah: null,
};

/**
 * How far the block drops when there is no translation.
 *
 * The translation's own height plus the gap above it — the exact space it
 * occupied. Sliding the other three down by this much leaves the recitation's
 * bottom edge where the translation's was, so the block keeps the same margin
 * from the bottom of the frame either way.
 *
 * Without it the layout is bottom-heavy with a hole in it: the three panels
 * sit high, and the room the translation would have used reads as an
 * unexplained gap rather than as space left for something.
 */
const NO_TRANSLATION_SHIFT =
  LAYOUT.translation!.y + LAYOUT.translation!.h - (LAYOUT.arabic!.y + LAYOUT.arabic!.h);

/**
 * The vertical offset an element is DRAWN at, given the translation setting.
 *
 * Applied at render time rather than written into the design, because the
 * setting can change at any moment — switching the translation off after
 * applying a preset has to move the block too, and geometry baked in when the
 * preset was tapped would sit there stale. Every renderer adds this to an
 * element's `y`; nothing stores it.
 *
 * Only for a design a PRESET arranged. One laid out by hand is never moved on
 * its own: what someone dragged is where they wanted it, and a gap they left
 * may be deliberate.
 *
 * The translation itself does not move. It is drawn nothing at all when it has
 * no text, so where it would have sat never shows.
 */
export function translationDrop(
  design: Design,
  id: ElementId,
  withTranslation: boolean
): number {
  if (!design.preset || withTranslation || id === 'translation') return 0;
  // Scaled with the canvas, like every other number a preset places.
  return Math.round(NO_TRANSLATION_SHIFT * (design.canvas.h / 1080));
}

/** The elements a preset styles, in the order the picker lists them. */
export const PRESET_ELEMENTS: ElementId[] = ['reciter', 'surah', 'arabic', 'translation'];

export interface Preset {
  /** Stable, kebab-case. */
  id: string;
  name: string;
  /** Two colours for the picker's swatch — the panel's own fill or gradient. */
  swatch: [string, string];
  /** Text colours, so a light panel does not keep white text on it. */
  text: { body: string; label: string; translation: string; highlight: string };
  /** The panel every styled element gets. */
  panel: BoxStyle;
}

/** A solid-filled panel. */
function solid(fill: string, borderColor: string, over: Partial<BoxStyle> = {}): BoxStyle {
  return {
    ...defaultBoxStyle(0.85),
    fill,
    borderColor,
    borderWidth: 2,
    cornerRadius: 18,
    ...over,
  };
}

/** A gradient-filled panel. `angle` is degrees clockwise from left-to-right. */
function gradient(
  from: string,
  to: string,
  angle: number,
  borderColor: string,
  over: Partial<BoxStyle> = {}
): BoxStyle {
  return {
    ...defaultBoxStyle(0.85),
    fill: from,
    gradient: { from, to, angle },
    borderColor,
    borderWidth: 2,
    cornerRadius: 18,
    ...over,
  };
}

/** Warm off-white, for dark panels. Pure white glares against video. */
const IVORY = '#f6f2e8';
const GOLD = '#e9c349';
const INK = '#10131c';

/**
 * The presets.
 *
 * Grouped by family so the picker reads as a palette rather than a list:
 * classic golds, jewel tones, gradients, light panels, then minimal frames.
 * Every one pairs its text colour with its own panel, which is the reason
 * `text` travels with the panel instead of leaving whatever the design had —
 * a pale panel under the old white body text would be unreadable.
 */
export const PRESETS: Preset[] = [
  // --- Classic: dark panel, gold rule. The family the bundled design uses. ---
  {
    id: 'midnight-gold',
    name: 'Midnight Gold',
    swatch: ['#151467', GOLD],
    text: { body: IVORY, label: GOLD, translation: '#e8e6ea', highlight: '#f6e6b4' },
    panel: solid('#151467', '#d4af5f', { cornerRadius: 30, borderWidth: 3 }),
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    swatch: ['#0b0d12', GOLD],
    text: { body: IVORY, label: GOLD, translation: '#cfd3dc', highlight: GOLD },
    panel: solid('#0b0d12', '#c8a24a', { opacity: 0.78 }),
  },
  {
    id: 'desert-night',
    name: 'Desert Night',
    swatch: ['#1d1508', '#c9a227'],
    text: { body: '#f3e7c9', label: '#e3bb54', translation: '#ddd0b0', highlight: '#ffd979' },
    panel: solid('#1d1508', '#c9a227', { cornerRadius: 8 }),
  },
  {
    id: 'kaaba',
    name: 'Kaaba',
    swatch: ['#0a0a0c', '#b8912f'],
    text: { body: '#f5efe0', label: '#cfa63c', translation: '#d8d2c4', highlight: '#e8c766' },
    panel: solid('#0a0a0c', '#b8912f', { cornerRadius: 4, borderWidth: 3, opacity: 0.9 }),
  },
  {
    id: 'sepia',
    name: 'Sepia',
    swatch: ['#2b2118', '#a9803f'],
    text: { body: '#f0e2cc', label: '#d8a75c', translation: '#ddd0bb', highlight: '#f2c887' },
    panel: solid('#2b2118', '#a9803f', { cornerRadius: 22 }),
  },
  {
    id: 'bronze',
    name: 'Bronze',
    swatch: ['#241a12', '#a2703a'],
    text: { body: '#f2e6d6', label: '#c98f4d', translation: '#e0d3c2', highlight: '#e8ab63' },
    panel: solid('#241a12', '#a2703a', { cornerRadius: 14, borderWidth: 3 }),
  },

  // --- Jewel: saturated grounds that still sit under light text. ---
  {
    id: 'emerald',
    name: 'Emerald',
    swatch: ['#06281f', '#4ea87e'],
    text: { body: '#eaf6f0', label: '#7fd6ab', translation: '#d6e9df', highlight: '#a8f0cb' },
    panel: solid('#06281f', '#4ea87e', { cornerRadius: 20 }),
  },
  {
    id: 'sapphire',
    name: 'Sapphire',
    swatch: ['#0a1c3d', '#5b8ede'],
    text: { body: '#eaf1ff', label: '#8fb6f5', translation: '#d5e2f7', highlight: '#b9d4ff' },
    panel: solid('#0a1c3d', '#5b8ede', { cornerRadius: 20 }),
  },
  {
    id: 'plum',
    name: 'Plum',
    swatch: ['#221033', '#a173c7'],
    text: { body: '#f4ecfb', label: '#c3a0e0', translation: '#e2d5ee', highlight: '#d9b8ff' },
    panel: solid('#221033', '#a173c7', { cornerRadius: 20 }),
  },
  {
    id: 'garnet',
    name: 'Garnet',
    swatch: ['#2a0a11', '#c05563'],
    text: { body: '#fbeaed', label: '#e08b96', translation: '#efd7db', highlight: '#ffb3bf' },
    panel: solid('#2a0a11', '#c05563', { cornerRadius: 20 }),
  },
  {
    id: 'deep-teal',
    name: 'Deep Teal',
    swatch: ['#03212a', '#3f9fb0'],
    text: { body: '#e8f6f9', label: '#77cfdd', translation: '#d2e9ee', highlight: '#9fe8f5' },
    panel: solid('#03212a', '#3f9fb0', { cornerRadius: 16 }),
  },
  {
    id: 'forest',
    name: 'Forest',
    swatch: ['#101c11', '#6f9d5c'],
    text: { body: '#eef5ea', label: '#98c584', translation: '#dbe8d4', highlight: '#bde3a6' },
    panel: solid('#101c11', '#6f9d5c', { cornerRadius: 12 }),
  },

  // --- Gradients: two stops, angle chosen per look. ---
  {
    id: 'dusk',
    name: 'Dusk',
    swatch: ['#1b1035', '#3d1f4d'],
    text: { body: '#f2ecff', label: '#c9a7e8', translation: '#ded3ef', highlight: '#e6c6ff' },
    panel: gradient('#1b1035', '#3d1f4d', 90, '#8f6bb5', { cornerRadius: 24 }),
  },
  {
    id: 'dawn',
    name: 'Dawn',
    swatch: ['#2a1526', '#5c2f2a'],
    text: { body: '#fdeee4', label: '#eba97f', translation: '#f0dccf', highlight: '#ffc79b' },
    panel: gradient('#2a1526', '#5c2f2a', 90, '#b1734f', { cornerRadius: 24 }),
  },
  {
    id: 'ocean',
    name: 'Ocean',
    swatch: ['#04182e', '#0d3a52'],
    text: { body: '#e9f4fb', label: '#79bcdc', translation: '#d3e6f2', highlight: '#a6dcf5' },
    panel: gradient('#04182e', '#0d3a52', 90, '#4d8fb5', { cornerRadius: 24 }),
  },
  {
    id: 'ember',
    name: 'Ember',
    swatch: ['#1c0a06', '#4d1a0d'],
    text: { body: '#ffeee6', label: '#e79668', translation: '#f2d9cc', highlight: '#ffb27e' },
    panel: gradient('#1c0a06', '#4d1a0d', 90, '#a5522c', { cornerRadius: 20 }),
  },
  {
    id: 'aurora',
    name: 'Aurora',
    swatch: ['#04231f', '#123a52'],
    text: { body: '#e8faf6', label: '#6fd8bd', translation: '#d2eee7', highlight: '#95f2d6' },
    panel: gradient('#04231f', '#123a52', 45, '#3fa38c', { cornerRadius: 24 }),
  },
  {
    id: 'royal',
    name: 'Royal',
    swatch: ['#0d1338', '#2a1b5e'],
    text: { body: '#eeefff', label: '#a9a3ee', translation: '#d9d8f4', highlight: '#c5bfff' },
    panel: gradient('#0d1338', '#2a1b5e', 90, '#6f63c4', { cornerRadius: 26, borderWidth: 3 }),
  },
  {
    id: 'sandstone',
    name: 'Sandstone',
    swatch: ['#2e2318', '#59422a'],
    text: { body: '#f8eeda', label: '#d9ac6c', translation: '#e9dcc4', highlight: '#ffcf8e' },
    panel: gradient('#2e2318', '#59422a', 90, '#9c7846', { cornerRadius: 18 }),
  },
  {
    id: 'nightfall',
    name: 'Nightfall',
    swatch: ['#01060f', '#0b1b33'],
    text: { body: '#e6eefb', label: '#7fa6d8', translation: '#cddcef', highlight: '#a8c8f2' },
    panel: gradient('#01060f', '#0b1b33', 90, '#3a5b8c', { cornerRadius: 14 }),
  },
  {
    id: 'jade-fade',
    name: 'Jade Fade',
    swatch: ['#041a16', '#0d3329'],
    text: { body: '#e9f7f2', label: '#7cd3b4', translation: '#d4ebe3', highlight: '#a4f0d3' },
    panel: gradient('#041a16', '#0d3329', 135, '#47997f', { cornerRadius: 20 }),
  },

  // --- Light: pale panels, dark text. For bright footage. ---
  {
    id: 'parchment',
    name: 'Parchment',
    swatch: ['#f2e8d5', '#8a6d3f'],
    text: { body: '#241a10', label: '#6b4f26', translation: '#3a2c1c', highlight: '#8a5a12' },
    panel: solid('#f2e8d5', '#8a6d3f', { cornerRadius: 16, opacity: 0.9 }),
  },
  {
    id: 'porcelain',
    name: 'Porcelain',
    swatch: ['#eef2f6', '#6d8296'],
    text: { body: '#141a20', label: '#3d5567', translation: '#26313b', highlight: '#1f6b96' },
    panel: solid('#eef2f6', '#6d8296', { cornerRadius: 22, opacity: 0.92 }),
  },
  {
    id: 'mist',
    name: 'Mist',
    swatch: ['#eef3f6', '#7d8f9c'],
    text: { body: '#171d22', label: '#41545f', translation: '#2a343b', highlight: '#26708f' },
    panel: gradient('#eef3f6', '#dfe6ea', 90, '#7d8f9c', { cornerRadius: 18, opacity: 0.9 }),
  },

  // --- Minimal: little or no fill; the frame does the work. ---
  {
    id: 'hairline',
    name: 'Hairline',
    swatch: ['#1a1a1a', IVORY],
    text: { body: IVORY, label: IVORY, translation: '#e6e6e6', highlight: GOLD },
    panel: solid('#000000', '#ffffff', { opacity: 0.28, borderWidth: 1, cornerRadius: 0 }),
  },
  {
    id: 'gold-rule',
    name: 'Gold Rule',
    swatch: ['#1a1a1a', GOLD],
    text: { body: IVORY, label: GOLD, translation: '#e8e6ea', highlight: '#ffe08a' },
    panel: solid('#000000', GOLD, { opacity: 0.3, borderWidth: 2, cornerRadius: 0 }),
  },
  {
    id: 'scrim',
    name: 'Scrim',
    swatch: ['#000000', '#3a3a3a'],
    text: { body: IVORY, label: '#e8dcb8', translation: '#e0e0e0', highlight: GOLD },
    // No border at all: a plain darkening plate under the text.
    panel: solid('#000000', '#000000', { opacity: 0.42, borderWidth: 0, cornerRadius: 12 }),
  },
  {
    id: 'dashed',
    name: 'Dashed',
    swatch: ['#0c0f16', '#cbb173'],
    text: { body: IVORY, label: '#d8bd7c', translation: '#dcd9d0', highlight: '#f0d493' },
    panel: solid('#0c0f16', '#cbb173', {
      opacity: 0.6,
      borderWidth: 2,
      borderDash: [6, 4],
      cornerRadius: 10,
    }),
  },
  {
    id: 'pill',
    name: 'Pill',
    swatch: ['#12161f', '#8e97a8'],
    text: { body: IVORY, label: '#b9c2d2', translation: '#dde1e8', highlight: GOLD },
    // A radius larger than any element's half-height reads as a full pill.
    panel: solid('#12161f', '#8e97a8', { opacity: 0.7, cornerRadius: 200 }),
  },
  {
    id: 'lifted',
    name: 'Lifted',
    swatch: ['#141822', '#2f3648'],
    text: { body: IVORY, label: '#c3cad8', translation: '#dfe3ea', highlight: GOLD },
    panel: solid('#141822', '#2f3648', {
      opacity: 0.88,
      cornerRadius: 16,
      shadowColor: INK,
      shadowIntensity: 0.55,
      shadowBlur: 28,
      shadowOffsetY: 10,
    }),
  },
];

/**
 * Apply a preset to a design.
 *
 * Returns a new design; the original is untouched, like every other edit in
 * the designer. Three things change per element — geometry, panel and text
 * colour — and nothing else does: visibility, font family and font size stay
 * the viewer's, because a preset that reset them would undo deliberate choices
 * every time someone tried another palette.
 *
 * Geometry is scaled from the 1920x1080 the layout is authored against, so a
 * design on a different canvas gets the same arrangement rather than numbers
 * that land off its edge.
 */
export function applyPreset(design: Design, preset: Preset): Design {
  const sx = design.canvas.w / 1920;
  const sy = design.canvas.h / 1080;

  const elements = { ...design.elements };

  for (const id of PRESET_ELEMENTS) {
    const box = LAYOUT[id];
    const el = elements[id];

    const geometry: Partial<DesignElement> = box
      ? {
          x: Math.round(box.x * sx),
          y: Math.round(box.y * sy),
          w: Math.round(box.w * sx),
          h: Math.round(box.h * sy),
        }
      : {};

    elements[id] = {
      ...el,
      ...geometry,
      /*
       * A fresh object per element. They must not share one panel by
       * reference, or editing one element's panel after applying a preset
       * would silently edit the other three.
       */
      panel: { ...preset.panel, gradient: preset.panel.gradient && { ...preset.panel.gradient } },
      color:
        id === 'translation'
          ? preset.text.translation
          : id === 'arabic'
            ? preset.text.body
            : preset.text.label,
      highlightColor: preset.text.highlight,
    };
  }

  /*
   * The stored arrangement always leaves the translation's slot. Whether it is
   * closed up is decided when the design is DRAWN, by `translationDrop` —
   * see there for why it cannot be baked in here.
   */
  return { ...design, elements, preset: preset.id };
}
