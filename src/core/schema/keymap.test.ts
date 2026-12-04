import { describe, expect, it } from 'vitest';
import { eventToKeys, lookupBinding, shortcutLabel } from './keymap';
import type { KeyEventLike } from './keymap';

const key = (overrides: Partial<KeyEventLike> & { key: string }): KeyEventLike => ({
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...overrides,
});

describe('eventToKeys', () => {
  it('resolves Mod to Cmd on Apple platforms and Ctrl elsewhere', () => {
    expect(eventToKeys(key({ key: 'b', metaKey: true }), true)).toBe('Mod-b');
    expect(eventToKeys(key({ key: 'b', ctrlKey: true }), false)).toBe('Mod-b');
  });

  it('ignores the wrong platform modifier', () => {
    expect(eventToKeys(key({ key: 'b', ctrlKey: true }), true)).toBe('b');
    expect(eventToKeys(key({ key: 'b', metaKey: true }), false)).toBe('b');
  });

  // Shift reports an uppercase key, so lowercasing is what lets Mod-Shift-z
  // match whether or not the platform capitalises it.
  it('orders modifiers consistently and folds the case of the key', () => {
    expect(eventToKeys(key({ key: 'Z', metaKey: true, shiftKey: true, altKey: true }), true)).toBe(
      'Mod-Alt-Shift-z',
    );
  });

  it('lowercases single characters but keeps named keys intact', () => {
    expect(eventToKeys(key({ key: 'B' }), true)).toBe('b');
    expect(eventToKeys(key({ key: 'Backspace' }), true)).toBe('Backspace');
  });
});

describe('lookupBinding', () => {
  it.each([
    ['b', 'Bold'],
    ['i', 'Italic'],
    ['e', 'Inline code'],
    ['z', 'Undo'],
  ])('finds the binding for Mod-%s', (character, label) => {
    expect(lookupBinding(key({ key: character, metaKey: true }), true)?.label).toBe(label);
  });

  it('distinguishes redo from undo by the shift modifier', () => {
    expect(lookupBinding(key({ key: 'z', metaKey: true, shiftKey: true }), true)?.label).toBe(
      'Redo',
    );
  });

  it('finds heading bindings behind Mod-Alt', () => {
    expect(lookupBinding(key({ key: '2', metaKey: true, altKey: true }), true)?.label).toBe(
      'Heading 2',
    );
  });

  it('returns nothing for an unbound key, so plain typing falls through', () => {
    expect(lookupBinding(key({ key: 'q' }), true)).toBeUndefined();
    expect(lookupBinding(key({ key: 'p', metaKey: true }), true)).toBeUndefined();
  });

  it('binds Backspace and Delete so deletion never reaches the browser', () => {
    expect(lookupBinding(key({ key: 'Backspace' }), true)?.label).toBe('Delete backward');
    expect(lookupBinding(key({ key: 'Delete' }), true)?.label).toBe('Delete forward');
  });
});

describe('shortcutLabel', () => {
  it('renders Apple glyphs without separators', () => {
    expect(shortcutLabel('Mod-Shift-z', true)).toBe('⌘⇧Z');
    expect(shortcutLabel('Mod-Alt-1', true)).toBe('⌘⌥1');
  });

  it('renders named modifiers joined by plus signs elsewhere', () => {
    expect(shortcutLabel('Mod-Shift-z', false)).toBe('Ctrl+Shift+Z');
  });
});
