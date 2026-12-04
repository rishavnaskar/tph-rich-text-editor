import { describe, expect, it } from 'vitest';
import {
  chainCommands,
  collapseToStartCommand,
  deleteSelectionCommand,
  insertLinkCommand,
  insertPlainTextCommand,
  insertTextCommand,
  isBlockTypeActive,
  linkRangeAt,
  removeLinkCommand,
  selectAllCommand,
  setBlockTypeCommand,
  setLinkCommand,
  toggleBlockTypeCommand,
  toggleMarkCommand,
  undoCommand,
} from './commands';
import { createEditorState } from './editor';
import { blockText, doc, heading, paragraph, text } from './model';
import { cursor, isCollapsed, pos } from './selection';
import type { EditorState } from './editor';

const link = { type: 'link', attrs: { href: 'https://x.test' } } as const;

const make = (...blocks: Parameters<typeof doc>[0]) => createEditorState(doc(blocks));
const at = (state: EditorState, offset: number): EditorState => ({
  ...state,
  selection: cursor(pos(state.doc.blocks[0]!.id, offset)),
});
const over = (state: EditorState, from: number, to: number): EditorState => ({
  ...state,
  selection: { anchor: pos(state.doc.blocks[0]!.id, from), head: pos(state.doc.blocks[0]!.id, to) },
});

describe('chainCommands', () => {
  it('keeps whatever each command produced', () => {
    const state = make(paragraph([text('ab')]));
    const next = chainCommands(insertTextCommand('c'), insertTextCommand('d'))(at(state, 2))!;
    expect(blockText(next.doc.blocks[0]!)).toBe('abcd');
  });

  it('returns null when nothing in the chain applied', () => {
    const state = make(paragraph([text('ab')]));
    expect(chainCommands(deleteSelectionCommand())(at(state, 1))).toBeNull();
  });

  it('skips commands that do not apply without abandoning the rest', () => {
    const state = make(paragraph([text('ab')]));
    const next = chainCommands(deleteSelectionCommand(), insertTextCommand('!'))(at(state, 2))!;
    expect(blockText(next.doc.blocks[0]!)).toBe('ab!');
  });
});

describe('selection commands', () => {
  it('selects the whole document', () => {
    const state = make(paragraph([text('one')]), paragraph([text('two')]));
    const next = selectAllCommand()(state)!;
    expect(next.selection.anchor).toEqual(pos(state.doc.blocks[0]!.id, 0));
    expect(next.selection.head).toEqual(pos(state.doc.blocks[1]!.id, 3));
  });

  it('collapses to the start of the range', () => {
    const state = make(paragraph([text('hello')]));
    const next = collapseToStartCommand()(over(state, 4, 1))!;
    expect(isCollapsed(next.selection)).toBe(true);
    expect(next.selection.anchor.offset).toBe(1);
  });
});

describe('block type commands', () => {
  it('toggles a heading back to a paragraph at the same level', () => {
    const state = make(heading(2, [text('Title')]));
    expect(toggleBlockTypeCommand('heading', { level: 2 })(at(state, 0))!.doc.blocks[0]!.type).toBe(
      'paragraph',
    );
  });

  it('switches level rather than toggling off at a different level', () => {
    const state = make(heading(2, [text('Title')]));
    const next = toggleBlockTypeCommand('heading', { level: 3 })(at(state, 0))!;
    expect(next.doc.blocks[0]!.attrs.level).toBe(3);
  });

  it('reports the active block type, level included', () => {
    const state = at(make(heading(1, [text('T')])), 0);
    expect(isBlockTypeActive(state, 'heading', { level: 1 })).toBe(true);
    expect(isBlockTypeActive(state, 'heading', { level: 2 })).toBe(false);
    expect(isBlockTypeActive(state, 'paragraph')).toBe(false);
  });

  it('applies to a paragraph without attrs', () => {
    const state = make(paragraph([text('x')]));
    expect(setBlockTypeCommand('blockquote')(at(state, 0))!.doc.blocks[0]!.type).toBe('blockquote');
  });
});

describe('link commands', () => {
  it('expands a collapsed caret inside a link to the whole link', () => {
    const state = at(make(paragraph([text('go '), text('here', [link])])), 5);
    expect(linkRangeAt(state)).toEqual({
      anchor: pos(state.doc.blocks[0]!.id, 3),
      head: pos(state.doc.blocks[0]!.id, 7),
    });
  });

  it('reports no target for a collapsed caret outside a link', () => {
    const state = at(make(paragraph([text('plain')])), 2);
    expect(linkRangeAt(state)).toBeNull();
    expect(setLinkCommand('https://y.test')(state)).toBeNull();
  });

  it('edits the whole link from a caret inside it', () => {
    const state = at(make(paragraph([text('go '), text('here', [link])])), 5);
    const next = setLinkCommand('https://y.test')(state)!;
    expect(next.doc.blocks[0]!.children[1]!.marks).toEqual([
      { type: 'link', attrs: { href: 'https://y.test' } },
    ]);
  });

  it('refuses an unsafe scheme instead of applying it', () => {
    const state = over(make(paragraph([text('here')])), 0, 4);
    expect(setLinkCommand('javascript:alert(1)')(state)).toBeNull();
  });

  it('promotes a bare host to https', () => {
    const state = over(make(paragraph([text('here')])), 0, 4);
    const next = setLinkCommand('example.test')(state)!;
    expect(next.doc.blocks[0]!.children[0]!.marks).toEqual([
      { type: 'link', attrs: { href: 'https://example.test' } },
    ]);
  });

  it('inserts text and links it in one go from a collapsed caret', () => {
    const state = at(make(paragraph([text('see ')])), 4);
    const next = insertLinkCommand('docs', 'example.test/docs')(state)!;
    expect(next.doc.blocks[0]!.children).toEqual([
      text('see '),
      text('docs', [{ type: 'link', attrs: { href: 'https://example.test/docs' } }]),
    ]);
  });

  it('refuses to insert a link with no text', () => {
    const state = at(make(paragraph([text('x')])), 1);
    expect(insertLinkCommand('', 'example.test')(state)).toBeNull();
  });

  it('removes a link from a caret inside it', () => {
    const state = at(make(paragraph([text('here', [link])])), 2);
    expect(removeLinkCommand()(state)!.doc.blocks[0]!.children).toEqual([text('here')]);
  });
});

describe('one user action is one undo', () => {
  // DECISIONS.md lists paste and link changes among the atomic history
  // entries. Composing several commands would silently make each part its
  // own entry, so these assert the undo depth, not just the result.
  it('pastes multiple lines as a single transaction', () => {
    const state = at(make(paragraph([text('start')])), 5);
    const next = insertPlainTextCommand('one\ntwo\nthree')(state)!;

    expect(next.doc.blocks.map((b) => blockText(b))).toEqual(['startone', 'two', 'three']);
    expect(next.history.done).toHaveLength(1);
  });

  it('reverses a whole multi-line paste in one undo', () => {
    const state = at(make(paragraph([text('start')])), 5);
    const pasted = insertPlainTextCommand('one\ntwo\nthree')(state)!;
    const undone = undoCommand()(pasted)!;

    expect(undone.doc).toEqual(state.doc);
    expect(undone.doc.blocks).toHaveLength(1);
  });

  it('replaces the selection when pasting over a range', () => {
    const state = over(make(paragraph([text('abcdef')])), 1, 5);
    const next = insertPlainTextCommand('X')(state)!;
    expect(blockText(next.doc.blocks[0]!)).toBe('aXf');
    expect(next.history.done).toHaveLength(1);
  });

  it('normalizes CRLF and lone CR to block splits', () => {
    const state = at(make(paragraph()), 0);
    const next = insertPlainTextCommand('a\r\nb\rc')(state)!;
    expect(next.doc.blocks.map((b) => blockText(b))).toEqual(['a', 'b', 'c']);
  });

  it('pastes trailing and leading blank lines as empty blocks', () => {
    const state = at(make(paragraph()), 0);
    const next = insertPlainTextCommand('a\n\nb')(state)!;
    expect(next.doc.blocks.map((b) => blockText(b))).toEqual(['a', '', 'b']);
  });

  it('adopts the formatting at the paste point', () => {
    const bold = { type: 'bold' } as const;
    const state = at(make(paragraph([text('bold', [bold])])), 4);
    const next = insertPlainTextCommand('more')(state)!;
    expect(next.doc.blocks[0]!.children).toEqual([text('boldmore', [bold])]);
  });

  it('inserts a link and its text as a single transaction', () => {
    const state = at(make(paragraph([text('see ')])), 4);
    const next = insertLinkCommand('docs', 'example.test')(state)!;

    expect(next.history.done).toHaveLength(1);
    expect(undoCommand()(next)!.doc).toEqual(state.doc);
  });
});

describe('mark commands with no effect', () => {
  it('queues rather than changing the document at a collapsed caret', () => {
    const state = at(make(paragraph([text('ab')])), 1);
    const next = toggleMarkCommand({ type: 'bold' })(state)!;
    expect(next.doc).toBe(state.doc);
    expect(next.storedMarks).toEqual([{ type: 'bold' }]);
  });

  it('reports nothing to insert for an empty string', () => {
    const state = at(make(paragraph([text('ab')])), 1);
    expect(insertTextCommand('')(state)).toBeNull();
  });
});
