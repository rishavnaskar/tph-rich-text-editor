import { describe, expect, it } from 'vitest';
import {
  clampPosition,
  clampSelection,
  comparePositions,
  cursor,
  flatten,
  isCollapsed,
  isPositionValid,
  pos,
  sameSelection,
  slicesInRange,
  toRange,
  unflatten,
} from './position';
import { doc, paragraph, text } from '../model';

// "one" (3) | "twelve" (6) | "" (0)
const sample = doc([paragraph([text('one')]), paragraph([text('twelve')]), paragraph()]);
const [a, b, c] = sample.blocks.map((block) => block.id);

describe('comparison and ordering', () => {
  it('orders positions within a block', () => {
    expect(comparePositions(sample, pos(a!, 1), pos(a!, 2))).toBe(-1);
    expect(comparePositions(sample, pos(a!, 2), pos(a!, 2))).toBe(0);
  });

  it('orders positions across blocks by document order', () => {
    expect(comparePositions(sample, pos(c!, 0), pos(a!, 3))).toBe(1);
  });

  it('throws rather than guessing for an unknown block', () => {
    expect(() => comparePositions(sample, pos('gone', 0), pos(a!, 0))).toThrow();
  });

  it('normalizes a backwards selection into document order', () => {
    const backwards = { anchor: pos(b!, 4), head: pos(a!, 1) };
    expect(toRange(sample, backwards)).toEqual({ from: pos(a!, 1), to: pos(b!, 4) });
  });
});

describe('validity and clamping', () => {
  it('accepts an offset at either end of a block', () => {
    expect(isPositionValid(sample, pos(b!, 0))).toBe(true);
    expect(isPositionValid(sample, pos(b!, 6))).toBe(true);
    expect(isPositionValid(sample, pos(b!, 7))).toBe(false);
  });

  it('rejects a position in a block that no longer exists', () => {
    expect(isPositionValid(sample, pos('gone', 0))).toBe(false);
  });

  it('clamps an out-of-range offset into the block', () => {
    expect(clampPosition(sample, pos(b!, 99))).toEqual(pos(b!, 6));
    expect(clampPosition(sample, pos(b!, -4))).toEqual(pos(b!, 0));
  });

  it('falls back to the first block when the block is gone', () => {
    expect(clampPosition(sample, pos('gone', 3))).toEqual(pos(a!, 0));
  });

  it('returns the same selection object when nothing needed clamping', () => {
    const selection = cursor(pos(a!, 2));
    expect(clampSelection(sample, selection)).toBe(selection);
  });
});

describe('collapse and equality', () => {
  it('recognises a collapsed selection', () => {
    expect(isCollapsed(cursor(pos(a!, 1)))).toBe(true);
    expect(isCollapsed({ anchor: pos(a!, 1), head: pos(a!, 2) })).toBe(false);
  });

  it('compares selections by value, and handles nulls', () => {
    expect(sameSelection(cursor(pos(a!, 1)), cursor(pos(a!, 1)))).toBe(true);
    expect(sameSelection(cursor(pos(a!, 1)), cursor(pos(a!, 2)))).toBe(false);
    expect(sameSelection(null, null)).toBe(true);
    expect(sameSelection(null, cursor(pos(a!, 1)))).toBe(false);
  });
});

describe('flat indices', () => {
  it('treats each block boundary as one virtual newline', () => {
    expect(flatten(sample, pos(a!, 0))).toBe(0);
    expect(flatten(sample, pos(b!, 0))).toBe(4);
    expect(flatten(sample, pos(c!, 0))).toBe(11);
  });

  it('round-trips through unflatten', () => {
    for (const position of [pos(a!, 2), pos(b!, 0), pos(b!, 6), pos(c!, 0)]) {
      expect(unflatten(sample, flatten(sample, position))).toEqual(position);
    }
  });

  it('clamps an index past the end to the end of the document', () => {
    expect(unflatten(sample, 999)).toEqual(pos(c!, 0));
  });

  it('throws for a position whose block is unknown', () => {
    expect(() => flatten(sample, pos('gone', 0))).toThrow();
  });
});

describe('slicesInRange', () => {
  it('covers the partial first block, whole middles and partial last', () => {
    const slices = slicesInRange(sample, { from: pos(a!, 1), to: pos(c!, 0) });
    expect(slices.map((s) => [s.block.id, s.from, s.to])).toEqual([
      [a, 1, 3],
      [b, 0, 6],
      [c, 0, 0],
    ]);
  });

  it('returns a single slice for a range inside one block', () => {
    expect(slicesInRange(sample, { from: pos(b!, 2), to: pos(b!, 4) })).toHaveLength(1);
  });
});
