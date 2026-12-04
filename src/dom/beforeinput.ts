/**
 * Decoding beforeinput rather than keydown is what makes the editor a
 * projection: the browser announces its intent, we translate it into a model
 * intent, and then preventDefault so the browser never touches the DOM itself.
 *
 * There is deliberately no "let the browser handle it" case. An input type we
 * cannot express becomes `unsupported`, which is still cancelled - Cmd-U emits
 * formatUnderline, and a browser left to apply that would edit the tree behind
 * the model's back.
 */
export type EditorIntent =
  | { readonly type: 'insertText'; readonly text: string }
  | { readonly type: 'insertParagraph' }
  | { readonly type: 'insertLineBreak' }
  | { readonly type: 'deleteBackward'; readonly byWord: boolean }
  | { readonly type: 'deleteForward'; readonly byWord: boolean }
  | { readonly type: 'deleteSelection' }
  | { readonly type: 'toggleBold' }
  | { readonly type: 'toggleItalic' }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' }
  | { readonly type: 'toggleBulletList' }
  | { readonly type: 'toggleOrderedList' }
  | { readonly type: 'clearMarks' }
  /** Recognised, but there is nothing to do - still cancelled. */
  | { readonly type: 'ignore' }
  /**
   * Something the schema cannot represent. Still cancelled: letting the
   * browser apply its own default would mutate a tree it does not own, which
   * is the one thing this design does not allow.
   */
  | { readonly type: 'unsupported' };

export interface BeforeInputLike {
  readonly inputType: string;
  readonly data: string | null;
  readonly dataTransfer: { getData(format: string): string } | null;
}

export function decodeBeforeInput(event: BeforeInputLike): EditorIntent {
  switch (event.inputType) {
    case 'insertText':
    case 'insertCompositionText':
      return event.data === null ? { type: 'ignore' } : { type: 'insertText', text: event.data };

    case 'insertReplacementText':
      return event.data === null ? { type: 'ignore' } : { type: 'insertText', text: event.data };

    case 'insertParagraph':
      return { type: 'insertParagraph' };

    case 'insertLineBreak':
      return { type: 'insertLineBreak' };

    case 'insertFromPaste':
    case 'insertFromDrop':
    case 'insertFromPasteAsQuotation': {
      const text = event.dataTransfer?.getData('text/plain') ?? '';
      return text.length === 0 ? { type: 'ignore' } : { type: 'insertText', text };
    }

    case 'deleteContentBackward':
      return { type: 'deleteBackward', byWord: false };
    case 'deleteWordBackward':
      return { type: 'deleteBackward', byWord: true };
    case 'deleteContentForward':
      return { type: 'deleteForward', byWord: false };
    case 'deleteWordForward':
      return { type: 'deleteForward', byWord: true };
    case 'deleteSoftLineBackward':
    case 'deleteHardLineBackward':
      return { type: 'deleteBackward', byWord: true };
    case 'deleteSoftLineForward':
    case 'deleteHardLineForward':
      return { type: 'deleteForward', byWord: true };
    case 'deleteByCut':
    case 'deleteByDrag':
    case 'deleteContent':
      return { type: 'deleteSelection' };

    case 'formatBold':
      return { type: 'toggleBold' };
    case 'formatItalic':
      return { type: 'toggleItalic' };
    case 'formatRemove':
      return { type: 'clearMarks' };
    case 'insertUnorderedList':
      return { type: 'toggleBulletList' };
    case 'insertOrderedList':
      return { type: 'toggleOrderedList' };

    // Routed into our own stack so the browser's history can never desync the model.
    case 'historyUndo':
      return { type: 'undo' };
    case 'historyRedo':
      return { type: 'redo' };

    // Everything else - formatUnderline, insertHorizontalRule, insertTranspose,
    // formatIndent and the rest - has no representation in this schema. It is
    // refused rather than delegated.
    default:
      return { type: 'unsupported' };
  }
}

/** Paste is plain text only for this build; see ARCHITECTURE.md for the rest. */
export function readPastedText(dataTransfer: DataTransfer | null): string {
  if (!dataTransfer) return '';
  return dataTransfer.getData('text/plain');
}
