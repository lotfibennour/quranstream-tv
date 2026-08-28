/**
 * D-pad focus movement.
 *
 * The mockup this screen came from walked a flat list of focusable elements,
 * so ArrowRight and ArrowDown did the same thing. That is wrong for a screen
 * laid out in columns: pressing right inside the reciter column must reach the
 * surah column, not the next reciter.
 *
 * So movement is geometric. Given the focused element's rectangle and every
 * other focusable rectangle, pick the nearest one that actually lies in the
 * direction pressed. Nothing needs per-element wiring, and adding a column or
 * a row of pills needs no change here — the layout is the navigation model.
 */

export type Dir = 'up' | 'down' | 'left' | 'right';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const centre = (r: Rect) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });

/**
 * How far off the axis of travel a candidate sits.
 *
 * Zero when the two rectangles overlap on the cross axis, which is what makes
 * a tall neighbour in the next column beat a nearer one that does not line up
 * at all.
 */
function crossAxisGap(from: Rect, to: Rect, horizontal: boolean): number {
  const [aLow, aHigh, bLow, bHigh] = horizontal
    ? [from.top, from.bottom, to.top, to.bottom]
    : [from.left, from.right, to.left, to.right];
  if (bHigh >= aLow && bLow <= aHigh) return 0;
  return bLow > aHigh ? bLow - aHigh : aLow - bHigh;
}

/**
 * The index of the rect to focus next, or null to stay put.
 *
 * A candidate must be strictly beyond the current rect's edge in the direction
 * pressed, so movement can never land on something overlapping the origin and
 * loop between two elements. Among those, the score prefers a small step along
 * the axis of travel and punishes cross-axis drift, which keeps a press
 * travelling down a column rather than sliding into the next one.
 */
export function nextFocus(from: Rect, candidates: Rect[], dir: Dir): number | null {
  const horizontal = dir === 'left' || dir === 'right';
  const fc = centre(from);

  let best: number | null = null;
  let bestScore = Infinity;

  candidates.forEach((to, i) => {
    const beyond =
      dir === 'right'
        ? to.left >= from.right
        : dir === 'left'
          ? to.right <= from.left
          : dir === 'down'
            ? to.top >= from.bottom
            : to.bottom <= from.top;
    if (!beyond) return;

    const tc = centre(to);
    const along = horizontal ? Math.abs(tc.x - fc.x) : Math.abs(tc.y - fc.y);

    // Cross-axis drift is weighted heavily: a press should stay in its lane
    // unless there is nothing at all ahead in it.
    const score = along + crossAxisGap(from, to, horizontal) * 3;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });

  return best;
}

/** Every focusable element currently on screen, in DOM order. */
export function focusables(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-fz]')).filter(
    (el) => el.offsetParent !== null
  );
}

/**
 * Moves focus one step, and scrolls the target into view.
 *
 * `block: 'nearest'` rather than centring: the surah column is 114 tiles long,
 * and centring every step makes the whole list lurch on each press.
 */
export function moveFocus(dir: Dir): boolean {
  const items = focusables();
  const active = document.activeElement as HTMLElement | null;
  const current = active ? items.indexOf(active) : -1;

  if (current < 0) {
    items[0]?.focus();
    return items.length > 0;
  }

  const rects = items.map((el) => el.getBoundingClientRect());
  const next = nextFocus(rects[current], rects, dir);
  if (next === null || next === current) return false;

  items[next].focus();
  items[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}
