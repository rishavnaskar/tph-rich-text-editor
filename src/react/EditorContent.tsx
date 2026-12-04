import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { BLOCK_SPECS, applyInputRules, lookupBinding } from '@core/schema';
import {
  clearMarksCommand,
  deleteBackwardCommand,
  deleteForwardCommand,
  deleteSelectionCommand,
  insertParagraphCommand,
  insertPlainTextCommand,
  insertTextCommand,
  redoCommand,
  toggleBlockTypeCommand,
  toggleMarkCommand,
  undoCommand,
} from '@core/commands';
import type { Command } from '@core/commands';
import { setSelection } from '@core/editor';
import { sliceInline, blockText } from '@core/model';
import { isCollapsed, slicesInRange, toRange } from '@core/selection';
import type { Block } from '@core/model';
import { decodeBeforeInput } from '@dom/beforeinput';
import { readDomSelection, writeDomSelection } from '@dom/positionMapping';
import { BlockView } from './BlockView';
import { useEditor } from './EditorProvider';

interface Group {
  readonly wrapper: 'ul' | 'ol' | null;
  readonly blocks: Block[];
}

/** The model stays flat; list wrappers are a rendering concern only. */
function groupBlocks(blocks: readonly Block[]): Group[] {
  const groups: Group[] = [];
  for (const block of blocks) {
    const wrapper = BLOCK_SPECS[block.type].wrapper ?? null;
    const last = groups[groups.length - 1];
    if (last && wrapper !== null && last.wrapper === wrapper) last.blocks.push(block);
    else groups.push({ wrapper, blocks: [block] });
  }
  return groups;
}

export function EditorContent({ placeholder }: { placeholder?: string }) {
  const { state, rootRef, isApple, run, syncSelection, endHistoryGroup, visibleDoc, isPreviewing } =
    useEditor();

  // Bumped after a composition to force the block tree to remount, discarding
  // whatever the browser inserted while we were standing aside.
  const [resyncNonce, setResyncNonce] = useState(0);

  const stateRef = useRef(state);
  stateRef.current = state;

  const composingRef = useRef(false);
  const writingSelectionRef = useRef(false);

  /**
   * Read the browser's selection before acting on any input. The model is the
   * source of truth, but the caret is the one thing the user moves directly,
   * so every edit starts by pulling that back in.
   */
  const withDomSelection = useCallback(
    (command: Command, label: string) => {
      const root = rootRef.current;
      const fromDom = root ? readDomSelection(root) : null;
      return run((current) => command(fromDom ? setSelection(current, fromDom) : current), label);
    },
    [rootRef, run],
  );

  const typeText = useCallback(
    (value: string, label: string) => {
      const root = rootRef.current;
      const fromDom = root ? readDomSelection(root) : null;
      return run((current) => {
        const synced = fromDom ? setSelection(current, fromDom) : current;
        const typed = insertTextCommand(value)(synced);
        if (!typed) return null;
        // Input rules only ever fire off a single keystroke.
        return value.length === 1 ? (applyInputRules(typed) ?? typed) : typed;
      }, label);
    },
    [rootRef, run],
  );

  // Registered shortcuts are handled on keydown; cancelling there also cancels
  // the beforeinput the browser would have produced, so nothing runs twice.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || isPreviewing) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (composingRef.current || event.isComposing) return;

      if (event.key === 'Enter') {
        event.preventDefault();
        withDomSelection(insertParagraphCommand(), 'insert paragraph');
        return;
      }

      const binding = lookupBinding(event, isApple);
      if (!binding) return;
      event.preventDefault();
      withDomSelection(binding.command, binding.label.toLowerCase());
    };

    root.addEventListener('keydown', onKeyDown);
    return () => root.removeEventListener('keydown', onKeyDown);
  }, [rootRef, isApple, isPreviewing, withDomSelection]);

  // Everything the browser still wants to do to the tree is intercepted here
  // and turned into a model intent instead.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || isPreviewing) return;

    const onBeforeInput = (event: InputEvent) => {
      // Composition is the only case the browser is allowed to proceed with.
      if (composingRef.current || event.isComposing) return;

      // Cancel first, decode second. Anything that reaches here and is not a
      // composition must not be applied by the browser, including input types
      // this schema cannot express.
      event.preventDefault();
      const intent = decodeBeforeInput(event);

      switch (intent.type) {
        case 'insertText':
          typeText(intent.text, 'type');
          break;
        case 'insertParagraph':
        case 'insertLineBreak':
          withDomSelection(insertParagraphCommand(), 'insert paragraph');
          break;
        case 'deleteBackward':
          withDomSelection(deleteBackwardCommand(intent.byWord), 'delete backward');
          break;
        case 'deleteForward':
          withDomSelection(deleteForwardCommand(intent.byWord), 'delete forward');
          break;
        case 'deleteSelection':
          withDomSelection(deleteSelectionCommand(), 'delete selection');
          break;
        case 'toggleBold':
          withDomSelection(toggleMarkCommand({ type: 'bold' }), 'bold');
          break;
        case 'toggleItalic':
          withDomSelection(toggleMarkCommand({ type: 'italic' }), 'italic');
          break;
        case 'undo':
          run(undoCommand(), 'undo');
          break;
        case 'redo':
          run(redoCommand(), 'redo');
          break;
        case 'toggleBulletList':
          withDomSelection(toggleBlockTypeCommand('bullet_item'), 'bulleted list');
          break;
        case 'toggleOrderedList':
          withDomSelection(toggleBlockTypeCommand('ordered_item'), 'numbered list');
          break;
        case 'clearMarks':
          withDomSelection(clearMarksCommand(), 'clear formatting');
          break;
        case 'ignore':
        case 'unsupported':
          break;
      }
    };

    root.addEventListener('beforeinput', onBeforeInput);
    return () => root.removeEventListener('beforeinput', onBeforeInput);
  }, [rootRef, isPreviewing, run, typeText, withDomSelection]);

  // Clipboard is served from the model, not from the rendered DOM.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || isPreviewing) return;

    const selectedText = (): string => {
      const current = stateRef.current;
      if (isCollapsed(current.selection)) return '';
      return slicesInRange(current.doc, toRange(current.doc, current.selection))
        .map((slice) =>
          sliceInline(slice.block.children, slice.from, slice.to)
            .map((node) => node.text)
            .join(''),
        )
        .join('\n');
    };

    const onCopy = (event: ClipboardEvent) => {
      const value = selectedText();
      if (!value) return;
      event.preventDefault();
      event.clipboardData?.setData('text/plain', value);
    };

    const onCut = (event: ClipboardEvent) => {
      const value = selectedText();
      if (!value) return;
      event.preventDefault();
      event.clipboardData?.setData('text/plain', value);
      withDomSelection(deleteSelectionCommand(), 'cut');
    };

    const onPaste = (event: ClipboardEvent) => {
      event.preventDefault();
      const value = event.clipboardData?.getData('text/plain') ?? '';
      if (!value) return;
      // Plain text only for this build; see ARCHITECTURE.md on HTML paste.
      // The whole paste is one command, so it is one undo.
      withDomSelection(insertPlainTextCommand(value), 'paste');
    };

    const onDrop = (event: DragEvent) => event.preventDefault();
    const onDragOver = (event: DragEvent) => event.preventDefault();

    root.addEventListener('copy', onCopy);
    root.addEventListener('cut', onCut);
    root.addEventListener('paste', onPaste);
    root.addEventListener('drop', onDrop);
    root.addEventListener('dragover', onDragOver);
    return () => {
      root.removeEventListener('copy', onCopy);
      root.removeEventListener('cut', onCut);
      root.removeEventListener('paste', onPaste);
      root.removeEventListener('drop', onDrop);
      root.removeEventListener('dragover', onDragOver);
    };
  }, [rootRef, isPreviewing, withDomSelection]);

  /**
   * Composition is the one case the browser will not let us intercept, so we
   * step aside for its duration and reconcile once. See ARCHITECTURE.md for
   * what a production implementation would do instead.
   */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || isPreviewing) return;

    const onStart = () => {
      composingRef.current = true;
    };
    const onEnd = (event: CompositionEvent) => {
      composingRef.current = false;
      const composed = event.data;
      // Remount from the model to discard whatever the browser inserted, then
      // apply the composed text as a single transaction.
      setResyncNonce((n) => n + 1);
      if (composed) typeText(composed, 'composition');
    };

    root.addEventListener('compositionstart', onStart);
    root.addEventListener('compositionend', onEnd);
    return () => {
      root.removeEventListener('compositionstart', onStart);
      root.removeEventListener('compositionend', onEnd);
    };
  }, [rootRef, isPreviewing, typeText]);

  // Leaving the editor ends the current undo group, so coming back and typing
  // never folds into whatever was typed before.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.addEventListener('blur', endHistoryGroup);
    return () => root.removeEventListener('blur', endHistoryGroup);
  }, [rootRef, endHistoryGroup]);

  // The browser owns caret movement, so reading it back is the only way the
  // model learns where the user went.
  useEffect(() => {
    const onSelectionChange = () => {
      if (composingRef.current || writingSelectionRef.current || isPreviewing) return;
      const root = rootRef.current;
      if (!root) return;
      const active = root.ownerDocument.activeElement;
      if (active !== root && !root.contains(active)) return;

      const selection = readDomSelection(root);
      if (selection) syncSelection(selection);
    };

    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [rootRef, isPreviewing, syncSelection]);

  // And writing it back after every render is what makes the model authoritative.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || composingRef.current || isPreviewing) return;
    const active = root.ownerDocument.activeElement;
    if (active !== root && !root.contains(active)) return;

    writingSelectionRef.current = true;
    writeDomSelection(root, state.selection);
    queueMicrotask(() => {
      writingSelectionRef.current = false;
    });
  }, [rootRef, state.doc, state.selection, isPreviewing]);

  const onClick = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement).closest('a');
    if (!anchor) return;
    // Inside an editor a link is text first; only a modified click follows it.
    if (event.metaKey || event.ctrlKey) {
      window.open(anchor.getAttribute('href') ?? '', '_blank', 'noopener,noreferrer');
    }
    event.preventDefault();
  }, []);

  const isEmpty = visibleDoc.blocks.length === 1 && blockText(visibleDoc.blocks[0]!).length === 0;

  return (
    <div
      ref={rootRef}
      className="rte-content"
      role="textbox"
      aria-multiline="true"
      aria-label="Rich text editor"
      aria-readonly={isPreviewing}
      contentEditable={!isPreviewing}
      suppressContentEditableWarning
      spellCheck
      data-placeholder={isEmpty ? placeholder : undefined}
      data-empty={isEmpty ? 'true' : undefined}
      onClick={onClick}
    >
      {groupBlocks(visibleDoc.blocks).map((group) => {
        const children = group.blocks.map((block) => (
          <BlockView key={`${block.id}:${resyncNonce}`} block={block} />
        ));
        if (!group.wrapper) return <Fragment key={group.blocks[0]!.id}>{children}</Fragment>;
        const Wrapper = group.wrapper;
        return (
          <Wrapper key={group.blocks[0]!.id} className="rte-list">
            {children}
          </Wrapper>
        );
      })}
    </div>
  );
}
