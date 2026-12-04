import { blockIndex, blockLength } from '../model';
import type { Doc } from '../model';
import { pos } from '../selection/position';
import type { Position, Selection } from '../selection/position';
import { applyStep } from './apply';
import type { Step } from './types';

/**
 * Which side of a replaced region a position falls to when it sat inside it.
 * -1 keeps it at the start, 1 pushes it past the inserted content.
 */
export type Bias = -1 | 1;

/** Carries a position across a step, given the document the step applies to. */
export function mapPosition(
  document: Doc,
  step: Step,
  position: Position,
  bias: Bias = 1,
): Position {
  switch (step.type) {
    case 'replaceInline': {
      if (position.blockId !== step.blockId) return position;
      const insertedLength = step.content.reduce((n, node) => n + node.text.length, 0);
      if (position.offset <= step.from) return position;
      if (position.offset >= step.to) {
        return pos(step.blockId, position.offset + insertedLength - (step.to - step.from));
      }
      return pos(step.blockId, bias < 0 ? step.from : step.from + insertedLength);
    }

    case 'splitBlock': {
      if (position.blockId !== step.blockId) return position;
      if (position.offset < step.offset) return position;
      if (position.offset === step.offset && bias < 0) return position;
      return pos(step.newId, position.offset - step.offset);
    }

    case 'mergeBlocks': {
      const index = blockIndex(document, step.blockId);
      const target = document.blocks[index];
      const next = document.blocks[index + 1];
      if (!target || !next) return position;
      if (position.blockId !== next.id) return position;
      return pos(step.blockId, blockLength(target) + position.offset);
    }

    case 'setBlockType':
    case 'addMark':
    case 'removeMark':
      return position;
  }
}

export function mapSelection(
  document: Doc,
  step: Step,
  selection: Selection,
  bias: Bias = 1,
): Selection {
  return {
    anchor: mapPosition(document, step, selection.anchor, bias),
    head: mapPosition(document, step, selection.head, bias),
  };
}

export function mapPositionThrough(
  document: Doc,
  steps: readonly Step[],
  position: Position,
  bias: Bias = 1,
): Position {
  let state = document;
  let current = position;
  for (const step of steps) {
    current = mapPosition(state, step, current, bias);
    state = applyStep(state, step);
  }
  return current;
}

export function mapSelectionThrough(
  document: Doc,
  steps: readonly Step[],
  selection: Selection,
  bias: Bias = 1,
): Selection {
  let state = document;
  let current = selection;
  for (const step of steps) {
    current = mapSelection(state, step, current, bias);
    state = applyStep(state, step);
  }
  return current;
}
