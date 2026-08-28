import { cssGradientAngle, PANEL_PAD_EM, type BoxStyle } from './design';
import type { CSSProperties } from 'react';

/**
 * A styled box as CSS, mirroring `Scene.buildBox` in the renderer.
 *
 * Each declaration here is the counterpart of a Konva attribute there, field
 * for field. The two must be read together: there is no CSS engine on the
 * recording path, so a CSS preview is only honest as long as every property in
 * `DesignBoxShape` is drawn by both. The gradient angle goes through
 * `cssGradientAngle` because CSS measures from "to top" while the format
 * measures from "to right" — the one conversion that would otherwise mirror the
 * preview against the recording.
 *
 * Shared by the designer and the display rather than living in either. Both
 * draw the same boxes, and a second copy would be a third place to keep in step
 * with the renderer — which is how the screen and the recording drift apart.
 *
 * Takes a `BoxStyle` rather than a whole shape so an ELEMENT'S PANEL goes
 * through this very function too: the panel is styled with the same vocabulary
 * and differs only in taking its geometry from the element it sits behind.
 */
export function boxStyle(shape: BoxStyle): CSSProperties {
  return {
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    opacity: shape.opacity,
    borderRadius: shape.cornerRadius,
    background: shape.gradient
      ? `linear-gradient(${cssGradientAngle(shape.gradient.angle)}deg, ${shape.gradient.from}, ${shape.gradient.to})`
      : shape.fill,
    // Omitted rather than zeroed, matching the renderer's hairline guard.
    border:
      shape.borderWidth > 0
        ? `${shape.borderWidth}px ${shape.borderDash.length ? 'dashed' : 'solid'} ${shape.borderColor}`
        : undefined,
    boxShadow:
      shape.shadowIntensity > 0
        ? `0 ${shape.shadowOffsetY}px ${shape.shadowBlur}px ${withAlpha(shape.shadowColor, shape.shadowIntensity)}`
        : undefined,
  };
}

/**
 * `#rrggbb` plus an alpha, as `rgba()`.
 *
 * Konva takes colour and opacity as separate attributes; CSS box-shadow does
 * not, so the two are combined here rather than approximating the shadow with
 * a different opacity than the recording uses.
 */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * An element's panel as CSS, for the layer that sits behind its text.
 *
 * The panel IS a box — same vocabulary, same `boxStyle` — laid over the
 * element's own geometry rather than carrying its own. Absolutely positioned
 * and non-interactive so it paints behind the text without displacing it or
 * swallowing clicks in the designer.
 *
 * A zero-opacity panel returns null rather than an invisible node, matching
 * the renderer, which skips the Rect entirely.
 *
 * `zIndex: 0` rather than `-1`: the panel must sit behind its own element's
 * text but MUST NOT drop behind the elements below it in the stack, which a
 * negative index would do — the `z` field is the only thing allowed to decide
 * what covers what. The text is lifted above it by `panelTextStyle`.
 */
export function panelStyle(panel: BoxStyle): CSSProperties | null {
  if (panel.opacity <= 0) return null;
  return {
    ...boxStyle(panel),
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 0,
  };
}

/**
 * The wrapper that keeps an element's text in front of its panel, and off its
 * edges.
 *
 * A panel is a positioned sibling of the text, so without a stacking order of
 * its own the text — an unpositioned inline child — paints underneath it. This
 * is the counterpart to `panelStyle`'s `zIndex: 0`, and the pair is what makes
 * the panel a BACKGROUND rather than a cover.
 *
 * `position: relative` is what lets `zIndex` apply at all; the flex properties
 * carry through the alignment the element itself sets, so wrapping the text
 * changes nothing about where it sits.
 *
 * The horizontal padding is why this is a function rather than a constant.
 * Without it a left- or right-aligned name starts hard against the panel
 * border — most visible on the surah and reciter labels, which are aligned to
 * their ends rather than centred. Padding only the sides: the panel's height
 * is the element's own, and vertical padding inside a centred flex box would
 * squeeze the line rather than move it.
 */
export function panelTextStyle(fontSize: number): CSSProperties {
  return {
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'inherit',
    whiteSpace: 'inherit',
    paddingInline: fontSize * PANEL_PAD_EM,
    // Border-box so the padding eats into the element's width rather than
    // pushing the text past the panel it is meant to sit inside.
    boxSizing: 'border-box',
  };
}
