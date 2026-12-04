import fc from 'fast-check';
import { blockLength, createBlockId, normalizeDoc } from '@core/model';
import type { Block, BlockType, Doc, Mark, TextNode } from '@core/model';
import type { Step } from '@core/steps';

const HREFS = ['https://a.test', 'https://b.test'];

export const arbMark: fc.Arbitrary<Mark> = fc.oneof(
  fc.constant<Mark>({ type: 'bold' }),
  fc.constant<Mark>({ type: 'italic' }),
  fc.constant<Mark>({ type: 'code' }),
  fc.constantFrom(...HREFS).map<Mark>((href) => ({ type: 'link', attrs: { href } })),
);

export const arbMarks: fc.Arbitrary<Mark[]> = fc.uniqueArray(arbMark, {
  maxLength: 3,
  selector: (m) => m.type,
});

export const arbTextNode: fc.Arbitrary<TextNode> = fc.record({
  text: fc.string({ minLength: 1, maxLength: 6 }).filter((s) => !s.includes('\n')),
  marks: arbMarks,
});

export const arbBlockType: fc.Arbitrary<BlockType> = fc.constantFrom(
  'paragraph',
  'heading',
  'blockquote',
  'bullet_item',
  'ordered_item',
);

const arbLevel = fc.constantFrom(1 as const, 2 as const, 3 as const);

export const arbBlock: fc.Arbitrary<Block> = fc
  .tuple(arbBlockType, fc.array(arbTextNode, { maxLength: 4 }), arbLevel)
  .map(([type, children, level]) => ({
    id: 'placeholder',
    type,
    attrs: type === 'heading' ? { level } : {},
    children,
  }));

/** Canonical documents with unique block ids - the only shape the editor ever holds. */
export const arbDoc: fc.Arbitrary<Doc> = fc
  .array(arbBlock, { minLength: 1, maxLength: 4 })
  .map((blocks) =>
    normalizeDoc({ type: 'doc', blocks: blocks.map((b, i) => ({ ...b, id: `b${i}` })) }),
  );

/** A step that is valid against the given document. */
export function arbStepFor(document: Doc): fc.Arbitrary<Step> {
  return fc.nat({ max: document.blocks.length - 1 }).chain((index) => {
    const block = document.blocks[index]!;
    const length = blockLength(block);
    const offset = fc.nat({ max: length });
    const range = fc
      .tuple(offset, offset)
      .map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as const);

    const options: fc.Arbitrary<Step>[] = [
      fc.tuple(range, fc.array(arbTextNode, { maxLength: 2 })).map(([[from, to], content]) => ({
        type: 'replaceInline' as const,
        blockId: block.id,
        from,
        to,
        content,
      })),
      fc.tuple(offset, arbBlockType, arbLevel).map(([at, type, level]) => ({
        type: 'splitBlock' as const,
        blockId: block.id,
        offset: at,
        newId: createBlockId(),
        newType: type,
        newAttrs: type === 'heading' ? { level } : {},
      })),
      fc.tuple(arbBlockType, arbLevel).map(([type, level]) => ({
        type: 'setBlockType' as const,
        blockId: block.id,
        blockType: type,
        attrs: type === 'heading' ? { level } : {},
      })),
      fc.tuple(range, arbMark).map(([[from, to], mark]) => ({
        type: 'addMark' as const,
        blockId: block.id,
        from,
        to,
        mark,
      })),
      fc.tuple(range, arbMark).map(([[from, to], mark]) => ({
        type: 'removeMark' as const,
        blockId: block.id,
        from,
        to,
        markType: mark.type,
      })),
    ];

    if (index < document.blocks.length - 1) {
      options.push(fc.constant({ type: 'mergeBlocks' as const, blockId: block.id }));
    }

    return fc.oneof(...options);
  });
}

export const arbDocWithStep: fc.Arbitrary<{ doc: Doc; step: Step }> = arbDoc.chain((doc) =>
  arbStepFor(doc).map((step) => ({ doc, step })),
);
