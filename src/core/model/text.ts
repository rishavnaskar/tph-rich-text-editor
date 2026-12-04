import { findMark, hasExactMark, hasMark } from './marks';
import type { Block, Doc, Mark, MarkType, TextNode } from './types';

export function blockText(block: Block): string {
  let out = '';
  for (const node of block.children) out += node.text;
  return out;
}

export function blockLength(block: Block): number {
  let n = 0;
  for (const node of block.children) n += node.text.length;
  return n;
}

export function docText(doc: Doc): string {
  return doc.blocks.map(blockText).join('\n');
}

/** The inline content between two character offsets, marks preserved. */
export function sliceInline(
  children: readonly TextNode[],
  from: number,
  to: number,
): readonly TextNode[] {
  if (to <= from) return [];
  const out: TextNode[] = [];
  let pos = 0;
  for (const node of children) {
    const start = pos;
    const end = pos + node.text.length;
    pos = end;
    if (end <= from) continue;
    if (start >= to) break;
    const s = Math.max(from, start) - start;
    const e = Math.min(to, end) - start;
    if (e > s) out.push({ text: node.text.slice(s, e), marks: node.marks });
  }
  return out;
}

export function concatInline(...parts: readonly (readonly TextNode[])[]): readonly TextNode[] {
  const out: TextNode[] = [];
  for (const part of parts) out.push(...part);
  return out;
}

/**
 * Marks that a character inserted at `offset` should inherit.
 * Left bias: typing continues the run you just left. A link is deliberately
 * excluded from the left-biased set so that typing past a link's right edge
 * does not silently extend the link.
 */
export function marksAt(block: Block, offset: number): readonly Mark[] {
  if (offset <= 0) {
    const first = block.children[0];
    return first ? stripTrailingLink(first.marks, block, 0) : [];
  }
  let pos = 0;
  for (const node of block.children) {
    const end = pos + node.text.length;
    if (offset <= end) return stripTrailingLink(node.marks, block, offset);
    pos = end;
  }
  const last = block.children[block.children.length - 1];
  return last ? stripTrailingLink(last.marks, block, offset) : [];
}

function stripTrailingLink(marks: readonly Mark[], block: Block, offset: number): readonly Mark[] {
  const link = findMark(marks, 'link');
  if (!link) return marks;
  // Inside the link the mark continues; at its right edge it stops. The
  // comparison is by href, not by type - the boundary between two different
  // links is the right edge of the left one, not the middle of anything.
  const right = charMarksAt(block, offset);
  if (right && hasExactMark(right, link)) return marks;
  return marks.filter((m) => m.type !== 'link');
}

/** Marks of the character starting at `offset`, or undefined past the end. */
export function charMarksAt(block: Block, offset: number): readonly Mark[] | undefined {
  let pos = 0;
  for (const node of block.children) {
    const end = pos + node.text.length;
    if (offset < end) return node.marks;
    pos = end;
  }
  return undefined;
}

/** True when every character in [from, to) carries `mark`. Empty range is false. */
export function rangeHasMark(block: Block, from: number, to: number, mark: Mark): boolean {
  const runs = sliceInline(block.children, from, to);
  if (runs.length === 0) return false;
  let covered = 0;
  for (const run of runs) {
    if (!hasExactMark(run.marks, mark)) return false;
    covered += run.text.length;
  }
  return covered === to - from;
}

export function rangeHasMarkType(block: Block, from: number, to: number, type: MarkType): boolean {
  const runs = sliceInline(block.children, from, to);
  if (runs.length === 0) return false;
  let covered = 0;
  for (const run of runs) {
    if (!hasMark(run.marks, type)) return false;
    covered += run.text.length;
  }
  return covered === to - from;
}

/** Extent of the contiguous run of characters sharing the same link mark at `offset`. */
export function linkExtentAt(block: Block, offset: number): { from: number; to: number } | null {
  const marks = charMarksAt(block, offset) ?? charMarksAt(block, offset - 1);
  const link = marks?.find((m) => m.type === 'link');
  if (!link) return null;
  let pos = 0;
  let from = -1;
  let to = -1;
  for (const node of block.children) {
    const start = pos;
    const end = pos + node.text.length;
    pos = end;
    if (hasExactMark(node.marks, link)) {
      if (from === -1) from = start;
      to = end;
      if (offset >= start && offset <= end) break;
    } else if (from !== -1 && offset <= start) {
      break;
    } else if (from !== -1) {
      from = -1;
      to = -1;
    }
  }
  return from === -1 ? null : { from, to };
}
