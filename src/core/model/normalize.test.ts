import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { normalizeBlock, normalizeDoc, normalizeInline } from './normalize';
import { blockText } from './text';
import { block, doc, paragraph, text } from './doc';
import { arbDoc } from '../../test/arbitraries';
import type { TextNode } from './types';

const bold = { type: 'bold' } as const;
const italic = { type: 'italic' } as const;
const linkA = { type: 'link', attrs: { href: 'https://a.test' } } as const;
const linkB = { type: 'link', attrs: { href: 'https://b.test' } } as const;

describe('normalizeInline', () => {
  it('merges adjacent runs carrying the same mark set', () => {
    const input: TextNode[] = [text('Hel', [bold]), text('lo', [bold])];
    expect(normalizeInline(input)).toEqual([text('Hello', [bold])]);
  });

  it('treats mark order as irrelevant when merging', () => {
    const input: TextNode[] = [text('a', [bold, italic]), text('b', [italic, bold])];
    expect(normalizeInline(input)).toEqual([text('ab', [bold, italic])]);
  });

  it('never merges links pointing at different hrefs', () => {
    const input: TextNode[] = [text('a', [linkA]), text('b', [linkB])];
    expect(normalizeInline(input)).toHaveLength(2);
  });

  it('drops empty runs', () => {
    expect(normalizeInline([text(''), text('x'), text('')])).toEqual([text('x')]);
  });

  it('sorts marks into schema order', () => {
    const [run] = normalizeInline([text('x', [linkA, italic, bold])]);
    expect(run!.marks.map((m) => m.type)).toEqual(['bold', 'italic', 'link']);
  });

  it('returns the same reference when already canonical', () => {
    const input: readonly TextNode[] = [text('a', [bold]), text('b', [italic])];
    expect(normalizeInline(input)).toBe(input);
  });
});

describe('normalizeBlock', () => {
  it('strips a heading level from non-heading blocks', () => {
    const stray = { ...block('paragraph', [text('x')]), attrs: { level: 2 as const } };
    expect(normalizeBlock(stray).attrs).toEqual({});
  });

  it('keeps block identity when nothing changes', () => {
    const b = block('paragraph', [text('x')]);
    expect(normalizeBlock(b)).toBe(b);
  });
});

describe('normalizeDoc', () => {
  it('guarantees at least one block so the caret always has a home', () => {
    const empty = normalizeDoc({ type: 'doc', blocks: [] });
    expect(empty.blocks).toHaveLength(1);
    expect(empty.blocks[0]!.type).toBe('paragraph');
  });

  it('preserves unchanged blocks by reference for memoization', () => {
    const keep = paragraph([text('keep')]);
    const messy = paragraph([text('a', [bold]), text('b', [bold])]);
    const next = normalizeDoc({ type: 'doc', blocks: [keep, messy] });
    expect(next.blocks[0]).toBe(keep);
    expect(next.blocks[1]).not.toBe(messy);
  });

  it('is idempotent', () => {
    fc.assert(
      fc.property(arbDoc, (d) => {
        const once = normalizeDoc(d);
        expect(normalizeDoc(once)).toBe(once);
      }),
    );
  });

  it('never changes the visible text', () => {
    fc.assert(
      fc.property(arbDoc, (d) => {
        const before = d.blocks.map(blockText).join(' ');
        const after = normalizeDoc(d).blocks.map(blockText).join(' ');
        expect(after).toBe(before);
      }),
    );
  });
});

describe('doc builder', () => {
  it('normalizes on construction', () => {
    const d = doc([paragraph([text('a', [bold]), text('b', [bold])])]);
    expect(d.blocks[0]!.children).toHaveLength(1);
  });
});
