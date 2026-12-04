import { applySteps, invertSteps } from '../steps';
import type { Step, Transaction, TransactionOrigin } from '../steps';
import type { Doc } from '../model';
import type { Selection } from '../selection/position';
import { canCoalesce } from './coalesce';

export interface HistoryEntry {
  /** Steps that undo this entry, in the order they must be applied. */
  readonly steps: readonly Step[];
  readonly selectionBefore: Selection;
  readonly selectionAfter: Selection;
  readonly origin: TransactionOrigin;
  readonly time: number;
  /** Last character this group inserted or removed; drives word-boundary breaks. */
  readonly boundaryText: string | undefined;
}

export interface History {
  readonly done: readonly HistoryEntry[];
  readonly undone: readonly HistoryEntry[];
  /** Set by blur, toolbar use, or an explicit break; forces the next entry to stand alone. */
  readonly pendingBreak: boolean;
  readonly depth: number;
}

export const DEFAULT_HISTORY_DEPTH = 200;

export function createHistory(depth = DEFAULT_HISTORY_DEPTH): History {
  return { done: [], undone: [], pendingBreak: true, depth };
}

export function breakHistory(history: History): History {
  return history.pendingBreak ? history : { ...history, pendingBreak: true };
}

/**
 * Records a transaction. Coalescing merges the new inverse in front of the
 * previous one, so undoing the group applies the newest inverse first.
 */
export function recordTransaction(
  history: History,
  documentBefore: Doc,
  transaction: Transaction,
): History {
  if (transaction.steps.length === 0) return history;

  const inverse = invertSteps(documentBefore, transaction.steps);
  const previous = history.done[history.done.length - 1];

  if (previous && !history.pendingBreak && canCoalesce(previous, transaction)) {
    const merged: HistoryEntry = {
      steps: [...inverse, ...previous.steps],
      selectionBefore: previous.selectionBefore,
      selectionAfter: transaction.selectionAfter,
      origin: previous.origin,
      time: transaction.time,
      boundaryText: transaction.changedText ?? previous.boundaryText,
    };
    return {
      ...history,
      done: [...history.done.slice(0, -1), merged],
      undone: [],
      pendingBreak: false,
    };
  }

  const entry: HistoryEntry = {
    steps: inverse,
    selectionBefore: transaction.selectionBefore,
    selectionAfter: transaction.selectionAfter,
    origin: transaction.origin,
    time: transaction.time,
    boundaryText: transaction.changedText,
  };

  const done = [...history.done, entry];
  return {
    ...history,
    done: done.length > history.depth ? done.slice(done.length - history.depth) : done,
    undone: [],
    pendingBreak: Boolean(transaction.historyBreak),
  };
}

export interface HistoryResult {
  readonly doc: Doc;
  readonly selection: Selection;
  readonly history: History;
}

export function undo(document: Doc, history: History): HistoryResult | null {
  const entry = history.done[history.done.length - 1];
  if (!entry) return null;

  const forward = invertSteps(document, entry.steps);
  return {
    doc: applySteps(document, entry.steps),
    selection: entry.selectionBefore,
    history: {
      ...history,
      done: history.done.slice(0, -1),
      undone: [...history.undone, { ...entry, steps: forward }],
      pendingBreak: true,
    },
  };
}

export function redo(document: Doc, history: History): HistoryResult | null {
  const entry = history.undone[history.undone.length - 1];
  if (!entry) return null;

  const inverse = invertSteps(document, entry.steps);
  return {
    doc: applySteps(document, entry.steps),
    selection: entry.selectionAfter,
    history: {
      ...history,
      undone: history.undone.slice(0, -1),
      done: [...history.done, { ...entry, steps: inverse }],
      pendingBreak: true,
    },
  };
}

export function canUndo(history: History): boolean {
  return history.done.length > 0;
}

export function canRedo(history: History): boolean {
  return history.undone.length > 0;
}
