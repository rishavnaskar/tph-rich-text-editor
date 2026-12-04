import { Fragment, createElement, memo } from 'react';
import type { ReactNode } from 'react';
import { BLOCK_SPECS, MARK_SPECS, marksByNesting } from '@core/schema';
import { BLOCK_ID_ATTR } from '@dom/positionMapping';
import type { Block, TextNode } from '@core/model';

function renderLeaf(node: TextNode, key: number): ReactNode {
  let element: ReactNode = node.text;

  // Innermost first, so nesting order matches the schema no matter what order
  // the marks were applied in. Two runs with the same marks always look alike.
  for (const mark of [...marksByNesting(node.marks)].reverse()) {
    const spec = MARK_SPECS[mark.type];
    element = createElement(
      spec.tag,
      { ...spec.attrs?.(mark), className: `rte-mark rte-mark-${mark.type}` },
      element,
    );
  }

  return <Fragment key={key}>{element}</Fragment>;
}

export const BlockView = memo(function BlockView({ block }: { block: Block }) {
  const spec = BLOCK_SPECS[block.type];

  return createElement(
    spec.tag(block.attrs),
    {
      [BLOCK_ID_ATTR]: block.id,
      className: `rte-block rte-block-${block.type}`,
    },
    // An empty block still needs a line box, or the caret has nowhere to sit.
    block.children.length === 0 ? <br /> : block.children.map(renderLeaf),
  );
});
