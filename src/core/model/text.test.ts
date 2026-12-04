import { describe, expect, it } from 'vitest';
import {
  blockLength,
  blockText,
  linkExtentAt,
  marksAt,
  rangeHasMarkType,
  sliceInline,
} from './text';
import { paragraph, text } from './doc';

const bold = { type: 'bold' } as const;
const italic = { type: 'italic' } as const;
const link = { type: 'link', attrs: { href: 'https://x.test' } } as const;

// "plain" + "BOLD" + "tail"
const mixed = paragraph([text('plain'), text('BOLD', [bold]), text('tail')]);

describe('block text', () => {
  it('concatenates runs', () => {
    expect(blockText(mixed)).toBe('plainBOLDtail');
    expect(blockLength(mixed)).toBe(13);
  });
});

describe('sliceInline', () => {
  it('cuts inside a single run', () => {
    expect(sliceInline(mixed.children, 1, 4)).toEqual([text('lai')]);
  });

  it('cuts across runs and keeps marks', () => {
    expect(sliceInline(mixed.children, 3, 7)).toEqual([text('in'), text('BO', [bold])]);
  });

  it('returns nothing for an empty or inverted range', () => {
    expect(sliceInline(mixed.children, 4, 4)).toEqual([]);
    expect(sliceInline(mixed.children, 6, 2)).toEqual([]);
  });

  it('clamps to the available content', () => {
    expect(sliceInline(mixed.children, 9, 99)).toEqual([text('tail')]);
  });
});

describe('marksAt (left bias)', () => {
  it('inherits from the character to the left', () => {
    expect(marksAt(mixed, 9).map((m) => m.type)).toEqual(['bold']);
  });

  it('at the start of a block inherits from the first run', () => {
    expect(marksAt(paragraph([text('x', [italic])]), 0).map((m) => m.type)).toEqual(['italic']);
  });

  it('does not inherit a link at its right edge', () => {
    const withLink = paragraph([text('site', [link]), text(' after')]);
    expect(marksAt(withLink, 4).map((m) => m.type)).toEqual([]);
  });

  it('does inherit a link in the middle of one', () => {
    const withLink = paragraph([text('site', [link]), text(' after')]);
    expect(marksAt(withLink, 2).map((m) => m.type)).toEqual(['link']);
  });
});

describe('marksAt at a boundary between two different links', () => {
  const left = { type: 'link', attrs: { href: 'https://left.test' } } as const;
  const right = { type: 'link', attrs: { href: 'https://right.test' } } as const;
  // Normalization never merges links with different hrefs, so offset 3 is a
  // genuine right edge of the left link rather than the middle of anything.
  const twoLinks = paragraph([text('abc', [left]), text('def', [right])]);

  it('inherits neither link at the join', () => {
    expect(marksAt(twoLinks, 3).map((m) => m.type)).toEqual([]);
  });

  it('still inherits the left link inside it', () => {
    expect(marksAt(twoLinks, 2)).toEqual([left]);
  });

  it('still inherits the right link inside it', () => {
    expect(marksAt(twoLinks, 5)).toEqual([right]);
  });
});

describe('rangeHasMarkType', () => {
  it('is true only when every character carries the mark', () => {
    expect(rangeHasMarkType(mixed, 5, 9, 'bold')).toBe(true);
    expect(rangeHasMarkType(mixed, 4, 9, 'bold')).toBe(false);
  });

  it('is false for an empty range', () => {
    expect(rangeHasMarkType(mixed, 6, 6, 'bold')).toBe(false);
  });
});

describe('linkExtentAt', () => {
  const withLink = paragraph([text('go '), text('here', [link]), text(' now')]);

  it('finds the bounds of the link under the caret', () => {
    expect(linkExtentAt(withLink, 5)).toEqual({ from: 3, to: 7 });
  });

  it('returns null outside a link', () => {
    expect(linkExtentAt(withLink, 1)).toBeNull();
  });
});
