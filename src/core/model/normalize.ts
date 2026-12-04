import { sameMarkSet, sortMarks } from './marks';
import { createBlockId } from './id';
import type { Block, BlockId, Doc, TextNode } from './types';

/**
 * The canonical form. Every transaction ends here, which is what makes model
 * equality meaningful: one visual result has exactly one representation.
 *
 * Structural sharing is deliberate - unchanged blocks keep their identity so
 * the React layer can memoize on reference.
 */
export function normalizeInline(children: readonly TextNode[]): readonly TextNode[] {
  const out: TextNode[] = [];
  let changed = false;

  for (const node of children) {
    if (node.text.length === 0) {
      changed = true;
      continue;
    }
    const marks = sortMarks(node.marks);
    if (marks !== node.marks) changed = true;

    const prev = out[out.length - 1];
    if (prev && sameMarkSet(prev.marks, marks)) {
      out[out.length - 1] = { text: prev.text + node.text, marks: prev.marks };
      changed = true;
    } else {
      out.push(marks === node.marks ? node : { text: node.text, marks });
    }
  }

  return changed ? out : children;
}

export function normalizeBlock(block: Block): Block {
  const children = normalizeInline(block.children);
  const attrs = block.type === 'heading' ? block.attrs : stripLevel(block.attrs);
  if (children === block.children && attrs === block.attrs) return block;
  return { ...block, attrs, children };
}

function stripLevel(attrs: Block['attrs']): Block['attrs'] {
  if (attrs.level === undefined) return attrs;
  const { level: _level, ...rest } = attrs;
  return rest;
}

/** The caret always needs somewhere to live, so a document is never empty. */
export function ensureNonEmpty(doc: Doc): Doc {
  if (doc.blocks.length > 0) return doc;
  return {
    type: 'doc',
    blocks: [{ id: createBlockId(), type: 'paragraph', attrs: {}, children: [] }],
  };
}

/**
 * Normalizes the whole document. Reserved for input we did not produce -
 * parsing, imports, fixtures. A transaction knows which blocks it touched and
 * uses normalizeTouched instead, because normalizing a block is proportional
 * to its inline content and there is no reason to pay that for blocks the
 * edit never went near.
 */
export function normalizeDoc(doc: Doc): Doc {
  const nonEmpty = ensureNonEmpty(doc);
  let changed = false;
  const blocks = nonEmpty.blocks.map((block) => {
    const next = normalizeBlock(block);
    if (next !== block) changed = true;
    return next;
  });
  return changed ? { type: 'doc', blocks } : nonEmpty;
}

/**
 * Normalizes only the named blocks. The scan is one Set lookup per block and
 * allocates nothing when every named block was already canonical.
 */
export function normalizeTouched(doc: Doc, touched: ReadonlySet<BlockId>): Doc {
  const nonEmpty = ensureNonEmpty(doc);
  if (touched.size === 0) return nonEmpty;

  // Copy lazily. Steps already normalize the block they produce, so the
  // common case finds nothing to fix and must not allocate a second array.
  let blocks: Block[] | null = null;
  for (let i = 0; i < nonEmpty.blocks.length; i += 1) {
    const block = nonEmpty.blocks[i]!;
    if (!touched.has(block.id)) continue;
    const next = normalizeBlock(block);
    if (next === block) continue;
    blocks ??= nonEmpty.blocks.slice();
    blocks[i] = next;
  }
  return blocks ? { type: 'doc', blocks } : nonEmpty;
}
