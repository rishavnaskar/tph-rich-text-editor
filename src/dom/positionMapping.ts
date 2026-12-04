import { pos } from '@core/selection';
import type { Position, Selection } from '@core/selection';

export const BLOCK_ID_ATTR = 'data-block-id';

export interface DomPoint {
  readonly node: Node;
  readonly offset: number;
}

const escapeAttributeValue = (value: string): string =>
  typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&');

export function blockElement(root: HTMLElement, blockId: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[${BLOCK_ID_ATTR}="${escapeAttributeValue(blockId)}"]`);
}

function closestBlock(node: Node): HTMLElement | null {
  const start = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  return start?.closest<HTMLElement>(`[${BLOCK_ID_ATTR}]`) ?? null;
}

/**
 * A DOM point becomes a model position by measuring how much text sits between
 * the start of its block and the point. Using a Range for the measurement means
 * element points, text points and the <br> placeholder all behave the same.
 */
export function domPointToModel(root: HTMLElement, point: DomPoint): Position | null {
  const element = closestBlock(point.node);
  if (!element || !root.contains(element)) return resolveContainerPoint(root, point);

  const blockId = element.getAttribute(BLOCK_ID_ATTR);
  if (blockId === null) return null;

  const range = element.ownerDocument.createRange();
  try {
    range.selectNodeContents(element);
    range.setEnd(point.node, point.offset);
  } catch {
    return null;
  }
  return pos(blockId, range.toString().length);
}

/**
 * A point can legitimately land on a container that owns no block id - the
 * <ul>/<ol> a list is rendered into, or the editor root itself when the click
 * falls below the last block. The browser produces these, so they resolve to
 * the block on that side rather than being dropped.
 */
function resolveContainerPoint(root: HTMLElement, point: DomPoint): Position | null {
  const container =
    point.node.nodeType === Node.ELEMENT_NODE
      ? (point.node as HTMLElement)
      : point.node.parentElement;
  if (!container || !(container === root || root.contains(container))) return null;

  const children = Array.from(container.children);
  if (children.length === 0) return null;

  const pastEnd = point.offset >= children.length;
  const child = children[pastEnd ? children.length - 1 : point.offset]!;
  const block = child.matches(`[${BLOCK_ID_ATTR}]`)
    ? child
    : child.querySelector(`[${BLOCK_ID_ATTR}]`);
  if (!block) return null;

  const blockId = block.getAttribute(BLOCK_ID_ATTR);
  if (blockId === null) return null;
  return pos(blockId, pastEnd ? (block.textContent ?? '').length : 0);
}

/**
 * The inverse. Offsets that land on a boundary between two runs resolve to the
 * end of the earlier one, matching the left bias the model uses for marks, so
 * the caret keeps the appearance of the text it just left.
 */
export function modelPointToDom(root: HTMLElement, position: Position): DomPoint | null {
  const element = blockElement(root, position.blockId);
  if (!element) return null;

  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let consumed = 0;
  let last: Text | null = null;

  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const length = node.data.length;
    if (consumed + length >= position.offset) {
      return { node, offset: position.offset - consumed };
    }
    consumed += length;
    last = node;
  }

  if (last) return { node: last, offset: last.data.length };
  return { node: element, offset: 0 };
}

export function modelSelectionToDom(
  root: HTMLElement,
  selection: Selection,
): { anchor: DomPoint; head: DomPoint } | null {
  const anchor = modelPointToDom(root, selection.anchor);
  const head = modelPointToDom(root, selection.head);
  if (!anchor || !head) return null;
  return { anchor, head };
}

/** Reads the browser selection back into model coordinates. */
export function readDomSelection(root: HTMLElement): Selection | null {
  const domSelection = root.ownerDocument.getSelection();
  if (!domSelection || domSelection.rangeCount === 0) return null;
  if (!domSelection.anchorNode || !domSelection.focusNode) return null;
  if (!root.contains(domSelection.anchorNode) || !root.contains(domSelection.focusNode)) {
    return null;
  }

  const anchor = domPointToModel(root, {
    node: domSelection.anchorNode,
    offset: domSelection.anchorOffset,
  });
  const head = domPointToModel(root, {
    node: domSelection.focusNode,
    offset: domSelection.focusOffset,
  });
  if (!anchor || !head) return null;
  return { anchor, head };
}

/** Writes a model selection out to the browser, skipping no-op writes. */
export function writeDomSelection(root: HTMLElement, selection: Selection): boolean {
  const points = modelSelectionToDom(root, selection);
  if (!points) return false;

  const domSelection = root.ownerDocument.getSelection();
  if (!domSelection) return false;

  if (
    domSelection.anchorNode === points.anchor.node &&
    domSelection.anchorOffset === points.anchor.offset &&
    domSelection.focusNode === points.head.node &&
    domSelection.focusOffset === points.head.offset
  ) {
    return false;
  }

  domSelection.setBaseAndExtent(
    points.anchor.node,
    points.anchor.offset,
    points.head.node,
    points.head.offset,
  );
  return true;
}
