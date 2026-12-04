import {
  deleteBackwardCommand,
  deleteForwardCommand,
  insertParagraphCommand,
  redoCommand,
  selectAllCommand,
  toggleBlockTypeCommand,
  toggleMarkCommand,
  undoCommand,
} from '../commands';
import type { Command } from '../commands';

export interface KeyEventLike {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/**
 * Bindings are registered as `Mod-b` style strings and resolved at match time,
 * so a new command needs one line here rather than a branch in a key handler.
 * `Mod` is Cmd on Apple platforms and Ctrl everywhere else.
 */
export interface Binding {
  readonly keys: string;
  readonly command: Command;
  readonly label: string;
}

export const BINDINGS: readonly Binding[] = [
  { keys: 'Mod-b', command: toggleMarkCommand({ type: 'bold' }), label: 'Bold' },
  { keys: 'Mod-i', command: toggleMarkCommand({ type: 'italic' }), label: 'Italic' },
  { keys: 'Mod-e', command: toggleMarkCommand({ type: 'code' }), label: 'Inline code' },
  { keys: 'Mod-z', command: undoCommand(), label: 'Undo' },
  { keys: 'Mod-Shift-z', command: redoCommand(), label: 'Redo' },
  { keys: 'Mod-y', command: redoCommand(), label: 'Redo' },
  { keys: 'Mod-a', command: selectAllCommand(), label: 'Select all' },
  { keys: 'Enter', command: insertParagraphCommand(), label: 'New block' },
  { keys: 'Backspace', command: deleteBackwardCommand(), label: 'Delete backward' },
  { keys: 'Delete', command: deleteForwardCommand(), label: 'Delete forward' },
  { keys: 'Mod-Backspace', command: deleteBackwardCommand(true), label: 'Delete word' },
  { keys: 'Alt-Backspace', command: deleteBackwardCommand(true), label: 'Delete word' },
  {
    keys: 'Mod-Alt-0',
    command: toggleBlockTypeCommand('paragraph'),
    label: 'Paragraph',
  },
  {
    keys: 'Mod-Alt-1',
    command: toggleBlockTypeCommand('heading', { level: 1 }),
    label: 'Heading 1',
  },
  {
    keys: 'Mod-Alt-2',
    command: toggleBlockTypeCommand('heading', { level: 2 }),
    label: 'Heading 2',
  },
  {
    keys: 'Mod-Alt-3',
    command: toggleBlockTypeCommand('heading', { level: 3 }),
    label: 'Heading 3',
  },
  { keys: 'Mod-Shift-8', command: toggleBlockTypeCommand('bullet_item'), label: 'Bulleted list' },
  { keys: 'Mod-Shift-7', command: toggleBlockTypeCommand('ordered_item'), label: 'Numbered list' },
  { keys: 'Mod-Shift-9', command: toggleBlockTypeCommand('blockquote'), label: 'Quote' },
];

export function eventToKeys(event: KeyEventLike, isApple: boolean): string {
  const parts: string[] = [];
  const mod = isApple ? event.metaKey : event.ctrlKey;
  if (mod) parts.push('Mod');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');

  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  parts.push(key);
  return parts.join('-');
}

const normalize = (keys: string): string => {
  const parts = keys.split('-');
  const key = parts.pop()!;
  const order = ['Mod', 'Alt', 'Shift'];
  return [
    ...order.filter((m) => parts.includes(m)),
    key.length === 1 ? key.toLowerCase() : key,
  ].join('-');
};

const INDEX = new Map(BINDINGS.map((binding) => [normalize(binding.keys), binding]));

export function lookupBinding(event: KeyEventLike, isApple: boolean): Binding | undefined {
  return INDEX.get(normalize(eventToKeys(event, isApple)));
}

export function shortcutLabel(keys: string, isApple: boolean): string {
  return keys
    .split('-')
    .map((part) => {
      if (part === 'Mod') return isApple ? '⌘' : 'Ctrl';
      if (part === 'Alt') return isApple ? '⌥' : 'Alt';
      if (part === 'Shift') return isApple ? '⇧' : 'Shift';
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .join(isApple ? '' : '+');
}
