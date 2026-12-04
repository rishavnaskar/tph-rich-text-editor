import { describe, expect, it } from 'vitest';
import { applySteps } from './apply';
import {
  deleteBackward,
  deleteForward,
  deleteRange,
  insertText,
  isMarkActiveInRange,
  setBlockType,
  setLink,
  splitBlock,
  toggleMark,
} from './transform';
import { blockText, doc, heading, paragraph, text } from '../model';
import { cursor, pos, toRange } from '../selection/position';
import type { Doc } from '../model';
import type { Selection } from '../selection/position';
import type { Step } from './types';

const bold = { type: 'bold' } as const;
const italic = { type: 'italic' } as const;
const link = { type: 'link', attrs: { href: 'https://x.test' } } as const;

const ids = (d: Doc) => d.blocks.map((b) => b.id);
const run = (d: Doc, change: { steps: readonly Step[] }) => applySteps(d, change.steps);
const sel = (a: string, ao: number, b = a, bo = ao): Selection => ({
  anchor: pos(a, ao),
  head: pos(b, bo),
});

describe('insertText', () => {
  const base = doc([paragraph([text('hello')])]);
  const [id] = ids(base);

  it('inserts at a collapsed caret with the given marks', () => {
    const change = insertText(base, cursor(pos(id!, 5)), '!', [bold]);
    const next = run(base, change);
    expect(next.blocks[0]!.children).toEqual([text('hello'), text('!', [bold])]);
    expect(change.selection.head.offset).toBe(6);
  });

  it('replaces a selected range', () => {
    const change = insertText(base, sel(id!, 1, id, 4), 'i', []);
    expect(blockText(run(base, change).blocks[0]!)).toBe('hio');
  });
});

describe('deleteRange across blocks', () => {
  const base = doc([
    paragraph([text('one')]),
    paragraph([text('two')]),
    paragraph([text('three')]),
  ]);
  const [a, , c] = ids(base);

  it('empties every touched block and merges them into the first', () => {
    const change = deleteRange(base, { from: pos(a!, 1), to: pos(c!, 2) });
    const next = run(base, change);
    expect(next.blocks).toHaveLength(1);
    expect(blockText(next.blocks[0]!)).toBe('oree');
    expect(change.selection.anchor).toEqual(pos(a!, 1));
  });

  it('keeps the surviving block id so the caret stays valid', () => {
    const next = run(base, deleteRange(base, { from: pos(a!, 1), to: pos(c!, 2) }));
    expect(next.blocks[0]!.id).toBe(a);
  });
});

describe('splitBlock', () => {
  it('keeps the block type when splitting mid-text', () => {
    const base = doc([heading(2, [text('Title')])]);
    const next = run(base, splitBlock(base, cursor(pos(ids(base)[0]!, 2))));
    expect(next.blocks.map((b) => b.type)).toEqual(['heading', 'heading']);
  });

  it('starts a paragraph when splitting at the end of a heading', () => {
    const base = doc([heading(2, [text('Title')])]);
    const next = run(base, splitBlock(base, cursor(pos(ids(base)[0]!, 5))));
    expect(next.blocks.map((b) => b.type)).toEqual(['heading', 'paragraph']);
  });

  it('continues the list when splitting a list item', () => {
    const base = doc([{ ...paragraph([text('item')]), type: 'bullet_item' as const }]);
    const next = run(base, splitBlock(base, cursor(pos(ids(base)[0]!, 4))));
    expect(next.blocks.map((b) => b.type)).toEqual(['bullet_item', 'bullet_item']);
  });

  it('leaves the list when pressing enter on an empty item', () => {
    const base = doc([{ ...paragraph(), type: 'bullet_item' as const }]);
    const next = run(base, splitBlock(base, cursor(pos(ids(base)[0]!, 0))));
    expect(next.blocks).toHaveLength(1);
    expect(next.blocks[0]!.type).toBe('paragraph');
  });

  it('carries marks into the new block', () => {
    const base = doc([paragraph([text('ab', [bold])])]);
    const next = run(base, splitBlock(base, cursor(pos(ids(base)[0]!, 1))));
    expect(next.blocks[1]!.children).toEqual([text('b', [bold])]);
  });
});

describe('deleteBackward', () => {
  it('deletes one grapheme, not one code unit', () => {
    const base = doc([paragraph([text('a👍')])]);
    const id = ids(base)[0]!;
    const next = run(base, deleteBackward(base, cursor(pos(id, 3))));
    expect(blockText(next.blocks[0]!)).toBe('a');
  });

  it('deletes a word when asked', () => {
    const base = doc([paragraph([text('one two')])]);
    const id = ids(base)[0]!;
    expect(blockText(run(base, deleteBackward(base, cursor(pos(id, 7)), true)).blocks[0]!)).toBe(
      'one ',
    );
  });

  it('strips the block style before reaching for the previous block', () => {
    const base = doc([paragraph([text('a')]), heading(1, [text('b')])]);
    const second = ids(base)[1]!;
    const next = run(base, deleteBackward(base, cursor(pos(second, 0))));
    expect(next.blocks).toHaveLength(2);
    expect(next.blocks[1]!.type).toBe('paragraph');
  });

  it('merges into the previous block once the style is gone', () => {
    const base = doc([paragraph([text('a')]), paragraph([text('b')])]);
    const [first, second] = ids(base);
    const change = deleteBackward(base, cursor(pos(second!, 0)));
    const next = run(base, change);
    expect(next.blocks).toHaveLength(1);
    expect(blockText(next.blocks[0]!)).toBe('ab');
    expect(change.selection.anchor).toEqual(pos(first!, 1));
  });

  it('does nothing at the very start of the document', () => {
    const base = doc([paragraph([text('a')])]);
    expect(deleteBackward(base, cursor(pos(ids(base)[0]!, 0))).steps).toEqual([]);
  });
});

describe('deleteForward', () => {
  it('pulls the next block up at the end of a block', () => {
    const base = doc([paragraph([text('a')]), paragraph([text('b')])]);
    const next = run(base, deleteForward(base, cursor(pos(ids(base)[0]!, 1))));
    expect(blockText(next.blocks[0]!)).toBe('ab');
  });
});

describe('toggleMark boundaries', () => {
  // "ab" bold, "cd" plain
  const base = doc([paragraph([text('ab', [bold]), text('cd')])]);
  const id = ids(base)[0]!;

  it('adds the mark when the range is only partially marked', () => {
    const change = toggleMark(base, sel(id, 0, id, 4), bold);
    expect(run(base, change).blocks[0]!.children).toEqual([text('abcd', [bold])]);
  });

  it('removes the mark when the whole range already carries it', () => {
    const allBold = run(base, toggleMark(base, sel(id, 0, id, 4), bold));
    const change = toggleMark(allBold, sel(id, 0, id, 4), bold);
    expect(run(allBold, change).blocks[0]!.children).toEqual([text('abcd')]);
  });

  it('removes the mark from a fully marked subrange', () => {
    const next = run(base, toggleMark(base, sel(id, 0, id, 2), bold));
    expect(next.blocks[0]!.children).toEqual([text('abcd')]);
  });

  // Toggle is deliberately not an involution on a partially marked range:
  // it adds first, then removes. Exact reversal is undo's job, not toggle's.
  it('collapses to unmarked after toggling twice on a partially marked range', () => {
    const once = run(base, toggleMark(base, sel(id, 0, id, 4), bold));
    const twice = run(once, toggleMark(once, sel(id, 0, id, 4), bold));
    expect(twice.blocks[0]!.children).toEqual([text('abcd')]);
  });

  it('reports active only when every character carries the mark', () => {
    expect(isMarkActiveInRange(base, toRange(base, sel(id, 0, id, 2)), 'bold')).toBe(true);
    expect(isMarkActiveInRange(base, toRange(base, sel(id, 0, id, 4)), 'bold')).toBe(false);
  });

  it('applies across block boundaries', () => {
    const two = doc([paragraph([text('ab')]), paragraph([text('cd')])]);
    const [x, y] = ids(two);
    const next = run(two, toggleMark(two, sel(x!, 1, y, 1), italic));
    expect(next.blocks[0]!.children).toEqual([text('a'), text('b', [italic])]);
    expect(next.blocks[1]!.children).toEqual([text('c', [italic]), text('d')]);
  });

  it('leaves other marks untouched', () => {
    const both = doc([paragraph([text('ab', [bold, italic])])]);
    const bid = ids(both)[0]!;
    const next = run(both, toggleMark(both, sel(bid, 0, bid, 2), bold));
    expect(next.blocks[0]!.children).toEqual([text('ab', [italic])]);
  });
});

describe('setLink', () => {
  it('replaces a link that already covers part of the range', () => {
    const base = doc([paragraph([text('go ', []), text('here', [link])])]);
    const id = ids(base)[0]!;
    const next = run(base, setLink(base, sel(id, 0, id, 7), 'https://y.test'));
    expect(next.blocks[0]!.children).toEqual([
      text('go here', [{ type: 'link', attrs: { href: 'https://y.test' } }]),
    ]);
  });

  it('removes the link when passed null', () => {
    const base = doc([paragraph([text('here', [link])])]);
    const id = ids(base)[0]!;
    expect(run(base, setLink(base, sel(id, 0, id, 4), null)).blocks[0]!.children).toEqual([
      text('here'),
    ]);
  });
});

describe('setBlockType', () => {
  it('applies to every block the selection touches', () => {
    const base = doc([paragraph([text('a')]), paragraph([text('b')])]);
    const [x, y] = ids(base);
    const next = run(base, setBlockType(base, sel(x!, 0, y, 1), 'heading', { level: 3 }));
    expect(next.blocks.map((b) => b.type)).toEqual(['heading', 'heading']);
    expect(next.blocks[0]!.attrs).toEqual({ level: 3 });
  });
});
