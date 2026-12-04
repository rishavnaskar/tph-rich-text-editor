import { describe, expect, it } from 'vitest';
import { applyInputRules } from './inputRules';
import { createEditorState } from '../editor';
import { insertTextCommand, undoCommand } from '../commands';
import { blockText, doc, paragraph, text } from '../model';
import { cursor, pos } from '../selection';
import type { EditorState } from '../editor';

const bold = { type: 'bold' } as const;
const italic = { type: 'italic' } as const;

function typeInto(value: string, start = ''): EditorState {
  const base = createEditorState(doc([paragraph(start ? [text(start)] : [])]));
  let state = { ...base, selection: cursor(pos(base.doc.blocks[0]!.id, start.length)) };
  for (const char of value) {
    state = insertTextCommand(char)(state) ?? state;
    state = applyInputRules(state) ?? state;
  }
  return state;
}

const only = (state: EditorState) => state.doc.blocks[0]!;

describe('block input rules', () => {
  it.each([
    ['# ', 'heading', 1],
    ['## ', 'heading', 2],
    ['### ', 'heading', 3],
  ])('turns %s into a level %s heading', (input, type, level) => {
    const block = only(typeInto(input));
    expect(block.type).toBe(type);
    expect(block.attrs.level).toBe(level);
  });

  it.each([
    ['- ', 'bullet_item'],
    ['* ', 'bullet_item'],
    ['1. ', 'ordered_item'],
    ['> ', 'blockquote'],
  ])('turns %s into %s', (input, type) => {
    expect(only(typeInto(input)).type).toBe(type);
  });

  it('consumes the marker text', () => {
    const state = typeInto('# Title');
    expect(blockText(only(state))).toBe('Title');
  });

  it('only fires at the start of a block', () => {
    const state = typeInto('# ', 'text ');
    expect(only(state).type).toBe('paragraph');
    expect(blockText(only(state))).toBe('text # ');
  });
});

describe('wrapping input rules', () => {
  it('turns **text** into bold', () => {
    const state = typeInto('**loud**');
    expect(only(state).children).toEqual([text('loud', [bold])]);
  });

  it('turns _text_ into italic', () => {
    const state = typeInto('_soft_');
    expect(only(state).children).toEqual([text('soft', [italic])]);
  });

  it('turns `text` into code', () => {
    const state = typeInto('`x`');
    expect(only(state).children).toEqual([text('x', [{ type: 'code' }])]);
  });

  it('leaves the caret unmarked so typing does not continue the mark', () => {
    const state = typeInto('**loud**');
    const after = insertTextCommand('!')(state)!;
    expect(only(after).children).toEqual([text('loud', [bold]), text('!')]);
  });

  it('keeps surrounding text intact', () => {
    const state = typeInto('say **loud** ');
    expect(blockText(only(state))).toBe('say loud ');
    expect(only(state).children[1]).toEqual(text('loud', [bold]));
  });

  it('preserves marks already inside the wrapped text', () => {
    const base = createEditorState(doc([paragraph([text('**'), text('mix', [italic])])]));
    const id = base.doc.blocks[0]!.id;
    let state = { ...base, selection: cursor(pos(id, 5)) };
    state = insertTextCommand('*')(state)!;
    state = insertTextCommand('*')(state)!;
    state = applyInputRules(state) ?? state;
    expect(only(state).children).toEqual([text('mix', [bold, italic])]);
  });

  it('does not fire on an empty pair', () => {
    expect(blockText(only(typeInto('****')))).toBe('****');
  });
});

describe('input rules and history', () => {
  it('undo takes the shortcut back to the literal text in one step', () => {
    const state = typeInto('# ');
    const undone = undoCommand()(state)!;
    expect(undone.doc.blocks[0]!.type).toBe('paragraph');
    expect(blockText(undone.doc.blocks[0]!)).toBe('# ');
  });

  it('undo unwraps bold back to markers in one step', () => {
    const state = typeInto('**x**');
    expect(blockText(undoCommand()(state)!.doc.blocks[0]!)).toBe('**x**');
  });
});
