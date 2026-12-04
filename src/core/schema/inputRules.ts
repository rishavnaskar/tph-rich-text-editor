import { blockText, marksAt, requireBlock, sliceInline, withMark } from '../model';
import type { BlockAttrs, BlockType, Mark } from '../model';
import { cursor, isCollapsed, pos } from '../selection';
import type { Step, Transaction } from '../steps';
import { applyTransaction, setStoredMarks } from '../editor';
import type { EditorState } from '../editor';

export interface InputRule {
  readonly name: string;
  /** Tested against the block text from its start up to the caret. */
  readonly pattern: RegExp;
  readonly build: (context: RuleContext) => RuleResult | null;
}

export interface RuleContext {
  readonly state: EditorState;
  readonly blockId: string;
  readonly blockType: BlockType;
  readonly text: string;
  readonly caret: number;
  readonly match: RegExpExecArray;
}

export interface RuleResult {
  readonly steps: readonly Step[];
  readonly caret: number;
  readonly storedMarks?: readonly Mark[] | null;
}

function blockRule(
  name: string,
  pattern: RegExp,
  blockType: BlockType,
  attrs: BlockAttrs = {},
): InputRule {
  return {
    name,
    pattern,
    build: ({ blockId, blockType: current, match }) => {
      if (current === blockType && blockType !== 'heading') return null;
      return {
        steps: [
          { type: 'replaceInline', blockId, from: 0, to: match[0].length, content: [] },
          { type: 'setBlockType', blockId, blockType, attrs },
        ],
        caret: 0,
      };
    },
  };
}

/**
 * Wrapping rules re-slice the inner content instead of retyping it, so marks
 * already inside the wrapped text survive. Typing `**bold**` produces bold
 * text and leaves the caret unmarked, which is what a user expects next.
 */
function wrapRule(name: string, pattern: RegExp, mark: Mark, markerLength: number): InputRule {
  return {
    name,
    pattern,
    build: ({ state, blockId, match, caret }) => {
      const inner = match[1];
      if (inner === undefined || inner.length === 0) return null;

      // Derived from the marker rather than match[0], which may include a
      // leading character the pattern needed for a negative lookbehind.
      const start = caret - (inner.length + markerLength * 2);
      if (start < 0) return null;
      const block = requireBlock(state.doc, blockId);
      const content = sliceInline(block.children, start + markerLength, caret - markerLength).map(
        (node) => ({ text: node.text, marks: withMark(node.marks, mark) }),
      );

      return {
        steps: [{ type: 'replaceInline', blockId, from: start, to: caret, content }],
        caret: start + inner.length,
        // Queue the marks that were in force before the marker, so typing on
        // resumes plain rather than inheriting the mark the rule just applied.
        storedMarks: marksAt(block, start),
      };
    },
  };
}

export const INPUT_RULES: readonly InputRule[] = [
  blockRule('heading-1', /^# $/, 'heading', { level: 1 }),
  blockRule('heading-2', /^## $/, 'heading', { level: 2 }),
  blockRule('heading-3', /^### $/, 'heading', { level: 3 }),
  blockRule('bullet-list', /^[-*] $/, 'bullet_item'),
  blockRule('ordered-list', /^1[.)] $/, 'ordered_item'),
  blockRule('blockquote', /^> $/, 'blockquote'),
  wrapRule('bold', /\*\*([^*\s][^*]*)\*\*$/, { type: 'bold' }, 2),
  wrapRule('italic', /(?:^|[^_*])_([^_\s][^_]*)_$/, { type: 'italic' }, 1),
  wrapRule('code', /`([^`\s][^`]*)`$/, { type: 'code' }, 1),
];

/**
 * Runs after a single character is typed. Input rules are always their own
 * history entry, so one undo takes the markdown shortcut back to literal text.
 */
export function applyInputRules(
  state: EditorState,
  rules: readonly InputRule[] = INPUT_RULES,
): EditorState | null {
  if (!isCollapsed(state.selection)) return null;

  const { blockId, offset } = state.selection.anchor;
  const block = requireBlock(state.doc, blockId);
  const text = blockText(block).slice(0, offset);

  for (const rule of rules) {
    const match = rule.pattern.exec(text);
    if (!match) continue;

    const result = rule.build({
      state,
      blockId,
      blockType: block.type,
      text,
      caret: offset,
      match,
    });
    if (!result || result.steps.length === 0) continue;

    const transaction: Transaction = {
      steps: result.steps,
      selectionBefore: state.selection,
      selectionAfter: cursor(pos(blockId, result.caret)),
      origin: 'inputRule',
      time: Date.now(),
      historyBreak: true,
    };
    const next = applyTransaction(state, transaction);
    return result.storedMarks === undefined ? next : setStoredMarks(next, result.storedMarks);
  }

  return null;
}
