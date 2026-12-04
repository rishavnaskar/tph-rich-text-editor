import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { applyStep, applySteps } from './apply';
import { invertStep, invertSteps } from './invert';
import { doc, heading, paragraph, text } from '../model';
import { arbDoc, arbDocWithStep, arbStepFor } from '../../test/arbitraries';
import type { Step } from './types';

const bold = { type: 'bold' } as const;

describe('step inversion', () => {
  it('restores the document exactly, for any valid step', () => {
    fc.assert(
      fc.property(arbDocWithStep, ({ doc: before, step }) => {
        const after = applyStep(before, step);
        const restored = applyStep(after, invertStep(before, step));
        expect(restored).toEqual(before);
      }),
      { numRuns: 500 },
    );
  });

  it('restores the document after a sequence of steps', () => {
    fc.assert(
      fc.property(arbDoc, fc.gen(), fc.integer({ min: 1, max: 8 }), (before, gen, count) => {
        // Each step has to be generated against the document the previous one produced.
        let state = before;
        const steps: Step[] = [];
        for (let i = 0; i < count; i += 1) {
          const step = gen(arbStepFor, state);
          steps.push(step);
          state = applyStep(state, step);
        }
        expect(applySteps(state, invertSteps(before, steps))).toEqual(before);
      }),
      { numRuns: 300 },
    );
  });

  it('inverts a mark step by restoring the slice, not by toggling back', () => {
    // "ab" is bold, "cd" is not. Bolding [0,4) must not un-bold "ab" on undo.
    const before = doc([paragraph([text('ab', [bold]), text('cd')])]);
    const blockId = before.blocks[0]!.id;
    const step: Step = { type: 'addMark', blockId, from: 0, to: 4, mark: bold };

    const after = applyStep(before, step);
    expect(after.blocks[0]!.children).toEqual([text('abcd', [bold])]);
    expect(applyStep(after, invertStep(before, step))).toEqual(before);
  });

  it('inverts a merge back into a split that restores type and attrs', () => {
    const before = doc([paragraph([text('one')]), heading(2, [text('two')])]);
    const step: Step = { type: 'mergeBlocks', blockId: before.blocks[0]!.id };
    const after = applyStep(before, step);

    expect(after.blocks).toHaveLength(1);
    expect(applyStep(after, invertStep(before, step))).toEqual(before);
  });
});
