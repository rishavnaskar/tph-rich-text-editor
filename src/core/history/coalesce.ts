import { isSingleGrapheme } from '../model';
import { samePosition } from '../selection/position';
import type { Transaction } from '../steps';
import type { HistoryEntry } from './history';

/** Typing pauses longer than this start a new undo entry. */
export const COALESCE_WINDOW_MS = 500;

const COALESCING_ORIGINS = new Set(['input', 'delete']);

const isBreakChar = (value: string | undefined): boolean =>
  value !== undefined && /[\s.,;:!?()[\]{}'"]/u.test(value);

/**
 * Undo should remove a word, not a keystroke, and should never jump the caret
 * somewhere the user did not leave it. A transaction joins the previous entry
 * only when all of these hold:
 *
 *   1. both are plain typing, or both are plain deleting
 *   2. they are less than COALESCE_WINDOW_MS apart
 *   3. the caret has not moved in between (this edit starts where the last ended)
 *   4. neither crosses a word boundary
 *
 * Structural edits, mark changes, paste and input rules never coalesce - each
 * is one atomic entry, because a user who undoes them expects one undo.
 */
export function canCoalesce(previous: HistoryEntry, transaction: Transaction): boolean {
  if (transaction.historyBreak) return false;
  if (previous.origin !== transaction.origin) return false;
  if (!COALESCING_ORIGINS.has(transaction.origin)) return false;
  if (transaction.time - previous.time > COALESCE_WINDOW_MS) return false;
  if (!samePosition(previous.selectionAfter.anchor, transaction.selectionBefore.anchor)) {
    return false;
  }
  if (!samePosition(previous.selectionAfter.head, transaction.selectionBefore.head)) return false;

  const incoming = transaction.changedText;
  if (incoming === undefined) return false;
  if (!isSingleGrapheme(incoming)) return false;

  // A word boundary opens a new group, so "one two" undoes as " two" then "one".
  return !(isBreakChar(incoming) && !isBreakChar(previous.boundaryText));
}
