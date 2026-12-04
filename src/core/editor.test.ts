import { describe, expect, it } from 'vitest';
import { activeMarks, createEditorState, setSelection } from './editor';
import { insertTextCommand, toggleMarkCommand } from './commands';
import { blockText, doc, paragraph, text } from './model';
import { cursor, pos } from './selection';
import type { EditorState } from './editor';

const bold = { type: 'bold' } as const;
const italic = { type: 'italic' } as const;
const link = { type: 'link', attrs: { href: 'https://x.test' } } as const;

function make(...blocks: Parameters<typeof doc>[0]): EditorState {
  return createEditorState(doc(blocks));
}

const at = (state: EditorState, offset: number, blockIndex = 0): EditorState => ({
  ...state,
  selection: cursor(pos(state.doc.blocks[blockIndex]!.id, offset)),
});

const range = (state: EditorState, from: number, to: number): EditorState => ({
  ...state,
  selection: { anchor: pos(state.doc.blocks[0]!.id, from), head: pos(state.doc.blocks[0]!.id, to) },
});

describe('activeMarks', () => {
  const mixed = make(paragraph([text('ab', [bold]), text('cd')]));

  it('reports the marks left of a collapsed caret', () => {
    expect(activeMarks(at(mixed, 2)).map((m) => m.type)).toEqual(['bold']);
    expect(activeMarks(at(mixed, 3)).map((m) => m.type)).toEqual([]);
  });

  it('reports only marks shared by the whole range', () => {
    expect(activeMarks(range(mixed, 0, 2)).map((m) => m.type)).toEqual(['bold']);
    expect(activeMarks(range(mixed, 0, 4)).map((m) => m.type)).toEqual([]);
  });

  it('intersects across blocks', () => {
    const two = make(paragraph([text('ab', [bold, italic])]), paragraph([text('cd', [bold])]));
    const selection = {
      anchor: pos(two.doc.blocks[0]!.id, 0),
      head: pos(two.doc.blocks[1]!.id, 2),
    };
    expect(activeMarks({ ...two, selection }).map((m) => m.type)).toEqual(['bold']);
  });

  it('prefers queued marks over the document', () => {
    const queued = toggleMarkCommand(bold)(at(mixed, 3))!;
    expect(activeMarks(queued).map((m) => m.type)).toEqual(['bold']);
  });
});

describe('stored marks', () => {
  it('applies to the next character typed', () => {
    const state = make(paragraph([text('ab')]));
    const queued = toggleMarkCommand(bold)(at(state, 2))!;
    const typed = insertTextCommand('c')(queued)!;
    expect(typed.doc.blocks[0]!.children).toEqual([text('ab'), text('c', [bold])]);
  });

  it('is consumed, not sticky', () => {
    const state = make(paragraph([text('ab')]));
    const typed = insertTextCommand('d')(
      insertTextCommand('c')(toggleMarkCommand(bold)(at(state, 2))!)!,
    )!;
    expect(typed.storedMarks).toBeNull();
    expect(blockText(typed.doc.blocks[0]!)).toBe('abcd');
    expect(typed.doc.blocks[0]!.children).toEqual([text('ab'), text('cd', [bold])]);
  });

  it('is discarded when the caret moves', () => {
    const state = make(paragraph([text('ab')]));
    const queued = toggleMarkCommand(bold)(at(state, 2))!;
    const moved = setSelection(queued, cursor(pos(state.doc.blocks[0]!.id, 0)));
    expect(moved.storedMarks).toBeNull();
  });

  it('can turn an inherited mark off before typing', () => {
    const state = make(paragraph([text('ab', [bold])]));
    const queued = toggleMarkCommand(bold)(at(state, 2))!;
    const typed = insertTextCommand('c')(queued)!;
    expect(typed.doc.blocks[0]!.children).toEqual([text('ab', [bold]), text('c')]);
  });
});

describe('typing at a link boundary', () => {
  it('does not extend the link past its right edge', () => {
    const state = make(paragraph([text('site', [link])]));
    const typed = insertTextCommand('!')(at(state, 4))!;
    expect(typed.doc.blocks[0]!.children).toEqual([text('site', [link]), text('!')]);
  });

  it('does extend the link when typing inside it', () => {
    const state = make(paragraph([text('site', [link])]));
    const typed = insertTextCommand('!')(at(state, 2))!;
    expect(typed.doc.blocks[0]!.children).toEqual([text('si!te', [link])]);
  });
});
