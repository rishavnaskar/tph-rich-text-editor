import type { BlockAttrs, BlockId, BlockType, Mark, MarkType, TextNode } from '../model';
import type { Selection } from '../selection/position';

/**
 * Replaces the inline content of [from, to) inside one block. Insertion is
 * from === to, deletion is empty content. Every text edit reduces to this,
 * which is why there is exactly one inline step rather than five.
 */
export interface ReplaceInlineStep {
  readonly type: 'replaceInline';
  readonly blockId: BlockId;
  readonly from: number;
  readonly to: number;
  readonly content: readonly TextNode[];
}

export interface SplitBlockStep {
  readonly type: 'splitBlock';
  readonly blockId: BlockId;
  readonly offset: number;
  readonly newId: BlockId;
  readonly newType: BlockType;
  readonly newAttrs: BlockAttrs;
}

/** Appends the following block onto `blockId` and removes it. */
export interface MergeBlocksStep {
  readonly type: 'mergeBlocks';
  readonly blockId: BlockId;
}

export interface SetBlockTypeStep {
  readonly type: 'setBlockType';
  readonly blockId: BlockId;
  readonly blockType: BlockType;
  readonly attrs: BlockAttrs;
}

export interface AddMarkStep {
  readonly type: 'addMark';
  readonly blockId: BlockId;
  readonly from: number;
  readonly to: number;
  readonly mark: Mark;
}

export interface RemoveMarkStep {
  readonly type: 'removeMark';
  readonly blockId: BlockId;
  readonly from: number;
  readonly to: number;
  readonly markType: MarkType;
}

export type Step =
  | ReplaceInlineStep
  | SplitBlockStep
  | MergeBlocksStep
  | SetBlockTypeStep
  | AddMarkStep
  | RemoveMarkStep;

export type TransactionOrigin =
  'input' | 'delete' | 'paste' | 'command' | 'inputRule' | 'history' | 'remote';

export interface Transaction {
  readonly steps: readonly Step[];
  readonly selectionBefore: Selection;
  readonly selectionAfter: Selection;
  readonly origin: TransactionOrigin;
  readonly time: number;
  /** Set by commands that must never be folded into a neighbouring history entry. */
  readonly historyBreak?: boolean;
  /**
   * The characters this transaction inserted or removed. Used only by history
   * coalescing, to decide where one undo group ends and the next begins.
   */
  readonly changedText?: string;
}
