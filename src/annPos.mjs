/**
 * Pure positioning logic for the annotation-selection popover.
 *
 * The menu is anchored to its message card and never covers it:
 * prefer below the message, flip above when there is not enough
 * room below, clamp horizontally inside the viewport (RTL-aware),
 * and cap the height so the menu scrolls internally instead of
 * clipping. `viewport.height` is the usable bottom edge in viewport
 * coordinates (the scroll container's bottom, above the composer).
 */
export function computeAnnotationMenuPosition(rect, viewport, rtl, menuWidth = 330, preferredHeight = 380) {
  const vw = viewport.width;
  const vh = viewport.height;
  const margin = 8;
  const gap = 8;
  const width = Math.max(180, Math.min(menuWidth, vw - margin * 2));

  let left = rtl ? rect.right - width : rect.left;
  left = Math.max(margin, Math.min(left, vw - width - margin));

  const belowTop = rect.bottom + gap;
  const spaceBelow = vh - margin - belowTop;
  const spaceAbove = rect.top - gap - margin;
  const MIN_USABLE = 200;

  let top;
  let maxHeight;
  let placement;
  if (spaceBelow >= MIN_USABLE) {
    placement = 'below';
    top = belowTop;
    maxHeight = Math.min(preferredHeight, spaceBelow);
  } else if (spaceAbove >= MIN_USABLE) {
    placement = 'above';
    maxHeight = Math.min(preferredHeight, spaceAbove);
    top = rect.top - gap - maxHeight;
  } else if (spaceBelow >= spaceAbove) {
    placement = 'below';
    top = belowTop;
    maxHeight = spaceBelow;
  } else {
    placement = 'above';
    maxHeight = spaceAbove;
    top = rect.top - gap - maxHeight;
  }

  // Final safeguards: never leave the viewport, never negative height.
  top = Math.max(margin, top);
  if (top + maxHeight > vh - margin) maxHeight = Math.max(80, vh - margin - top);
  if (placement === 'above') top = Math.max(margin, rect.top - gap - maxHeight);

  return { top, left, width, maxHeight, placement };
}

export default { computeAnnotationMenuPosition };
