import { useEffect, useMemo, useState } from 'react';
import {
  blockText,
  chainCommands,
  deleteRangeCommand,
  isCollapsed,
  pos,
  requireBlock,
  setBlockTypeCommand,
} from '@core';
import type { BlockAttrs, BlockType } from '@core';
import { modelPointToDom } from '@dom';
import { useEditor } from '@react/EditorProvider';
import { BulletIcon, HeadingIcon, OrderedIcon, QuoteIcon, TextIcon } from './icons';
import type { ReactNode } from 'react';

interface MenuEntry {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly blockType: BlockType;
  readonly attrs: BlockAttrs;
  readonly icon: ReactNode;
  readonly keywords: readonly string[];
}

const ENTRIES: readonly MenuEntry[] = [
  {
    id: 'p',
    label: 'Text',
    hint: '',
    blockType: 'paragraph',
    attrs: {},
    icon: <TextIcon />,
    keywords: ['text', 'paragraph', 'plain'],
  },
  {
    id: 'h1',
    label: 'Heading 1',
    hint: '#',
    blockType: 'heading',
    attrs: { level: 1 },
    icon: <HeadingIcon level={1} />,
    keywords: ['heading', 'title', 'h1'],
  },
  {
    id: 'h2',
    label: 'Heading 2',
    hint: '##',
    blockType: 'heading',
    attrs: { level: 2 },
    icon: <HeadingIcon level={2} />,
    keywords: ['heading', 'h2', 'subtitle'],
  },
  {
    id: 'h3',
    label: 'Heading 3',
    hint: '###',
    blockType: 'heading',
    attrs: { level: 3 },
    icon: <HeadingIcon level={3} />,
    keywords: ['heading', 'h3'],
  },
  {
    id: 'ul',
    label: 'Bulleted list',
    hint: '-',
    blockType: 'bullet_item',
    attrs: {},
    icon: <BulletIcon />,
    keywords: ['list', 'bullet', 'unordered'],
  },
  {
    id: 'ol',
    label: 'Numbered list',
    hint: '1.',
    blockType: 'ordered_item',
    attrs: {},
    icon: <OrderedIcon />,
    keywords: ['list', 'number', 'ordered'],
  },
  {
    id: 'quote',
    label: 'Quote',
    hint: '>',
    blockType: 'blockquote',
    attrs: {},
    icon: <QuoteIcon />,
    keywords: ['quote', 'blockquote', 'cite'],
  },
];

const TRIGGER = /(?:^|\s)\/([a-z0-9]*)$/i;

/**
 * The menu is derived from the model, not from a keystroke buffer: it looks at
 * the text before the caret every render, so undo, click-away and a selection
 * change all dismiss it without any extra bookkeeping.
 */
export function SlashMenu() {
  const { state, run, rootRef, isPreviewing } = useEditor();
  const [highlight, setHighlight] = useState(0);

  const trigger = useMemo(() => {
    if (isPreviewing || !isCollapsed(state.selection)) return null;
    const { blockId, offset } = state.selection.anchor;
    const before = blockText(requireBlock(state.doc, blockId)).slice(0, offset);
    const match = TRIGGER.exec(before);
    if (!match) return null;
    const query = match[1] ?? '';
    return { blockId, start: offset - query.length - 1, end: offset, query: query.toLowerCase() };
  }, [state, isPreviewing]);

  const matches = useMemo(() => {
    if (!trigger) return [];
    if (trigger.query.length === 0) return ENTRIES;
    return ENTRIES.filter((entry) =>
      entry.keywords.some((keyword) => keyword.startsWith(trigger.query)),
    );
  }, [trigger]);

  useEffect(() => setHighlight(0), [trigger?.query]);

  const open = trigger !== null && matches.length > 0;

  const apply = (entry: MenuEntry) => {
    if (!trigger) return;
    run(
      chainCommands(
        deleteRangeCommand(pos(trigger.blockId, trigger.start), pos(trigger.blockId, trigger.end)),
        setBlockTypeCommand(entry.blockType, entry.attrs),
      ),
      entry.label.toLowerCase(),
    );
    rootRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        setHighlight((current) => {
          const step = event.key === 'ArrowDown' ? 1 : -1;
          return (current + step + matches.length) % matches.length;
        });
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        apply(matches[highlight] ?? matches[0]!);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        // Removing the trigger text is the only way to close a derived menu.
        run(
          deleteRangeCommand(
            pos(trigger.blockId, trigger.start),
            pos(trigger.blockId, trigger.end),
          ),
          'dismiss slash menu',
        );
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  });

  if (!open) return null;

  const root = rootRef.current;
  const point = root ? modelPointToDom(root, pos(trigger.blockId, trigger.start)) : null;
  let top = 160;
  let left = 160;
  if (point && root) {
    const range = root.ownerDocument.createRange();
    range.setStart(point.node, point.offset);
    range.collapse(true);
    const rect = range.getBoundingClientRect();
    top = rect.bottom + 8;
    left = rect.left;
  }

  return (
    <div className="slash-menu" role="listbox" aria-label="Insert block" style={{ top, left }}>
      {matches.map((entry, index) => (
        <button
          key={entry.id}
          type="button"
          role="option"
          aria-selected={index === highlight}
          className="slash-item"
          data-active={index === highlight}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => setHighlight(index)}
          onClick={() => apply(entry)}
        >
          <span style={{ width: 16, height: 16, display: 'inline-flex' }}>{entry.icon}</span>
          {entry.label}
          {entry.hint ? <span className="slash-item-hint">{entry.hint}</span> : null}
        </button>
      ))}
    </div>
  );
}
