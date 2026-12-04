import {
  blockIndex,
  blockLength,
  blockText,
  createBlockId,
  isListItem,
  nextBoundary,
  nextWordBoundary,
  prevBoundary,
  prevWordBoundary,
  rangeHasMark,
  rangeHasMarkType,
  requireBlock,
} from '../model';
import type { Block, BlockAttrs, BlockType, Doc, Mark, MarkType } from '../model';
import { cursor, endOf, isCollapsed, pos, slicesInRange, toRange } from '../selection/position';
import type { Range, Selection } from '../selection/position';
import { applySteps } from './apply';
import type { Step } from './types';

export interface Change {
  readonly steps: readonly Step[];
  readonly selection: Selection;
}

const NO_CHANGE = (selection: Selection): Change => ({ steps: [], selection });

/**
 * Deleting across blocks is expressed as: empty the covered slice of every
 * block the range touches, then merge them into the first. No dedicated
 * cross-block step is needed, which keeps every step trivially invertible.
 */
export function deleteRange(document: Doc, range: Range): Change {
  const slices = slicesInRange(document, range);
  const steps: Step[] = [];

  for (const slice of slices) {
    if (slice.to > slice.from) {
      steps.push({
        type: 'replaceInline',
        blockId: slice.block.id,
        from: slice.from,
        to: slice.to,
        content: [],
      });
    }
  }
  for (let i = 1; i < slices.length; i += 1) {
    steps.push({ type: 'mergeBlocks', blockId: range.from.blockId });
  }

  return { steps, selection: cursor(range.from) };
}

export function deleteSelection(document: Doc, selection: Selection): Change {
  if (isCollapsed(selection)) return NO_CHANGE(selection);
  return deleteRange(document, toRange(document, selection));
}

export function insertText(
  document: Doc,
  selection: Selection,
  value: string,
  marks: readonly Mark[],
): Change {
  const cleared = deleteSelection(document, selection);
  const at = cleared.selection.anchor;
  if (value.length === 0) return cleared;

  return {
    steps: [
      ...cleared.steps,
      {
        type: 'replaceInline',
        blockId: at.blockId,
        from: at.offset,
        to: at.offset,
        content: [{ text: value, marks }],
      },
    ],
    selection: cursor(pos(at.blockId, at.offset + value.length)),
  };
}

/**
 * Enter. Splitting mid-block keeps the block type on both halves; splitting at
 * the very end starts a plain paragraph, except in a list where the list
 * continues. An Enter on an empty list item leaves the list instead.
 */
export function splitBlock(document: Doc, selection: Selection): Change {
  const cleared = deleteSelection(document, selection);
  const at = cleared.selection.anchor;
  const block = requireBlock(applyPreview(document, cleared.steps), at.blockId);

  if (isListItem(block.type) && blockLength(block) === 0) {
    return {
      steps: [
        ...cleared.steps,
        { type: 'setBlockType', blockId: block.id, blockType: 'paragraph', attrs: {} },
      ],
      selection: cursor(pos(block.id, 0)),
    };
  }

  const atEnd = at.offset === blockLength(block);
  const newType: BlockType = continuationType(block, atEnd);
  const newAttrs: BlockAttrs = newType === 'heading' ? block.attrs : {};
  const newId = createBlockId();

  return {
    steps: [
      ...cleared.steps,
      {
        type: 'splitBlock',
        blockId: block.id,
        offset: at.offset,
        newId,
        newType,
        newAttrs,
      },
    ],
    selection: cursor(pos(newId, 0)),
  };
}

function continuationType(block: Block, atEnd: boolean): BlockType {
  if (isListItem(block.type)) return block.type;
  if (!atEnd) return block.type;
  return block.type === 'heading' ? 'paragraph' : block.type;
}

/**
 * Backspace at the start of a styled block strips the style before it reaches
 * for the previous block, which is what every editor does and what stops a
 * stray keystroke from silently eating a heading.
 */
export function deleteBackward(document: Doc, selection: Selection, byWord = false): Change {
  if (!isCollapsed(selection)) return deleteSelection(document, selection);
  const at = selection.anchor;
  const block = requireBlock(document, at.blockId);

  if (at.offset > 0) {
    const value = blockText(block);
    const from = byWord ? prevWordBoundary(value, at.offset) : prevBoundary(value, at.offset);
    if (from === at.offset) return NO_CHANGE(selection);
    return deleteRange(document, { from: pos(block.id, from), to: at });
  }

  if (block.type !== 'paragraph') {
    return {
      steps: [{ type: 'setBlockType', blockId: block.id, blockType: 'paragraph', attrs: {} }],
      selection,
    };
  }

  const index = blockIndex(document, block.id);
  const previous = document.blocks[index - 1];
  if (!previous) return NO_CHANGE(selection);

  return {
    steps: [{ type: 'mergeBlocks', blockId: previous.id }],
    selection: cursor(endOf(previous)),
  };
}

export function deleteForward(document: Doc, selection: Selection, byWord = false): Change {
  if (!isCollapsed(selection)) return deleteSelection(document, selection);
  const at = selection.anchor;
  const block = requireBlock(document, at.blockId);
  const length = blockLength(block);

  if (at.offset < length) {
    const value = blockText(block);
    const to = byWord ? nextWordBoundary(value, at.offset) : nextBoundary(value, at.offset);
    if (to === at.offset) return NO_CHANGE(selection);
    return deleteRange(document, { from: at, to: pos(block.id, to) });
  }

  const index = blockIndex(document, block.id);
  if (!document.blocks[index + 1]) return NO_CHANGE(selection);
  return { steps: [{ type: 'mergeBlocks', blockId: block.id }], selection };
}

/**
 * Union semantics: a range counts as marked only when every character carries
 * the mark, so a partially bold selection bolds the rest before it un-bolds.
 */
export function isMarkActiveInRange(document: Doc, range: Range, markType: MarkType): boolean {
  const slices = slicesInRange(document, range).filter((s) => s.to > s.from);
  if (slices.length === 0) return false;
  return slices.every((s) => rangeHasMarkType(s.block, s.from, s.to, markType));
}

export function isExactMarkActiveInRange(document: Doc, range: Range, mark: Mark): boolean {
  const slices = slicesInRange(document, range).filter((s) => s.to > s.from);
  if (slices.length === 0) return false;
  return slices.every((s) => rangeHasMark(s.block, s.from, s.to, mark));
}

export function toggleMark(
  document: Doc,
  selection: Selection,
  mark: Mark,
  force?: boolean,
): Change {
  const range = toRange(document, selection);
  const active = force === undefined ? isMarkActiveInRange(document, range, mark.type) : !force;
  const steps: Step[] = [];

  for (const slice of slicesInRange(document, range)) {
    if (slice.to <= slice.from) continue;
    steps.push(
      active
        ? {
            type: 'removeMark',
            blockId: slice.block.id,
            from: slice.from,
            to: slice.to,
            markType: mark.type,
          }
        : { type: 'addMark', blockId: slice.block.id, from: slice.from, to: slice.to, mark },
    );
  }

  return { steps, selection };
}

/** Applying a link over a range replaces any link already inside it. */
export function setLink(document: Doc, selection: Selection, href: string | null): Change {
  const range = toRange(document, selection);
  const steps: Step[] = [];

  for (const slice of slicesInRange(document, range)) {
    if (slice.to <= slice.from) continue;
    steps.push({
      type: 'removeMark',
      blockId: slice.block.id,
      from: slice.from,
      to: slice.to,
      markType: 'link',
    });
    if (href !== null) {
      steps.push({
        type: 'addMark',
        blockId: slice.block.id,
        from: slice.from,
        to: slice.to,
        mark: { type: 'link', attrs: { href } },
      });
    }
  }

  return { steps, selection };
}

export function setBlockType(
  document: Doc,
  selection: Selection,
  blockType: BlockType,
  attrs: BlockAttrs = {},
): Change {
  const range = toRange(document, selection);
  const steps: Step[] = slicesInRange(document, range).map((slice) => ({
    type: 'setBlockType' as const,
    blockId: slice.block.id,
    blockType,
    attrs,
  }));
  return { steps, selection };
}

function applyPreview(document: Doc, steps: readonly Step[]): Doc {
  return steps.length === 0 ? document : applySteps(document, steps);
}
