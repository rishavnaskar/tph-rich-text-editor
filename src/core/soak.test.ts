import { describe, expect, it } from 'vitest';
import { createEditorState } from './editor';
import type { EditorState } from './editor';
import {
  deleteBackwardCommand,
  deleteForwardCommand,
  insertParagraphCommand,
  insertTextCommand,
  redoCommand,
  setBlockTypeCommand,
  setLinkCommand,
  toggleMarkCommand,
  undoCommand,
} from './commands';
import { setSelection } from './editor';
import { applyInputRules } from './schema';
import { blockLength, doc, normalizeDoc, paragraph, sameMarkSet, text } from './model';
import { isPositionValid, pos } from './selection';

/** Deterministic PRNG so any failure reports a seed that reproduces it. */
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALPHABET = 'abc def*_`#>-1. ';

/**
 * The invariants the editor promises. Any operation, in any order, must leave
 * all of these true - that is what "predictable" means here.
 */
function checkInvariants(state: EditorState, label: string): void {
  expect(state.doc.blocks.length, `${label}: document must never be empty`).toBeGreaterThan(0);
  expect(normalizeDoc(state.doc), `${label}: document must stay canonical`).toBe(state.doc);

  const ids = new Set<string>();
  for (const block of state.doc.blocks) {
    expect(ids.has(block.id), `${label}: duplicate block id ${block.id}`).toBe(false);
    ids.add(block.id);

    for (const [index, run] of block.children.entries()) {
      expect(run.text.length, `${label}: empty run survived normalization`).toBeGreaterThan(0);
      const next = block.children[index + 1];
      if (next) {
        expect(
          sameMarkSet(run.marks, next.marks),
          `${label}: adjacent runs share a mark set and should have merged`,
        ).toBe(false);
      }
    }
  }

  expect(isPositionValid(state.doc, state.selection.anchor), `${label}: anchor out of range`).toBe(
    true,
  );
  expect(isPositionValid(state.doc, state.selection.head), `${label}: head out of range`).toBe(
    true,
  );
}

function randomSelection(state: EditorState, random: () => number): EditorState {
  const blocks = state.doc.blocks;
  const pick = () => {
    const block = blocks[Math.floor(random() * blocks.length)]!;
    return pos(block.id, Math.floor(random() * (blockLength(block) + 1)));
  };
  const anchor = pick();
  return setSelection(state, random() < 0.4 ? { anchor, head: pick() } : { anchor, head: anchor });
}

function step(state: EditorState, random: () => number): EditorState {
  const roll = random();

  if (roll < 0.42) {
    const char = ALPHABET[Math.floor(random() * ALPHABET.length)]!;
    const typed = insertTextCommand(char)(state);
    return typed ? (applyInputRules(typed) ?? typed) : state;
  }
  if (roll < 0.56) return deleteBackwardCommand(random() < 0.2)(state) ?? state;
  if (roll < 0.64) return deleteForwardCommand(random() < 0.2)(state) ?? state;
  if (roll < 0.72) return insertParagraphCommand()(state) ?? state;
  if (roll < 0.8) {
    const marks = [
      { type: 'bold' as const },
      { type: 'italic' as const },
      { type: 'code' as const },
    ];
    return toggleMarkCommand(marks[Math.floor(random() * marks.length)]!)(state) ?? state;
  }
  if (roll < 0.86) {
    const types = ['paragraph', 'heading', 'blockquote', 'bullet_item', 'ordered_item'] as const;
    const type = types[Math.floor(random() * types.length)]!;
    return setBlockTypeCommand(type, type === 'heading' ? { level: 2 } : {})(state) ?? state;
  }
  if (roll < 0.9) return setLinkCommand('https://soak.test')(state) ?? state;
  return randomSelection(state, random);
}

describe('soak', () => {
  const SEEDS = [1, 7, 42, 1337, 90210, 314159, 2718281, 8675309];

  it.each(SEEDS)('holds every invariant across 400 random operations (seed %i)', (seed) => {
    const random = rng(seed);
    let state = createEditorState(
      doc([paragraph([text('seed text')]), paragraph([text('second block')])]),
    );

    for (let i = 0; i < 400; i += 1) {
      state = step(state, random);
      checkInvariants(state, `seed ${seed}, op ${i}`);
    }
  });

  it.each(SEEDS)('undoing everything returns the exact starting document (seed %i)', (seed) => {
    const random = rng(seed);
    const start = createEditorState(
      doc([paragraph([text('seed text')]), paragraph([text('second block')])]),
    );

    let state = start;
    for (let i = 0; i < 200; i += 1) state = step(state, random);

    for (let i = 0; i < 500; i += 1) {
      const undone = undoCommand()(state);
      if (!undone) break;
      state = undone;
    }

    expect(state.doc, `seed ${seed}`).toEqual(start.doc);
  });

  it.each(SEEDS)('redoing everything returns to where undo started (seed %i)', (seed) => {
    const random = rng(seed);
    let state = createEditorState(doc([paragraph([text('seed text')])]));
    for (let i = 0; i < 120; i += 1) state = step(state, random);

    const peak = state.doc;
    for (let i = 0; i < 300; i += 1) {
      const undone = undoCommand()(state);
      if (!undone) break;
      state = undone;
    }
    for (let i = 0; i < 300; i += 1) {
      const redone = redoCommand()(state);
      if (!redone) break;
      state = redone;
    }

    expect(state.doc, `seed ${seed}`).toEqual(peak);
  });
});
