import { Fragment } from 'react';
import {
  canRedoState,
  canUndoState,
  isBlockTypeActive,
  markTypeActive,
  redoCommand,
  toggleBlockTypeCommand,
  toggleMarkCommand,
  undoCommand,
} from '@core';
import type { BlockAttrs, BlockType, MarkType } from '@core';
import { MARK_SPECS, BLOCK_SPECS, shortcutLabel } from '@core/schema';
import { useEditor } from '@react/EditorProvider';
import { ToolButton } from './ToolButton';
import { useRovingFocus } from './useRovingFocus';
import {
  BoldIcon,
  BulletIcon,
  CodeIcon,
  HeadingIcon,
  ItalicIcon,
  LinkIcon,
  OrderedIcon,
  QuoteIcon,
  RedoIcon,
  TextIcon,
  UndoIcon,
} from './icons';
import type { ReactNode } from 'react';

type Item =
  | { kind: 'divider' }
  | {
      kind: 'mark';
      mark: MarkType;
      icon: ReactNode;
    }
  | {
      kind: 'block';
      block: BlockType;
      attrs?: BlockAttrs;
      label: string;
      icon: ReactNode;
    }
  | { kind: 'link'; icon: ReactNode }
  | { kind: 'history'; direction: 'undo' | 'redo'; icon: ReactNode };

const ITEMS: readonly Item[] = [
  { kind: 'block', block: 'paragraph', label: 'Text', icon: <TextIcon /> },
  {
    kind: 'block',
    block: 'heading',
    attrs: { level: 1 },
    label: 'Heading 1',
    icon: <HeadingIcon level={1} />,
  },
  {
    kind: 'block',
    block: 'heading',
    attrs: { level: 2 },
    label: 'Heading 2',
    icon: <HeadingIcon level={2} />,
  },
  { kind: 'divider' },
  { kind: 'mark', mark: 'bold', icon: <BoldIcon /> },
  { kind: 'mark', mark: 'italic', icon: <ItalicIcon /> },
  { kind: 'mark', mark: 'code', icon: <CodeIcon /> },
  { kind: 'link', icon: <LinkIcon /> },
  { kind: 'divider' },
  { kind: 'block', block: 'bullet_item', label: 'Bulleted list', icon: <BulletIcon /> },
  { kind: 'block', block: 'ordered_item', label: 'Numbered list', icon: <OrderedIcon /> },
  { kind: 'block', block: 'blockquote', label: 'Quote', icon: <QuoteIcon /> },
  { kind: 'divider' },
  { kind: 'history', direction: 'undo', icon: <UndoIcon /> },
  { kind: 'history', direction: 'redo', icon: <RedoIcon /> },
];

const BUTTONS = ITEMS.filter((item) => item.kind !== 'divider');

export function Toolbar({ onRequestLink }: { onRequestLink: () => void }) {
  const { state, run, isApple, isPreviewing } = useEditor();
  const roving = useRovingFocus(BUTTONS.length);

  let position = -1;

  return (
    <div
      className="toolbar"
      role="toolbar"
      aria-label="Formatting"
      aria-controls="editor-content"
      onKeyDown={roving.onKeyDown}
    >
      {ITEMS.map((item, index) => {
        if (item.kind === 'divider') {
          return <span key={`divider-${index}`} className="toolbar-divider" aria-hidden="true" />;
        }

        position += 1;
        const at = position;
        const common = { ref: roving.register(at), tabIndex: roving.tabIndexFor(at) };

        switch (item.kind) {
          case 'mark': {
            const spec = MARK_SPECS[item.mark];
            return (
              <ToolButton
                key={spec.type}
                {...common}
                label={spec.label}
                shortcut={spec.shortcut ? shortcutLabel(spec.shortcut, isApple) : undefined}
                pressed={markTypeActive(state, item.mark)}
                disabled={isPreviewing}
                onActivate={() =>
                  run(toggleMarkCommand(markOf(item.mark)), spec.label.toLowerCase())
                }
              >
                {item.icon}
              </ToolButton>
            );
          }

          case 'block': {
            // Headings share one spec but bind one shortcut per level.
            const keys =
              item.block === 'heading'
                ? `Mod-Alt-${item.attrs?.level ?? 1}`
                : BLOCK_SPECS[item.block].shortcut;
            return (
              <ToolButton
                key={`${item.block}-${item.attrs?.level ?? 0}`}
                {...common}
                label={item.label}
                shortcut={keys ? shortcutLabel(keys, isApple) : undefined}
                pressed={isBlockTypeActive(state, item.block, item.attrs ?? {})}
                disabled={isPreviewing}
                onActivate={() =>
                  run(
                    toggleBlockTypeCommand(item.block, item.attrs ?? {}),
                    item.label.toLowerCase(),
                  )
                }
              >
                {item.icon}
              </ToolButton>
            );
          }

          case 'link':
            return (
              <ToolButton
                key="link"
                {...common}
                label="Link"
                shortcut={shortcutLabel('Mod-k', isApple)}
                pressed={markTypeActive(state, 'link')}
                disabled={isPreviewing}
                onActivate={onRequestLink}
              >
                {item.icon}
              </ToolButton>
            );

          case 'history': {
            const isUndo = item.direction === 'undo';
            return (
              <ToolButton
                key={item.direction}
                {...common}
                label={isUndo ? 'Undo' : 'Redo'}
                shortcut={shortcutLabel(isUndo ? 'Mod-z' : 'Mod-Shift-z', isApple)}
                disabled={isPreviewing || (isUndo ? !canUndoState(state) : !canRedoState(state))}
                onActivate={() => run(isUndo ? undoCommand() : redoCommand(), item.direction)}
              >
                {item.icon}
              </ToolButton>
            );
          }
        }

        return <Fragment key={index} />;
      })}
    </div>
  );
}

function markOf(type: MarkType) {
  if (type === 'link') throw new Error('Links are applied through the link popover');
  return { type };
}
