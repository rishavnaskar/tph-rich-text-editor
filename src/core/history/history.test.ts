import { describe, expect, it, vi, afterEach } from 'vitest';
import { blockText, doc, paragraph, text } from '../model';
import { createEditorState } from '../editor';
import {
  deleteBackwardCommand,
  insertParagraphCommand,
  insertTextCommand,
  redoCommand,
  toggleMarkCommand,
  undoCommand,
} from '../commands';
import { cursor, pos } from '../selection';
import { COALESCE_WINDOW_MS } from './coalesce';
import type { EditorState } from '../editor';

const bold = { type: 'bold' } as const;

afterEach(() => {
  vi.useRealTimers();
});

function stateWith(value: string): EditorState {
  const base = createEditorState(doc([paragraph([text(value)])]));
  return { ...base, selection: cursor(pos(base.doc.blocks[0]!.id, value.length)) };
}

function type(state: EditorState, value: string): EditorState {
  let next = state;
  for (const char of value) {
    next = insertTextCommand(char)(next) ?? next;
  }
  return next;
}

const firstText = (state: EditorState) => blockText(state.doc.blocks[0]!);
const undoAll = (state: EditorState): EditorState => {
  let next = state;
  for (;;) {
    const stepped = undoCommand()(next);
    if (!stepped) return next;
    next = stepped;
  }
};

describe('coalescing', () => {
  it('folds a fast run of characters into one undo entry', () => {
    vi.useFakeTimers();
    const typed = type(stateWith(''), 'hello');
    expect(firstText(typed)).toBe('hello');
    expect(typed.history.done).toHaveLength(1);
    expect(firstText(undoCommand()(typed)!)).toBe('');
  });

  it('starts a new entry when typing pauses', () => {
    vi.useFakeTimers();
    let state = type(stateWith(''), 'ab');
    vi.advanceTimersByTime(COALESCE_WINDOW_MS + 1);
    state = type(state, 'cd');
    expect(state.history.done).toHaveLength(2);
    expect(firstText(undoCommand()(state)!)).toBe('ab');
  });

  it('breaks at a word boundary so undo removes a word at a time', () => {
    vi.useFakeTimers();
    const state = type(stateWith(''), 'one two');
    expect(state.history.done).toHaveLength(2);
    expect(firstText(undoCommand()(state)!)).toBe('one');
  });

  it('does not fold a deletion into a preceding insertion', () => {
    vi.useFakeTimers();
    const typed = type(stateWith(''), 'ab');
    const deleted = deleteBackwardCommand()(typed)!;
    expect(deleted.history.done).toHaveLength(2);
  });

  it('folds consecutive backspaces together', () => {
    vi.useFakeTimers();
    let state = stateWith('abcd');
    state = deleteBackwardCommand()(state)!;
    state = deleteBackwardCommand()(state)!;
    expect(state.history.done).toHaveLength(1);
    expect(firstText(state)).toBe('ab');
    expect(firstText(undoCommand()(state)!)).toBe('abcd');
  });

  it('keeps a mark toggle as its own atomic entry', () => {
    vi.useFakeTimers();
    const base = createEditorState(doc([paragraph([text('abc')])]));
    const id = base.doc.blocks[0]!.id;
    const selected = { ...base, selection: { anchor: pos(id, 0), head: pos(id, 3) } };
    const bolded = toggleMarkCommand(bold)(selected)!;
    const typed = type(bolded, 'x');
    expect(typed.history.done).toHaveLength(2);
  });

  it('does not coalesce across a caret jump', () => {
    vi.useFakeTimers();
    const first = type(stateWith(''), 'ab');
    const moved = { ...first, selection: cursor(pos(first.doc.blocks[0]!.id, 0)) };
    const second = type(moved, 'c');
    expect(second.history.done).toHaveLength(2);
  });
});

describe('coalescing counts graphemes, not code units', () => {
  // An emoji is two UTF-16 units. Keying coalescing off String#length made it
  // break the undo group, and asymmetrically: the character before was
  // stranded while the character after folded onto the emoji.
  const emoji = String.fromCodePoint(0x1f600);

  it('keeps typing through an emoji as one undo group', () => {
    vi.useFakeTimers();
    const state = type(stateWith(''), `a${emoji}b`);
    expect(firstText(state)).toBe(`a${emoji}b`);
    expect(state.history.done).toHaveLength(1);
    expect(firstText(undoCommand()(state)!)).toBe('');
  });

  it('folds backspaces through an emoji into one entry', () => {
    vi.useFakeTimers();
    let state = stateWith(`ab${emoji}`);
    state = deleteBackwardCommand()(state)!;
    state = deleteBackwardCommand()(state)!;
    state = deleteBackwardCommand()(state)!;
    expect(firstText(state)).toBe('');
    expect(state.history.done).toHaveLength(1);
  });

  it('still breaks the group at a word boundary that follows an emoji', () => {
    vi.useFakeTimers();
    const state = type(stateWith(''), `${emoji} x`);
    expect(state.history.done).toHaveLength(2);
  });
});

describe('undo and redo', () => {
  it('restores the selection that was in place before the change', () => {
    const base = createEditorState(doc([paragraph([text('abc')])]));
    const id = base.doc.blocks[0]!.id;
    const before = { ...base, selection: cursor(pos(id, 1)) };
    const typed = insertTextCommand('X')(before)!;

    expect(typed.selection).toEqual(cursor(pos(id, 2)));
    expect(undoCommand()(typed)!.selection).toEqual(before.selection);
  });

  it('restores the selection after the change on redo', () => {
    const base = stateWith('abc');
    const typed = insertTextCommand('X')(base)!;
    const undone = undoCommand()(typed)!;
    const redone = redoCommand()(undone)!;
    expect(redone.selection).toEqual(typed.selection);
    expect(firstText(redone)).toBe('abcX');
  });

  it('drops the redo stack once new work happens', () => {
    const typed = insertTextCommand('X')(stateWith('abc'))!;
    const undone = undoCommand()(typed)!;
    const diverged = insertTextCommand('Y')(undone)!;
    expect(redoCommand()(diverged)).toBeNull();
  });

  it('undoes a structural split in one step', () => {
    const base = stateWith('abc');
    const split = insertParagraphCommand()(base)!;
    expect(split.doc.blocks).toHaveLength(2);
    expect(undoCommand()(split)!.doc).toEqual(base.doc);
  });

  it('returns to the exact starting document after undoing everything', () => {
    vi.useFakeTimers();
    const start = createEditorState(doc([paragraph([text('start')])]));
    let state = { ...start, selection: cursor(pos(start.doc.blocks[0]!.id, 5)) };

    state = type(state, ' one two');
    state = insertParagraphCommand()(state)!;
    state = type(state, 'three');
    state = deleteBackwardCommand()(state)!;

    expect(undoAll(state).doc).toEqual(start.doc);
  });

  it('reports nothing to undo on a fresh state', () => {
    expect(undoCommand()(createEditorState())).toBeNull();
  });
});
