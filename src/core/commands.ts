import {
  blockText,
  hasMark,
  isSingleGrapheme,
  linkExtentAt,
  requireBlock,
  withMark,
  withoutMark,
} from './model';
import type { BlockAttrs, BlockType, Doc, Mark, MarkType } from './model';
import {
  deleteBackward,
  deleteForward,
  deleteRange,
  deleteSelection,
  insertText,
  setBlockType,
  setLink,
  splitBlock,
  toggleMark,
} from './steps';
import { applySteps } from './steps';
import type { Change, Step, Transaction, TransactionOrigin } from './steps';
import { cursor, isCollapsed, pos, slicesInRange, toRange } from './selection';
import type { Position, Selection } from './selection';
import {
  activeMarks,
  applyTransaction,
  marksForInsertion,
  redoState,
  setStoredMarks,
  undoState,
  withHistoryBreak,
} from './editor';
import type { EditorState } from './editor';
import { sanitizeHref } from './url';

const MARK_TYPES: readonly MarkType[] = ['bold', 'italic', 'code', 'link'];

/** Returns the next state, or null when the command does not apply. */
export type Command = (state: EditorState) => EditorState | null;

interface CommitOptions {
  readonly origin: TransactionOrigin;
  readonly historyBreak?: boolean;
  readonly changedText?: string;
  readonly storedMarks?: readonly Mark[] | null;
}

function commit(state: EditorState, change: Change, options: CommitOptions): EditorState {
  const transaction: Transaction = {
    steps: change.steps,
    selectionBefore: state.selection,
    selectionAfter: change.selection,
    origin: options.origin,
    time: Date.now(),
    ...(options.historyBreak === undefined ? {} : { historyBreak: options.historyBreak }),
    ...(options.changedText === undefined ? {} : { changedText: options.changedText }),
  };
  const next = applyTransaction(state, transaction);
  return options.storedMarks === undefined ? next : setStoredMarks(next, options.storedMarks);
}

export function insertTextCommand(value: string): Command {
  return (state) => {
    if (value.length === 0) return null;
    const marks = marksForInsertion(state);
    const change = insertText(state.doc, state.selection, value, marks);
    return commit(state, change, {
      origin: 'input',
      // One user-perceived character can join the current undo group; a
      // longer run cannot. Counted in graphemes, so an emoji still counts as
      // one rather than as the two code units it occupies.
      ...(isSingleGrapheme(value) ? { changedText: value } : {}),
    });
  };
}

export function insertParagraphCommand(): Command {
  return (state) =>
    commit(state, splitBlock(state.doc, state.selection), {
      origin: 'command',
      historyBreak: true,
    });
}

/** The text a change is about to remove, when it is a single contiguous run. */
function removedText(state: EditorState, change: Change): string | undefined {
  const [step, ...rest] = change.steps;
  if (!step || rest.length > 0) return undefined;
  if (step.type !== 'replaceInline' || step.content.length > 0) return undefined;
  const value = blockText(requireBlock(state.doc, step.blockId));
  return value.slice(step.from, step.to);
}

export function deleteBackwardCommand(byWord = false): Command {
  return (state) => {
    const change = isCollapsed(state.selection)
      ? deleteBackward(state.doc, state.selection, byWord)
      : deleteSelection(state.doc, state.selection);
    if (change.steps.length === 0) return null;

    const removed = removedText(state, change);
    return commit(state, change, {
      origin: 'delete',
      ...(removed !== undefined && isSingleGrapheme(removed) && !byWord
        ? { changedText: removed }
        : { historyBreak: true }),
    });
  };
}

/** Runs commands in order, keeping whatever each one produced. */
export function chainCommands(...commands: readonly Command[]): Command {
  return (state) => {
    let current = state;
    let changed = false;
    for (const command of commands) {
      const next = command(current);
      if (next) {
        current = next;
        changed = true;
      }
    }
    return changed ? current : null;
  };
}

export function deleteRangeCommand(from: Position, to: Position): Command {
  return (state) => {
    const change = deleteRange(state.doc, { from, to });
    if (change.steps.length === 0) return null;
    return commit(state, change, { origin: 'delete', historyBreak: true });
  };
}

export function deleteSelectionCommand(): Command {
  return (state) => {
    if (isCollapsed(state.selection)) return null;
    const change = deleteSelection(state.doc, state.selection);
    if (change.steps.length === 0) return null;
    return commit(state, change, { origin: 'delete', historyBreak: true });
  };
}

export function deleteForwardCommand(byWord = false): Command {
  return (state) => {
    const change = isCollapsed(state.selection)
      ? deleteForward(state.doc, state.selection, byWord)
      : deleteSelection(state.doc, state.selection);
    if (change.steps.length === 0) return null;
    return commit(state, change, { origin: 'delete', historyBreak: true });
  };
}

/**
 * With a range, toggles the mark across it. With a collapsed caret there is
 * nothing to mark, so the intent is queued instead and consumed by the next
 * character typed.
 */
export function toggleMarkCommand(mark: Mark): Command {
  return (state) => {
    if (isCollapsed(state.selection)) {
      const current = activeMarks(state);
      const next = hasMark(current, mark.type)
        ? withoutMark(current, mark.type)
        : withMark(current, mark);
      return setStoredMarks(withHistoryBreak(state), next);
    }
    return commit(state, toggleMark(state.doc, state.selection, mark), {
      origin: 'command',
      historyBreak: true,
      storedMarks: null,
    });
  };
}

/** Strips every mark from the selection; the caret case clears queued marks. */
export function clearMarksCommand(): Command {
  return (state) => {
    if (isCollapsed(state.selection)) {
      if (activeMarks(state).length === 0) return null;
      return setStoredMarks(withHistoryBreak(state), []);
    }

    const range = toRange(state.doc, state.selection);
    const steps: Step[] = [];
    for (const slice of slicesInRange(state.doc, range)) {
      if (slice.to <= slice.from) continue;
      for (const markType of MARK_TYPES) {
        steps.push({
          type: 'removeMark',
          blockId: slice.block.id,
          from: slice.from,
          to: slice.to,
          markType,
        });
      }
    }
    if (steps.length === 0) return null;
    return commit(
      state,
      { steps, selection: state.selection },
      {
        origin: 'command',
        historyBreak: true,
      },
    );
  };
}

export function setBlockTypeCommand(blockType: BlockType, attrs: BlockAttrs = {}): Command {
  return (state) =>
    commit(state, setBlockType(state.doc, state.selection, blockType, attrs), {
      origin: 'command',
      historyBreak: true,
    });
}

export function toggleBlockTypeCommand(blockType: BlockType, attrs: BlockAttrs = {}): Command {
  return (state) => {
    const range = toRange(state.doc, state.selection);
    const block = requireBlock(state.doc, range.from.blockId);
    const sameLevel = blockType !== 'heading' || block.attrs.level === attrs.level;
    const target: BlockType = block.type === blockType && sameLevel ? 'paragraph' : blockType;
    return setBlockTypeCommand(target, target === 'heading' ? attrs : {})(state);
  };
}

/**
 * A caret inside a link edits that whole link, which is what makes the
 * popover feel like it is editing "the link" rather than a text range.
 */
export function linkRangeAt(state: EditorState): Selection | null {
  if (!isCollapsed(state.selection)) return state.selection;
  const at = state.selection.anchor;
  const block = requireBlock(state.doc, at.blockId);
  const extent = linkExtentAt(block, at.offset);
  if (!extent) return null;
  return { anchor: pos(block.id, extent.from), head: pos(block.id, extent.to) };
}

export function setLinkCommand(href: string | null): Command {
  return (state) => {
    const target = linkRangeAt(state);
    if (!target || isCollapsed(target)) return null;

    const safe = href === null ? null : sanitizeHref(href);
    if (href !== null && safe === null) return null;

    return commit({ ...state, selection: target }, setLink(state.doc, target, safe), {
      origin: 'command',
      historyBreak: true,
    });
  };
}

/** Used when the caret is collapsed outside a link: insert the text, then link it. */
/**
 * Composes changes into one step list against an advancing document, so a
 * multi-part edit stays a single transaction. Committing each part separately
 * would make one user action take several undos to reverse.
 */
function compose(document: Doc, selection: Selection, parts: readonly ChangeFactory[]): Change {
  const steps: Step[] = [];
  let workingDoc = document;
  let workingSelection = selection;

  for (const part of parts) {
    const change = part(workingDoc, workingSelection);
    if (change.steps.length > 0) {
      steps.push(...change.steps);
      workingDoc = applySteps(workingDoc, change.steps);
    }
    workingSelection = change.selection;
  }

  return { steps, selection: workingSelection };
}

type ChangeFactory = (document: Doc, selection: Selection) => Change;

/** Plain-text paste: newlines become block splits, and the lot is one undo. */
export function insertPlainTextCommand(value: string): Command {
  return (state) => {
    const lines = value.replace(/\r\n?/g, '\n').split('\n');
    if (lines.length === 0) return null;

    // Marks are taken once, from where the paste starts, so every pasted line
    // adopts the same formatting rather than drifting block to block.
    const marks = marksForInsertion(state);
    const parts: ChangeFactory[] = [(document, selection) => deleteSelection(document, selection)];

    lines.forEach((line, index) => {
      if (index > 0) parts.push((document, selection) => splitBlock(document, selection));
      if (line.length > 0) {
        parts.push((document, selection) => insertText(document, selection, line, marks));
      }
    });

    const change = compose(state.doc, state.selection, parts);
    if (change.steps.length === 0) return null;
    return commit(state, change, { origin: 'paste', historyBreak: true });
  };
}

export function insertLinkCommand(value: string, href: string): Command {
  return (state) => {
    const safe = sanitizeHref(href);
    if (safe === null || value.length === 0) return null;

    const start = toRange(state.doc, state.selection).from;
    const target: Selection = {
      anchor: start,
      head: pos(start.blockId, start.offset + value.length),
    };

    const change = compose(state.doc, state.selection, [
      (document, selection) => insertText(document, selection, value, []),
      (document) => setLink(document, target, safe),
    ]);

    return commit(
      state,
      { steps: change.steps, selection: target },
      {
        origin: 'command',
        historyBreak: true,
      },
    );
  };
}

export function removeLinkCommand(): Command {
  return setLinkCommand(null);
}

export function undoCommand(): Command {
  return (state) => undoState(state);
}

export function redoCommand(): Command {
  return (state) => redoState(state);
}

export function selectAllCommand(): Command {
  return (state) => {
    const first = state.doc.blocks[0]!;
    const last = state.doc.blocks[state.doc.blocks.length - 1]!;
    const selection: Selection = {
      anchor: pos(first.id, 0),
      head: pos(last.id, blockText(last).length),
    };
    return { ...state, selection, storedMarks: null };
  };
}

export function collapseToStartCommand(): Command {
  return (state) => ({ ...state, selection: cursor(toRange(state.doc, state.selection).from) });
}

export function isBlockTypeActive(
  state: EditorState,
  blockType: BlockType,
  attrs: BlockAttrs = {},
): boolean {
  const range = toRange(state.doc, state.selection);
  const block = requireBlock(state.doc, range.from.blockId);
  if (block.type !== blockType) return false;
  return blockType !== 'heading' || block.attrs.level === attrs.level;
}

export function markTypeActive(state: EditorState, type: MarkType): boolean {
  return activeMarks(state).some((mark) => mark.type === type);
}
