import { BLOCK_SPECS, MARK_SPECS, marksByNesting } from './schema';
import { blockText } from './model';
import type { Block, Doc, TextNode } from './model';

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The model is the source of truth for exports too - HTML is generated from
 * the schema, never read back out of the rendered DOM.
 */
export function toHTML(document: Doc): string {
  const lines: string[] = [];
  let openWrapper: string | null = null;

  for (const block of document.blocks) {
    const spec = BLOCK_SPECS[block.type];
    const wrapper = spec.wrapper ?? null;

    if (wrapper !== openWrapper) {
      if (openWrapper) lines.push(`</${openWrapper}>`);
      if (wrapper) lines.push(`<${wrapper}>`);
      openWrapper = wrapper;
    }

    const tag = spec.tag(block.attrs);
    lines.push(`<${tag}>${inlineToHtml(block.children)}</${tag}>`);
  }

  if (openWrapper) lines.push(`</${openWrapper}>`);
  return lines.join('\n');
}

function inlineToHtml(children: readonly TextNode[]): string {
  if (children.length === 0) return '<br>';
  return children
    .map((node) => {
      let html = escapeHtml(node.text);
      for (const mark of [...marksByNesting(node.marks)].reverse()) {
        const spec = MARK_SPECS[mark.type];
        const attrs = Object.entries(spec.attrs?.(mark) ?? {})
          .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
          .join('');
        html = `<${spec.tag}${attrs}>${html}</${spec.tag}>`;
      }
      return html;
    })
    .join('');
}

const MARKDOWN_WRAPPERS: Partial<Record<string, string>> = {
  bold: '**',
  italic: '_',
  code: '`',
};

export function toMarkdown(document: Doc): string {
  let ordinal = 0;

  return document.blocks
    .map((block) => {
      const body = inlineToMarkdown(block.children);
      switch (block.type) {
        case 'heading':
          ordinal = 0;
          return `${'#'.repeat(block.attrs.level ?? 1)} ${body}`;
        case 'blockquote':
          ordinal = 0;
          return `> ${body}`;
        case 'bullet_item':
          ordinal = 0;
          return `- ${body}`;
        case 'ordered_item':
          ordinal += 1;
          return `${ordinal}. ${body}`;
        case 'paragraph':
          ordinal = 0;
          return body;
      }
    })
    .join('\n\n');
}

function inlineToMarkdown(children: readonly TextNode[]): string {
  return children
    .map((node) => {
      let out = node.text;
      for (const mark of node.marks) {
        const wrapper = MARKDOWN_WRAPPERS[mark.type];
        if (wrapper) out = `${wrapper}${out}${wrapper}`;
      }
      const link = node.marks.find((mark) => mark.type === 'link');
      if (link?.type === 'link') out = `[${out}](${link.attrs.href})`;
      return out;
    })
    .join('');
}

export function toPlainText(document: Doc): string {
  return document.blocks.map((block: Block) => blockText(block)).join('\n');
}
