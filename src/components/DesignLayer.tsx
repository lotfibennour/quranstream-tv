import { useCallback, useRef, type ReactNode } from 'react';
import { clampElement, type Canvas } from '../design/design';

/**
 * The geometry every draggable box has, and all this component touches.
 *
 * `rotation` is optional because text elements do not have one; when present it
 * is applied about the TOP-LEFT corner, which is where Konva rotates a node
 * from. CSS defaults to the centre instead, so the transform-origin below is
 * load-bearing — without it a rotated box sits somewhere else in the recording
 * than in the preview.
 */
type Box = { x: number; y: number; w: number; h: number; rotation?: number };
import './DesignLayer.css';

/**
 * A positioned, resizable element on the design canvas.
 *
 * Geometry is in CANVAS PIXELS, never percentages and never screen pixels. The
 * canvas is shown at whatever zoom fits the window, so a pointer delta must be
 * divided by that zoom to become a canvas delta — which is the whole reason
 * this is a separate component from the old percentage-based layer. Zoom is a
 * viewport concern; it must never reach the stored numbers.
 */

type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/**
 * Anything draggable on the canvas.
 *
 * Generic over the box rather than fixed to `DesignElement`, because shapes are
 * dragged and resized by this same component and only its geometry is read
 * here. One drag implementation means an element and an imported image cannot
 * end up obeying subtly different rules about edges and clamping.
 */
interface Props<T extends Box> {
  el: T;
  canvas: Canvas;
  /** Canvas pixels per screen pixel. Pointer deltas are divided by this. */
  zoom: number;
  editing: boolean;
  selected: boolean;
  label: string;
  /**
   * Extra vertical offset for DRAWING only.
   *
   * The stored `y` is what a drag edits and what is saved; this shifts where
   * the box appears without touching it. Used for the translation drop, which
   * follows a live setting rather than the design — see `translationDrop`.
   */
  drawOffsetY?: number;
  onChange: (el: T) => void;
  onSelect: () => void;
  children: ReactNode;
}

export function DesignLayer<T extends Box>({
  el,
  canvas,
  zoom,
  editing,
  selected,
  label,
  drawOffsetY = 0,
  onChange,
  onSelect,
  children,
}: Props<T>) {
  // The element as the gesture began, so deltas apply to a stable base.
  const startRef = useRef<{ el: T; px: number; py: number } | null>(null);

  const beginGesture = useCallback(
    (e: React.PointerEvent, handle: Handle | 'move') => {
      if (!editing) return;
      e.preventDefault();
      e.stopPropagation();
      onSelect();

      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      startRef.current = { el, px: e.clientX, py: e.clientY };

      const onMove = (ev: PointerEvent) => {
        const s = startRef.current;
        if (!s || zoom <= 0) return;

        // Screen delta -> canvas delta. The only place zoom is involved.
        const dx = (ev.clientX - s.px) / zoom;
        const dy = (ev.clientY - s.py) / zoom;

        let next: T = { ...s.el };

        if (handle === 'move') {
          next.x = s.el.x + dx;
          next.y = s.el.y + dy;
        } else {
          // Edges named in the handle move; the opposite edges stay put.
          if (handle.includes('w')) {
            next.x = s.el.x + dx;
            next.w = s.el.w - dx;
          }
          if (handle.includes('e')) next.w = s.el.w + dx;
          if (handle.includes('n')) {
            next.y = s.el.y + dy;
            next.h = s.el.h - dy;
          }
          if (handle.includes('s')) next.h = s.el.h + dy;
        }

        // Round to whole canvas pixels: a design is easier to reason about,
        // and to diff, without sub-pixel noise from mouse movement.
        next = {
          ...next,
          x: Math.round(next.x),
          y: Math.round(next.y),
          w: Math.round(next.w),
          h: Math.round(next.h),
        };

        onChange(clampElement(next, canvas));
      };

      const onUp = (ev: PointerEvent) => {
        startRef.current = null;
        (e.target as HTMLElement).releasePointerCapture?.(ev.pointerId);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [editing, el, canvas, zoom, onChange, onSelect]
  );

  return (
    <div
      className={`design-layer${editing ? ' design-layer--editing' : ''}${
        selected ? ' design-layer--selected' : ''
      }`}
      style={{
        // Canvas coordinates. The stage applies the zoom transform, so these
        // stay the design's own numbers.
        left: el.x,
        top: el.y + drawOffsetY,
        width: el.w,
        height: el.h,
        // Top-left origin, because that is where Konva rotates from.
        ...(el.rotation
          ? { transform: `rotate(${el.rotation}deg)`, transformOrigin: '0 0' }
          : {}),
      }}
      onPointerDown={(e) => beginGesture(e, 'move')}
    >
      {children}

      {editing && (
        <>
          <span className="design-layer-label">{label}</span>
          {selected &&
            HANDLES.map((h) => (
              <span
                key={h}
                className={`design-handle design-handle--${h}`}
                onPointerDown={(e) => beginGesture(e, h)}
              />
            ))}
        </>
      )}
    </div>
  );
}
