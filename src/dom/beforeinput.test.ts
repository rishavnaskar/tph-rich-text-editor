import { describe, expect, it } from 'vitest';
import { decodeBeforeInput } from './beforeinput';
import type { BeforeInputLike } from './beforeinput';

const event = (
  inputType: string,
  data: string | null = null,
  clipboard?: string,
): BeforeInputLike => ({
  inputType,
  data,
  dataTransfer: clipboard === undefined ? null : { getData: () => clipboard },
});

describe('decodeBeforeInput', () => {
  it('turns typing into an insertText intent', () => {
    expect(decodeBeforeInput(event('insertText', 'a'))).toEqual({ type: 'insertText', text: 'a' });
  });

  it('reads pasted plain text off the data transfer', () => {
    expect(decodeBeforeInput(event('insertFromPaste', null, 'hello'))).toEqual({
      type: 'insertText',
      text: 'hello',
    });
  });

  it.each([
    ['deleteContentBackward', 'deleteBackward', false],
    ['deleteWordBackward', 'deleteBackward', true],
    ['deleteContentForward', 'deleteForward', false],
    ['deleteWordForward', 'deleteForward', true],
    ['deleteSoftLineBackward', 'deleteBackward', true],
  ])('maps %s to %s', (inputType, type, byWord) => {
    expect(decodeBeforeInput(event(inputType))).toEqual({ type, byWord });
  });

  it('maps a cut to a plain selection delete', () => {
    expect(decodeBeforeInput(event('deleteByCut'))).toEqual({ type: 'deleteSelection' });
  });

  it.each([
    ['formatBold', 'toggleBold'],
    ['formatItalic', 'toggleItalic'],
  ])('maps %s to %s', (inputType, type) => {
    expect(decodeBeforeInput(event(inputType))).toEqual({ type });
  });

  it('claims the browser history so it cannot desync the model', () => {
    expect(decodeBeforeInput(event('historyUndo'))).toEqual({ type: 'undo' });
    expect(decodeBeforeInput(event('historyRedo'))).toEqual({ type: 'redo' });
  });

  it.each([
    ['insertUnorderedList', 'toggleBulletList'],
    ['insertOrderedList', 'toggleOrderedList'],
    ['formatRemove', 'clearMarks'],
  ])('maps %s to %s', (inputType, type) => {
    expect(decodeBeforeInput(event(inputType))).toEqual({ type });
  });

  // The browser must never be left to apply a default on a tree it does not
  // own. Cmd-U emits formatUnderline, so this is reachable by a real user.
  it.each([
    ['formatUnderline'],
    ['formatStrikeThrough'],
    ['formatSubscript'],
    ['formatSuperscript'],
    ['formatIndent'],
    ['formatOutdent'],
    ['formatJustifyCenter'],
    ['formatSetBlockTextDirection'],
    ['insertHorizontalRule'],
    ['insertTranspose'],
    ['insertFromYank'],
    ['insertLink'],
    ['deleteEntireSoftLine'],
    ['formatFontColor'],
  ])('refuses %s rather than delegating it to the browser', (inputType) => {
    expect(decodeBeforeInput(event(inputType))).toEqual({ type: 'unsupported' });
  });

  it('has no intent that means "let the browser do it"', () => {
    const intents = [
      'insertText',
      'insertParagraph',
      'deleteContentBackward',
      'formatBold',
      'historyUndo',
      'formatFontColor',
    ].map((inputType) => decodeBeforeInput(event(inputType, 'x')).type);
    expect(intents).not.toContain('unhandled');
  });

  it('ignores an insert with no data instead of inserting nothing', () => {
    expect(decodeBeforeInput(event('insertText', null))).toEqual({ type: 'ignore' });
    expect(decodeBeforeInput(event('insertFromPaste', null, ''))).toEqual({ type: 'ignore' });
  });
});
