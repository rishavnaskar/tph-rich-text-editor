import { isCollapsed } from '@core/selection';
import type { Selection } from '@core/selection';
import { modelSelectionToDom } from './positionMapping';

/**
 * The screen rectangle a model selection occupies. The floating toolbar reads
 * this rather than the browser's selection, so what it points at is whatever
 * the model says is selected.
 */
export function modelSelectionRect(root: HTMLElement, selection: Selection): DOMRect | null {
  if (isCollapsed(selection)) return null;

  const points = modelSelectionToDom(root, selection);
  if (!points) return null;

  const range = root.ownerDocument.createRange();
  try {
    range.setStart(points.anchor.node, points.anchor.offset);
    range.setEnd(points.head.node, points.head.offset);
    if (range.collapsed) {
      range.setStart(points.head.node, points.head.offset);
      range.setEnd(points.anchor.node, points.anchor.offset);
    }
  } catch {
    return null;
  }

  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 || r.height > 0);
  const rect = rects[0];
  if (!rect) {
    const fallback = range.getBoundingClientRect();
    return fallback.width === 0 && fallback.height === 0 ? null : fallback;
  }

  const last = rects[rects.length - 1]!;
  const left = Math.min(...rects.map((r) => r.left));
  const right = Math.max(...rects.map((r) => r.right));
  return new DOMRect(left, rect.top, right - left, last.bottom - rect.top);
}
