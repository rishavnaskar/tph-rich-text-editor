import {
  blockIndex,
  blockLength,
  concatInline,
  normalizeBlock,
  normalizeTouched,
  replaceBlock,
  requireBlock,
  sliceInline,
  spliceBlocks,
  withMark,
  withoutMark,
} from '../model';
import type { Block, BlockId, Doc } from '../model';
import type { Step } from './types';

export function applyStep(document: Doc, step: Step): Doc {
  switch (step.type) {
    case 'replaceInline':
      return applyReplaceInline(document, step);
    case 'splitBlock':
      return applySplitBlock(document, step);
    case 'mergeBlocks':
      return applyMergeBlocks(document, step);
    case 'setBlockType':
      return applySetBlockType(document, step);
    case 'addMark':
    case 'removeMark':
      return applyMarkStep(document, step);
  }
}

export function applySteps(document: Doc, steps: readonly Step[]): Doc {
  return steps.reduce(applyStep, document);
}

/**
 * The blocks a step can affect. Every step is local to one block, which is
 * what lets a transaction normalize only what it touched rather than sweeping
 * the whole document. A split also names the block it creates; a merge only
 * needs the survivor, since the absorbed block is gone.
 */
export function touchedBlockIds(steps: readonly Step[]): Set<BlockId> {
  const touched = new Set<BlockId>();
  for (const step of steps) {
    touched.add(step.blockId);
    if (step.type === 'splitBlock') touched.add(step.newId);
  }
  return touched;
}

function assertRange(block: Block, from: number, to: number): void {
  const max = blockLength(block);
  if (from < 0 || to > max || from > to) {
    throw new RangeError(`Invalid range [${from}, ${to}) in block ${block.id} of length ${max}`);
  }
}

function applyReplaceInline(document: Doc, step: Extract<Step, { type: 'replaceInline' }>): Doc {
  const block = requireBlock(document, step.blockId);
  assertRange(block, step.from, step.to);
  const children = concatInline(
    sliceInline(block.children, 0, step.from),
    step.content,
    sliceInline(block.children, step.to, blockLength(block)),
  );
  return replaceBlock(document, block.id, normalizeBlock({ ...block, children }));
}

function applySplitBlock(document: Doc, step: Extract<Step, { type: 'splitBlock' }>): Doc {
  const block = requireBlock(document, step.blockId);
  assertRange(block, step.offset, step.offset);
  const index = blockIndex(document, block.id);
  const head = normalizeBlock({
    ...block,
    children: sliceInline(block.children, 0, step.offset),
  });
  const tail = normalizeBlock({
    id: step.newId,
    type: step.newType,
    attrs: step.newAttrs,
    children: sliceInline(block.children, step.offset, blockLength(block)),
  });
  return spliceBlocks(document, index, 1, [head, tail]);
}

function applyMergeBlocks(document: Doc, step: Extract<Step, { type: 'mergeBlocks' }>): Doc {
  const index = blockIndex(document, step.blockId);
  if (index === -1) throw new Error(`Unknown block: ${step.blockId}`);
  const target = document.blocks[index]!;
  const next = document.blocks[index + 1];
  if (!next) throw new Error(`No block follows ${step.blockId} to merge`);
  const merged = normalizeBlock({
    ...target,
    children: concatInline(target.children, next.children),
  });
  return spliceBlocks(document, index, 2, [merged]);
}

function applySetBlockType(document: Doc, step: Extract<Step, { type: 'setBlockType' }>): Doc {
  const block = requireBlock(document, step.blockId);
  return replaceBlock(
    document,
    block.id,
    normalizeBlock({ ...block, type: step.blockType, attrs: step.attrs }),
  );
}

function applyMarkStep(
  document: Doc,
  step: Extract<Step, { type: 'addMark' | 'removeMark' }>,
): Doc {
  const block = requireBlock(document, step.blockId);
  assertRange(block, step.from, step.to);
  if (step.from === step.to) return document;

  const length = blockLength(block);
  const middle = sliceInline(block.children, step.from, step.to).map((node) => ({
    text: node.text,
    marks:
      step.type === 'addMark'
        ? withMark(node.marks, step.mark)
        : withoutMark(node.marks, step.markType),
  }));

  const children = concatInline(
    sliceInline(block.children, 0, step.from),
    middle,
    sliceInline(block.children, step.to, length),
  );
  return replaceBlock(document, block.id, normalizeBlock({ ...block, children }));
}

export function applyAndNormalize(document: Doc, steps: readonly Step[]): Doc {
  return normalizeTouched(applySteps(document, steps), touchedBlockIds(steps));
}
