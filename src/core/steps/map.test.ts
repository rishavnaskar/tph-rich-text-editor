import { describe, expect, it } from 'vitest';
import { mapPosition, mapSelectionThrough } from './map';
import { applyStep } from './apply';
import { isPositionValid, pos } from '../selection/position';
import { doc, paragraph, text } from '../model';
import { arbDocWithStep } from '../../test/arbitraries';
import fc from 'fast-check';
import type { Step } from './types';

const base = doc([paragraph([text('hello world')]), paragraph([text('second')])]);
const [a, b] = base.blocks.map((block) => block.id);

describe('mapPosition through replaceInline', () => {
  const step: Step = { type: 'replaceInline', blockId: a!, from: 5, to: 5, content: [text('!!')] };

  it('leaves positions before the change alone', () => {
    expect(mapPosition(base, step, pos(a!, 3))).toEqual(pos(a!, 3));
  });

  it('shifts positions after the change', () => {
    expect(mapPosition(base, step, pos(a!, 7))).toEqual(pos(a!, 9));
  });

  it('leaves other blocks alone', () => {
    expect(mapPosition(base, step, pos(b!, 2))).toEqual(pos(b!, 2));
  });

  it('collapses a position inside a deleted range, honouring bias', () => {
    const del: Step = { type: 'replaceInline', blockId: a!, from: 2, to: 8, content: [] };
    expect(mapPosition(base, del, pos(a!, 5), -1)).toEqual(pos(a!, 2));
    expect(mapPosition(base, del, pos(a!, 5), 1)).toEqual(pos(a!, 2));
  });
});

describe('mapPosition through splitBlock', () => {
  const step: Step = {
    type: 'splitBlock',
    blockId: a!,
    offset: 5,
    newId: 'new',
    newType: 'paragraph',
    newAttrs: {},
  };

  it('keeps positions before the split point', () => {
    expect(mapPosition(base, step, pos(a!, 2))).toEqual(pos(a!, 2));
  });

  it('moves positions after the split into the new block', () => {
    expect(mapPosition(base, step, pos(a!, 8))).toEqual(pos('new', 3));
  });

  it('uses bias at the split point itself', () => {
    expect(mapPosition(base, step, pos(a!, 5), 1)).toEqual(pos('new', 0));
    expect(mapPosition(base, step, pos(a!, 5), -1)).toEqual(pos(a!, 5));
  });
});

describe('mapPosition through mergeBlocks', () => {
  const step: Step = { type: 'mergeBlocks', blockId: a! };

  it('rebases positions from the absorbed block', () => {
    expect(mapPosition(base, step, pos(b!, 3))).toEqual(pos(a!, 14));
  });

  it('leaves positions in the surviving block alone', () => {
    expect(mapPosition(base, step, pos(a!, 4))).toEqual(pos(a!, 4));
  });
});

describe('mapping invariants', () => {
  it('always produces a position that resolves in the resulting document', () => {
    fc.assert(
      fc.property(arbDocWithStep, fc.nat({ max: 40 }), ({ doc: before, step }, rawOffset) => {
        const block = before.blocks[0]!;
        const position = pos(block.id, Math.min(rawOffset, blockTextLength(before, block.id)));
        const after = applyStep(before, step);
        expect(isPositionValid(after, mapPosition(before, step, position))).toBe(true);
      }),
      { numRuns: 400 },
    );
  });
});

describe('mapSelectionThrough', () => {
  it('carries both ends across a sequence', () => {
    const steps: Step[] = [
      { type: 'replaceInline', blockId: a!, from: 0, to: 0, content: [text('>> ')] },
      { type: 'mergeBlocks', blockId: a! },
    ];
    const mapped = mapSelectionThrough(base, steps, {
      anchor: pos(a!, 1),
      head: pos(b!, 2),
    });
    expect(mapped.anchor).toEqual(pos(a!, 4));
    expect(mapped.head).toEqual(pos(a!, 16));
  });
});

function blockTextLength(document: typeof base, id: string): number {
  const block = document.blocks.find((x) => x.id === id)!;
  return block.children.reduce((n, node) => n + node.text.length, 0);
}
