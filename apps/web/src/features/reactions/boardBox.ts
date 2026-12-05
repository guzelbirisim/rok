/** A box on the screen, in CSS pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The squares' box inside a board: the bounds of its `[data-square]` cells, so the frame and the coordinate
 * gutters (which sit on different sides once the board is turned, and don't scale with it) stay out of a spot's
 * numbers. Falls back to the element's own box for a board without marked squares.
 */
export function squaresBox(el: HTMLElement): Box {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const square of el.querySelectorAll('[data-square]')) {
    const r = square.getBoundingClientRect();
    if (r.width === 0) continue;
    left = Math.min(left, r.left);
    top = Math.min(top, r.top);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  if (right > left && bottom > top) return { left, top, width: right - left, height: bottom - top };
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}
