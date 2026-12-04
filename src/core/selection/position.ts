import { blockIndex, blockLength } from '../model';
import type { Block, BlockId, Doc } from '../model';

/**
 * Positions are keyed by block id, not block index, so they survive insertions
 * and deletions of unrelated blocks above them. `offset` is a character index
 * into the block's concatenated text.
 */
export interface Position {
  readonly blockId: BlockId;
  readonly offset: number;
}

export interface Selection {
  readonly anchor: Position;
  readonly head: Position;
}

export interface Range {
  readonly from: Position;
  readonly to: Position;
}

export function pos(blockId: BlockId, offset: number): Position {
  return { blockId, offset };
}

export function samePosition(a: Position, b: Position): boolean {
  return a.blockId === b.blockId && a.offset === b.offset;
}

export function sameSelection(a: Selection | null, b: Selection | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return samePosition(a.anchor, b.anchor) && samePosition(a.head, b.head);
}

export function cursor(position: Position): Selection {
  return { anchor: position, head: position };
}

export function isCollapsed(selection: Selection): boolean {
  return samePosition(selection.anchor, selection.head);
}

/** -1 when a precedes b, 0 when equal, 1 when a follows b. */
export function comparePositions(document: Doc, a: Position, b: Position): number {
  if (a.blockId === b.blockId) return Math.sign(a.offset - b.offset);
  const ia = blockIndex(document, a.blockId);
  const ib = blockIndex(document, b.blockId);
  if (ia === -1 || ib === -1) throw new Error('Cannot compare positions across unknown blocks');
  return Math.sign(ia - ib);
}

/** The selection re-expressed in document order. */
export function toRange(document: Doc, selection: Selection): Range {
  return comparePositions(document, selection.anchor, selection.head) <= 0
    ? { from: selection.anchor, to: selection.head }
    : { from: selection.head, to: selection.anchor };
}

export function isPositionValid(document: Doc, position: Position): boolean {
  const block = document.blocks.find((b) => b.id === position.blockId);
  if (!block) return false;
  return position.offset >= 0 && position.offset <= blockLength(block);
}

export function clampPosition(document: Doc, position: Position): Position {
  const block = document.blocks.find((b) => b.id === position.blockId);
  if (!block) {
    const first = document.blocks[0]!;
    return pos(first.id, 0);
  }
  const max = blockLength(block);
  if (position.offset >= 0 && position.offset <= max) return position;
  return pos(block.id, Math.min(Math.max(position.offset, 0), max));
}

export function clampSelection(document: Doc, selection: Selection): Selection {
  const anchor = clampPosition(document, selection.anchor);
  const head = clampPosition(document, selection.head);
  if (anchor === selection.anchor && head === selection.head) return selection;
  return { anchor, head };
}

export function startOf(block: Block): Position {
  return pos(block.id, 0);
}

export function endOf(block: Block): Position {
  return pos(block.id, blockLength(block));
}

export interface BlockSlice {
  readonly block: Block;
  readonly from: number;
  readonly to: number;
}

/** Every block the range touches, with the covered offsets inside each. */
export function slicesInRange(document: Doc, range: Range): BlockSlice[] {
  const startIndex = blockIndex(document, range.from.blockId);
  const endIndex = blockIndex(document, range.to.blockId);
  if (startIndex === -1 || endIndex === -1) throw new Error('Range references an unknown block');

  const slices: BlockSlice[] = [];
  for (let i = startIndex; i <= endIndex; i += 1) {
    const block = document.blocks[i]!;
    slices.push({
      block,
      from: i === startIndex ? range.from.offset : 0,
      to: i === endIndex ? range.to.offset : blockLength(block),
    });
  }
  return slices;
}

/** Document-wide character index, blocks separated by one virtual newline. */
export function flatten(document: Doc, position: Position): number {
  let total = 0;
  for (const block of document.blocks) {
    if (block.id === position.blockId) return total + position.offset;
    total += blockLength(block) + 1;
  }
  throw new Error(`Unknown block: ${position.blockId}`);
}

export function unflatten(document: Doc, index: number): Position {
  let remaining = Math.max(0, index);
  for (const block of document.blocks) {
    const size = blockLength(block);
    if (remaining <= size) return pos(block.id, remaining);
    remaining -= size + 1;
  }
  const last = document.blocks[document.blocks.length - 1]!;
  return endOf(last);
}
