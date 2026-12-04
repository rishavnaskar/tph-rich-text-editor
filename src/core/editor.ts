import {
  blockLength,
  emptyDoc,
  hasExactMark,
  marksAt,
  normalizeDoc,
  normalizeTouched,
  requireBlock,
  sliceInline,
} from './model';
import type { Doc, Mark, MarkType } from './model';
import { applySteps, touchedBlockIds } from './steps';
import type { Transaction, TransactionOrigin } from './steps';
import {
  clampSelection,
  cursor,
  isCollapsed,
  pos,
  sameSelection,
  slicesInRange,
  toRange,
} from './selection';
import type { Selection } from './selection';
import {
  breakHistory,
  canRedo,
  canUndo,
  createHistory,
  recordTransaction,
  redo,
  undo,
} from './history';
import type { History } from './history';

export interface EditorState {
  readonly doc: Doc;
  readonly selection: Selection;
  /**
   * Marks queued for the next inserted character. Only meaningful while the
   * selection is collapsed - pressing Bold with no range has nothing to mark,
   * so the intent is held here until a character arrives.
   */
  readonly storedMarks: readonly Mark[] | null;
  readonly history: History;
}

export function createEditorState(document: Doc = emptyDoc()): EditorState {
  const normalized = normalizeDoc(document);
  const first = normalized.blocks[0]!;
  return {
    doc: normalized,
    selection: cursor(pos(first.id, 0)),
    storedMarks: null,
    history: createHistory(),
  };
}

export interface DispatchOptions {
  readonly origin?: TransactionOrigin;
  readonly historyBreak?: boolean;
  readonly changedText?: string;
  /** Marks to leave queued after the transaction; defaults to clearing them. */
  readonly storedMarks?: readonly Mark[] | null;
}

export function applyTransaction(state: EditorState, transaction: Transaction): EditorState {
  if (transaction.steps.length === 0) {
    if (sameSelection(state.selection, transaction.selectionAfter)) return state;
    return { ...state, selection: clampSelection(state.doc, transaction.selectionAfter) };
  }

  // Only the blocks the steps named can have gone non-canonical, so the
  // sweep is scoped to those rather than to the whole document.
  const applied = applySteps(state.doc, transaction.steps);
  const doc = normalizeTouched(applied, touchedBlockIds(transaction.steps));
  const history =
    transaction.origin === 'history'
      ? state.history
      : recordTransaction(state.history, state.doc, transaction);

  return {
    doc,
    selection: clampSelection(doc, transaction.selectionAfter),
    storedMarks: null,
    history,
  };
}

export function setSelection(state: EditorState, selection: Selection): EditorState {
  const next = clampSelection(state.doc, selection);
  if (sameSelection(state.selection, next)) return state;
  // Moving the caret abandons any queued marks, and closes the typing group.
  return {
    ...state,
    selection: next,
    storedMarks: null,
    history: breakHistory(state.history),
  };
}

export function setStoredMarks(state: EditorState, marks: readonly Mark[] | null): EditorState {
  return { ...state, storedMarks: marks };
}

export function withHistoryBreak(state: EditorState): EditorState {
  return { ...state, history: breakHistory(state.history) };
}

export function undoState(state: EditorState): EditorState | null {
  const result = undo(state.doc, state.history);
  if (!result) return null;
  return {
    doc: result.doc,
    selection: clampSelection(result.doc, result.selection),
    storedMarks: null,
    history: result.history,
  };
}

export function redoState(state: EditorState): EditorState | null {
  const result = redo(state.doc, state.history);
  if (!result) return null;
  return {
    doc: result.doc,
    selection: clampSelection(result.doc, result.selection),
    storedMarks: null,
    history: result.history,
  };
}

export const canUndoState = (state: EditorState): boolean => canUndo(state.history);
export const canRedoState = (state: EditorState): boolean => canRedo(state.history);

/**
 * The marks a toolbar should light up, and the marks the next character will
 * carry. Collapsed: queued marks if any, otherwise the marks to the left of
 * the caret. Ranged: only marks every character in the range shares.
 */
export function activeMarks(state: EditorState): readonly Mark[] {
  const { doc, selection, storedMarks } = state;

  if (isCollapsed(selection)) {
    if (storedMarks) return storedMarks;
    const block = requireBlock(doc, selection.anchor.blockId);
    return marksAt(block, selection.anchor.offset);
  }

  const slices = slicesInRange(doc, toRange(doc, selection)).filter((s) => s.to > s.from);
  const first = slices[0];
  if (!first) return [];

  let shared = collectShared(first);
  for (const slice of slices.slice(1)) {
    const next = collectShared(slice);
    shared = shared.filter((mark) => hasExactMark(next, mark));
    if (shared.length === 0) break;
  }
  return shared;
}

function collectShared(slice: { block: Doc['blocks'][number]; from: number; to: number }): Mark[] {
  const runs = sliceInline(slice.block.children, slice.from, slice.to);
  const first = runs[0];
  if (!first) return [];
  let shared = [...first.marks];
  for (const run of runs.slice(1)) {
    shared = shared.filter((mark) => hasExactMark(run.marks, mark));
    if (shared.length === 0) break;
  }
  return shared;
}

export function isMarkActive(state: EditorState, type: MarkType): boolean {
  return activeMarks(state).some((mark) => mark.type === type);
}

/** Marks the next typed character should carry at the current caret. */
export function marksForInsertion(state: EditorState): readonly Mark[] {
  if (state.storedMarks) return state.storedMarks;
  if (!isCollapsed(state.selection)) {
    const range = toRange(state.doc, state.selection);
    const block = requireBlock(state.doc, range.from.blockId);
    return marksAt(block, range.from.offset);
  }
  const block = requireBlock(state.doc, state.selection.anchor.blockId);
  return marksAt(block, state.selection.anchor.offset);
}

export function currentBlockLength(state: EditorState): number {
  return blockLength(requireBlock(state.doc, state.selection.head.blockId));
}
