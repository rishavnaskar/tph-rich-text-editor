import { describe, expect, it } from 'vitest';
import { createEditorState, setSelection } from './editor';
import type { EditorState } from './editor';
import { insertParagraphCommand, insertTextCommand, toggleMarkCommand } from './commands';
import { doc, normalizeDoc, paragraph, text } from './model';
import type { Doc } from './model';
import { cursor, pos } from './selection';
import { serialize } from './model';

function largeDoc(blocks: number) {
  return doc(
    Array.from({ length: blocks }, (_, i) =>
      paragraph([text(`Block number ${i} with some text.`)]),
    ),
  );
}

describe('structural sharing', () => {
  const base = createEditorState(largeDoc(1000));
  const targetIndex = 617;
  const target = base.doc.blocks[targetIndex]!;
  const at = { ...base, selection: cursor(pos(target.id, 5)) };

  it('leaves every untouched block reference-identical after typing', () => {
    const next = insertTextCommand('x')(at)!;

    expect(next.doc.blocks[targetIndex]).not.toBe(target);
    const untouched = next.doc.blocks.filter((_, i) => i !== targetIndex);
    const original = base.doc.blocks.filter((_, i) => i !== targetIndex);
    expect(untouched.every((block, i) => block === original[i])).toBe(true);
  });

  it('does the same for a mark change over a range', () => {
    const ranged = {
      ...base,
      selection: { anchor: pos(target.id, 2), head: pos(target.id, 9) },
    };
    const next = toggleMarkCommand({ type: 'bold' })(ranged)!;

    expect(next.doc.blocks[targetIndex]).not.toBe(target);
    expect(next.doc.blocks[0]).toBe(base.doc.blocks[0]);
    expect(next.doc.blocks[999]).toBe(base.doc.blocks[999]);
  });

  it('keeps the document itself identical when a command changes nothing', () => {
    const moved = setSelection(base, cursor(pos(target.id, 5)));
    expect(moved.doc).toBe(base.doc);
  });
});

describe('normalization is scoped to the blocks a transaction touched', () => {
  const bold = { type: 'bold' } as const;

  /**
   * Deliberately non-canonical: every block holds two adjacent runs with the
   * same mark set, which normalization would merge. Whether an untouched block
   * is still split afterwards is therefore a direct, timing-free observation
   * of whether it was normalized.
   */
  function messyDoc(blocks: number): Doc {
    return {
      type: 'doc',
      blocks: Array.from({ length: blocks }, (_, i) => ({
        id: `m${i}`,
        type: 'paragraph' as const,
        attrs: {},
        children: [text('first ', [bold]), text('second', [bold])],
      })),
    };
  }

  function stateOver(messy: Doc, targetIndex: number): EditorState {
    const target = messy.blocks[targetIndex]!;
    return { ...createEditorState(), doc: messy, selection: cursor(pos(target.id, 0)) };
  }

  it('normalizes the edited block', () => {
    const next = insertTextCommand('x')(stateOver(messyDoc(50), 25))!;
    expect(next.doc.blocks[25]!.children).toHaveLength(1);
  });

  it('leaves every other block alone, non-canonical or not', () => {
    const messy = messyDoc(50);
    const next = insertTextCommand('x')(stateOver(messy, 25))!;

    for (let i = 0; i < 50; i += 1) {
      if (i === 25) continue;
      expect(next.doc.blocks[i], `block ${i} was rebuilt`).toBe(messy.blocks[i]);
      expect(next.doc.blocks[i]!.children, `block ${i} was normalized`).toHaveLength(2);
    }
  });

  it('normalizes both halves of a split and nothing else', () => {
    const messy = messyDoc(20);
    const target = messy.blocks[10]!;
    const state: EditorState = {
      ...createEditorState(),
      doc: messy,
      selection: cursor(pos(target.id, 6)),
    };

    const next = insertParagraphCommand()(state)!;
    expect(next.doc.blocks[10]!.children).toHaveLength(1);
    expect(next.doc.blocks[11]!.children).toHaveLength(1);
    expect(next.doc.blocks[12]).toBe(messy.blocks[11]);
    expect(next.doc.blocks[12]!.children).toHaveLength(2);
  });

  it('still canonicalizes the whole document when parsing untrusted input', () => {
    const parsed = normalizeDoc(messyDoc(5));
    expect(parsed.blocks.every((block) => block.children.length === 1)).toBe(true);
  });
});

describe('throughput', () => {
  // Not a benchmark - a regression guard against accidentally making an edit
  // proportional to document size rather than to block size.
  it('types into a 1000-block document without slowing down', () => {
    const state = createEditorState(largeDoc(1000));
    const last = state.doc.blocks[999]!;
    let current = { ...state, selection: cursor(pos(last.id, 0)) };

    const started = performance.now();
    for (let i = 0; i < 500; i += 1) {
      current = insertTextCommand('a')(current)!;
    }
    const elapsed = performance.now() - started;

    expect(current.doc.blocks[999]!.children[0]!.text.startsWith('a'.repeat(500))).toBe(true);
    expect(elapsed).toBeLessThan(1000);
  });

  it('serializes a 1000-block document quickly', () => {
    const state = createEditorState(largeDoc(1000));
    const started = performance.now();
    const json = serialize(state.doc);
    expect(json.length).toBeGreaterThan(10_000);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
