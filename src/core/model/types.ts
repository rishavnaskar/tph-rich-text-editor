export type BlockId = string;

export type MarkType = 'bold' | 'italic' | 'code' | 'link';

export interface BoldMark {
  readonly type: 'bold';
}
export interface ItalicMark {
  readonly type: 'italic';
}
export interface CodeMark {
  readonly type: 'code';
}
export interface LinkMark {
  readonly type: 'link';
  readonly attrs: { readonly href: string };
}

export type Mark = BoldMark | ItalicMark | CodeMark | LinkMark;

export type BlockType = 'paragraph' | 'heading' | 'blockquote' | 'bullet_item' | 'ordered_item';

export type HeadingLevel = 1 | 2 | 3;

export interface BlockAttrs {
  readonly level?: HeadingLevel;
}

/** A run of characters sharing exactly one set of marks. */
export interface TextNode {
  readonly text: string;
  readonly marks: readonly Mark[];
}

export interface Block {
  readonly id: BlockId;
  readonly type: BlockType;
  readonly attrs: BlockAttrs;
  readonly children: readonly TextNode[];
}

export interface Doc {
  readonly type: 'doc';
  readonly blocks: readonly Block[];
}

export const TEXTUAL_BLOCKS: readonly BlockType[] = [
  'paragraph',
  'heading',
  'blockquote',
  'bullet_item',
  'ordered_item',
];

export function isListItem(type: BlockType): boolean {
  return type === 'bullet_item' || type === 'ordered_item';
}
