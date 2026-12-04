import { createBlockId } from './id';
import { normalizeDoc } from './normalize';
import type { Block, BlockId, BlockType, Doc, HeadingLevel, Mark, TextNode } from './types';

export function text(value: string, marks: readonly Mark[] = []): TextNode {
  return { text: value, marks };
}

export function block(
  type: BlockType,
  children: readonly TextNode[] = [],
  attrs: Block['attrs'] = {},
  id: BlockId = createBlockId(),
): Block {
  return { id, type, attrs, children };
}

export function paragraph(children: readonly TextNode[] = [], id?: BlockId): Block {
  return block('paragraph', children, {}, id ?? createBlockId());
}

export function heading(
  level: HeadingLevel,
  children: readonly TextNode[] = [],
  id?: BlockId,
): Block {
  return block('heading', children, { level }, id ?? createBlockId());
}

export function doc(blocks: readonly Block[]): Doc {
  return normalizeDoc({ type: 'doc', blocks });
}

export function emptyDoc(): Doc {
  return doc([paragraph()]);
}

export function blockIndex(document: Doc, id: BlockId): number {
  return document.blocks.findIndex((b) => b.id === id);
}

export function getBlock(document: Doc, id: BlockId): Block | undefined {
  return document.blocks.find((b) => b.id === id);
}

export function requireBlock(document: Doc, id: BlockId): Block {
  const found = getBlock(document, id);
  if (!found) throw new Error(`Unknown block: ${id}`);
  return found;
}

export function replaceBlock(document: Doc, id: BlockId, next: Block): Doc {
  const index = blockIndex(document, id);
  if (index === -1) throw new Error(`Unknown block: ${id}`);
  if (document.blocks[index] === next) return document;
  const blocks = document.blocks.slice();
  blocks[index] = next;
  return { type: 'doc', blocks };
}

export function spliceBlocks(
  document: Doc,
  start: number,
  deleteCount: number,
  inserted: readonly Block[] = [],
): Doc {
  const blocks = document.blocks.slice();
  blocks.splice(start, deleteCount, ...inserted);
  return { type: 'doc', blocks };
}
