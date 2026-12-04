import { blockIndex, blockLength, requireBlock, sliceInline } from '../model';
import type { Doc } from '../model';
import { applyStep } from './apply';
import type { Step } from './types';

/**
 * The inverse of a step, computed against the document *before* the step ran.
 *
 * Mark steps invert to a replaceInline carrying the original slice rather than
 * to the opposite mark step: toggling bold over a partially bold range is not
 * reversed by un-bolding it, only by restoring what was there.
 */
export function invertStep(document: Doc, step: Step): Step {
  switch (step.type) {
    case 'replaceInline': {
      const block = requireBlock(document, step.blockId);
      const insertedLength = step.content.reduce((n, node) => n + node.text.length, 0);
      return {
        type: 'replaceInline',
        blockId: step.blockId,
        from: step.from,
        to: step.from + insertedLength,
        content: sliceInline(block.children, step.from, step.to),
      };
    }

    case 'splitBlock':
      return { type: 'mergeBlocks', blockId: step.blockId };

    case 'mergeBlocks': {
      const index = blockIndex(document, step.blockId);
      const target = document.blocks[index];
      const next = document.blocks[index + 1];
      if (!target || !next) throw new Error(`Cannot invert merge at ${step.blockId}`);
      return {
        type: 'splitBlock',
        blockId: step.blockId,
        offset: blockLength(target),
        newId: next.id,
        newType: next.type,
        newAttrs: next.attrs,
      };
    }

    case 'setBlockType': {
      const block = requireBlock(document, step.blockId);
      return {
        type: 'setBlockType',
        blockId: step.blockId,
        blockType: block.type,
        attrs: block.attrs,
      };
    }

    case 'addMark':
    case 'removeMark': {
      const block = requireBlock(document, step.blockId);
      return {
        type: 'replaceInline',
        blockId: step.blockId,
        from: step.from,
        to: step.to,
        content: sliceInline(block.children, step.from, step.to),
      };
    }
  }
}

/** Inverse of a whole step list: invert each against its own prior state, then reverse. */
export function invertSteps(document: Doc, steps: readonly Step[]): Step[] {
  const inverted: Step[] = [];
  let state = document;
  for (const step of steps) {
    inverted.push(invertStep(state, step));
    state = applyStep(state, step);
  }
  return inverted.reverse();
}
