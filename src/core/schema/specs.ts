import type { BlockAttrs, BlockType, Mark, MarkType } from '../model';

/**
 * Marks and blocks are described here as data, not as branches in the renderer.
 * The tag names are declarative on purpose - the view reads them, but nothing
 * in core depends on a view existing. Adding strikethrough is a MarkSpec plus
 * a member of the Mark union; no renderer, toolbar or command changes.
 */
export interface MarkSpec {
  readonly type: MarkType;
  readonly label: string;
  /** Element to wrap the run in. Lower nesting values sit further out. */
  readonly tag: string;
  readonly nesting: number;
  readonly shortcut?: string;
  readonly attrs?: (mark: Mark) => Record<string, string>;
}

export interface BlockSpec {
  readonly type: BlockType;
  readonly label: string;
  readonly tag: (attrs: BlockAttrs) => string;
  /** Consecutive blocks sharing a wrapper are grouped by the view. */
  readonly wrapper?: 'ul' | 'ol';
  readonly shortcut?: string;
}

export const MARK_SPECS: Readonly<Record<MarkType, MarkSpec>> = {
  link: {
    type: 'link',
    label: 'Link',
    tag: 'a',
    nesting: 0,
    shortcut: 'Mod-k',
    attrs: (mark) =>
      mark.type === 'link'
        ? { href: mark.attrs.href, rel: 'noopener noreferrer nofollow', target: '_blank' }
        : {},
  },
  bold: { type: 'bold', label: 'Bold', tag: 'strong', nesting: 1, shortcut: 'Mod-b' },
  italic: { type: 'italic', label: 'Italic', tag: 'em', nesting: 2, shortcut: 'Mod-i' },
  code: { type: 'code', label: 'Code', tag: 'code', nesting: 3, shortcut: 'Mod-e' },
};

export const BLOCK_SPECS: Readonly<Record<BlockType, BlockSpec>> = {
  paragraph: { type: 'paragraph', label: 'Text', tag: () => 'p', shortcut: 'Mod-Alt-0' },
  heading: {
    type: 'heading',
    label: 'Heading',
    tag: (attrs) => `h${attrs.level ?? 1}`,
    shortcut: 'Mod-Alt-1',
  },
  blockquote: {
    type: 'blockquote',
    label: 'Quote',
    tag: () => 'blockquote',
    shortcut: 'Mod-Shift-9',
  },
  bullet_item: {
    type: 'bullet_item',
    label: 'Bulleted list',
    tag: () => 'li',
    wrapper: 'ul',
    shortcut: 'Mod-Shift-8',
  },
  ordered_item: {
    type: 'ordered_item',
    label: 'Numbered list',
    tag: () => 'li',
    wrapper: 'ol',
    shortcut: 'Mod-Shift-7',
  },
};

/** Outermost first, so nesting is stable no matter what order marks arrive in. */
export function marksByNesting(marks: readonly Mark[]): readonly Mark[] {
  return [...marks].sort((a, b) => MARK_SPECS[a.type].nesting - MARK_SPECS[b.type].nesting);
}
